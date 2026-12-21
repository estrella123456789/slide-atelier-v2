"""Harvest genuine SlidesCarnival editable vector icons from templates/_raw/*.pptx
and write compact normalized SVGs into engine/icon-library.js (window.SlideIconLibrary).
"""
import hashlib
import json
import math
import os
import re
import zipfile
import xml.etree.ElementTree as ET

NS_P = "http://schemas.openxmlformats.org/presentationml/2006/main"
NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main"
NS = {"p": NS_P, "a": NS_A}

RAW_DIR = r"e:\slide-atelier\templates\_raw"
OUT_JS = r"e:\slide-atelier\engine\icon-library.js"
SOURCES = [
    ("sc00001.pptx", ["ppt/slides/slide36.xml", "ppt/slides/slide37.xml"]),
    ("sc00014.pptx", ["ppt/slides/slide36.xml", "ppt/slides/slide37.xml"]),
    ("sc00077.pptx", ["ppt/slides/slide36.xml"]),
]

MIN_EMU = 80_000
MAX_EMU = 950_000
MAX_ICONS = 100


def parse_xfrm(pr_el):
    if pr_el is None:
        return None
    xfrm = pr_el.find(f"{{{NS_A}}}xfrm")
    if xfrm is None:
        return None
    off = xfrm.find(f"{{{NS_A}}}off")
    ext = xfrm.find(f"{{{NS_A}}}ext")
    if off is None or ext is None:
        return None
    ox = float(off.attrib.get("x", 0))
    oy = float(off.attrib.get("y", 0))
    ew = float(ext.attrib.get("cx", 0))
    eh = float(ext.attrib.get("cy", 0))
    ch_off = xfrm.find(f"{{{NS_A}}}chOff")
    ch_ext = xfrm.find(f"{{{NS_A}}}chExt")
    res = {
        "x": ox, "y": oy, "w": ew, "h": eh,
        "flipH": xfrm.attrib.get("flipH") == "1",
        "flipV": xfrm.attrib.get("flipV") == "1",
        "rot": float(xfrm.attrib.get("rot", 0)) / 60000.0,
    }
    if ch_off is not None and ch_ext is not None:
        res["chX"] = float(ch_off.attrib.get("x", 0))
        res["chY"] = float(ch_off.attrib.get("y", 0))
        res["chW"] = float(ch_ext.attrib.get("cx", ew)) or ew
        res["chH"] = float(ch_ext.attrib.get("cy", eh)) or eh
    return res


def map_pt(x, y, transforms):
    """Map a point from deepest local space up through parent group transforms."""
    cx, cy = x, y
    for t in reversed(transforms):
        if "chW" in t and t["chW"] > 0 and t["chH"] > 0:
            sx = t["w"] / t["chW"]
            sy = t["h"] / t["chH"]
            cx = t["x"] + (cx - t["chX"]) * sx
            cy = t["y"] + (cy - t["chY"]) * sy
    return cx, cy


def collect_shapes(node, transforms, out):
    tag = node.tag.split("}")[-1]
    if tag == "grpSp":
        xf = parse_xfrm(node.find(f"{{{NS_P}}}grpSpPr"))
        next_t = transforms + ([xf] if xf else [])
        for child in node:
            ctag = child.tag.split("}")[-1]
            if ctag in ("grpSp", "sp"):
                collect_shapes(child, next_t, out)
    elif tag == "sp":
        spPr = node.find(f"{{{NS_P}}}spPr")
        xf = parse_xfrm(spPr)
        if not xf or xf["w"] <= 0 or xf["h"] <= 0:
            return
        # Skip text boxes
        txBody = node.find(f"{{{NS_P}}}txBody")
        if txBody is not None:
            txt = "".join(t.text or "" for t in txBody.iter(f"{{{NS_A}}}t")).strip()
            if txt:
                return
        has_fill = spPr.find(f"{{{NS_A}}}solidFill") is not None
        ln = spPr.find(f"{{{NS_A}}}ln")
        has_stroke = ln is not None and ln.find(f"{{{NS_A}}}solidFill") is not None
        if not has_fill and not has_stroke:
            # Default subtle stroke for pure line geometry
            has_stroke = True

        # Check custGeom
        cg = spPr.find(f"{{{NS_A}}}custGeom")
        if cg is not None:
            for p_el in cg.findall(f".//{{{NS_A}}}pathLst/{{{NS_A}}}path"):
                pw = float(p_el.attrib.get("w", 0)) or xf["w"]
                ph = float(p_el.attrib.get("h", 0)) or xf["h"]
                p_fill_mode = p_el.attrib.get("fill", "")
                use_fill = has_fill and p_fill_mode != "none"
                use_stroke = has_stroke or not use_fill

                segs = []
                for cmd in p_el:
                    ctag = cmd.tag.split("}")[-1]
                    if ctag == "moveTo":
                        pt = cmd.find(f"{{{NS_A}}}pt")
                        if pt is not None:
                            lx = float(pt.attrib.get("x", 0)) / pw * xf["w"] + xf["x"]
                            ly = float(pt.attrib.get("y", 0)) / ph * xf["h"] + xf["y"]
                            gx, gy = map_pt(lx, ly, transforms)
                            segs.append(("M", [(gx, gy)]))
                    elif ctag == "lnTo":
                        pt = cmd.find(f"{{{NS_A}}}pt")
                        if pt is not None:
                            lx = float(pt.attrib.get("x", 0)) / pw * xf["w"] + xf["x"]
                            ly = float(pt.attrib.get("y", 0)) / ph * xf["h"] + xf["y"]
                            gx, gy = map_pt(lx, ly, transforms)
                            segs.append(("L", [(gx, gy)]))
                    elif ctag == "cubicBezTo":
                        pts = cmd.findall(f"{{{NS_A}}}pt")
                        if len(pts) == 3:
                            mapped = []
                            for pt in pts:
                                lx = float(pt.attrib.get("x", 0)) / pw * xf["w"] + xf["x"]
                                ly = float(pt.attrib.get("y", 0)) / ph * xf["h"] + xf["y"]
                                mapped.append(map_pt(lx, ly, transforms))
                            segs.append(("C", mapped))
                    elif ctag == "quadBezTo":
                        pts = cmd.findall(f"{{{NS_A}}}pt")
                        if len(pts) == 2:
                            mapped = []
                            for pt in pts:
                                lx = float(pt.attrib.get("x", 0)) / pw * xf["w"] + xf["x"]
                                ly = float(pt.attrib.get("y", 0)) / ph * xf["h"] + xf["y"]
                                mapped.append(map_pt(lx, ly, transforms))
                            segs.append(("Q", mapped))
                    elif ctag == "close":
                        segs.append(("Z", []))
                if segs:
                    out.append({"segs": segs, "fill": use_fill, "stroke": use_stroke})
        else:
            pg = spPr.find(f"{{{NS_A}}}prstGeom")
            if pg is not None:
                prst = pg.attrib.get("prst", "")
                if prst in ("ellipse", "rect", "roundRect"):
                    x0, y0 = map_pt(xf["x"], xf["y"], transforms)
                    x1, y1 = map_pt(xf["x"] + xf["w"], xf["y"] + xf["h"], transforms)
                    out.append({
                        "prst": prst,
                        "box": (min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)),
                        "fill": has_fill,
                        "stroke": has_stroke,
                    })


def build_svg_inner(primitives):
    xs, ys = [], []
    for pr in primitives:
        if "segs" in pr:
            for _, pts in pr["segs"]:
                for px, py in pts:
                    xs.append(px)
                    ys.append(py)
        else:
            x0, y0, x1, y1 = pr["box"]
            xs.extend([x0, x1])
            ys.extend([y0, y1])
    if not xs or not ys:
        return None
    minx, maxx = min(xs), max(xs)
    miny, maxy = min(ys), max(ys)
    bw, bh = maxx - minx, maxy - miny
    if bw <= 0 or bh <= 0:
        return None
    aspect = max(bw / bh, bh / bw)
    if aspect > 2.6:
        return None  # skip wide dividers / arrows / banners

    pad = 8.0
    span = 100.0 - 2 * pad
    scale = span / max(bw, bh)
    offx = pad + (span - bw * scale) / 2.0
    offy = pad + (span - bh * scale) / 2.0

    def tx(v):
        return round((v - minx) * scale + offx, 1)

    def ty(v):
        return round((v - miny) * scale + offy, 1)

    parts = []
    for pr in primitives:
        if pr["fill"] and not pr["stroke"]:
            paint = 'fill="currentColor"'
        elif pr["fill"] and pr["stroke"]:
            paint = 'fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"'
        else:
            paint = 'fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"'

        if "segs" in pr:
            d_tokens = []
            last_x, last_y = None, None
            for cmd, pts in pr["segs"]:
                if cmd == "M":
                    px, py = tx(pts[0][0]), ty(pts[0][1])
                    d_tokens.append(f"M{px} {py}")
                    last_x, last_y = px, py
                elif cmd == "L":
                    px, py = tx(pts[0][0]), ty(pts[0][1])
                    if last_x is not None and math.hypot(px - last_x, py - last_y) < 0.7:
                        continue
                    d_tokens.append(f"L{px} {py}")
                    last_x, last_y = px, py
                elif cmd == "C":
                    coords = [f"{tx(p[0])} {ty(p[1])}" for p in pts]
                    d_tokens.append("C" + " ".join(coords))
                    last_x, last_y = tx(pts[2][0]), ty(pts[2][1])
                elif cmd == "Q":
                    coords = [f"{tx(p[0])} {ty(p[1])}" for p in pts]
                    d_tokens.append("Q" + " ".join(coords))
                    last_x, last_y = tx(pts[1][0]), ty(pts[1][1])
                elif cmd == "Z":
                    d_tokens.append("Z")
            if len(d_tokens) >= 2:
                parts.append(f'<path d="{"".join(d_tokens)}" {paint}/>')
        else:
            x0, y0, x1, y1 = pr["box"]
            rx0, ry0, rx1, ry1 = tx(x0), ty(y0), tx(x1), ty(y1)
            rw, rh = round(rx1 - rx0, 1), round(ry1 - ry0, 1)
            if rw <= 0.5 or rh <= 0.5:
                continue
            if pr["prst"] == "ellipse":
                parts.append(f'<ellipse cx="{round((rx0+rx1)/2,1)}" cy="{round((ry0+ry1)/2,1)}" rx="{round(rw/2,1)}" ry="{round(rh/2,1)}" {paint}/>')
            elif pr["prst"] == "roundRect":
                parts.append(f'<rect x="{rx0}" y="{ry0}" width="{rw}" height="{rh}" rx="{round(min(rw,rh)*0.18,1)}" {paint}/>')
            else:
                parts.append(f'<rect x="{rx0}" y="{ry0}" width="{rw}" height="{rh}" {paint}/>')

    if not parts:
        return None
    inner = "".join(parts)
    if len(inner) > 4800:
        return None  # skip overly complex illustrations
    return inner


def main():
    seen = set()
    icons = []
    for fname, slide_paths in SOURCES:
        fpath = os.path.join(RAW_DIR, fname)
        if not os.path.exists(fpath):
            continue
        tid = os.path.splitext(fname)[0]
        with zipfile.ZipFile(fpath) as z:
            names = set(z.namelist())
            for spath in slide_paths:
                if spath not in names:
                    continue
                root = ET.fromstring(z.read(spath))
                spTree = root.find(f".//{{{NS_P}}}cSld/{{{NS_P}}}spTree")
                if spTree is None:
                    continue
                for child in spTree:
                    tag = child.tag.split("}")[-1]
                    if tag not in ("grpSp", "sp"):
                        continue
                    pr = child.find(f"{{{NS_P}}}grpSpPr") if tag == "grpSp" else child.find(f"{{{NS_P}}}spPr")
                    xf = parse_xfrm(pr)
                    if not xf:
                        continue
                    if not (MIN_EMU <= max(xf["w"], xf["h"]) <= MAX_EMU):
                        continue
                    primitives = []
                    collect_shapes(child, [], primitives)
                    if not primitives:
                        continue
                    inner = build_svg_inner(primitives)
                    if not inner:
                        continue
                    # Reject degenerate tiny lines
                    if len(inner) < 40:
                        continue
                    sig = hashlib.sha1(inner.encode("utf-8")).hexdigest()[:12]
                    if sig in seen:
                        continue
                    seen.add(sig)
                    style = "solid" if 'fill="currentColor"' in inner and 'fill="none"' not in inner else "line"
                    idx_num = len(icons) + 1
                    icons.append({
                        "id": f"sc-icon-{idx_num:03d}",
                        "label": f"{'實心' if style == 'solid' else '線條'}圖示 {idx_num:02d}",
                        "src": tid,
                        "style": style,
                        "paths": inner,
                    })
                    if len(icons) >= MAX_ICONS:
                        break
                if len(icons) >= MAX_ICONS:
                    break
        if len(icons) >= MAX_ICONS:
            break

    os.makedirs(os.path.dirname(OUT_JS), exist_ok=True)
    payload = json.dumps(icons, ensure_ascii=False, separators=(",", ":"))
    js = f"""/* Auto-generated from genuine SlidesCarnival PPTX icon library slides.
 * Source: tools/template-harvest/extract-icons.py
 * Total icons: {len(icons)}
 */
(function (root) {{
  "use strict";
  const ICONS = {payload};

  function getSvg(idOrIdx, size = 28, color = "currentColor") {{
    if (!ICONS.length) return "";
    let item = null;
    if (typeof idOrIdx === "number") {{
      item = ICONS[Math.abs(Math.floor(idOrIdx)) % ICONS.length];
    }} else if (typeof idOrIdx === "string") {{
      item = ICONS.find((x) => x.id === idOrIdx) || ICONS[0];
    }} else {{
      item = ICONS[0];
    }}
    if (!item) return "";
    const sz = Math.max(12, Math.min(256, Number(size) || 28));
    return `<svg viewBox="0 0 100 100" width="${{sz}}" height="${{sz}}" aria-hidden="true" data-sc-icon="${{item.id}}" style="display:block;color:${{color}};flex-shrink:0;">${{item.paths}}</svg>`;
  }}

  function pickForPoint(text, idx = 0) {{
    if (!ICONS.length) return null;
    const s = String(text || "");
    let hash = (idx * 31) + 17;
    for (let i = 0; i < s.length; i++) {{
      hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
    }}
    return ICONS[Math.abs(hash) % ICONS.length];
  }}

  root.SlideIconLibrary = {{
    ICONS,
    getSvg,
    pickForPoint
  }};
}})(typeof window !== "undefined" ? window : globalThis);
"""
    with open(OUT_JS, "w", encoding="utf-8") as f:
        f.write(js)
    print(f"Wrote {len(icons)} deduplicated vector icons to {OUT_JS} ({len(js)} bytes)")
    line_c = sum(1 for x in icons if x["style"] == "line")
    solid_c = sum(1 for x in icons if x["style"] == "solid")
    print(f"  line={line_c}, solid={solid_c}")


if __name__ == "__main__":
    main()
