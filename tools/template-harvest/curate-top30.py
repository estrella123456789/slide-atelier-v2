"""Purge defective decomposed PPTX slides and curate exactly 30 flagship
templates in templates/real-index.json with synced slidesMeta.
"""
import json
import os
import re
import shutil
import sys

sys.stdout.reconfigure(encoding="utf-8")

ROOT = r"e:\slide-atelier\templates"
INDEX_PATH = os.path.join(ROOT, "real-index.json")

DROP_8 = {
    "sc02064",
    "sc00293",
    "sc00292",
    "sc02600",
    "sc00264",
    "sc00282",
    "sc00448",
    "sc01586",
}


def is_defective_slide(s):
    kind = str(s.get("kind", "")).lower()
    if kind == "cover":
        return None
    slots = [sl for sl in (s.get("slots") or []) if isinstance(sl, dict)]
    imgs = [im for im in (s.get("images") or []) if isinstance(im, dict)]
    has_photo = any(im.get("role") == "contentPhoto" for im in imgs)

    pt_titles = [sl for sl in slots if re.match(r"^pt-title-\d+$", str(sl.get("role", "")))]
    pt_descs = [sl for sl in slots if re.match(r"^pt-desc-\d+$", str(sl.get("role", "")))]

    # 1. Drops descriptions when rendering multi-point text slides
    if len(pt_titles) >= 2 and len(pt_descs) < len(pt_titles):
        return f"missing_desc({len(pt_descs)}/{len(pt_titles)})"

    # 2. Giant dead top void on non-photo content slide
    if slots and not has_photo:
        min_y = min(float(sl.get("y", 720)) for sl in slots)
        if min_y >= 260:
            return f"top_void({int(min_y)}px)"

    # 3. Misaligned / duplicate pt-title boxes stacked in same row + horizontal band
    for i in range(len(pt_titles)):
        for j in range(i + 1, len(pt_titles)):
            a, b = pt_titles[i], pt_titles[j]
            if abs(float(a.get("y", 0)) - float(b.get("y", 0))) < 35 and abs(float(a.get("x", 0)) - float(b.get("x", 0))) < 280:
                return f"dup_pt_title({a.get('role')},{b.get('role')})"

    # 4. Misplaced kicker overlapping a pt-* slot or buried inside point bars (y > 160)
    kickers = [sl for sl in slots if sl.get("role") == "kicker"]
    pt_slots = [sl for sl in slots if str(sl.get("role", "")).startswith("pt-")]
    for k in kickers:
        kx, ky = float(k.get("x", 0)), float(k.get("y", 0))
        kw, kh = float(k.get("w", 0)), float(k.get("h", 0))
        if ky > 160:
            return f"kicker_low({int(ky)}px)"
        for p in pt_slots:
            px, py = float(p.get("x", 0)), float(p.get("y", 0))
            pw, ph = float(p.get("w", 0)), float(p.get("h", 0))
            ox = min(kx + kw, px + pw) - max(kx, px)
            oy = min(ky + kh, py + ph) - max(ky, py)
            if ox > 6 and oy > 6:
                return f"kicker_overlap({p.get('role')})"

    return None


def make_slide_meta(s):
    slots = [sl for sl in (s.get("slots") or []) if isinstance(sl, dict)]
    imgs = [im for im in (s.get("images") or []) if isinstance(im, dict)]
    return {
        "slideIndex": s.get("slideIndex"),
        "kind": s.get("kind", "cards"),
        "maxPoints": s.get("maxPoints", 0),
        "hasContentPhoto": any(im.get("role") == "contentPhoto" for im in imgs),
        "slotRoles": sorted(list({str(sl.get("role", "")) for sl in slots if sl.get("role")})),
        "label": s.get("label") or f"原版第 {int(s.get('slideIndex', 0)) + 1} 頁",
    }


def main():
    index = json.load(open(INDEX_PATH, "r", encoding="utf-8"))
    selected = [t for t in index if t.get("id") not in DROP_8]
    if len(selected) != 30:
        print(f"ERROR: expected 30 templates after dropping DROP_8, got {len(selected)}")
        sys.exit(1)

    total_removed = 0
    total_kept = 0
    curated = []

    for meta in selected:
        tid = meta["id"]
        sc_path = os.path.join(ROOT, tid, "scene.json")
        bak_path = os.path.join(ROOT, tid, "scene.pre-clean.json")
        if not os.path.exists(bak_path):
            shutil.copy2(sc_path, bak_path)

        sc = json.load(open(bak_path, "r", encoding="utf-8"))
        orig_slides = sc.get("slides") or []
        kept_slides = []
        removed_reasons = []
        for s in orig_slides:
            reason = is_defective_slide(s)
            if reason:
                removed_reasons.append((s.get("slideIndex"), reason))
            else:
                kept_slides.append(s)

        sc["slides"] = kept_slides
        with open(sc_path, "w", encoding="utf-8") as f:
            json.dump(sc, f, ensure_ascii=False, separators=(",", ":"))

        total_removed += len(removed_reasons)
        total_kept += len(kept_slides)

        # Preserve all existing metadata, sync slidesMeta strictly from kept slides
        new_meta = dict(meta)
        new_meta["slidesMeta"] = [make_slide_meta(s) for s in kept_slides]
        new_meta["slideCount"] = len(kept_slides)

        # Score for quality-first ordering: clean non-cover body slides + covers + clean total
        body_desc = sum(
            1 for s in kept_slides
            if s.get("kind") != "cover"
            and len([sl for sl in (s.get("slots") or []) if re.match(r"^pt-desc-\d+$", str(sl.get("role", "")))]) >= 2
        )
        has_cover = 1 if any(s.get("kind") == "cover" for s in kept_slides) else 0
        curated.append((body_desc, has_cover, len(kept_slides), new_meta, len(orig_slides), removed_reasons))

    # Sort best real-slide quality first
    curated.sort(key=lambda x: (-x[0], -x[1], -x[2], x[3]["id"]))
    final_index = [x[3] for x in curated]

    with open(INDEX_PATH, "w", encoding="utf-8") as f:
        json.dump(final_index, f, ensure_ascii=False, indent=2)

    print(f"Curated EXACTLY {len(final_index)} templates | kept={total_kept} clean slides | purged={total_removed} defective slides")
    print(f"{'#':>2s} {'ID':8s} {'Orig':4s} {'Kept':4s} {'Body':4s} {'Cov':3s}  Name")
    for i, (bd, hc, ks, nm, os_, rm) in enumerate(curated, 1):
        print(f"{i:2d} {nm['id']:8s} {os_:4d} {ks:4d} {bd:4d} {hc:3d}  {nm['name']}")


if __name__ == "__main__":
    main()
