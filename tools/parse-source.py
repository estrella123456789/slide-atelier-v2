#!/usr/bin/env python3
"""
Slide Atelier — Local Source File Parser (.pptx / .docx / .pdf / .md / .txt)
Parses source files into Canonical Slide JSON and extracts embedded images to assets/<slug>/.

Usage:
  python tools/parse-source.py exports/solar-system.pptx --out examples/solar-parsed.json
  python tools/parse-source.py path/to/notes.md --out examples/notes.json --register
"""
import argparse
import json
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def clean(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def slugify(name: str) -> str:
    base = re.sub(r"\.[^.]+$", "", name)
    s = re.sub(r"[^a-zA-Z0-9]+", "-", base).strip("-").lower()
    return s[:36] or "parsed-deck"


def split_point(raw: str, idx: int) -> dict:
    line = re.sub(r"^[•·\-*▪▸◆]\s*", "", clean(raw))
    line = re.sub(r"^\d+[\.\)、]\s*", "", line)
    m = re.match(r"^([^：:—\-]{2,18})[：:—\-]\s*(.+)$", line)
    if m:
        title, desc = m.group(1).strip(), m.group(2).strip()
    elif len(line) <= 16:
        title, desc = line, line
    else:
        title, desc = line[:12].strip(), line
    stat_m = re.search(r"(\d+(?:\.\d+)?\s*(?:%|萬|億|倍|年|月|日|天|小時|分鐘|KB|MB|GB|W|nm))", line, re.I)
    return {
        "num": f"{idx + 1:02d}",
        "title": title,
        "stat": stat_m.group(1).replace(" ", "") if stat_m else "",
        "desc": desc,
    }


def pick_mode(page: dict, idx: int) -> str:
    if idx == 0:
        return "cover-split-photo" if page.get("image") else "cover-centered"
    if page.get("matrixTable"):
        return "matrix-table-split"
    if page.get("r2Bars") and len(page["r2Bars"]) >= 2:
        return "bars-insight-split"
    if page.get("image"):
        return "photo-story-split"
    n = len(page.get("points") or [])
    if n == 2:
        return "before-after-compare"
    if n == 3:
        return "three-col-defense"
    return "banner-3-rows"


def parse_pptx(src: Path, slug: str) -> dict:
    ns = {
        "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
        "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
        "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    }
    assets_dir = ROOT / "assets" / slug
    assets_dir.mkdir(parents=True, exist_ok=True)
    pages = []

    with zipfile.ZipFile(src, "r") as z:
        slides = sorted(
            [f for f in z.namelist() if re.match(r"^ppt/slides/slide\d+\.xml$", f, re.I)],
            key=lambda x: int(re.search(r"slide(\d+)\.xml", x, re.I).group(1)),
        )
        for idx, spath in enumerate(slides):
            root_el = ET.fromstring(z.read(spath))
            rel_path = f"ppt/slides/_rels/{Path(spath).name}.rels"
            rel_map = {}
            if rel_path in z.namelist():
                rel_el = ET.fromstring(z.read(rel_path))
                for rel in rel_el:
                    rid, tgt = rel.attrib.get("Id"), rel.attrib.get("Target", "")
                    if rid and tgt:
                        rel_map[rid] = tgt

            title, sub = "", ""
            candidates = []
            for sp in root_el.findall(".//p:sp", ns):
                ph = sp.find(".//p:ph", ns)
                ph_type = (ph.attrib.get("type", "") if ph is not None else "").lower()
                paras = []
                for p in sp.findall(".//a:p", ns):
                    t = clean("".join(el.text or "" for el in p.findall(".//a:t", ns)))
                    szs = [int(r.attrib.get("sz", "0")) for r in p.findall(".//a:rPr", ns) if r.attrib.get("sz", "").isdigit()]
                    if t:
                        paras.append((t, max(szs) if szs else 0))
                if not paras:
                    continue
                joined = " ".join(p[0] for p in paras)
                if re.match(r"^\d{1,3}(\s*/\s*\d{1,3})?$", joined) and len(paras) == 1:
                    continue
                if ph_type in ("title", "ctrtitle"):
                    title = f"{title} {joined}".strip()
                elif ph_type == "subtitle":
                    sub = f"{sub} {joined}".strip()
                else:
                    candidates.append((paras, joined, max(p[1] for p in paras)))

            if not title and candidates:
                best_i = max(range(len(candidates)), key=lambda i: candidates[i][2] + (500 if i == 0 else 0) - (400 if len(candidates[i][1]) > 65 else 0))
                title = candidates.pop(best_i)[1]

            body = []
            for paras, joined, _ in candidates:
                if not sub and len(paras) == 1 and len(joined) <= 70 and not body:
                    sub = joined
                else:
                    for t, _ in paras:
                        if t != title and t != sub:
                            body.append(t)

            matrix = None
            tbl = root_el.find(".//a:tbl", ns)
            if tbl is not None:
                rows = []
                for tr in tbl.findall(".//a:tr", ns):
                    row = [clean("".join(el.text or "" for el in tc.findall(".//a:t", ns))) for tc in tr.findall(".//a:tc", ns)]
                    if any(row):
                        rows.append(row)
                if len(rows) >= 2:
                    matrix = {"headers": rows[0], "rows": rows[1:]}

            img_rel = None
            blips = root_el.findall(".//a:blip", ns)
            for bi, blip in enumerate(blips):
                rid = blip.attrib.get(f"{{{ns['r']}}}embed")
                if not rid or rid not in rel_map:
                    continue
                tgt = rel_map[rid].replace("../", "ppt/")
                mpath = tgt if tgt.startswith("ppt/") else f"ppt/slides/{tgt}"
                if mpath in z.namelist():
                    raw_img = z.read(mpath)
                    if len(raw_img) < 1500 and bi < len(blips) - 1:
                        continue
                    ext = Path(mpath).suffix.lower() or ".png"
                    out_img = assets_dir / f"slide-{idx + 1:02d}{ext}"
                    out_img.write_bytes(raw_img)
                    img_rel = f"assets/{slug}/{out_img.name}"
                    break

            uniq = list(dict.fromkeys(body))
            summary = uniq.pop(0) if len(uniq) > 5 else (sub or (uniq[0] if uniq else ""))
            points = [split_point(ln, i) for i, ln in enumerate(uniq[:5])]
            page = {
                "kicker": "PRESENTATION" if idx == 0 else f"{idx:02d} · 投影片",
                "title": title or f"第 {idx + 1} 頁",
                "sub": sub,
                "summary": summary,
                "points": points,
                "image": img_rel,
            }
            if matrix:
                page["matrixTable"] = matrix
            page["mode"] = pick_mode(page, idx)
            pages.append(page)

    short = src.stem[:18]
    return {
        "id": slug,
        "label": f"{short}（{len(pages)}頁）",
        "shortLabel": short,
        "preferredStyle": "editorial-magazine",
        "title": pages[0]["title"] if pages else short,
        "pages": pages,
    }


def parse_markdown(text: str, stem: str, slug: str) -> dict:
    sections, cur = [], None
    for raw in text.replace("\r\n", "\n").splitlines():
        ln = raw.strip()
        if not ln:
            continue
        if re.match(r"^---+$", ln):
            if cur:
                sections.append(cur)
                cur = None
            continue
        hm = re.match(r"^(#{1,3})\s+(.+)$", ln)
        if hm:
            if cur and (cur["bullets"] or cur["paras"] or cur["table"]):
                sections.append(cur)
                cur = None
            if not cur:
                cur = {"title": hm.group(2).strip(), "sub": "", "bullets": [], "paras": [], "table": [], "image": None}
            elif not cur["sub"]:
                cur["sub"] = hm.group(2).strip()
            continue
        if not cur:
            cur = {"title": stem, "sub": "", "bullets": [], "paras": [], "table": [], "image": None}
        im = re.search(r"!\[[^\]]*\]\(([^)]+)\)", ln)
        if im and not cur["image"]:
            cur["image"] = im.group(1).strip()
            continue
        if re.match(r"^\|.+\|$", ln):
            if not re.match(r"^\|(?:\s*:?-{2,}:?\s*\|)+$", ln):
                cur["table"].append([clean(c) for c in ln.strip("|").split("|")])
            continue
        if re.match(r"^([-*+]|\d+\.)\s+", ln):
            cur["bullets"].append(re.sub(r"^([-*+]|\d+\.)\s+", "", ln).strip())
        elif not ln.startswith(">"):
            cur["paras"].append(ln)
    if cur:
        sections.append(cur)

    pages = []
    for idx, sec in enumerate(sections):
        items = sec["bullets"] if sec["bullets"] else sec["paras"][1:]
        if not items and sec["paras"]:
            items = sec["paras"]
        if not items and sec["sub"]:
            items = [sec["sub"]]
        if not items and idx > 0 and not sec["table"]:
            if not sec["title"]:
                continue
            items = [sec["title"]]
        points = [split_point(x, i) for i, x in enumerate(items[:5])]
        page = {
            "kicker": "DOCUMENT" if idx == 0 else f"{idx:02d} · 章節",
            "title": sec["title"] or f"第 {idx + 1} 頁",
            "sub": sec["sub"] or (sec["paras"][0] if sec["paras"] else ""),
            "summary": sec["paras"][0] if sec["paras"] else sec["sub"],
            "points": points,
            "image": sec["image"],
        }
        if len(sec["table"]) >= 2:
            page["matrixTable"] = {"headers": sec["table"][0], "rows": sec["table"][1:]}
        page["mode"] = pick_mode(page, idx)
        pages.append(page)

    short = stem[:18]
    return {
        "id": slug,
        "label": f"{short}（{len(pages)}頁）",
        "shortLabel": short,
        "preferredStyle": "academic-thesis",
        "title": pages[0]["title"] if pages else short,
        "pages": pages,
    }


def parse_docx(src: Path, slug: str) -> dict:
    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    lines = []
    with zipfile.ZipFile(src, "r") as z:
        doc_el = ET.fromstring(z.read("word/document.xml"))
        for p in doc_el.findall(".//w:p", ns):
            style_el = p.find(".//w:pStyle", ns)
            style = (style_el.attrib.get(f"{{{ns['w']}}}val", "") if style_el is not None else "").lower()
            text = clean("".join(el.text or "" for el in p.findall(".//w:t", ns)))
            if not text:
                continue
            if "heading" in style or "title" in style:
                lines.append(f"## {text}")
            else:
                lines.append(f"- {text}")
    return parse_markdown("\n".join(lines), src.stem, slug)


def parse_pdf(src: Path, slug: str) -> dict:
    try:
        import pypdf  # type: ignore
        reader = pypdf.PdfReader(str(src))
        chunks = []
        for i, page in enumerate(reader.pages):
            raw_lines = [clean(ln) for ln in (page.extract_text() or "").splitlines()]
            lines = [ln for ln in raw_lines if ln and not re.fullmatch(r"\d{1,3}", ln)]
            if not lines:
                continue
            title = lines[0]
            rest = lines[1:]
            if len(title) <= 18 and rest and len(rest[0]) <= 16 and not re.search(r"[：:。！？]$", title):
                title = f"{title}{rest[0]}"
                rest = rest[1:]
            chunks.append(f"## {title}\n" + "\n".join(rest))
        return parse_markdown("\n\n".join(chunks), src.stem, slug)
    except ImportError:
        raise RuntimeError("解析 PDF 需要安裝 pypdf（pip install pypdf）。")


def main():
    ap = argparse.ArgumentParser(description="Parse .pptx/.docx/.pdf/.md/.txt into Canonical Slide JSON")
    ap.add_argument("input", help="Source file path")
    ap.add_argument("--out", help="Output JSON path (default: examples/<slug>.json)")
    ap.add_argument("--register", action="store_true", help="Validate and register into engine/topics.js")
    args = ap.parse_args()

    src = Path(args.input).resolve()
    if not src.exists():
        print(f"ERROR: File not found: {src}", file=sys.stderr)
        sys.exit(1)

    slug = slugify(src.stem)
    ext = src.suffix.lower()
    if ext == ".pptx":
        deck = parse_pptx(src, slug)
    elif ext == ".docx":
        deck = parse_docx(src, slug)
    elif ext == ".pdf":
        deck = parse_pdf(src, slug)
    elif ext in (".md", ".markdown", ".txt"):
        deck = parse_markdown(src.read_text(encoding="utf-8", errors="replace"), src.stem, slug)
    else:
        print(f"ERROR: Unsupported extension {ext}", file=sys.stderr)
        sys.exit(1)

    out_path = Path(args.out) if args.out else (ROOT / "examples" / f"{slug}.json")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(deck, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"PARSED {src.name} -> {out_path} ({len(deck['pages'])} pages)")

    if args.register:
        subprocess.run(["node", str(ROOT / "tools" / "register-topic.cjs"), str(out_path)], cwd=str(ROOT), check=True)


if __name__ == "__main__":
    main()
