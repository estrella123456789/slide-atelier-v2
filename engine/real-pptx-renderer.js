/* ==========================================================================
   Slide Atelier — Real PPTX Scene-Graph Renderer (window.RealPptxRenderer)
   Renders genuine decomposed SlidesCarnival / Canva .pptx scene.json data:
     - Exact 1280×720 coordinates, shapes, gradients, SVGs & z-order
     - Cross-template theme recoloring (preserving exact geometry)
     - Exact-N point visibility (zero ghost dots or leftover boxes)
     - Zero leftover sampleText / boilerplate
     - Contrast safety guard against effective background behind each slot
     - Smart image aspect-ratio guard (object-fit: contain when ratio differs)
     - Two-way text slot auto-fit (12px floor, grow under-filled body slots)
   ========================================================================== */
(function (root) {
  "use strict";

  let svgGradSeq = 0;

  function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }

  function stripMd(s) {
    return String(s ?? "").replace(/\*\*/g, "").trim();
  }

  function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  /* ------------------------------------------------------------------------
     Color parsing, luminance, contrast & cross-template recoloring
     ------------------------------------------------------------------------ */
  function parseColor(raw) {
    if (!raw || typeof raw !== "string") return null;
    const s = raw.trim();
    if (!s || /^(?:none|transparent)$/i.test(s)) return null;

    const hex6 = s.match(/^#([0-9a-f]{6})$/i);
    if (hex6) {
      const h = hex6[1];
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
        a: 1
      };
    }

    const hex8 = s.match(/^#([0-9a-f]{8})$/i);
    if (hex8) {
      const h = hex8[1];
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
        a: parseInt(h.slice(6, 8), 16) / 255
      };
    }

    const hex3 = s.match(/^#([0-9a-f]{3})$/i);
    if (hex3) {
      const h = hex3[1];
      return {
        r: parseInt(h[0] + h[0], 16),
        g: parseInt(h[1] + h[1], 16),
        b: parseInt(h[2] + h[2], 16),
        a: 1
      };
    }

    const rgba = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
    if (rgba) {
      return {
        r: clamp(Math.round(Number(rgba[1])), 0, 255),
        g: clamp(Math.round(Number(rgba[2])), 0, 255),
        b: clamp(Math.round(Number(rgba[3])), 0, 255),
        a: rgba[4] !== undefined ? clamp(Number(rgba[4]), 0, 1) : 1
      };
    }

    return null;
  }

  function rgbToHex(c) {
    const h = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0").toUpperCase();
    return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
  }

  function formatColorWithAlpha(targetColor, alpha) {
    if (alpha >= 0.995) return targetColor;
    const p = parseColor(targetColor);
    if (!p) return targetColor;
    return `rgba(${p.r}, ${p.g}, ${p.b}, ${Number(alpha.toFixed(3))})`;
  }

  function luminanceRgb(c) {
    if (!c) return 0.95;
    const lin = (v) => {
      const n = clamp(v, 0, 255) / 255;
      return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  }

  function contrastRatioRgb(c1, c2) {
    const l1 = luminanceRgb(c1);
    const l2 = luminanceRgb(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function colorDist(a, b) {
    const dr = a.r - b.r;
    const dg = a.g - b.g;
    const db = a.b - b.b;
    return Math.sqrt(dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114);
  }

  function compositeOver(fg, bg, extraOpacity) {
    const a = clamp((fg.a ?? 1) * (extraOpacity ?? 1), 0, 1);
    if (a <= 0.001) return bg;
    if (a >= 0.999) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
    return {
      r: fg.r * a + bg.r * (1 - a),
      g: fg.g * a + bg.g * (1 - a),
      b: fg.b * a + bg.b * (1 - a),
      a: 1
    };
  }

  function buildRecolorMapper(recolorPalette) {
    if (!recolorPalette || !recolorPalette.srcTheme || !recolorPalette.dstTheme) {
      return {
        color: (c) => c,
        css: (css) => css
      };
    }

    const src = recolorPalette.srcTheme;
    const dst = recolorPalette.dstTheme;

    const pairs = [];
    const roleKeys = ["primary", "accent", "bg", "surface", "text"];
    for (const k of roleKeys) {
      const sc = parseColor(src[k]);
      const dc = dst[k];
      if (sc && dc && parseColor(dc)) {
        pairs.push({ srcRgb: sc, dstStr: dc, role: k });
      }
    }

    const srcPal = Array.isArray(src.palette) ? src.palette : [];
    const dstPal = Array.isArray(dst.palette) ? dst.palette : [];
    const dstAccentPool = [dst.primary, dst.accent, ...dstPal.filter((c) => {
      const pc = parseColor(c);
      if (!pc) return false;
      const sat = (Math.max(pc.r, pc.g, pc.b) - Math.min(pc.r, pc.g, pc.b)) / 255;
      return sat >= 0.14;
    })].filter((x) => x && parseColor(x));
    for (let i = 0; i < srcPal.length; i++) {
      const sc = parseColor(srcPal[i]);
      if (!sc) continue;
      if (pairs.some((p) => colorDist(p.srcRgb, sc) < 12)) continue;
      const lum = luminanceRgb(sc);
      let mapped = dst.primary || "#1E3A5F";
      if (lum > 0.88) {
        mapped = dst.surface || "#FFFFFF";
      } else if (lum > 0.72) {
        mapped = dst.bg || "#F8FAFC";
      } else if (lum < 0.14) {
        mapped = dst.text || "#111827";
      } else if (dstAccentPool.length > 0) {
        mapped = dstAccentPool[i % dstAccentPool.length];
      }
      pairs.push({ srcRgb: sc, dstStr: mapped, role: "palette" });
    }

    function mapColor(raw) {
      if (!raw || typeof raw !== "string") return raw;
      const p = parseColor(raw);
      if (!p) return raw;

      const lum = luminanceRgb(p);
      const sat = (Math.max(p.r, p.g, p.b) - Math.min(p.r, p.g, p.b)) / 255;

      // Neutrals map strictly to target template's neutral roles
      if (sat < 0.10 && lum > 0.85) {
        return formatColorWithAlpha(dst.surface || dst.bg || "#FFFFFF", p.a);
      }
      if (sat < 0.12 && lum > 0.62) {
        return formatColorWithAlpha(dst.bg || dst.surface || "#F8FAFC", p.a);
      }
      if (sat < 0.12 && lum < 0.16) {
        return formatColorWithAlpha(dst.text || "#111827", p.a);
      }
      if (sat < 0.12) {
        return formatColorWithAlpha(dst.border || dst.muted || dst.text || "#64748B", p.a);
      }

      let best = null;
      let bestDist = Infinity;
      for (const pair of pairs) {
        const d = colorDist(p, pair.srcRgb);
        if (d < bestDist) {
          bestDist = d;
          best = pair;
        }
      }
      if (best && bestDist <= 64) {
        return formatColorWithAlpha(best.dstStr, p.a);
      }

      // 100% deterministic shift for any remaining saturated source color into dstAccentPool
      if (dstAccentPool.length > 0) {
        const hashIdx = Math.abs(Math.round((p.r * 3 + p.g * 5 + p.b * 7) / 48)) % dstAccentPool.length;
        return formatColorWithAlpha(dstAccentPool[hashIdx], p.a);
      }
      const target = lum > 0.5 ? (dst.accent || dst.primary || "#2563EB") : (dst.primary || dst.accent || "#1E3A5F");
      return formatColorWithAlpha(target, p.a);
    }

    function mapCss(css) {
      if (!css || typeof css !== "string") return css;
      return css.replace(/(#[0-9a-f]{3,8}\b|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+(?:\s*,\s*[\d.]+)?\s*\))/gi, (m) => mapColor(m));
    }

    return { color: mapColor, css: mapCss };
  }

  function extractFirstColorFromCss(css) {
    if (!css || typeof css !== "string") return null;
    const m = css.match(/(#[0-9a-f]{3,8}\b|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+(?:\s*,\s*[\d.]+)?\s*\))/i);
    return m ? parseColor(m[1]) : null;
  }

  function extractAverageColorFromCss(css) {
    if (!css || typeof css !== "string") return null;
    const matches = css.match(/(#[0-9a-f]{3,8}\b|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+(?:\s*,\s*[\d.]+)?\s*\))/gi);
    if (!matches || !matches.length) return null;
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (const m of matches) {
      const c = parseColor(m);
      if (!c) continue;
      r += c.r; g += c.g; b += c.b; a += c.a; n++;
    }
    if (!n) return null;
    return { r: r / n, g: g / n, b: b / n, a: a / n };
  }

  /* ------------------------------------------------------------------------
     CSS linear-gradient -> SVG <linearGradient> parser
     ------------------------------------------------------------------------ */
  function splitTopLevelCommas(str) {
    const out = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      else if (ch === "," && depth === 0) {
        out.push(str.slice(start, i).trim());
        start = i + 1;
      }
    }
    out.push(str.slice(start).trim());
    return out.filter(Boolean);
  }

  function angleToCoords(deg) {
    const rad = ((deg - 90) * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    return {
      x1: `${Math.round((0.5 - dx * 0.5) * 100)}%`,
      y1: `${Math.round((0.5 - dy * 0.5) * 100)}%`,
      x2: `${Math.round((0.5 + dx * 0.5) * 100)}%`,
      y2: `${Math.round((0.5 + dy * 0.5) * 100)}%`
    };
  }

  function parseCssGradientToSvgDefs(css, gradId) {
    if (!css || typeof css !== "string") return null;
    const m = css.match(/linear-gradient\((.*)\)\s*$/i);
    if (!m) return null;
    const parts = splitTopLevelCommas(m[1]);
    if (parts.length < 2) return null;

    let deg = 180;
    let stopStart = 0;
    const first = parts[0].toLowerCase();
    const degMatch = first.match(/^(-?[\d.]+)deg$/);
    if (degMatch) {
      deg = Number(degMatch[1]);
      stopStart = 1;
    } else if (first.startsWith("to ")) {
      stopStart = 1;
      if (first.includes("right") && first.includes("bottom")) deg = 135;
      else if (first.includes("left") && first.includes("bottom")) deg = 225;
      else if (first.includes("right") && first.includes("top")) deg = 45;
      else if (first.includes("left") && first.includes("top")) deg = 315;
      else if (first.includes("right")) deg = 90;
      else if (first.includes("left")) deg = 270;
      else if (first.includes("top")) deg = 0;
      else deg = 180;
    }

    const rawStops = parts.slice(stopStart);
    if (!rawStops.length) return null;

    const stops = rawStops.map((s, idx) => {
      const cMatch = s.match(/(#[0-9a-f]{3,8}\b|rgba?\([^)]+\))/i);
      const pctMatch = s.match(/([\d.]+)%/);
      const color = cMatch ? parseColor(cMatch[1]) : null;
      const hex = color ? rgbToHex(color) : "#1E3A5F";
      const op = color ? color.a : 1;
      const offset = pctMatch
        ? `${clamp(Number(pctMatch[1]), 0, 100)}%`
        : `${Math.round((idx / Math.max(1, rawStops.length - 1)) * 100)}%`;
      return `<stop offset="${offset}" stop-color="${hex}"${op < 0.995 ? ` stop-opacity="${op.toFixed(3)}"` : ""} />`;
    });

    const coords = angleToCoords(deg);
    return `<defs><linearGradient id="${gradId}" x1="${coords.x1}" y1="${coords.y1}" x2="${coords.x2}" y2="${coords.y2}">${stops.join("")}</linearGradient></defs>`;
  }

  /* ------------------------------------------------------------------------
     URL / Asset resolution
     ------------------------------------------------------------------------ */
  function resolveTemplateSrc(src, basePrefix) {
    if (!src) return "";
    const s = String(src).trim();
    if (/^(?:data:|https?:\/\/|\/)/i.test(s)) return s;
    const prefix = typeof basePrefix === "string" ? basePrefix : "";
    if (!prefix) return s;
    if (s.startsWith(prefix)) return s;
    const cleaned = s.replace(/^\.\//, "");
    return prefix.endsWith("/") ? `${prefix}${cleaned}` : `${prefix}/${cleaned}`;
  }

  function resolveContentPhotoSrc(src, assetBase) {
    if (!src) return "";
    const s = String(src).trim();
    if (/^(?:data:|https?:\/\/|\/|\.\.\/)/i.test(s)) return s;
    const base = typeof assetBase === "string" && assetBase ? assetBase : "./assets/";
    const normBase = base.endsWith("/") ? base : `${base}/`;
    if (s.startsWith("assets/")) {
      return `${normBase}${s.slice("assets/".length)}`;
    }
    if (s.startsWith("./assets/")) {
      return `${normBase}${s.slice("./assets/".length)}`;
    }
    return s;
  }

  /* ------------------------------------------------------------------------
     Exact-N visibility & Semantic slot mapping
     ------------------------------------------------------------------------ */
  function isVisibleByPoint(item, ptCount) {
    if (!item || typeof item !== "object") return false;
    const pi = item.pointIndex;
    if (pi === null || pi === undefined || pi === "") return true;
    const n = Number(pi);
    if (!Number.isFinite(n)) return true;
    return n >= 0 && n < ptCount;
  }

  function mapSlotText(slot, page) {
    const role = String(slot?.role || "").trim();
    const pts = Array.isArray(page?.points) ? page.points : [];

    if (role === "kicker") return { text: stripMd(page?.kicker || page?.chapter || ""), tplSlot: "kicker", kind: "kicker" };
    if (role === "title") return { text: stripMd(page?.title || ""), tplSlot: "title", kind: "title" };
    if (role === "sub") return { text: stripMd(page?.sub || ""), tplSlot: "sub", kind: "sub" };
    if (role === "summary") return { text: stripMd(page?.summary || ""), tplSlot: "summary", kind: "summary" };

    // Match indexed roles like pt-title-0, pt-desc-2, pt-stat-1, pt-num-0
    const mIdx = role.match(/^pt-(title|desc|stat|num)-(\d+)$/);
    if (mIdx) {
      const subKind = mIdx[1];
      const idx = Number(mIdx[2]);
      if (idx < 0 || idx >= pts.length) return { text: "", tplSlot: role, kind: subKind };
      const pt = pts[idx] || {};
      let text = "";
      if (subKind === "title") text = stripMd(pt.title || "");
      else if (subKind === "desc") text = stripMd(pt.desc || pt.action || "");
      else if (subKind === "stat") text = stripMd(pt.stat || "");
      else if (subKind === "num") text = stripMd(pt.num || String(idx + 1).padStart(2, "0"));
      return { text, tplSlot: `pt-${subKind}-${idx}`, kind: subKind === "title" ? "pt-title" : subKind };
    }

    // Match unindexed pt-* roles paired with slot.pointIndex
    const mBare = role.match(/^pt-(title|desc|stat|num)$/);
    if (mBare && slot?.pointIndex !== null && slot?.pointIndex !== undefined) {
      const subKind = mBare[1];
      const idx = Number(slot.pointIndex);
      if (!Number.isFinite(idx) || idx < 0 || idx >= pts.length) return { text: "", tplSlot: role, kind: subKind };
      const pt = pts[idx] || {};
      let text = "";
      if (subKind === "title") text = stripMd(pt.title || "");
      else if (subKind === "desc") text = stripMd(pt.desc || pt.action || "");
      else if (subKind === "stat") text = stripMd(pt.stat || "");
      else if (subKind === "num") text = stripMd(pt.num || String(idx + 1).padStart(2, "0"));
      return { text, tplSlot: `pt-${subKind}-${idx}`, kind: subKind === "title" ? "pt-title" : subKind };
    }

    // Never render original sampleText for unknown/unmapped roles
    return { text: "", tplSlot: "", kind: "other" };
  }

  function normalizeAlign(raw) {
    const a = String(raw || "left").toLowerCase();
    if (a === "ctr" || a === "center" || a === "c") return "center";
    if (a === "r" || a === "right") return "right";
    if (a === "just" || a === "justify") return "justify";
    return "left";
  }

  function normalizeVAnchor(raw) {
    const v = String(raw || "top").toLowerCase();
    if (v === "ctr" || v === "mid" || v === "middle" || v === "center") return "center";
    if (v === "b" || v === "bot" || v === "bottom") return "flex-end";
    return "flex-start";
  }

  function buildFontFamily(rawFont, fallback) {
    const cjkSans = "'Noto Sans TC', 'Microsoft JhengHei', sans-serif";
    const cjkSerif = "'Noto Serif TC', 'Cormorant Garamond', Georgia, serif";
    const cleaned = String(rawFont || "").replace(/['"]/g, "").trim();
    const isSerif = /serif|pearl|perandory|sloop|playfair|cormorant|cinzel|merriweather|lora|baskerville|garamond|georgia|bodoni|didot|times|dm serif|crimson/i.test(cleaned);
    if (cleaned) return isSerif ? `'${cleaned}', ${cjkSerif}` : `'${cleaned}', ${cjkSans}`;
    if (fallback) return fallback.includes("Noto") ? fallback : `${fallback}, ${cjkSans}`;
    return cjkSans;
  }

  /* ------------------------------------------------------------------------
     Contrast Safety Guard
     ------------------------------------------------------------------------ */
  function estimateBackgroundBehindSlot(slot, bgBaseRgb, renderedShapes) {
    let acc = bgBaseRgb || { r: 255, g: 255, b: 255, a: 1 };
    const cx = num(slot.x, 0) + num(slot.w, 0) * 0.5;
    const cy = num(slot.y, 0) + num(slot.h, 0) * 0.5;
    const slotZ = num(slot.z, 10);

    for (const s of renderedShapes) {
      if (s.z > slotZ) continue;
      if (!s.bgColorRgb) continue;
      if (s.geom === "line" || (s.geom === "svgPath" && (s.w < 320 || s.h < 180))) continue;
      if (cx >= s.x && cx <= s.x + s.w && cy >= s.y && cy <= s.y + s.h) {
        acc = compositeOver(s.bgColorRgb, acc, s.opacity);
      }
    }
    return acc;
  }

  function ensureReadableTextColor(candidateColor, bgRgb, fallbackText) {
    let cRgb = parseColor(candidateColor) || parseColor(fallbackText) || { r: 15, g: 23, b: 42, a: 1 };
    const bgLum = luminanceRgb(bgRgb);
    if (bgLum < 0.35 && contrastRatioRgb(cRgb, bgRgb) < 4.5) {
      return "#FFFFFF";
    }
    if (contrastRatioRgb(cRgb, bgRgb) >= 4.5) {
      return candidateColor && parseColor(candidateColor) ? candidateColor : rgbToHex(cRgb);
    }
    const dark = { r: 15, g: 23, b: 42, a: 1 }; // #0F172A
    const light = { r: 255, g: 255, b: 255, a: 1 }; // #FFFFFF
    return contrastRatioRgb(dark, bgRgb) >= contrastRatioRgb(light, bgRgb) ? "#0F172A" : "#FFFFFF";
  }

  /* ------------------------------------------------------------------------
     Shape renderer
     ------------------------------------------------------------------------ */
  function renderShape(s, mapper, orderIdx, ctx = null) {
    const x = num(s.x, 0);
    const y = num(s.y, 0);
    const w = Math.max(0, num(s.w, 0));
    const h = Math.max(0, num(s.h, 0));
    const rot = num(s.rot, 0);
    const opacity = s.opacity != null ? clamp(num(s.opacity, 1), 0, 1) : 1;
    const z = clamp(num(s.z, 1), 1, 80);
    const geom = String(s.geom || "rect");

    if (opacity <= 0.001) return null;
    if (geom !== "line" && (w <= 0.5 || h <= 0.5)) return null;
    if (geom === "line" && w <= 0.5 && h <= 0.5) return null;

    const rawFill = s.fill && !/^(?:none|transparent)$/i.test(String(s.fill).trim()) ? String(s.fill).trim() : "";
    let fill = rawFill ? mapper.color(rawFill) : "";
    const fillGrad = s.fillGradient ? mapper.css(String(s.fillGradient).trim()) : "";
    const rawStroke = s.stroke && !/^(?:none|transparent)$/i.test(String(s.stroke).trim()) ? String(s.stroke).trim() : "";
    let stroke = rawStroke ? mapper.color(rawStroke) : "";
    const strokeWidth = Math.max(0, num(s.strokeWidth, stroke ? 1 : 0));

    // Cross-template icon contrast guard (handles BOTH stroke-only icons AND filled svgPath icons like sc00240's bells!)
    if (ctx && ctx.recolorActive) {
      const effBg = estimateBackgroundBehindSlot({ x, y, w, h, z }, ctx.bgBaseRgb, ctx.shapesForContrast);
      const isSmallIcon = w <= 140 && h <= 140;
      const pickReadable = (bg) => {
        const pri = ctx.dstTheme && ctx.dstTheme.primary ? parseColor(ctx.dstTheme.primary) : null;
        if (pri && contrastRatioRgb(pri, bg) >= 3.0) return ctx.dstTheme.primary;
        const dk = { r: 30, g: 41, b: 59, a: 1 };
        const lt = { r: 248, g: 250, b: 252, a: 1 };
        return contrastRatioRgb(dk, bg) >= contrastRatioRgb(lt, bg) ? "#1E293B" : "#F8FAFC";
      };
      if (stroke && !fill && !fillGrad) {
        const sRgb = parseColor(stroke);
        if (sRgb && contrastRatioRgb(sRgb, effBg) < 2.8) stroke = pickReadable(effBg);
      } else if (isSmallIcon && fill && !fillGrad && (geom === "svgPath" || geom === "triangle" || geom === "diamond" || geom === "hexagon")) {
        const fRgb = parseColor(fill);
        if (fRgb && contrastRatioRgb(fRgb, effBg) < 2.8) fill = pickReadable(effBg);
      }
    }

    // Hollow compound SVG frames (e.g. cv006::4/8, cv051::* double-border photo frames with >=2 closed subpaths)
    // have transparent interiors — NEVER treat their outline fill (#000000) as a solid filled background!
    const isHollowFramePath = Boolean(
      s.svgPath && (String(s.svgPath).match(/M/gi) || []).length >= 2
    );
    const bgColorRgb = isHollowFramePath
      ? null
      : (fillGrad
        ? (extractAverageColorFromCss(fillGrad) || (fill ? parseColor(fill) : null))
        : (fill ? parseColor(fill) : null));

    const layerLabel = geom === "line" ? "線條"
      : (isHollowFramePath ? "雙層外框"
      : (geom === "ellipse" ? "圓形 / 橢圓"
      : (geom === "rect" || geom === "roundRect" ? "色塊 / 框框" : "幾何圖形")));
    const commonStyle =
      `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;` +
      (rot ? `transform:rotate(${rot}deg);transform-origin:center center;` : "") +
      (opacity < 0.999 ? `opacity:${opacity};` : "") +
      `z-index:${z};pointer-events:auto;cursor:move;box-sizing:border-box;`;

    let html = "";

    if (geom === "line") {
      const lineColor = stroke || fill || "#CBD5E1";
      const lw = Math.max(1, strokeWidth || Math.min(w || 1, h || 1));
      if (w >= h && h <= Math.max(4, lw + 1)) {
        html = `<div data-real-shape="line" data-layer-label="${layerLabel}" style="${commonStyle}height:${Math.max(1, lw)}px;background:${escapeHtml(lineColor)};"></div>`;
      } else if (h > w && w <= Math.max(4, lw + 1)) {
        html = `<div data-real-shape="line" data-layer-label="${layerLabel}" style="${commonStyle}width:${Math.max(1, lw)}px;background:${escapeHtml(lineColor)};"></div>`;
      } else {
        const vw = Math.max(1, w);
        const vh = Math.max(1, h);
        html = `<div data-real-shape="line" data-layer-label="${layerLabel}" style="${commonStyle}"><svg width="100%" height="100%" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none" style="display:block;overflow:visible;"><line x1="0" y1="0" x2="${vw}" y2="${vh}" stroke="${escapeHtml(lineColor)}" stroke-width="${lw}" vector-effect="non-scaling-stroke" /></svg></div>`;
      }
    } else if (!s.svgPath && (geom === "rect" || geom === "roundRect")) {
      const rx = geom === "roundRect"
        ? (s.rx != null ? Math.max(0, num(s.rx, 0)) : Math.min(12, Math.min(w, h) * 0.12))
        : (s.rx != null ? Math.max(0, num(s.rx, 0)) : 0);
      const bgCss = fillGrad || fill || "transparent";
      const borderCss = stroke && strokeWidth > 0 ? `border:${strokeWidth}px solid ${escapeHtml(stroke)};` : "";
      html = `<div data-real-shape="${escapeHtml(geom)}" data-layer-label="${layerLabel}" style="${commonStyle}background:${escapeHtml(bgCss)};${rx > 0 ? `border-radius:${rx}px;` : ""}${borderCss}"></div>`;
    } else if (!s.svgPath && geom === "ellipse") {
      const bgCss = fillGrad || fill || "transparent";
      const borderCss = stroke && strokeWidth > 0 ? `border:${strokeWidth}px solid ${escapeHtml(stroke)};` : "";
      html = `<div data-real-shape="ellipse" data-layer-label="${layerLabel}" style="${commonStyle}background:${escapeHtml(bgCss)};border-radius:50%;${borderCss}"></div>`;
    } else {
      // Inline SVG for triangle / rightArrow / chevron / diamond / hexagon / svgPath
      let vbW = num(s.vbW, 0);
      let vbH = num(s.vbH, 0);
      let innerShape = "";

      const gradId = `rpptx-g-${++svgGradSeq}`;
      let defs = "";
      let fillAttr = "none";
      if (fillGrad) {
        defs = parseCssGradientToSvgDefs(fillGrad, gradId) || "";
        if (defs) {
          fillAttr = `url(#${gradId})`;
        } else {
          const fc = extractFirstColorFromCss(fillGrad);
          fillAttr = fc ? rgbToHex(fc) : (fill || "none");
        }
      } else if (fill) {
        fillAttr = fill;
      }

      const strokeAttrs = stroke && strokeWidth > 0
        ? `stroke="${escapeHtml(stroke)}" stroke-width="${strokeWidth}" vector-effect="non-scaling-stroke"`
        : "";

      if (s.svgPath) {
        vbW = vbW > 0 ? vbW : Math.max(1, w);
        vbH = vbH > 0 ? vbH : Math.max(1, h);
        innerShape = `<path d="${escapeHtml(s.svgPath)}" fill="${escapeHtml(fillAttr)}" ${strokeAttrs} />`;
      } else {
        vbW = 100;
        vbH = 100;
        let pts = "";
        if (geom === "triangle") pts = "50,0 100,100 0,100";
        else if (geom === "rightArrow") pts = "0,25 65,25 65,0 100,50 65,100 65,75 0,75";
        else if (geom === "chevron") pts = "0,0 75,0 100,50 75,100 0,100 25,50";
        else if (geom === "diamond") pts = "50,0 100,50 50,100 0,50";
        else if (geom === "hexagon") pts = "25,0 75,0 100,50 75,100 25,100 0,50";
        else pts = "0,0 100,0 100,100 0,100";
        innerShape = `<polygon points="${pts}" fill="${escapeHtml(fillAttr)}" ${strokeAttrs} />`;
      }

      html = `<div data-real-shape="${escapeHtml(geom)}" data-layer-label="${layerLabel}"${isHollowFramePath ? ' data-real-hollow="true"' : ""} style="${commonStyle}"><svg width="100%" height="100%" viewBox="0 0 ${vbW} ${vbH}" preserveAspectRatio="none" style="display:block;overflow:visible;">${defs}${innerShape}</svg></div>`;
    }

    return {
      html,
      z,
      orderIdx,
      x, y, w, h, opacity, geom,
      bgColorRgb
    };
  }

  /* ------------------------------------------------------------------------
     Main renderSlide
     ------------------------------------------------------------------------ */
  function renderSlide(sceneSlide, tplTheme, page, opts = {}) {
    if (!sceneSlide) return "";
    const theme = tplTheme || {};
    const basePrefix = typeof opts.basePrefix === "string" ? opts.basePrefix : "";
    const assetBase = typeof opts.assetBase === "string" ? opts.assetBase : "./assets/";
    const mapper = buildRecolorMapper(opts.recolorPalette || null);
    const recolorActive = Boolean(opts.recolorPalette && opts.recolorPalette.srcTheme && opts.recolorPalette.dstTheme);
    const dstTheme = (recolorActive && opts.recolorPalette.dstTheme) || theme;
    const ptCount = Array.isArray(page?.points) ? page.points.length : 0;

    // Background resolution (when recolorActive, strictly enforce active template's background — never inherit source bg image!)
    const bg = sceneSlide.background || {};
    let rootBgCss = (recolorActive ? dstTheme.bg : theme.bg) || "#FFFFFF";
    let bgLayerHtml = "";
    let bgBaseRgb = parseColor(rootBgCss) || { r: 255, g: 255, b: 255, a: 1 };
    let usedPageImageAsBg = false;
    let usedBgBackdrop = false;

    if (recolorActive) {
      if (bg.type === "gradient" && bg.css) {
        const mCss = mapper.css(bg.css);
        rootBgCss = mCss;
        bgBaseRgb = extractAverageColorFromCss(mCss) || bgBaseRgb;
      } else {
        rootBgCss = dstTheme.bg || theme.bg || "#FFFFFF";
        bgBaseRgb = parseColor(rootBgCss) || bgBaseRgb;
      }
    } else if (bg.type === "image" && bg.src) {
      const isCanvaTplBg = /^cv\d+/i.test(String(opts.tplId || ""));
      // Detect reusable template background texture/gradient shared across >= 2 slides (e.g. cv006 beige paper, cv012 purple gradient, cv026 retro bg)
      let isRepeatedTplBg = false;
      if (isCanvaTplBg && Array.isArray(opts.tplSlides)) {
        let bgMatchCount = 0;
        for (const ts of opts.tplSlides) {
          if (ts?.background?.type === "image" && ts.background.src === bg.src) bgMatchCount++;
        }
        isRepeatedTplBg = bgMatchCount >= 2;
      }
      if (isCanvaTplBg) {
        const isCv001 = /^cv001$/i.test(String(opts.tplId || ""));
        const isCvEditorialCover =
          (isCv001 && (sceneSlide.kind === "cover" || sceneSlide.slideIndex === 5)) ||
          sceneSlide.kind === "cover";
        if (isRepeatedTplBg) {
          const bgSrc = resolveTemplateSrc(bg.src, basePrefix);
          bgLayerHtml = `<img data-real-bg="true" data-layer-label="背景底圖" src="${escapeHtml(bgSrc)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0;pointer-events:auto;cursor:move;display:block;" />`;
          if (bg.color) {
            rootBgCss = bg.color;
            bgBaseRgb = parseColor(bg.color) || bgBaseRgb;
          }
          usedBgBackdrop = true;
        } else if (isCvEditorialCover) {
          const themeBgStr = String(theme.bg || "").trim();
          const hasNonWhiteThemeBg = Boolean(themeBgStr && !/^#fff(?:fff)?$/i.test(themeBgStr));
          const staleDefaultWhiteBg = /^#fff(?:fff)?$/i.test(String(bg.color || "").trim());
          const realBgHint = (staleDefaultWhiteBg && hasNonWhiteThemeBg) ? themeBgStr : (bg.color || themeBgStr || "#FFFFFF");
          const realBgRgb = parseColor(realBgHint);
          const isLightEditorialTpl = !isCv001 && !theme.dark && Boolean(realBgRgb && luminanceRgb(realBgRgb) >= 0.52);

          const coverBgSrc = (page && page.image) ? resolveContentPhotoSrc(page.image, assetBase) : "";
          if (coverBgSrc) {
            if (isLightEditorialTpl) {
              // Clean, airy, same-color frosted wash matching the template's REAL light background (e.g. cv004 #EBDED4)
              // — NEVER slap a dirty muddy dark brown/sepia filter over light beige/pastel templates!
              const { r, g, b } = realBgRgb;
              bgLayerHtml =
                `<img data-real-bg="true" data-layer-label="封面背景圖" src="${escapeHtml(coverBgSrc)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:saturate(0.70) brightness(1.06) contrast(0.94);z-index:0;pointer-events:auto;cursor:move;display:block;" />` +
                `<div data-real-bg-scrim="true" style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 45%, rgba(${r},${g},${b},0.76) 0%, rgba(${r},${g},${b},0.88) 100%);z-index:0;pointer-events:none;"></div>`;
              rootBgCss = realBgHint;
              bgBaseRgb = { r, g, b, a: 1 };
            } else {
              // Dark templates (e.g. cv001 B&W editorial, dark plum/navy): crisp dark vignette wash matching template tone
              const tplColorHint = (!staleDefaultWhiteBg && bg.color) || (hasNonWhiteThemeBg ? themeBgStr : (theme.primary || theme.accent || "#181818"));
              const hintRgb = parseColor(tplColorHint) || { r: 24, g: 24, b: 24, a: 1 };
              const washR = isCv001 ? 12 : clamp(Math.round(hintRgb.r * 0.65), 14, 96);
              const washG = isCv001 ? 12 : clamp(Math.round(hintRgb.g * 0.65), 14, 88);
              const washB = isCv001 ? 12 : clamp(Math.round(hintRgb.b * 0.65), 14, 84);
              const imgFilter = isCv001
                ? "grayscale(100%) contrast(1.16) brightness(0.68)"
                : "contrast(1.06) brightness(0.76)";
              bgLayerHtml =
                `<img data-real-bg="true" data-layer-label="封面背景圖" src="${escapeHtml(coverBgSrc)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:${imgFilter};z-index:0;pointer-events:auto;cursor:move;display:block;" />` +
                `<div data-real-bg-scrim="true" style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 45%, rgba(${washR},${washG},${washB},0.34) 0%, rgba(${washR},${washG},${washB},0.68) 100%);z-index:0;pointer-events:none;"></div>`;
              rootBgCss = `rgb(${washR}, ${washG}, ${washB})`;
              bgBaseRgb = { r: washR, g: washG, b: washB, a: 1 };
            }
            usedPageImageAsBg = true;
            usedBgBackdrop = true;
          } else {
            // No cover photo: use the template's exact theme background color directly (NO stark white fallback, NO dirty fake gradient!)
            if (hasNonWhiteThemeBg) {
              rootBgCss = realBgHint;
              bgBaseRgb = realBgRgb || bgBaseRgb;
            } else if (isCv001) {
              rootBgCss = "radial-gradient(ellipse at 50% 40%, #343434 0%, #181818 55%, #090909 100%)";
              bgBaseRgb = { r: 20, g: 20, b: 20, a: 1 };
              usedBgBackdrop = true;
            } else {
              rootBgCss = realBgHint;
              bgBaseRgb = realBgRgb || bgBaseRgb;
            }
          }
        } else {
          // Never leak Canva's unrelated fashion stock photo background!
          // Prefer the template's REAL theme.bg (e.g. cv004 #EBDED4, cv002 #F6F1EA, cv031 #E9E1DB, cv046 #1A061A) over stale PowerPoint default #FFFFFF!
          const themeBgStr = String(theme.bg || "").trim();
          const staleDefaultWhiteBg = /^#fff(?:fff)?$/i.test(String(bg.color || "").trim());
          rootBgCss = (staleDefaultWhiteBg && themeBgStr && !/^#fff(?:fff)?$/i.test(themeBgStr))
            ? themeBgStr
            : (bg.color || themeBgStr || "#FFFFFF");
          bgBaseRgb = parseColor(rootBgCss) || bgBaseRgb;
        }
      } else {
        const bgSrc = resolveTemplateSrc(bg.src, basePrefix);
        bgLayerHtml = `<img data-real-bg="true" data-layer-label="背景底圖" src="${escapeHtml(bgSrc)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0;pointer-events:auto;cursor:move;display:block;" />`;
        if (bg.color) {
          const mc = mapper.color(bg.color);
          rootBgCss = mc;
          bgBaseRgb = parseColor(mc) || bgBaseRgb;
        }
      }
    } else if (bg.type === "gradient" && bg.css) {
      const mCss = mapper.css(bg.css);
      rootBgCss = mCss;
      bgBaseRgb = extractAverageColorFromCss(mCss) || bgBaseRgb;
    } else if (bg.type === "solid" && bg.color) {
      const mc = mapper.color(bg.color);
      rootBgCss = mc;
      bgBaseRgb = parseColor(mc) || bgBaseRgb;
    }

    // Collect renderable layers so z-order across shapes, images & slots is exact
    const layers = [];
    const shapesForContrast = [];

    // Build bounding boxes of hidden pointIndex >= ptCount elements AND visible pointIndex < ptCount elements
    const hiddenBoxes = [];
    const visBoxes = [];
    const collectPtBox = (item) => {
      if (!item || typeof item !== "object") return;
      const pi = item.pointIndex;
      if (pi === null || pi === undefined || pi === "") return;
      const n = Number(pi);
      if (!Number.isFinite(n)) return;
      const box = { x: num(item.x, 0), y: num(item.y, 0), w: Math.max(0, num(item.w, 0)), h: Math.max(0, num(item.h, 0)) };
      if (n >= ptCount) hiddenBoxes.push(box);
      else visBoxes.push(box);
    };
    (Array.isArray(sceneSlide.shapes) ? sceneSlide.shapes : []).forEach(collectPtBox);
    (Array.isArray(sceneSlide.slots) ? sceneSlide.slots : []).forEach(collectPtBox);
    const isInsideBoxList = (boxes, x, y, w, h) => {
      if (w > 160 || h > 160 || !boxes.length) return false;
      const cx = x + w * 0.5;
      const cy = y + h * 0.5;
      return boxes.some((b) => cx >= b.x - 12 && cx <= b.x + b.w + 12 && cy >= b.y - 80 && cy <= b.y + b.h + 12);
    };
    const isInsideHiddenBox = (x, y, w, h) => isInsideBoxList(hiddenBoxes, x, y, w, h);
    const isInsideVisBox = (x, y, w, h) => isInsideBoxList(visBoxes, x, y, w, h);

    // Exact-N Horizontal Re-Centering when fewer points than template slots leave empty space on one side
    // SAFETY GUARD: only shift when the visible & hidden items form a pure horizontal row with NO unlinked
    // sibling shapes/slots in the same vertical band (prevents tearing asymmetrical/vertical stacks like cv009::s6).
    let shiftX = 0;
    if (ptCount > 0 && hiddenBoxes.length > 0 && visBoxes.length > 0) {
      const visMinX = Math.min(...visBoxes.map((b) => b.x));
      const visMaxX = Math.max(...visBoxes.map((b) => b.x + b.w));
      const visMinY = Math.min(...visBoxes.map((b) => b.y));
      const visMaxY = Math.max(...visBoxes.map((b) => b.y + b.h));
      const hidMinY = Math.min(...hiddenBoxes.map((b) => b.y));
      const spanW = visMaxX - visMinX;
      const allShapes = Array.isArray(sceneSlide.shapes) ? sceneSlide.shapes : [];
      const allSlots = Array.isArray(sceneSlide.slots) ? sceneSlide.slots : [];
      const hasUnlinkedInBand = [...allShapes, ...allSlots].some((it) => {
        if (!it || typeof it !== "object") return false;
        const pi = it.pointIndex;
        if (pi !== null && pi !== undefined && pi !== "") return false;
        const role = String(it.role || "");
        if (role === "title" || role === "sub" || role === "subtitle") return false;
        const iw = Math.max(0, num(it.w, 0)), ih = Math.max(0, num(it.h, 0));
        // Ignore full-bleed backdrops
        if (iw >= 1000 && ih >= 550) return false;
        const iy = num(it.y, 0);
        return iy < visMaxY - 4 && iy + ih > visMinY + 4;
      });
      if (!hasUnlinkedInBand && Math.abs(visMinY - hidMinY) < 120 && spanW < 1050) {
        const candidate = Math.round(((1280 - spanW) / 2) - visMinX);
        if (Math.abs(candidate) >= 30 && visMinX + candidate >= 24 && visMaxX + candidate <= 1256) {
          shiftX = candidate;
        }
      }
    }
    const getShiftFor = (item, x, y, w, h) => {
      if (!shiftX) return 0;
      const pi = item?.pointIndex;
      if (pi !== null && pi !== undefined && pi !== "") {
        const n = Number(pi);
        if (Number.isFinite(n) && n >= 0 && n < ptCount) return shiftX;
      } else if (isInsideVisBox(x, y, w, h)) {
        return shiftX;
      }
      return 0;
    };

    // 1. Shapes (sorted by z first so outline icon contrast sees underlying filled cards!)
    const rawShapes = (Array.isArray(sceneSlide.shapes) ? sceneSlide.shapes : [])
      .map((s, idx) => ({ s, idx }))
      .sort((a, b) => (num(a.s?.z, 1) - num(b.s?.z, 1)) || (a.idx - b.idx));
    for (let i = 0; i < rawShapes.length; i++) {
      const { s, idx } = rawShapes[i];
      if (!isVisibleByPoint(s, ptCount)) continue;
      const sx = num(s.x, 0), sy = num(s.y, 0), sw = Math.max(0, num(s.w, 0)), sh = Math.max(0, num(s.h, 0));
      if (usedBgBackdrop && sx <= 100 && sy <= 100 && sw >= 900 && sh >= 450) {
        const sGeom = String(s.geom || "rect");
        const sOp = s.opacity != null ? clamp(num(s.opacity, 1), 0, 1) : 1;
        const rawFillHex = String(s.fill || "").trim();
        const isCv001Slide5 = /^cv001$/i.test(String(opts.tplId || "")) && sceneSlide.slideIndex === 5;
        const isFrostedD4Card = sGeom === "svgPath" && sOp < 0.95 && /^#d4d4d4$/i.test(rawFillHex);
        const fRgb = !s.fillGradient && s.fill ? parseColor(rawFillHex) : null;
        if (
          !isCv001Slide5 &&
          !isFrostedD4Card &&
          /^(?:rect|roundRect|svgPath)$/i.test(sGeom) &&
          sOp >= 0.85 &&
          fRgb &&
          (fRgb.a ?? 1) >= 0.85 &&
          (Math.max(fRgb.r, fRgb.g, fRgb.b) - Math.min(fRgb.r, fRgb.g, fRgb.b) <= 22) &&
          Math.min(fRgb.r, fRgb.g, fRgb.b) >= 120
        ) {
          continue;
        }
      }
      if ((s.pointIndex === null || s.pointIndex === undefined || s.pointIndex === "") && isInsideHiddenBox(sx, sy, sw, sh)) continue;
      const dx = getShiftFor(s, sx, sy, sw, sh);
      const sAdj = dx ? { ...s, x: sx + dx } : s;
      const rendered = renderShape(sAdj, mapper, idx, {
        bgBaseRgb,
        shapesForContrast,
        recolorActive,
        dstTheme: (opts.recolorPalette && opts.recolorPalette.dstTheme) || theme
      });
      if (!rendered) continue;
      shapesForContrast.push(rendered);
      layers.push({ z: rendered.z, tie: 1000 + idx, html: rendered.html, shapeBounds: { x: num(sAdj.x, 0), y: num(sAdj.y, 0), w: Math.max(0, num(sAdj.w, 0)), h: Math.max(0, num(sAdj.h, 0)) } });
    }

    // 2. Images — STRICT PER-SLIDE SOURCE ISOLATION:
    //    ONLY use images belonging to THIS slide (page.image / page.images[]). NEVER pull unrelated photos from other slides!
    //    When a template has multiple photo slots and this slide has fewer photos, secondary slots become clean
    //    same-page supplemental icon+note cards using THIS slide's own points[] / summary!
    const contentPhotoBoxes = [];
    const fallbackCardBoxes = [];
    const decoArtBoxes = [];
    const allDecoBoxes = [];
    const fallbackUsedPtIdx = new Set();
    let fallbackSummaryUsed = false;
    const rawImages = Array.isArray(sceneSlide.images) ? sceneSlide.images : [];
    const isCanvaTpl = /^cv\d+/i.test(String(opts.tplId || ""));
    const pageImages = [];
    if (!usedPageImageAsBg && page && page.image) pageImages.push(page.image);
    if (page && Array.isArray(page.images)) {
      for (const pi of page.images) {
        const src = typeof pi === "string" ? pi : pi?.src;
        if (src && !(usedPageImageAsBg && src === page?.image) && !pageImages.includes(src)) pageImages.push(src);
      }
    }
    // Detect reusable transparent PNG template artwork (glows, torn paper, frames, scribbles)
    // that appears on >= 2 distinct slides of THIS template, OR standalone transparent PNGs that bleed
    // off-canvas / sit at low z-index on dark slides (e.g. cv019 3D metallic rings) — NEVER drop them as stock photos!
    const isDarkSlideBg = luminanceRgb(bgBaseRgb) < 0.42;
    const repeatedPngArtSrcs = new Set();
    if (isCanvaTpl && Array.isArray(opts.tplSlides)) {
      const pngSlideCounts = Object.create(null);
      for (const ts of opts.tplSlides) {
        const seenOnSlide = new Set();
        for (const tim of (Array.isArray(ts?.images) ? ts.images : [])) {
          const sPath = String(tim?.src || "");
          if (!sPath || !/\.png$/i.test(sPath) || seenOnSlide.has(sPath)) continue;
          seenOnSlide.add(sPath);
          pngSlideCounts[sPath] = (pngSlideCounts[sPath] || 0) + 1;
        }
      }
      for (const [sPath, cnt] of Object.entries(pngSlideCounts)) {
        if (cnt >= 2) repeatedPngArtSrcs.add(sPath);
      }
    }
    const isStandalonePngArt = (im) => {
      if (!isCanvaTpl || recolorActive || !im || !im.src) return false;
      if (!/\.png$/i.test(String(im.src))) return false;
      const x = num(im.x, 0), y = num(im.y, 0);
      const w = Math.max(0, num(im.w, 0)), h = Math.max(0, num(im.h, 0));
      const z = num(im.z, 10);
      const bleeds = (x < -8 || y < -8 || x + w > 1288 || y + h > 728);
      return bleeds || (isDarkSlideBg && z <= 4);
    };
    const isTemplatePngArt = (im) => isCanvaTpl && !!im?.src && (repeatedPngArtSrcs.has(String(im.src)) || isStandalonePngArt(im));

    const isReplaceableFrame = (im) => {
      if (!im) return false;
      if (isTemplatePngArt(im)) return false;
      if (isCanvaTpl) {
        const imW = Math.max(0, num(im.w, 0));
        const imH = Math.max(0, num(im.h, 0));
        const imRot = Math.abs(num(im.rot, 0));
        const isPng = String(im.src || "").toLowerCase().endsWith(".png");
        if (imRot >= 10 || (isPng && (imH <= 120 || imW / Math.max(1, imH) > 3.2 || imH / Math.max(1, imW) > 3.2))) {
          return false;
        }
      }
      if (im.role === "contentPhoto") return true;
      if (isCanvaTpl && Math.max(0, num(im.w, 0)) >= 180 && Math.max(0, num(im.h, 0)) >= 140) return true;
      return false;
    };
    // Rank replaceable frames by area descending so the largest/hero frame ALWAYS gets page.image first!
    const replaceableRanked = [];
    for (let i = 0; i < rawImages.length; i++) {
      const im = rawImages[i];
      if (!isReplaceableFrame(im) || !isVisibleByPoint(im, ptCount)) continue;
      const area = Math.max(0, num(im.w, 0)) * Math.max(0, num(im.h, 0));
      replaceableRanked.push({ i, area });
    }
    replaceableRanked.sort((a, b) => b.area - a.area);
    const frameRankByIdx = new Map(replaceableRanked.map((r, rank) => [r.i, rank]));
    const bestContentPhotoIdx = replaceableRanked.length ? replaceableRanked[0].i : -1;

    // Identify which point indices already have explicit text slots on this slide (avoid duplicating text in fallback cards)
    const explicitPtIndices = new Set();
    for (const sl of (Array.isArray(sceneSlide.slots) ? sceneSlide.slots : [])) {
      const m = String(sl?.role || "").match(/^pt-(?:title|desc|stat)-(\d+)$/);
      if (m) explicitPtIndices.add(Number(m[1]));
      else if (/^pt-(?:title|desc|stat)$/.test(String(sl?.role || "")) && sl.pointIndex != null && sl.pointIndex !== "") {
        explicitPtIndices.add(Number(sl.pointIndex));
      }
    }
    const slidePts = Array.isArray(page?.points) ? page.points : [];
    const pickSupplementalForFrame = () => {
      for (let pi = 0; pi < slidePts.length; pi++) {
        if (explicitPtIndices.has(pi) || fallbackUsedPtIdx.has(pi)) continue;
        const pt = slidePts[pi];
        if (pt && (stripMd(pt.title || "") || stripMd(pt.desc || pt.action || ""))) {
          fallbackUsedPtIdx.add(pi);
          return { kind: "point", idx: pi, pt };
        }
      }
      if (!fallbackSummaryUsed && stripMd(page?.summary || "") && !(Array.isArray(sceneSlide.slots) && sceneSlide.slots.some((sl) => sl?.role === "summary"))) {
        fallbackSummaryUsed = true;
        return { kind: "summary", idx: 0, text: stripMd(page.summary) };
      }
      return null;
    };
    const renderFallbackCardHtml = (cx, cy, cw, ch, br, z, sup) => {
      if (!sup || cw < 140 || ch < 90) return "";
      const effCardBg = estimateBackgroundBehindSlot({ x: cx, y: cy, w: cw, h: ch }, bgBaseRgb, shapesForContrast);
      const isDarkCardBg = contrastRatioRgb({ r: 255, g: 255, b: 255, a: 1 }, effCardBg) > contrastRatioRgb({ r: 15, g: 23, b: 42, a: 1 }, effCardBg);
      const inkHex = isDarkCardBg ? "#F8F3DD" : "#0F172A";
      const mutHex = isDarkCardBg ? "rgba(248,243,221,0.82)" : "rgba(15,23,42,0.74)";
      const hintHex = isDarkCardBg ? "rgba(248,243,221,0.72)" : "rgba(15,23,42,0.66)";
      const cardBg = isDarkCardBg ? "rgba(248,243,221,0.06)" : "rgba(15,23,42,0.04)";
      const cardBorder = isDarkCardBg ? "rgba(248,243,221,0.20)" : "rgba(15,23,42,0.14)";
      const btnBg = isDarkCardBg ? "rgba(248,243,221,0.12)" : "rgba(15,23,42,0.06)";
      const btnBorder = isDarkCardBg ? "rgba(248,243,221,0.32)" : "rgba(15,23,42,0.24)";
      const headFont = buildFontFamily("", theme.fontHead || "'Noto Serif TC', Georgia, serif");
      const bodyFont = buildFontFamily("", theme.fontBody || "'Noto Sans TC', sans-serif");
      const hint = sup.kind === "point" ? `${sup.pt.title || ""} ${sup.pt.desc || ""}` : (sup.text || page?.title || "");
      const ultraCompact = ch < 140;
      const compact = !ultraCompact && (ch < 170 || cw < 240);
      const iconSz = ultraCompact ? 16 : Math.min(28, Math.max(20, Math.round(ch * 0.14)));
      let iconHtml = `<span style="font-family:${escapeHtml(headFont)};font-size:${ultraCompact ? 13 : 18}px;font-weight:700;color:${escapeHtml(inkHex)};flex:0 0 auto;">${String((sup.idx || 0) + 1).padStart(2, "0")}</span>`;
      if (root.SlideIconLibrary && typeof root.SlideIconLibrary.pickForPoint === "function" && typeof root.SlideIconLibrary.getSvg === "function") {
        const ic = root.SlideIconLibrary.pickForPoint(hint, sup.idx || 0);
        if (ic && ic.id) iconHtml = root.SlideIconLibrary.getSvg(ic.id, iconSz, inkHex);
      }
      const pTitle = sup.kind === "point" ? stripMd(sup.pt.title || "") : (sup.kind === "hero-hint" ? "" : stripMd(page?.kicker || "本頁重點"));
      const pStat = sup.kind === "point" ? stripMd(sup.pt.stat || "") : "";
      const pDesc = sup.kind === "point" ? stripMd(sup.pt.desc || sup.pt.action || "") : (sup.kind === "hero-hint" ? "" : sup.text);
      const rawSuggest = (sup.kind === "point" ? stripMd(sup.pt.title || "") : "")
        || stripMd(page?.title || "")
        || stripMd(page?.kicker || "")
        || "本頁主題";
      const cleanSuggest = rawSuggest.split(/[：:｜|—–]/)[0].trim() || rawSuggest;
      const shortSuggest = cleanSuggest.length > 14 ? `${cleanSuggest.slice(0, 14)}…` : cleanSuggest;
      const suggestText = `建議圖片：${shortSuggest}`;
      const pad = ultraCompact ? "8px 12px" : (compact ? "11px 14px" : "16px 20px");
      const outerGap = ultraCompact ? 4 : (compact ? 5 : 7);
      const innerGap = ultraCompact ? 2 : (compact ? 3 : 6);
      const tFs = ultraCompact ? 13 : (compact ? 14.5 : 17);
      const dFs = ultraCompact ? 12 : (compact ? 12 : 13);
      const showDesc = !!pDesc && ch >= 210;
      const descLines = ch >= 260 ? 3 : 2;
      const sFs = 12;
      const btnFs = 12;
      const btnPad = ultraCompact ? "3px 9px" : (compact ? "3px 10px" : "4px 12px");
      const footerGap = ultraCompact ? 3 : (compact ? 4 : 5);
      const suggestStyle = `font-family:${escapeHtml(bodyFont)};font-size:${sFs}px;line-height:1.25;color:${hintHex};width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:0 0 auto;`;
      const titleStyle = `font-family:${escapeHtml(headFont)};font-size:${tFs}px;line-height:1.3;color:${escapeHtml(inkHex)};flex:0 0 auto;word-break:break-word;overflow:hidden;display:-webkit-box;-webkit-line-clamp:${ultraCompact ? 1 : 2};-webkit-box-orient:vertical;`;
      return (
        `<div data-real-fallback-card="true" style="position:absolute;left:${cx}px;top:${cy}px;width:${cw}px;height:${ch}px;` +
        `${br ? `border-radius:${escapeHtml(br)};` : ""}` +
        `background:${cardBg};border:1px solid ${cardBorder};padding:${pad};box-sizing:border-box;z-index:${z};` +
        `display:flex;flex-direction:column;justify-content:space-between;gap:${outerGap}px;overflow:hidden;">` +
        `<div style="flex:1 1 auto;min-height:0;overflow:hidden;display:flex;flex-direction:column;justify-content:center;gap:${innerGap}px;">` +
        `<div style="display:flex;align-items:center;gap:${ultraCompact ? 6 : 8}px;min-width:0;flex:0 0 auto;">${iconHtml}` +
        `<span style="font-family:${escapeHtml(bodyFont)};font-size:12px;font-weight:700;letter-spacing:0.08em;color:${mutHex};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(pStat || `NOTE ${String((sup.idx || 0) + 1).padStart(2, "0")}`)}</span></div>` +
        (pTitle ? `<div style="${titleStyle}">${escapeHtml(pTitle)}</div>` : "") +
        (showDesc ? `<div style="font-family:${escapeHtml(bodyFont)};font-size:${dFs}px;line-height:1.4;color:${mutHex};flex:0 1 auto;overflow:hidden;display:-webkit-box;-webkit-line-clamp:${descLines};-webkit-box-orient:vertical;">${escapeHtml(pDesc)}</div>` : "") +
        `</div>` +
        `<div style="flex:0 0 auto;min-width:0;width:100%;display:flex;flex-direction:column;align-items:flex-start;gap:${footerGap}px;margin-top:auto;">` +
        `<div style="${suggestStyle}" title="${escapeHtml(suggestText)}">${escapeHtml(suggestText)}</div>` +
        `<button type="button" data-real-upload-slot="true" style="appearance:none;background:${btnBg};border:1px solid ${btnBorder};border-radius:999px;color:${escapeHtml(inkHex)};font-family:${escapeHtml(bodyFont)};font-size:${btnFs}px;font-weight:600;line-height:1.2;padding:${btnPad};letter-spacing:0.02em;white-space:nowrap;flex:0 0 auto;max-width:100%;overflow:hidden;text-overflow:ellipsis;pointer-events:auto;cursor:pointer;">＋ 放入圖片</button>` +
        `</div>` +
        `</div>`
      );
    };

    const bannerPhotoIndices = new Set();
    for (let i = 0; i < rawImages.length; i++) {
      const im = rawImages[i];
      if (!isVisibleByPoint(im, ptCount)) continue;
      const rawX = num(im.x, 0);
      const y = num(im.y, 0);
      const w = Math.max(0, num(im.w, 0));
      const h = Math.max(0, num(im.h, 0));
      if (w <= 1 || h <= 1) continue;
      if (!isReplaceableFrame(im) && im.role === "decoImg" && (im.pointIndex === null || im.pointIndex === undefined || im.pointIndex === "") && isInsideHiddenBox(rawX, y, w, h)) continue;
      const x = rawX + getShiftFor(im, rawX, y, w, h);
      const rot = num(im.rot, 0);
      const z = clamp(num(im.z, 2), 1, 85);
      const br = im.borderRadius != null
        ? (typeof im.borderRadius === "number" ? `${im.borderRadius}px` : String(im.borderRadius))
        : "";

      if (isReplaceableFrame(im)) {
        const cx = clamp(x, 0, 1272);
        const cy = clamp(y, 0, 712);
        const cw = Math.max(0, Math.min(w - Math.max(0, -x), 1280 - cx));
        const ch = Math.max(0, Math.min(h - Math.max(0, -y), 720 - cy));
        if (cw <= 4 || ch <= 4) continue;

        let chosenRaw = "";
        if (isCanvaTpl) {
          const rank = frameRankByIdx.has(i) ? frameRankByIdx.get(i) : 99;
          if (rank < pageImages.length) {
            chosenRaw = pageImages[rank];
          } else if (usedPageImageAsBg) {
            continue;
          } else {
            // No same-page photo for this secondary slot -> render same-page icon+note supplemental card!
            if (Math.abs(rot) >= 10 || cw < 160 || ch < 100) continue;
            const sup = pickSupplementalForFrame() || (rank === 0 ? { kind: "hero-hint", idx: 0, text: "" } : null);
            const cardHtml = renderFallbackCardHtml(cx, cy, cw, ch, br, z, sup);
            if (cardHtml) {
              fallbackCardBoxes.push({ x: cx, y: cy, w: cw, h: ch });
              layers.push({ z, tie: 2000 + i, html: cardHtml });
            }
            continue;
          }
        } else {
          if (!page || !page.image || usedPageImageAsBg || i !== bestContentPhotoIdx) continue;
          chosenRaw = page.image;
        }
        const photoSrc = resolveContentPhotoSrc(chosenRaw, assetBase);
        if (!photoSrc) continue;
        const isBanner = cw >= 900 && ch >= 560 && cy <= 60;
        if (isBanner) bannerPhotoIndices.add(layers.length);
        contentPhotoBoxes.push({ x: cx, y: cy, w: cw, h: ch, isBanner });
        const scrimHtml = isBanner
          ? `<div data-real-scrim="true" style="position:absolute;inset:0;background:rgba(15,23,42,0.52);pointer-events:none;"></div>`
          : "";
        const html = `<div data-real-photo-frame="true"${isBanner ? ' data-real-banner="true"' : ""} style="position:absolute;left:${cx}px;top:${cy}px;width:${cw}px;height:${ch}px;${rot ? `transform:rotate(${rot}deg);transform-origin:center center;` : ""}${br ? `border-radius:${escapeHtml(br)};` : ""}${!isBanner ? "border:1px solid rgba(15,23,42,0.08);" : ""}overflow:hidden;z-index:${z};display:flex;align-items:center;justify-content:center;box-sizing:border-box;"><img data-real-photo="true" src="${escapeHtml(photoSrc)}" alt="${escapeHtml(stripMd(page.title || ""))}" style="width:100%;height:100%;object-fit:cover;display:block;" />${scrimHtml}</div>`;
        layers.push({ z, tie: 2000 + i, html });
      } else if (im.role === "decoImg" || isTemplatePngArt(im)) {
        // Never leak foreign cartoon stickers/clipart from another template's layout, or unreplaced large stock portraits from Canva!
        if (recolorActive && !isTemplatePngArt(im)) continue;
        if (!im.src) continue;
        const tplArt = isTemplatePngArt(im);
        if (isCanvaTpl && !tplArt) {
          const isRotatedGraphic = Math.abs(rot) >= 10;
          const isSmallFlourish = h <= 120;
          const isPngAsset = String(im.src || "").toLowerCase().endsWith(".png");
          if (!isRotatedGraphic && !isSmallFlourish && !isPngAsset && Math.max(w, h) >= 130) continue;
        }
        const src = resolveTemplateSrc(im.src, basePrefix);
        const fitMode = tplArt ? ((w * h > 1280 * 720 * 0.5) ? "contain" : "contain") : ((w * h > 1280 * 720 * 0.35) ? "cover" : "contain");
        const artZ = tplArt ? Math.min(z, 3) : z;
        // Track ALL non-full-bleed rendered decoImg boxes so 3z NEVER shoves title/sub/injected points into decorative waves/lines/stars!
        if (w >= 20 && h >= 20 && !(w >= 900 && h >= 500)) {
          const dx0 = clamp(x, 0, 1280);
          const dy0 = clamp(y, 0, 720);
          const dx1 = clamp(x + w, 0, 1280);
          const dy1 = clamp(y + h, 0, 720);
          if (dx1 - dx0 >= 20 && dy1 - dy0 >= 20) {
            allDecoBoxes.push({ x: dx0, y: dy0, w: dx1 - dx0, h: dy1 - dy0 });
          }
        }
        // Track large non-full-bleed standalone/bg-art blocks (e.g. cv006::1 black square) as layout obstacles for 3z injection
        if (tplArt && w >= 180 && h >= 140 && !(w >= 960 && h >= 540)) {
          const ax0 = clamp(x, 0, 1280);
          const ay0 = clamp(y, 0, 720);
          const ax1 = clamp(x + w, 0, 1280);
          const ay1 = clamp(y + h, 0, 720);
          if (ax1 - ax0 >= 140 && ay1 - ay0 >= 120) {
            decoArtBoxes.push({ x: ax0, y: ay0, w: ax1 - ax0, h: ay1 - ay0 });
          }
        }
        const html = `<img data-real-deco="true" data-layer-label="${tplArt ? "裝飾圖案" : "裝飾元素"}"${tplArt ? ' data-real-bg-art="true"' : ""} src="${escapeHtml(src)}" alt="" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;${rot ? `transform:rotate(${rot}deg);transform-origin:center center;` : ""}${br ? `border-radius:${escapeHtml(br)};` : ""}z-index:${artZ};object-fit:${fitMode};pointer-events:auto;cursor:move;display:block;" />`;
        layers.push({ z: artZ, tie: 2000 + i, html });
      }
    }

    // 3. Text slots (resolve slot-vs-photo & slot-vs-slot overlaps BEFORE emitting HTML, and ALWAYS render on top!)
    const rawSlots = Array.isArray(sceneSlide.slots) ? sceneSlide.slots : [];
    // Deduplicate repeated (role, pointIndex) slots on the same slide (e.g. cv010::9 stacked progress bars all tagged pt-desc-0)
    const seenRolePtKeys = new Set();
    const explicitDescPtIndices = new Set();
    let maxSeenPtIdx = -1;
    for (const s of rawSlots) {
      const m = String(s?.role || "").match(/^pt-(?:title|desc|stat)-(\d+)$/);
      if (m && String(s.role).startsWith("pt-desc-")) explicitDescPtIndices.add(Number(m[1]));
      else if (String(s?.role || "") === "pt-desc" && s.pointIndex !== null && s.pointIndex !== undefined && s.pointIndex !== "") {
        const dn = Number(s.pointIndex);
        if (Number.isFinite(dn)) explicitDescPtIndices.add(dn);
      }
      if (s && s.pointIndex !== null && s.pointIndex !== undefined && s.pointIndex !== "") {
        const n = Number(s.pointIndex);
        if (Number.isFinite(n) && n > maxSeenPtIdx) maxSeenPtIdx = n;
      }
    }
    const preparedSlots = [];
    for (let i = 0; i < rawSlots.length; i++) {
      let slot = rawSlots[i];
      const baseRole = String(slot?.role || "");
      const mPtRole = baseRole.match(/^(pt-(?:title|desc|stat))-(\d+)$/);
      if (mPtRole) {
        const key = `${mPtRole[1]}:${slot.pointIndex ?? mPtRole[2]}`;
        if (seenRolePtKeys.has(key)) {
          const nextIdx = maxSeenPtIdx + 1;
          if (nextIdx < ptCount) {
            maxSeenPtIdx = nextIdx;
            slot = { ...slot, role: `${mPtRole[1]}-${nextIdx}`, pointIndex: nextIdx };
            seenRolePtKeys.add(`${mPtRole[1]}:${nextIdx}`);
          } else {
            continue;
          }
        } else {
          seenRolePtKeys.add(key);
        }
      }
      if (!isVisibleByPoint(slot, ptCount)) continue;
      // Skip tiny top navbar chrome slots on cover slides so point text never crams into header bars
      if (sceneSlide.kind === "cover" && num(slot.y, 0) < 90 && num(slot.h, 0) < 52 && slot.role !== "title" && slot.role !== "kicker") continue;
      let mapped = mapSlotText(slot, page);
      // Zero-Content-Loss guard for pt-title-i slots WITHOUT a matching pt-desc-i slot (e.g. cv017::1):
      // NEVER drop pt.desc silently when the template slide only has a point-title box!
      if (mapped.kind === "pt-title" && num(slot.h, 0) >= 64) {
        const mPtT = String(mapped.tplSlot || "").match(/^pt-title-(\d+)$/);
        const ptIdx = mPtT ? Number(mPtT[1]) : -1;
        if (ptIdx >= 0 && !explicitDescPtIndices.has(ptIdx)) {
          const ptObj = (Array.isArray(page?.points) ? page.points[ptIdx] : null) || {};
          const fullDesc = stripMd(ptObj.desc || ptObj.action || "");
          const shortTitle = stripMd(ptObj.title || "");
          if (fullDesc && fullDesc !== shortTitle) {
            const combined = (shortTitle && !fullDesc.startsWith(shortTitle))
              ? `${shortTitle}：${fullDesc}`
              : fullDesc;
            mapped = {
              ...mapped,
              text: combined,
              kind: combined.length > 28 ? "desc" : mapped.kind,
              _fromPtTitle: combined.length > 28
            };
          }
        }
      }
      if (!mapped.text) continue; // ZERO leftover boilerplate

      const rawX = num(slot.x, 0);
      const rawY = num(slot.y, 0);
      const rawW = num(slot.w, 0);
      const rawH = num(slot.h, 0);
      const shiftedX = rawX + getShiftFor(slot, rawX, rawY, rawW, rawH);
      const x = clamp(shiftedX, 0, 1272);
      const y = clamp(rawY, 0, 712);
      const w = Math.max(0, Math.min(rawW - Math.max(0, -shiftedX), 1280 - x));
      const h = Math.max(0, Math.min(rawH - Math.max(0, -rawY), 720 - y));
      if (w <= 4 || h <= 4) continue;
      // For Canva cv* templates, use a clean legible text-zone width on wide centered titles so text never clips off canvas
      preparedSlots.push({ i, slot, mapped, x, y, w, h });
    }

    // Pass A: Slot vs non-banner contentPhoto collision clamp (if a slot STILL overlaps after clamp, upgrade that photo to a scrimmed backdrop!)
    const scrimmedPhotoIndices = new Set();
    for (const ps of preparedSlots) {
      for (let pi = 0; pi < contentPhotoBoxes.length; pi++) {
        const ph = contentPhotoBoxes[pi];
        if (ph.isBanner) continue;
        const ox = Math.min(ps.x + ps.w, ph.x + ph.w) - Math.max(ps.x, ph.x);
        const oy = Math.min(ps.y + ps.h, ph.y + ph.h) - Math.max(ps.y, ph.y);
        // Guard against slight horizontal clip near top edge of a photo (where wrapped text grows downward into it)
        const nearVerticalOverlap = Math.min(ps.y + ps.h + 42, ph.y + ph.h) - Math.max(ps.y, ph.y);
        if (ox > 12 && oy <= 12 && nearVerticalOverlap > 0 && ph.x + ph.w - ps.x <= 80 && ph.x <= ps.x && (ps.x + ps.w) - (ph.x + ph.w) >= 220) {
          const shiftX = (ph.x + ph.w + 16) - ps.x;
          ps.w = Math.max(120, ps.w - shiftX);
          ps.x += shiftX;
          continue;
        }
        if (ox > 12 && oy > 12) {
          if (ps.x < ph.x && ph.x - ps.x >= 140) {
            ps.w = Math.max(120, ph.x - 14 - ps.x);
          } else if (ps.x + ps.w > ph.x + ph.w && (ps.x + ps.w) - (ph.x + ph.w) >= 140) {
            const newX = ph.x + ph.w + 14;
            ps.w = Math.max(120, (ps.x + ps.w) - newX);
            ps.x = newX;
          } else if (ps.y < ph.y && ph.y - ps.y >= 36) {
            ps.h = Math.max(32, ph.y - 10 - ps.y);
          } else if (ps.y > ph.y && (ps.y + ps.h) - (ph.y + ph.h) >= 36) {
            const newY = ph.y + ph.h + 10;
            ps.h = Math.max(32, (ps.y + ps.h) - newY);
            ps.y = newY;
          }
          // Re-check residual overlap: if text truly sits on top of photo, add dark scrim so contrast is guaranteed
          const rx = Math.min(ps.x + ps.w, ph.x + ph.w) - Math.max(ps.x, ph.x);
          const ry = Math.min(ps.y + ps.h, ph.y + ph.h) - Math.max(ps.y, ph.y);
          if (rx > 12 && ry > 12) {
            ph.isBanner = true;
            scrimmedPhotoIndices.add(pi);
          }
        }
      }
    }
    if (scrimmedPhotoIndices.size > 0) {
      let phSeen = 0;
      for (const layer of layers) {
        if (!layer.html.includes('data-real-photo-frame="true"')) continue;
        if (scrimmedPhotoIndices.has(phSeen) && !layer.html.includes('data-real-banner="true"')) {
          layer.html = layer.html
            .replace('data-real-photo-frame="true"', 'data-real-photo-frame="true" data-real-banner="true"')
            .replace('</div>', '<div data-real-scrim="true" style="position:absolute;inset:0;background:rgba(15,23,42,0.58);pointer-events:none;"></div></div>');
        }
        phSeen++;
      }
    }

    // Pass A2: Never let a fallback supplemental card collide with an actual text slot OR sit behind an existing deco illustration (e.g. cv017::7 stacked books!)
    if (fallbackCardBoxes.length > 0 && (preparedSlots.length > 0 || allDecoBoxes.length > 0)) {
      for (let li = layers.length - 1; li >= 0; li--) {
        const layer = layers[li];
        if (!layer || !layer.html || !layer.html.includes('data-real-fallback-card="true"')) continue;
        const mL = layer.html.match(/left:([\d.-]+)px;top:([\d.-]+)px;width:([\d.-]+)px;height:([\d.-]+)px;/);
        if (!mL) continue;
        const fx = Number(mL[1]), fy = Number(mL[2]), fw = Number(mL[3]), fh = Number(mL[4]);
        const fArea = Math.max(1, fw * fh);
        const collidesText = preparedSlots.some((ps) => {
          const ox = Math.min(ps.x + ps.w, fx + fw) - Math.max(ps.x, fx);
          const oy = Math.min(ps.y + ps.h + 14, fy + fh) - Math.max(ps.y, fy);
          return ox > 12 && oy > 0;
        });
        // If an existing decorative illustration (books, flowers, 3D art, portrait PNG) already occupies this frame,
        // DO NOT place a gray "建議圖片" placeholder box underneath it!
        const coveredByIllustration = allDecoBoxes.some((d) => {
          if (d.w < 100 || d.h < 100 || (d.w >= 640 && d.h >= 420)) return false;
          const ox = Math.min(d.x + d.w, fx + fw) - Math.max(d.x, fx);
          const oy = Math.min(d.y + d.h, fy + fh) - Math.max(d.y, fy);
          return ox > 48 && oy > 48 && (ox * oy) >= Math.min(fArea * 0.16, 18000);
        });
        if (collidesText || coveredByIllustration) {
          layers.splice(li, 1);
          const bi = fallbackCardBoxes.findIndex((b) => Math.abs(b.x - fx) < 2 && Math.abs(b.y - fy) < 2);
          if (bi >= 0) fallbackCardBoxes.splice(bi, 1);
        }
      }
    }

    // Pass A3: fallbackCard vs fallbackCard overlap guard (keep larger/more prominent card, drop overlapping cards)
    if (fallbackCardBoxes.length > 1) {
      const fbCards = [];
      for (let li = 0; li < layers.length; li++) {
        const layer = layers[li];
        if (!layer || !layer.html || !layer.html.includes('data-real-fallback-card="true"')) continue;
        const mL = layer.html.match(/left:([\d.-]+)px;top:([\d.-]+)px;width:([\d.-]+)px;height:([\d.-]+)px;/);
        if (!mL) continue;
        const x = Number(mL[1]), y = Number(mL[2]), w = Number(mL[3]), h = Number(mL[4]);
        fbCards.push({ li, x, y, w, h, area: w * h });
      }
      if (fbCards.length > 1) {
        fbCards.sort((a, b) => (b.area - a.area) || (a.y - b.y) || (a.x - b.x));
        const kept = [];
        const removeIndices = [];
        for (const card of fbCards) {
          const overlaps = kept.some((k) => {
            const ox = Math.min(k.x + k.w, card.x + card.w) - Math.max(k.x, card.x);
            const oy = Math.min(k.y + k.h, card.y + card.h) - Math.max(k.y, card.y);
            return ox > 8 && oy > 8;
          });
          if (overlaps) {
            removeIndices.push(card.li);
            const bi = fallbackCardBoxes.findIndex((b) =>
              Math.abs(b.x - card.x) < 2 && Math.abs(b.y - card.y) < 2 &&
              Math.abs(b.w - card.w) < 2 && Math.abs(b.h - card.h) < 2
            );
            if (bi >= 0) fallbackCardBoxes.splice(bi, 1);
          } else {
            kept.push(card);
          }
        }
        removeIndices.sort((a, b) => b - a);
        for (const ri of removeIndices) {
          layers.splice(ri, 1);
        }
      }
    }

    // Pass B: Slot vs Slot vertical overlap resolver (NEVER inflate A.h past B.y!)
    const resolveSlotOverlaps = () => {
      const sortedByY = [...preparedSlots].sort((a, b) => (a.y - b.y) || (a.x - b.x));
      for (let ai = 0; ai < sortedByY.length; ai++) {
        const A = sortedByY[ai];
        for (let bi = ai + 1; bi < sortedByY.length; bi++) {
          const B = sortedByY[bi];
          if (B.y < A.y) continue;
          const ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
          const oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
          if (ox > 10 && oy > 0) {
            if (B.y - A.y >= 16) {
              // Trim A downward so it stops cleanly above B (never expand A!)
              A.h = Math.min(A.h, Math.max(12, B.y - 4 - A.y));
              // If A still overlaps B by >10px vertically and B has space below, nudge B gently down
              const remOy = (A.y + A.h) - B.y;
              if (remOy > 10 && B.y + remOy + 4 + B.h <= 704) {
                B.y += remOy + 4;
              }
            } else if (A.x < B.x && B.x - A.x >= 24) {
              A.w = Math.min(A.w, Math.max(16, B.x - 6 - A.x));
            } else if (B.y + (A.y + A.h + 4 - B.y) + B.h <= 704) {
              B.y = A.y + A.h + 4;
            }
          }
        }
      }
      // Pass C: Same-row horizontal slot overlap clamp (never inflate A.w past B.x!)
      const sortedByX = [...preparedSlots].sort((a, b) => (a.x - b.x) || (a.y - b.y));
      for (let ai = 0; ai < sortedByX.length; ai++) {
        const A = sortedByX[ai];
        for (let bi = ai + 1; bi < sortedByX.length; bi++) {
          const B = sortedByX[bi];
          if (B.x <= A.x) continue;
          const oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
          const ox = (A.x + A.w) - B.x;
          if (oy > 10 && ox > 0) {
            if (B.x - A.x >= 24) {
              A.w = Math.min(A.w, Math.max(16, B.x - 6 - A.x));
            } else if (A.y + A.h + 4 + B.h <= 704) {
              B.y = A.y + A.h + 4;
            }
          }
        }
      }
    };
    resolveSlotOverlaps();

    // Post-layout fallback card collision prune: drop any fallback placeholder card that collided with a slot AFTER Pass B/C/D, re-center, or 3z!
    if (fallbackCardBoxes.length > 0 && preparedSlots.length > 0) {
      for (let li = layers.length - 1; li >= 0; li--) {
        const layer = layers[li];
        if (!layer || !layer.html || !layer.html.includes('data-real-fallback-card="true"')) continue;
        const mL = layer.html.match(/left:([\d.-]+)px;top:([\d.-]+)px;width:([\d.-]+)px;height:([\d.-]+)px;/);
        if (!mL) continue;
        const fx = Number(mL[1]), fy = Number(mL[2]), fw = Number(mL[3]), fh = Number(mL[4]);
        const collides = preparedSlots.some((ps) => {
          const ox = Math.min(ps.x + ps.w, fx + fw) - Math.max(ps.x, fx);
          const oy = Math.min(ps.y + ps.h, fy + fh) - Math.max(ps.y, fy);
          return ox > 8 && oy > 6;
        });
        if (collides) {
          layers.splice(li, 1);
          const bi = fallbackCardBoxes.findIndex((b) => Math.abs(b.x - fx) < 2 && Math.abs(b.y - fy) < 2);
          if (bi >= 0) fallbackCardBoxes.splice(bi, 1);
        }
      }
    }

    // Pass D: Framed Card Containment Guard (handles large cards, compact pills like cv048::4,
    // AND card-top overhanging headings like cv009::4 "Vision"/"Mission" & cv031::0/3!)
    const framingCards = shapesForContrast.filter((s) =>
      s && s.bgColorRgb && ((s.bgColorRgb.a ?? 1) * (s.opacity ?? 1) >= 0.75) &&
      s.w >= 140 && s.w <= 960 && s.h >= 72 &&
      s.x >= -8 && s.y >= -8 && (s.x + s.w) <= 1288 && (s.y + s.h) <= 728
    );
    if (framingCards.length > 0) {
      for (const ps of preparedSlots) {
        const cx = ps.x + ps.w * 0.5;
        const cy = ps.y + ps.h * 0.5;
        let container = null;
        for (const c of framingCards) {
          if (cx >= c.x && cx <= c.x + c.w && cy >= c.y && cy <= c.y + c.h &&
              ps.y >= c.y - 36 && ps.y + ps.h <= c.y + c.h + 24) {
            if (!container || (c.w * c.h < container.w * container.h)) container = c;
          }
        }
        if (!container) continue;
        const padX = container.w < 240 ? 12 : 28;
        const innerLeft = Math.max(16, container.x + padX);
        const innerRight = Math.min(1264, container.x + container.w - padX);
        // Snap card-top overhanging headings (e.g. cv009::4 kicker/pt-title-0) cleanly inside the card!
        if (ps.y < container.y + 8 && container.h >= 160 && (ps.mapped?.kind === "kicker" || ps.mapped?.kind === "pt-title" || ps.mapped?.kind === "title")) {
          ps.y = container.y + 18;
          ps.h = Math.min(ps.h, 46);
          ps._inCardHeader = true;
          if (innerRight - innerLeft >= 200) {
            ps.x = innerLeft;
            ps.w = innerRight - innerLeft;
          }
          // Gently push any body/desc slot inside the SAME card below this header so ZERO overlap occurs!
          for (const sib of preparedSlots) {
            if (sib === ps) continue;
            const scx = sib.x + sib.w * 0.5;
            const scy = sib.y + sib.h * 0.5;
            if (scx >= container.x && scx <= container.x + container.w && scy >= container.y && scy <= container.y + container.h) {
              const minSibY = ps.y + ps.h + 10;
              if (sib.y < minSibY && minSibY + 48 <= container.y + container.h - 14) {
                sib.y = minSibY;
                sib.h = Math.max(48, Math.min(sib.h, (container.y + container.h - 18) - sib.y));
                if (sib.x < innerLeft) sib.x = innerLeft;
                if (sib.x + sib.w > innerRight) sib.w = Math.max(120, innerRight - sib.x);
              }
            }
          }
        } else if (ps.x < container.x - 4 || ps.x + ps.w > container.x + container.w + 4) {
          if (innerRight - innerLeft >= 100) {
            ps.x = innerLeft;
            ps.w = innerRight - innerLeft;
          }
        }
      }
      resolveSlotOverlaps();
    }

    // Re-center text slots horizontally AND vertically when a photo slide is used on a text-only page (no awkward blank half or top void)
    // Use contentPhotoBoxes.length === 0 so deckImages photos rendered on Canva cv* slides are NEVER treated as hidden!
    const hadHiddenContentPhoto = (contentPhotoBoxes.length === 0 && fallbackCardBoxes.length === 0) && rawImages.some((im) => isReplaceableFrame(im));
    if (hadHiddenContentPhoto && preparedSlots.length > 0) {
      const minX = Math.min(...preparedSlots.map((ps) => ps.x));
      const maxX = Math.max(...preparedSlots.map((ps) => ps.x + ps.w));
      const spanW = maxX - minX;
      if ((minX >= 480 || maxX <= 800) && spanW <= 960) {
        const dx = Math.round(((1280 - spanW) / 2) - minX);
        if (Math.abs(dx) >= 24 && minX + dx >= 24 && maxX + dx <= 1256) {
          for (const ps of preparedSlots) ps.x += dx;
        }
      }
      const minY = Math.min(...preparedSlots.map((ps) => ps.y));
      const maxY = Math.max(...preparedSlots.map((ps) => ps.y + ps.h));
      const spanH = maxY - minY;
      if ((minY >= 220 || maxY <= 480) && spanH <= 540) {
        const dy = Math.round(((720 - spanH) / 2) - minY);
        if (Math.abs(dy) >= 24 && minY + dy >= 40 && maxY + dy <= 680) {
          for (const ps of preparedSlots) ps.y += dy;
        }
      }
    }

    // 3z. Zero-Content-Loss Points Injection: if an interior content slide has title/sub only
    //     (including misclassified slideIndex>0 "cover" slides like cv006::1 Agenda!)
    //     and the user's page has points[], cleanly render those points in the best open safe zone
    //     (side column opposite a left/right block, horizontal strip above bottom banner, or below title)!
    const hasPointSlotAlready = preparedSlots.some((ps) => {
      const r = String(ps.slot?.role || "");
      return /^pt-(title|desc|stat)/.test(r) || ps.mapped?.kind === "pt-title" || ps.mapped?.kind === "desc";
    });
    const isTrueDeckCover = sceneSlide.kind === "cover" && num(sceneSlide.slideIndex, 0) === 0;
    if (!isTrueDeckCover && ptCount > 0 && !hasPointSlotAlready) {
      const ptsToInject = page.points
        .map((pt, idx) => ({ pt, idx }))
        .filter(({ pt, idx }) => !fallbackUsedPtIdx.has(idx) && pt && (stripMd(pt.title || "") || stripMd(pt.desc || pt.action || "")))
        .slice(0, 4)
        .map(({ pt }) => pt);
      if (ptsToInject.length > 0) {
        const nonBannerPhotos = [...contentPhotoBoxes, ...fallbackCardBoxes].filter((ph) => !ph.isBanner);
        const opaqueSidePanels = shapesForContrast.filter((s) =>
          s && s.bgColorRgb && ((s.bgColorRgb.a ?? 1) * (s.opacity ?? 1) >= 0.65) &&
          s.w >= 180 && s.h >= 180 && !(s.w >= 960 && s.h >= 540)
        );
        // Also detect solid bottom footer bars AND full-width bottom divider lines (e.g. cv006::7 horizontal lines at y=616/653) so injected points stop ABOVE them!
        const solidBottomBars = shapesForContrast.filter((s) =>
          s && (
            (s.bgColorRgb && ((s.bgColorRgb.a ?? 1) * (s.opacity ?? 1) >= 0.60) &&
             s.w >= 460 && s.h >= 28 && s.h <= 160 && s.y >= 520) ||
            (s.geom === "line" && s.w >= 760 && s.h <= 6 && s.y >= 540)
          )
        );
        const hardObstacles = [...nonBannerPhotos, ...decoArtBoxes];
        const rectOverlaps = (a, b, pad = 4) => {
          const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
          const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          return ox > pad && oy > pad;
        };
        const isRectClearOf = (rect, obsList, pad = 4) => !obsList.some((ob) => rectOverlaps(rect, ob, pad));

        const slotsMinX = preparedSlots.length ? Math.min(...preparedSlots.map((ps) => ps.x)) : 72;
        const slotsMaxX = preparedSlots.length ? Math.max(...preparedSlots.map((ps) => ps.x + ps.w)) : 712;
        const slotsMaxY = preparedSlots.length ? Math.max(...preparedSlots.map((ps) => ps.y + ps.h)) : 160;
        const slotBoxes = preparedSlots.map((ps) => ({ x: ps.x, y: ps.y, w: ps.w, h: ps.h }));

        let left = 72;
        let right = 712;
        let startY = 112;
        let maxBottom = 668;
        let injMode = "below"; // "side" | "below"

        // Step 1: Side-by-side split column when title/sub block sits on the LEFT or RIGHT half!
        // (e.g. cv006::1 Agenda has title + black square on left x=0..589 and an open right half x=637..1208!)
        const trySideColumn = (side) => {
          const allSideBlockers = [...nonBannerPhotos, ...decoArtBoxes, ...opaqueSidePanels];
          if (side === "right") {
            let rx = Math.max(slotsMaxX + 48, 620);
            for (const ob of allSideBlockers) {
              // Blocker belongs to the left half and crosses near/past slotsMaxX
              if (ob.x < 400 && ob.x + ob.w < 780 && ob.x + ob.w > rx - 40) {
                rx = Math.max(rx, ob.x + ob.w + 48);
              }
            }
            rx = clamp(Math.round(rx), 620, 820);
            let ry = 108;
            let rb = 664;
            for (const ob of nonBannerPhotos) {
              if (ob.x + ob.w <= rx + 8 || ob.x >= 1216) continue;
              if (ob.y + ob.h <= 260) ry = Math.max(ry, ob.y + ob.h + 20);
              else if (ob.y >= 460) rb = Math.min(rb, ob.y - 20);
            }
            const cand = { x: rx, y: ry, w: 1208 - rx, h: rb - ry };
            if (cand.w >= 340 && cand.h >= 240 && isRectClearOf(cand, hardObstacles, 8) && isRectClearOf(cand, slotBoxes, 6)) {
              return cand;
            }
          } else {
            let lx1 = Math.min(slotsMinX - 48, 660);
            for (const ob of allSideBlockers) {
              if (ob.x + ob.w > 880 && ob.x > 500 && ob.x < lx1 + 40) {
                lx1 = Math.min(lx1, ob.x - 48);
              }
            }
            lx1 = clamp(Math.round(lx1), 460, 660);
            let ly = 108;
            let lb = 664;
            for (const ob of nonBannerPhotos) {
              if (ob.x + ob.w <= 64 || ob.x >= lx1 - 8) continue;
              if (ob.y + ob.h <= 260) ly = Math.max(ly, ob.y + ob.h + 20);
              else if (ob.y >= 460) lb = Math.min(lb, ob.y - 20);
            }
            const cand = { x: 72, y: ly, w: lx1 - 72, h: lb - ly };
            if (cand.w >= 340 && cand.h >= 240 && isRectClearOf(cand, hardObstacles, 8) && isRectClearOf(cand, slotBoxes, 6)) {
              return cand;
            }
          }
          return null;
        };

        let sideCand = null;
        if (preparedSlots.length > 0 && slotsMaxX <= 690) {
          sideCand = trySideColumn("right");
        } else if (preparedSlots.length > 0 && slotsMinX >= 590) {
          sideCand = trySideColumn("left");
        }

        let zoneW = 0;
        let zoneH = 0;
        let canPlace = false;
        let useHorizontalGrid = false;

        if (sideCand) {
          left = sideCand.x;
          right = sideCand.x + sideCand.w;
          startY = sideCand.y;
          maxBottom = sideCand.y + sideCand.h;
          zoneW = sideCand.w;
          zoneH = sideCand.h;
          injMode = "side";
          canPlace = true;
        } else {
          // Step 2: Existing below-title / horizontal-banner-strip logic
          const hasBottomOrTopBanner = nonBannerPhotos.some((ph) => ph.w >= 860 && (ph.y >= 240 || ph.y + ph.h <= 340));
          const baseMinX = hasBottomOrTopBanner ? 72 : (preparedSlots.length ? slotsMinX : 72);
          const baseMaxX = hasBottomOrTopBanner ? 1208 : (preparedSlots.length ? slotsMaxX : 712);
          left = clamp(baseMinX, 48, 860);
          right = clamp(Math.max(baseMaxX, left + 420), left + 280, 1216);
          let minSafeY = 0;
          maxBottom = 672;
          for (const bar of solidBottomBars) {
            if (bar.x < right - 40 && bar.x + bar.w > left + 40 && bar.y >= 460) {
              maxBottom = Math.min(maxBottom, Math.floor(bar.y - 14));
            }
          }
          // Push startY safely BELOW solid central circle/card shapes containing the title (e.g. cv005::14 black circle)
          for (const p of opaqueSidePanels) {
            const pCoversTitle = preparedSlots.some((ps) =>
              ps.mapped?.kind === "title" &&
              ps.x + ps.w * 0.5 >= p.x && ps.x + ps.w * 0.5 <= p.x + p.w &&
              ps.y + ps.h * 0.5 >= p.y && ps.y + ps.h * 0.5 <= p.y + p.h
            );
            if (pCoversTitle && p.y + p.h <= 560 && p.x < right - 40 && p.x + p.w > left + 40) {
              minSafeY = Math.max(minSafeY, Math.ceil(p.y + p.h + 16));
            }
          }
          for (const ph of hardObstacles) {
            if (ph.w < 860 && ph.x >= left + 240 && ph.h >= 240) {
              right = Math.min(right, ph.x - 32);
            } else if (ph.w < 860 && ph.x + ph.w <= right - 240 && ph.h >= 240) {
              left = Math.max(left, ph.x + ph.w + 32);
            } else if (ph.y >= 240 && ph.w >= 320) {
              maxBottom = Math.min(maxBottom, ph.y - 16);
            } else if (ph.y + ph.h <= 360 && ph.w >= 320) {
              minSafeY = Math.max(minSafeY, ph.y + ph.h + 16);
            }
          }
          // Re-clamp preparedSlots vertically ONLY when it does NOT push title/sub into decorative PNG artwork
          // (e.g. cv006::4 black wavy squiggles at y=131..235 directly above title y=295!)
          const kickerPs = preparedSlots.find((ps) => ps.mapped?.kind === "kicker" || ps.slot?.role === "kicker");
          const titlePs = preparedSlots.find((ps) => ps.mapped?.kind === "title");
          const subPs = preparedSlots.find((ps) => ps.mapped?.kind === "sub");
          let curBottom = preparedSlots.length ? Math.max(...preparedSlots.map((ps) => ps.y + ps.h)) : 160;
          if (maxBottom - (curBottom + 20) < 210 && maxBottom >= 380) {
            let minTitleY = kickerPs && kickerPs.y < 110 ? Math.max(108, kickerPs.y + kickerPs.h + 10) : Math.max(76, minSafeY);
            if (titlePs) {
              // Also trim oversized empty-air section titles (e.g. cv032::3/9 h=415px) so points fit cleanly below!
              if (titlePs.h >= 240) titlePs.h = Math.min(titlePs.h, 156);
              // Respect any decoImg sitting directly ABOVE titlePs so title is NEVER shoved up into waves/lines/arches!
              for (const d of allDecoBoxes) {
                const ox = Math.min(titlePs.x + titlePs.w, d.x + d.w) - Math.max(titlePs.x, d.x);
                if (ox > 18 && d.y + d.h <= titlePs.y + 12) {
                  minTitleY = Math.max(minTitleY, Math.ceil(d.y + d.h + 18));
                }
              }
              if (titlePs.y > minTitleY + 4) {
                const candTitle = { x: titlePs.x, y: minTitleY, w: titlePs.w, h: Math.min(titlePs.h, maxBottom < 460 ? 96 : 152) };
                if (isRectClearOf(candTitle, allDecoBoxes, 14)) {
                  titlePs.y = candTitle.y;
                  titlePs.h = candTitle.h;
                }
              }
              if (right - titlePs.x >= 320 && !allDecoBoxes.some((d) => rectOverlaps({ x: titlePs.x, y: titlePs.y, w: right - titlePs.x, h: titlePs.h }, d, 14))) {
                titlePs.w = Math.min(Math.max(titlePs.w, right - titlePs.x), right - titlePs.x);
              }
            }
            if (subPs) {
              // Also trim oversized empty-air sub boxes (e.g. cv017::2 h=403, cv051::1/9 h=312)
              if (subPs.h >= 180) subPs.h = Math.min(subPs.h, 112);
              let afterTitleY = titlePs ? (titlePs.y + titlePs.h + 10) : subPs.y;
              for (const d of allDecoBoxes) {
                const ox = Math.min(subPs.x + subPs.w, d.x + d.w) - Math.max(subPs.x, d.x);
                if (ox > 18 && d.y + d.h <= subPs.y + 12) {
                  afterTitleY = Math.max(afterTitleY, Math.ceil(d.y + d.h + 14));
                }
              }
              if (subPs.y > afterTitleY + 4) {
                const candSub = { x: subPs.x, y: afterTitleY, w: subPs.w, h: Math.min(subPs.h, maxBottom < 460 ? 58 : 76) };
                if (isRectClearOf(candSub, allDecoBoxes, 14)) {
                  subPs.y = candSub.y;
                  subPs.h = candSub.h;
                }
              }
              if (right - subPs.x >= 320 && !allDecoBoxes.some((d) => rectOverlaps({ x: subPs.x, y: subPs.y, w: right - subPs.x, h: subPs.h }, d, 14))) {
                subPs.w = Math.min(Math.max(subPs.w, right - subPs.x), right - subPs.x);
              }
            }
            curBottom = preparedSlots.length ? Math.max(...preparedSlots.map((ps) => ps.y + ps.h)) : 160;
          }
          startY = Math.max(curBottom + 20, minSafeY);
          // Avoid overlapping any non-container decoImg sitting inside the injected points area too
          const allAvoidObs = [...hardObstacles, ...allDecoBoxes.filter((d) => !(d.w >= 480 && d.h >= 380))];
          zoneW = right - left;
          zoneH = maxBottom - startY;
          useHorizontalGrid = zoneW >= 560 && ptsToInject.length >= 2 && zoneH >= 96 && zoneH < 290;
          if (zoneW >= 280 && (zoneH >= 140 || useHorizontalGrid) && isRectClearOf({ x: left, y: startY, w: zoneW, h: zoneH }, allAvoidObs, 6)) {
            canPlace = true;
          } else {
            // Step 3: Guaranteed open-zone search — prefer zones clear of photos, decoArtBoxes AND all decoImg flourishes first!
            const subBottom = Math.max(slotsMaxY + 20, 380);
            const openRightX = Math.max(slotsMinX, 680);
            const rightObsEnd = hardObstacles.reduce((mx, ob) => (ob.x < 400 && ob.x + ob.w < 780 ? Math.max(mx, ob.x + ob.w + 32) : mx), 700);
            const fallbackZones = [
              { x: clamp(Math.round(rightObsEnd), 680, 820), y: clamp(Math.round(subBottom), 360, 440), w: 1208 - clamp(Math.round(rightObsEnd), 680, 820), h: 668 - clamp(Math.round(subBottom), 360, 440), mode: "side" },
              { x: 648, y: 108, w: 560, h: 552, mode: "side" },
              { x: 72, y: 108, w: 560, h: 552, mode: "side" },
              { x: openRightX, y: Math.max(slotsMaxY + 18, 220), w: 1208 - openRightX, h: 668 - Math.max(slotsMaxY + 18, 220), mode: "below" },
              { x: 240, y: Math.max(slotsMaxY + 18, 340), w: 800, h: Math.min(260, 620 - Math.max(slotsMaxY + 18, 340)), mode: "below" },
              { x: 280, y: 400, w: 720, h: 200, mode: "below" },
              { x: 240, y: 448, w: 800, h: 170, mode: "below" },
              { x: 72, y: Math.max(slotsMaxY + 18, 220), w: 1136, h: 668 - Math.max(slotsMaxY + 18, 220), mode: "below" },
              { x: 72, y: 468, w: 1136, h: 200, mode: "below" },
              { x: 72, y: 500, w: 1136, h: 172, mode: "below" },
              { x: 72, y: 572, w: 1136, h: 128, mode: "below" }
            ];
            for (const obsCheck of [allAvoidObs, hardObstacles, nonBannerPhotos]) {
              for (const fz of fallbackZones) {
                if (fz.w < 300 || fz.h < 110) continue;
                if (isRectClearOf(fz, obsCheck, 6) && isRectClearOf(fz, slotBoxes, 4)) {
                  left = fz.x; right = fz.x + fz.w; startY = fz.y; maxBottom = fz.y + fz.h;
                  zoneW = fz.w; zoneH = fz.h; injMode = fz.mode;
                  useHorizontalGrid = zoneW >= 560 && ptsToInject.length >= 2 && zoneH >= 96 && zoneH < 290;
                  canPlace = true;
                  break;
                }
              }
              if (canPlace) break;
            }
          }
        }

        if (canPlace) {
          const effBg = estimateBackgroundBehindSlot({ x: left, y: startY, w: zoneW, h: zoneH }, bgBaseRgb, shapesForContrast);
          const isDarkZone = luminanceRgb(effBg) < 0.42;
          const ptTextColor = ensureReadableTextColor(theme.text || "#111827", effBg, isDarkZone ? "#F8FAFC" : "#111827");
          const ptMutedColor = ensureReadableTextColor(theme.muted || theme.text || (isDarkZone ? "#CBD5E1" : "#475569"), effBg, isDarkZone ? "#E2E8F0" : "#334155");
          const ptAccentColor = ensureReadableTextColor(theme.accent || theme.primary || (isDarkZone ? "#F59E0B" : "#6B4F3B"), effBg, isDarkZone ? "#FCD34D" : "#5C3D2E");
          const dividerColor = isDarkZone ? "rgba(255,255,255,0.22)" : "rgba(15,23,42,0.16)";
          const fontHead = buildFontFamily("", theme.fontHead);
          const fontBody = buildFontFamily("", theme.fontBody);
          const compact = useHorizontalGrid || (injMode !== "side" && (ptsToInject.length >= 3 || zoneH < 250));
          const useTwoByTwo = !useHorizontalGrid && ptsToInject.length >= 3 && zoneH < 270 && zoneW >= 420;
          const rowGap = useHorizontalGrid ? 16 : (useTwoByTwo ? 10 : (injMode === "side" ? 18 : (compact ? 10 : 14)));
          const titleFs = useHorizontalGrid ? 16 : (useTwoByTwo ? 14.5 : (injMode === "side" ? 20 : (compact ? 16.5 : 18)));
          const descFs = useHorizontalGrid ? 13 : (useTwoByTwo ? 12 : (injMode === "side" ? 15.5 : (compact ? 13.5 : 14.5)));
          const statFs = injMode === "side" ? 13 : 12;
          const rowsHtml = ptsToInject.map((pt, idx) => {
            const pNum = escapeHtml(stripMd(pt.num || String(idx + 1).padStart(2, "0")));
            const pTitle = escapeHtml(stripMd(pt.title || ""));
            const pStat = escapeHtml(stripMd(pt.stat || ""));
            const pDesc = escapeHtml(stripMd(pt.desc || pt.action || ""));
            if (useHorizontalGrid || useTwoByTwo) {
              const borderRule = useHorizontalGrid
                ? (idx > 0 ? `border-left:1px solid ${dividerColor};padding-left:14px;` : "")
                : (idx >= 2 ? `border-top:1px solid ${dividerColor};padding-top:8px;` : "");
              const clampLines = useTwoByTwo ? 2 : 3;
              return (
                `<div data-real-injected-row="true" style="min-width:0;display:flex;flex-direction:column;gap:3px;${borderRule}overflow:hidden;">` +
                `<div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;">` +
                `<span data-real-inj-num="true" style="font-family:${escapeHtml(fontHead)};font-size:${titleFs}px;font-weight:800;line-height:1.18;color:${escapeHtml(ptAccentColor)};">${pNum}</span>` +
                (pStat ? `<span data-real-inj-stat="true" style="font-family:${escapeHtml(fontBody)};font-size:${statFs}px;font-weight:700;color:${escapeHtml(ptAccentColor)};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${pStat}</span>` : "") +
                `</div>` +
                `<span data-tpl-slot="pt-title-${idx}" data-real-inj-title="true" style="font-family:${escapeHtml(fontHead)};font-size:${titleFs}px;font-weight:700;line-height:1.22;color:${escapeHtml(ptTextColor)};word-break:break-word;">${pTitle}</span>` +
                (pDesc ? `<span data-tpl-slot="pt-desc-${idx}" data-real-inj-desc="true" style="font-family:${escapeHtml(fontBody)};font-size:${descFs}px;line-height:1.3;color:${escapeHtml(ptMutedColor)};word-break:break-word;overflow:hidden;display:-webkit-box;-webkit-line-clamp:${clampLines};-webkit-box-orient:vertical;">${pDesc}</span>` : "") +
                `</div>`
              );
            }
            const borderTop = idx > 0 ? `border-top:1px solid ${dividerColor};padding-top:${rowGap}px;` : "";
            return (
              `<div data-real-injected-row="true" style="display:grid;grid-template-columns:${injMode === "side" ? "44px" : "36px"} minmax(0,1fr);gap:10px;align-items:start;${borderTop}">` +
              `<span data-real-inj-num="true" style="font-family:${escapeHtml(fontHead)};font-size:${titleFs}px;font-weight:800;line-height:1.25;color:${escapeHtml(ptAccentColor)};">${pNum}</span>` +
              `<div style="min-width:0;display:flex;flex-direction:column;gap:4px;">` +
              `<div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap;">` +
              `<span data-tpl-slot="pt-title-${idx}" data-real-inj-title="true" style="font-family:${escapeHtml(fontHead)};font-size:${titleFs}px;font-weight:700;line-height:1.28;color:${escapeHtml(ptTextColor)};">${pTitle}</span>` +
              (pStat ? `<span data-real-inj-stat="true" style="font-family:${escapeHtml(fontBody)};font-size:${statFs}px;font-weight:700;color:${escapeHtml(ptAccentColor)};white-space:nowrap;">${pStat}</span>` : "") +
              `</div>` +
              (pDesc ? `<span data-tpl-slot="pt-desc-${idx}" data-real-inj-desc="true" style="font-family:${escapeHtml(fontBody)};font-size:${descFs}px;line-height:1.46;color:${escapeHtml(ptMutedColor)};word-break:break-word;">${pDesc}</span>` : "") +
              `</div></div>`
            );
          }).join("");
          const containerLayout = useHorizontalGrid
            ? `display:grid;grid-template-columns:repeat(${ptsToInject.length},minmax(0,1fr));gap:${rowGap}px;align-items:start;`
            : (useTwoByTwo
              ? `display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 18px;align-items:start;`
              : `display:flex;flex-direction:column;justify-content:${injMode === "side" ? "center" : "flex-start"};gap:${rowGap}px;`);
          const borderCss = injMode === "side" && !useTwoByTwo
            ? `border-top:1.5px solid ${dividerColor};border-bottom:1.5px solid ${dividerColor};padding:18px 0;`
            : `border-top:2px solid ${dividerColor};padding-top:${(useHorizontalGrid || useTwoByTwo) ? 10 : rowGap}px;`;
          const injHtml =
            `<div data-real-injected-points="true" data-real-inj-layout="${(useHorizontalGrid || useTwoByTwo) ? "grid" : (injMode === "side" ? "side" : "stack")}" style="position:absolute;left:${Math.round(left)}px;top:${Math.round(startY)}px;width:${Math.round(zoneW)}px;height:${Math.round(zoneH)}px;z-index:120;box-sizing:border-box;${borderCss}${containerLayout}overflow:hidden;">` +
            `${rowsHtml}</div>`;
          layers.push({ z: 120, tie: 4000, html: injHtml });
        }
      }
    }

    // 3a. Remove orphan header/footer pill shapes that contain no slot center
    for (let li = layers.length - 1; li >= 0; li--) {
      const b = layers[li] && layers[li].shapeBounds;
      if (!b) continue;
      const isHeaderOrFooterPill =
        (b.y < 110 && b.h > 10 && b.h <= 76 && b.w <= 380) ||
        (b.y > 635 && b.h > 10 && b.h <= 65 && b.w <= 380);
      if (!isHeaderOrFooterPill) continue;
      const hasSlotInside = preparedSlots.some((ps) => {
        const cx = ps.x + ps.w * 0.5;
        const cy = ps.y + ps.h * 0.5;
        return cx >= b.x - 8 && cx <= b.x + b.w + 8 && cy >= b.y - 8 && cy <= b.y + b.h + 8;
      });
      if (!hasSlotInside) {
        layers.splice(li, 1);
      }
    }

    // 3b. Sibling Point-Slot Consistency & Font Harmonization
    const ptCountByIdx = {};
    const ptSlots = [];
    for (const ps of preparedSlots) {
      const roleStr = String(ps.slot?.role || "").trim();
      let ptSub = null;
      let ptIdx = null;
      const mPtIdx = roleStr.match(/^pt-(title|desc)-(\d+)$/);
      if (mPtIdx) {
        ptSub = mPtIdx[1];
        ptIdx = Number(mPtIdx[2]);
      } else {
        const mPtBare = roleStr.match(/^pt-(title|desc)$/);
        const rawPi = ps.slot?.pointIndex;
        if (mPtBare && rawPi !== null && rawPi !== undefined && rawPi !== "") {
          const n = Number(rawPi);
          if (Number.isFinite(n) && n >= 0) {
            ptSub = mPtBare[1];
            ptIdx = n;
          }
        }
      }
      if (ptSub !== null && ptIdx !== null) {
        ps._ptSub = ptSub;
        ps._ptIdx = ptIdx;
        ptCountByIdx[ptIdx] = (ptCountByIdx[ptIdx] || 0) + 1;
        ptSlots.push(ps);
      }
    }

    const groupByAxis = (items, coordKey) => {
      if (items.length < 2) return [];
      const sorted = [...items].sort((a, b) => a[coordKey] - b[coordKey]);
      const groups = [[sorted[0]]];
      for (let k = 1; k < sorted.length; k++) {
        if (Math.abs(sorted[k][coordKey] - sorted[k - 1][coordKey]) <= 28) {
          groups[groups.length - 1].push(sorted[k]);
        } else {
          groups.push([sorted[k]]);
        }
      }
      return groups;
    };

    const unifySiblingGroup = (grp) => {
      const distinctIdx = new Set(grp.map((s) => s._ptIdx));
      if (distinctIdx.size < 2) return;
      if (!grp.every((s) => ptCountByIdx[s._ptIdx] === 1)) return;
      let titleCnt = 0;
      let descCnt = 0;
      for (const s of grp) {
        if (s._ptSub === "title") titleCnt++;
        else if (s._ptSub === "desc") descCnt++;
      }
      if (titleCnt === 0 || descCnt === 0) return;
      const targetSub = titleCnt > descCnt ? "title" : "desc";
      for (const ps of grp) {
        if (ps._ptSub === targetSub) continue;
        const remapped = mapSlotText({ ...ps.slot, role: `pt-${targetSub}-${ps._ptIdx}` }, page);
        if (remapped && remapped.text) {
          ps.mapped = remapped;
          ps._ptSub = targetSub;
        }
      }
    };

    for (const grp of groupByAxis(ptSlots, "y")) unifySiblingGroup(grp);
    for (const grp of groupByAxis(ptSlots, "x")) unifySiblingGroup(grp);

    const isCanvaSlot = /^cv\d+/i.test(String(opts.tplId || ""));
    const computeBaseFs = (slot, mapped, inCardHeader = false) => {
      const isTitle = mapped.kind === "title" || mapped.kind === "pt-title";
      const rawFs = num(slot.fontSize, isTitle ? 30 : 16);
      const cappedRawFs = (isCanvaSlot && mapped.kind === "title") ? Math.min(rawFs, 54) : rawFs;
      if (inCardHeader) return Math.min(Math.max(18, rawFs), 24);
      if (mapped.kind === "kicker" && rawFs > 26) return 24;
      return mapped.kind === "title"
        ? Math.max(24, cappedRawFs)
        : (mapped.kind === "pt-title" ? Math.max(16, Math.min(rawFs, 28))
        : ((mapped.kind === "sub" || mapped.kind === "summary" || mapped._fromPtTitle) ? Math.max(15, Math.min(rawFs, 22)) : Math.max(12, rawFs)));
    };
    for (const ps of preparedSlots) {
      ps._rawBaseFs = computeBaseFs(ps.slot, ps.mapped, Boolean(ps._inCardHeader));
    }

    const medianOf = (nums) => {
      if (!nums.length) return null;
      const sorted = [...nums].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
    };

    const ptTitleSlots = preparedSlots.filter((ps) => ps.mapped.kind === "pt-title");
    if (ptTitleSlots.length > 0) {
      const medTitleFs = medianOf(ptTitleSlots.map((ps) => ps._rawBaseFs));
      const boldCount = ptTitleSlots.filter((ps) => Boolean(ps.slot?.bold)).length;
      const unifiedTitleFw = boldCount > ptTitleSlots.length / 2 ? 800 : 700;
      for (const ps of ptTitleSlots) {
        ps.unifiedFs = medTitleFs;
        ps.unifiedFw = unifiedTitleFw;
      }
    }

    const ptDescSlots = preparedSlots.filter((ps) =>
      ps.mapped.kind === "desc" &&
      (/^pt-desc/.test(String(ps.mapped.tplSlot || "")) || /^pt-desc/.test(String(ps.slot?.role || "")))
    );
    if (ptDescSlots.length > 0) {
      const medDescFs = medianOf(ptDescSlots.map((ps) => ps._rawBaseFs));
      for (const ps of ptDescSlots) {
        ps.unifiedFs = medDescFs;
        ps.unifiedFw = 400;
      }
    }

    // Final canvas safe-margin clamp & post-injection overlap sweep so NO slot overflows [16..1264]×[16..704] or overlaps a sibling
    for (const ps of preparedSlots) {
      ps.w = Math.min(ps.w, 1248);
      ps.h = Math.min(ps.h, 688);
      if (ps.x < 16) {
        ps.x = 16;
        ps.w = Math.max(24, Math.min(ps.w, 1264 - ps.x));
      }
      if (ps.x + ps.w > 1264) {
        ps.x = Math.max(16, 1264 - ps.w);
        ps.w = Math.min(ps.w, 1264 - ps.x);
      }
      if (ps.y < 16) {
        ps.y = 16;
        ps.h = Math.max(12, Math.min(ps.h, 704 - ps.y));
      }
      if (ps.y + ps.h > 704) {
        ps.y = Math.max(16, 704 - ps.h);
        ps.h = Math.min(ps.h, 704 - ps.y);
      }
    }
    resolveSlotOverlaps();

    // Post-layout fallback card collision prune: drop any fallback placeholder card that collided with a slot AFTER Pass B/C/D, re-center, or 3z!
    if (fallbackCardBoxes.length > 0 && preparedSlots.length > 0) {
      for (let li = layers.length - 1; li >= 0; li--) {
        const layer = layers[li];
        if (!layer || !layer.html || !layer.html.includes('data-real-fallback-card="true"')) continue;
        const mL = layer.html.match(/left:([\d.-]+)px;top:([\d.-]+)px;width:([\d.-]+)px;height:([\d.-]+)px;/);
        if (!mL) continue;
        const fx = Number(mL[1]), fy = Number(mL[2]), fw = Number(mL[3]), fh = Number(mL[4]);
        const collides = preparedSlots.some((ps) => {
          const ox = Math.min(ps.x + ps.w, fx + fw) - Math.max(ps.x, fx);
          const oy = Math.min(ps.y + ps.h, fy + fh) - Math.max(ps.y, fy);
          return ox > 8 && oy > 6;
        });
        if (collides) {
          layers.splice(li, 1);
          const bi = fallbackCardBoxes.findIndex((b) => Math.abs(b.x - fx) < 2 && Math.abs(b.y - fy) < 2);
          if (bi >= 0) fallbackCardBoxes.splice(bi, 1);
        }
      }
    }

    for (const ps of preparedSlots) {
      const { i, slot, mapped, x, y, w, h } = ps;
      const z = 100 + clamp(num(slot.z, 10), 0, 99);

      const align = normalizeAlign(slot.align);
      // Force downward-anchored text flow (flex-start) inside card headers so wrapping NEVER climbs upward!
      const vAnchor = ps._inCardHeader ? "flex-start" : normalizeVAnchor(slot.vAnchor);
      const isTitle = mapped.kind === "title" || mapped.kind === "pt-title";
      const baseFs = ps._rawBaseFs != null ? ps._rawBaseFs : computeBaseFs(slot, mapped, Boolean(ps._inCardHeader));
      const finalFs = ps._inCardHeader ? Math.min(baseFs, 24) : (ps.unifiedFs != null ? ps.unifiedFs : baseFs);
      const fw = slot.bold ? 800 : (isTitle ? 700 : 400);
      const finalFw = ps.unifiedFw != null ? ps.unifiedFw : fw;
      const lh = isTitle ? 1.24 : 1.44;
      const ff = recolorActive
        ? buildFontFamily("", isTitle ? dstTheme.fontHead : dstTheme.fontBody)
        : buildFontFamily(slot.fontFamily, isTitle ? theme.fontHead : theme.fontBody);

      const rawColor = slot.color ? mapper.color(String(slot.color)) : (theme.text || "#111827");
      const cx = x + w * 0.5;
      const cy = y + h * 0.5;
      const overBanner = contentPhotoBoxes.some((ph) =>
        ph.isBanner && cx >= ph.x && cx <= ph.x + ph.w && cy >= ph.y && cy <= ph.y + ph.h
      );
      const effBgRgb = overBanner
        ? { r: 15, g: 23, b: 42, a: 1 }
        : estimateBackgroundBehindSlot({ ...slot, x, y, w, h }, bgBaseRgb, shapesForContrast);
      const finalColor = ensureReadableTextColor(overBanner ? "#FFFFFF" : rawColor, effBgRgb, theme.text || "#111827");

      const tplSlotAttr = mapped.tplSlot ? ` data-tpl-slot="${escapeHtml(mapped.tplSlot)}"` : "";
      const html =
        `<div data-real-slot="${escapeHtml(mapped.tplSlot || slot.role || mapped.kind)}" data-real-kind="${escapeHtml(mapped.kind)}"${tplSlotAttr} ` +
        `style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:${z};` +
        `display:flex;flex-direction:column;justify-content:${vAnchor};align-items:stretch;` +
        `text-align:${align};font-family:${escapeHtml(ff)};font-size:${finalFs}px;font-weight:${finalFw};` +
        `line-height:${lh};color:${escapeHtml(finalColor)};overflow:hidden;box-sizing:border-box;padding:0 2px;` +
        `word-break:break-word;overflow-wrap:break-word;">` +
        `<span data-real-text="true" style="display:block;width:100%;">${escapeHtml(mapped.text)}</span></div>`;
      layers.push({ z, tie: 3000 + i, html });
    }

    layers.sort((a, b) => (a.z - b.z) || (a.tie - b.tie));

    const uid = opts.uid || sceneSlide.uid || (opts.tplId ? `${opts.tplId}::${sceneSlide.slideIndex}` : String(sceneSlide.slideIndex ?? ""));
    const tplId = opts.tplId || "";
    const slideIdx = sceneSlide.slideIndex ?? "";
    const baseFont = buildFontFamily("", theme.fontBody);

    return (
      `<div data-real-pptx="true" data-real-uid="${escapeHtml(uid)}" data-tpl-rendered="true"` +
      `${tplId ? ` data-tpl-id="${escapeHtml(tplId)}"` : ""} data-tpl-slide-idx="${escapeHtml(slideIdx)}" ` +
      `style="position:relative;width:1280px;height:720px;overflow:hidden;box-sizing:border-box;` +
      `background:${escapeHtml(rootBgCss)};font-family:${escapeHtml(baseFont)};color:${escapeHtml(theme.text || "#111827")};">` +
      `${bgLayerHtml}${layers.map((l) => l.html).join("")}</div>`
    );
  }

  /* ------------------------------------------------------------------------
     Aspect-ratio guard & Two-way text slot auto-fit
     ------------------------------------------------------------------------ */
  function applyPhotoAspectGuard(img) {
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    const box = img.parentElement;
    if (!box) return;
    const br = box.getBoundingClientRect();
    if (br.width <= 0 || br.height <= 0) return;
    const natRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = br.width / br.height;
    const diff = Math.abs(natRatio - boxRatio) / Math.max(natRatio, boxRatio);
    if (diff > 0.28) {
      img.style.objectFit = "contain";
      box.style.padding = "8px";
      box.style.boxSizing = "border-box";
    } else {
      img.style.objectFit = "cover";
      box.style.padding = "0";
    }
  }

  function fitSingleSlide(rootEl) {
    let fitted = 0;

    // 1. Smart aspect-ratio guard for content photos
    const imgs = Array.from(rootEl.querySelectorAll("img[data-real-photo]"));
    for (const img of imgs) {
      if (img.complete && img.naturalWidth > 0) {
        applyPhotoAspectGuard(img);
      } else {
        img.addEventListener("load", () => applyPhotoAspectGuard(img), { once: true });
      }
    }

    // 2. Two-way text slot fit (HARD floor: NEVER below 12px!)
    const MIN_FONT = 12;
    const slots = Array.from(rootEl.querySelectorAll("[data-real-slot]"));
    const obstacles = Array.from(rootEl.querySelectorAll("[data-real-photo-frame]:not([data-real-banner]), [data-real-fallback-card]"))
      .map((ob) => ({
        x: parseFloat(ob.style.left) || 0,
        y: parseFloat(ob.style.top) || 0,
        w: parseFloat(ob.style.width) || ob.clientWidth || 0,
        h: parseFloat(ob.style.height) || ob.clientHeight || 0
      }));
    const injObstacle = rootEl.querySelector("[data-real-injected-points='true']");
    if (injObstacle) {
      obstacles.push({
        x: parseFloat(injObstacle.style.left) || 0,
        y: parseFloat(injObstacle.style.top) || 0,
        w: parseFloat(injObstacle.style.width) || injObstacle.clientWidth || 0,
        h: parseFloat(injObstacle.style.height) || injObstacle.clientHeight || 0
      });
    }
    for (const el of slots) {
      const role = String(el.getAttribute("data-real-slot") || "");
      const kind = String(el.getAttribute("data-real-kind") || "");
      const isTitle = kind === "title" || kind === "pt-title";
      const isBodyGrowable = (
        kind === "desc" || kind === "body" || kind === "sub" || kind === "summary" ||
        role === "sub" || role === "summary" || /^pt-desc/.test(role) || /body/i.test(role)
      );
      const inner = el.querySelector("[data-real-text]") || el;

      // Shrink pass (measure inner text block directly so flex-end subpixel descenders never cause false shrink-to-11px,
      // AND catch taller CJK webfont ascenders/descenders so titles never slice vertically inside overflow:hidden!)
      const hasSlotOverflow = () => {
        if (el.scrollWidth > el.clientWidth + 1) return true;
        if (el.scrollHeight > el.clientHeight + 1) return true;
        if (inner && inner !== el) {
          if (inner.scrollWidth > el.clientWidth) return true;
          if (inner.scrollHeight > el.clientHeight) return true;
          if (inner.offsetHeight > el.clientHeight) return true;
          // Also check real computed bounding box in unscaled space for CJK serif descender overhang
          const stageScale = Math.max(0.01, (rootEl.getBoundingClientRect().width || 1280) / 1280);
          const iH = inner.getBoundingClientRect().height / stageScale;
          const eH = el.getBoundingClientRect().height / stageScale;
          if (iH > eH + 0.5) return true;
          return false;
        }
        return false;
      };
      let guard = 0;
      let shrunkAny = false;
      while (hasSlotOverflow() && guard < 200) {
        const cur = parseFloat(getComputedStyle(el).fontSize) || 16;
        if (cur <= MIN_FONT + 0.01) {
          el.style.fontSize = `${MIN_FONT}px`;
          el.style.lineHeight = isTitle ? "1.14" : "1.24";
          break;
        }
        const next = Math.max(MIN_FONT, Math.round((cur - 0.5) * 2) / 2);
        el.style.fontSize = `${next}px`;
        el.style.lineHeight = isTitle ? "1.14" : "1.24";
        shrunkAny = true;
        fitted++;
        guard++;
      }
      // If still tight at 11px, gently grow slot height (and narrow-slot width if safe) without hitting siblings, obstacles or canvas edge
      if (hasSlotOverflow()) {
        const topPx = parseFloat(el.style.top) || 0;
        const leftPx = parseFloat(el.style.left) || 0;
        const widthPx = parseFloat(el.style.width) || el.clientWidth;
        const curH = el.clientHeight;
        let maxRight = 1264;
        for (const other of slots) {
          if (other === el) continue;
          const oTop = parseFloat(other.style.top) || 0;
          const oH = parseFloat(other.style.height) || other.clientHeight;
          const oLeft = parseFloat(other.style.left) || 0;
          const overlapY = Math.min(topPx + curH, oTop + oH) - Math.max(topPx, oTop);
          if (overlapY > 4 && oLeft >= leftPx + widthPx - 4) {
            maxRight = Math.min(maxRight, oLeft - 6);
          }
        }
        for (const ob of obstacles) {
          const overlapY = Math.min(topPx + curH, ob.y + ob.h) - Math.max(topPx, ob.y);
          if (overlapY > 4 && ob.x >= leftPx + widthPx - 4) {
            maxRight = Math.min(maxRight, ob.x - 10);
          }
        }
        const isCentered = getComputedStyle(el).textAlign === "center";
        if (!isCentered && maxRight - leftPx > widthPx + 12) {
          const targetW = Math.min(maxRight - leftPx, Math.max(widthPx * 1.45, Math.min(360, maxRight - leftPx)));
          if (targetW > widthPx + 4) {
            el.style.width = `${Math.floor(targetW)}px`;
            fitted++;
          }
        }
        const effWidthPx = parseFloat(el.style.width) || el.clientWidth;
        const neededH = Math.max(el.scrollHeight, inner ? inner.scrollHeight : 0, inner ? inner.offsetHeight : 0) + 2;
        let maxBottom = 704;
        for (const other of slots) {
          if (other === el) continue;
          const oTop = parseFloat(other.style.top) || 0;
          const oLeft = parseFloat(other.style.left) || 0;
          const oW = parseFloat(other.style.width) || other.clientWidth;
          const overlapX = Math.min(leftPx + effWidthPx, oLeft + oW) - Math.max(leftPx, oLeft);
          if (overlapX > 6 && oTop >= topPx + 6) {
            maxBottom = Math.min(maxBottom, oTop - 4);
          }
        }
        for (const ob of obstacles) {
          const overlapX = Math.min(leftPx + effWidthPx, ob.x + ob.w) - Math.max(leftPx, ob.x);
          if (overlapX > 6 && ob.y >= topPx + 6) {
            maxBottom = Math.min(maxBottom, ob.y - 8);
          }
        }
        const targetH = Math.min(maxBottom - topPx, neededH);
        if (targetH > el.clientHeight) {
          el.style.height = `${Math.ceil(targetH)}px`;
          fitted++;
        }
        // Final safety clamp when a tiny fixed template box still overflows at MIN_FONT:
        // clamp cleanly on line boundaries with ellipsis instead of slicing characters mid-stroke!
        if (hasSlotOverflow() && inner && inner !== el) {
          const curFs = parseFloat(getComputedStyle(el).fontSize) || MIN_FONT;
          const availH = el.clientHeight;
          const fitLines = Math.max(1, Math.floor(availH / Math.max(13, curFs * 1.15)));
          inner.style.display = "-webkit-box";
          inner.style.webkitBoxOrient = "vertical";
          inner.style.webkitLineClamp = String(fitLines);
          inner.style.overflow = "hidden";
          inner.style.textOverflow = "ellipsis";
          fitted++;
        }
      }

      // Grow pass for under-filled title (cap 54px), pt-title (cap 28px) & body/sub/summary (cap 24px) slots
      if (!shrunkAny && kind === "title" && el.clientHeight >= 72) {
        const cur = parseFloat(getComputedStyle(el).fontSize) || 24;
        const cap = 54;
        const slotH = el.clientHeight;
        const textRect = inner.getBoundingClientRect();
        if (cur < cap && textRect.height > 0 && textRect.height < slotH * 0.62) {
          let step = 0;
          while (step < 64) {
            const nowFs = parseFloat(getComputedStyle(el).fontSize) || cur;
            if (nowFs >= cap) break;
            const prevFs = el.style.fontSize;
            const nextFs = Math.min(cap, Math.round((nowFs + 0.5) * 2) / 2);
            el.style.fontSize = `${nextFs}px`;
            if (hasSlotOverflow()) {
              el.style.fontSize = prevFs;
              break;
            }
            fitted++;
            step++;
            if (inner.getBoundingClientRect().height >= slotH * 0.74) break;
          }
        }
      } else if (!shrunkAny && kind === "pt-title" && el.clientHeight >= 60) {
        const cur = parseFloat(getComputedStyle(el).fontSize) || 18;
        const cap = 28;
        const slotH = el.clientHeight;
        const textRect = inner.getBoundingClientRect();
        if (cur < cap && textRect.height > 0 && textRect.height < slotH * 0.56) {
          let step = 0;
          while (step < 24) {
            const nowFs = parseFloat(getComputedStyle(el).fontSize) || cur;
            if (nowFs >= cap) break;
            const prevFs = el.style.fontSize;
            const nextFs = Math.min(cap, Math.round((nowFs + 0.5) * 2) / 2);
            el.style.fontSize = `${nextFs}px`;
            if (hasSlotOverflow()) {
              el.style.fontSize = prevFs;
              break;
            }
            fitted++;
            step++;
            if (inner.getBoundingClientRect().height >= slotH * 0.68) break;
          }
        }
      } else if (!shrunkAny && isBodyGrowable && el.clientHeight >= 48) {
        const cur = parseFloat(getComputedStyle(el).fontSize) || 16;
        const cap = 24;
        if (cur < cap) {
          const slotH = el.clientHeight;
          const textRect = inner.getBoundingClientRect();
          if (textRect.height > 0 && textRect.height < slotH * 0.64) {
            let step = 0;
            while (step < 28) {
              const nowFs = parseFloat(getComputedStyle(el).fontSize) || cur;
              if (nowFs >= cap) break;
              const prevFs = el.style.fontSize;
              const nextFs = Math.min(cap, Math.round((nowFs + 0.5) * 2) / 2);
              el.style.fontSize = `${nextFs}px`;
              if (hasSlotOverflow()) {
                el.style.fontSize = prevFs;
                break;
              }
              fitted++;
              step++;
              if (inner.getBoundingClientRect().height >= slotH * 0.76) break;
            }
          }
        }
      }
    }

    // Harmonize sibling pt-title-* and pt-desc-* font sizes after auto-fit so all siblings match exactly
    const harmonizeGroup = (els) => {
      if (els.length < 2) return;
      const minFs = Math.min(...els.map((el) => parseFloat(getComputedStyle(el).fontSize) || 16));
      for (const el of els) {
        const cur = parseFloat(getComputedStyle(el).fontSize) || 16;
        if (Math.abs(cur - minFs) > 0.25) {
          el.style.fontSize = `${minFs}px`;
          fitted++;
        }
      }
    };
    harmonizeGroup(slots.filter((el) => el.getAttribute("data-real-kind") === "pt-title"));
    harmonizeGroup(slots.filter((el) => /^pt-desc-\d+$/.test(el.getAttribute("data-tpl-slot") || el.getAttribute("data-real-slot") || "")));

    // 2-way adaptive fit for injected editorial points list (shrink if overflowing, grow if under-filled)
    const injBox = rootEl.querySelector("[data-real-injected-points='true']");
    if (injBox) {
      const injRows = Array.from(injBox.querySelectorAll("[data-real-injected-row]"));
      const injTitles = Array.from(injBox.querySelectorAll("[data-real-inj-title]"));
      const injDescs = Array.from(injBox.querySelectorAll("[data-real-inj-desc]"));
      const injNums = Array.from(injBox.querySelectorAll("[data-real-inj-num]"));
      const injStats = Array.from(injBox.querySelectorAll("[data-real-inj-stat]"));
      const isHorizontalGrid =
        injBox.getAttribute("data-real-inj-layout") === "grid" ||
        getComputedStyle(injBox).display === "grid";

      // Shrink guard so injected list never clips
      let guard = 0;
      let injShrunk = false;
      while (injBox.scrollHeight > injBox.clientHeight + 2 && guard < 24) {
        const texts = [...injTitles, ...injDescs, ...injNums];
        let changed = false;
        for (const el of texts) {
          const cur = parseFloat(getComputedStyle(el).fontSize) || 14;
          if (cur > 12) {
            el.style.fontSize = `${Math.max(12, Math.round((cur - 0.5) * 2) / 2)}px`;
            el.style.lineHeight = "1.28";
            changed = true;
          }
        }
        const curGap = parseFloat(getComputedStyle(injBox).rowGap || "10") || 10;
        if (curGap > 5) {
          const nextGap = Math.max(5, curGap - 1);
          injBox.style.rowGap = `${nextGap}px`;
          injBox.style.paddingTop = `${nextGap}px`;
          if (!isHorizontalGrid) {
            injRows.forEach((r, ri) => { if (ri > 0) r.style.paddingTop = `${nextGap}px`; });
          }
          changed = true;
        }
        if (!changed) {
          // Compact pass 1: clamp descriptions to 2 lines
          let clampedAny = false;
          for (const d of injDescs) {
            if (d.style.webkitLineClamp !== "2" && d.style.webkitLineClamp !== "1") {
              d.style.display = "-webkit-box";
              d.style.webkitBoxOrient = "vertical";
              d.style.webkitLineClamp = "2";
              d.style.overflow = "hidden";
              clampedAny = true;
            }
          }
          // Compact pass 2: collapse 2-line header rows into 1 inline row & tighten padding
          if (!clampedAny && injBox.getAttribute("data-real-inj-compact") !== "1") {
            injBox.setAttribute("data-real-inj-compact", "1");
            injBox.style.paddingTop = "6px";
            injBox.style.paddingBottom = "4px";
            injBox.style.rowGap = "4px";
            for (const r of injRows) {
              r.style.gap = "2px";
              const hdr = r.firstElementChild;
              if (hdr && hdr.tagName === "DIV") {
                hdr.style.display = "none";
              }
            }
            for (const t of injTitles) {
              t.style.whiteSpace = "nowrap";
              t.style.overflow = "hidden";
              t.style.textOverflow = "ellipsis";
            }
            clampedAny = true;
          }
          // Compact pass 3: clamp descriptions to 1 line for very shallow strips (111–132px high)
          if (!clampedAny) {
            for (const d of injDescs) {
              if (d.style.webkitLineClamp !== "1") {
                d.style.webkitLineClamp = "1";
                d.style.lineHeight = "1.2";
                clampedAny = true;
              }
            }
          }
          if (!clampedAny) break;
        }
        injShrunk = true;
        fitted++;
        guard++;
      }

      // Grow pass when injected box is under-filled (< 76% of clientHeight)
      if (!injShrunk && injRows.length > 0 && injBox.clientHeight >= 80) {
        const stageScale = Math.max(0.01, (rootEl.getBoundingClientRect().width || 1280) / 1280);
        const measureInjContentH = () => {
          const bRect = injBox.getBoundingClientRect();
          const cs = getComputedStyle(injBox);
          const padT = parseFloat(cs.paddingTop) || 0;
          const padB = parseFloat(cs.paddingBottom) || 0;
          let minTop = Infinity;
          let maxBottom = 0;
          for (const r of injRows) {
            const rr = r.getBoundingClientRect();
            const top = (rr.top - bRect.top) / stageScale;
            const bottom = (rr.bottom - bRect.top) / stageScale;
            if (top < minTop) minTop = top;
            if (bottom > maxBottom) maxBottom = bottom;
          }
          if (!Number.isFinite(minTop)) return 0;
          return (maxBottom - minTop) + padT + padB;
        };
        const hasInjOverflow = () => {
          if (injBox.scrollHeight > injBox.clientHeight + 1) return true;
          if (measureInjContentH() > injBox.clientHeight - 4) return true;
          for (const el of injTitles) {
            if (el.scrollWidth > el.clientWidth + 1) return true;
          }
          for (const el of injDescs) {
            if (el.scrollWidth > el.clientWidth + 1) return true;
          }
          for (const el of injNums) {
            if (el.scrollWidth > el.clientWidth + 1) return true;
          }
          for (const el of injStats) {
            if (el.scrollWidth > el.clientWidth + 1) return true;
          }
          return false;
        };

        const boxH = injBox.clientHeight;
        const initContentH = measureInjContentH();
        if (initContentH > 0 && initContentH < boxH * 0.76) {
          const rowCount = injRows.length;
          if (isHorizontalGrid) {
            // Horizontal columns: first loosen line-clamp from 3 → 4 if vertical room allows
            const clampedDescs = injDescs.filter((d) => {
              const lc = parseInt(getComputedStyle(d).webkitLineClamp, 10);
              return Number.isFinite(lc) && lc > 0 && lc < 4;
            });
            if (clampedDescs.length > 0) {
              const prevClamps = clampedDescs.map((d) => d.style.webkitLineClamp);
              clampedDescs.forEach((d) => { d.style.webkitLineClamp = "4"; });
              if (hasInjOverflow()) {
                clampedDescs.forEach((d, i) => { d.style.webkitLineClamp = prevClamps[i]; });
              } else {
                fitted++;
              }
            }
            const titleCap = rowCount >= 4 ? 18.5 : 20;
            const descCap = rowCount >= 4 ? 14.5 : 15.5;
            const statCap = rowCount >= 4 ? 12.5 : 13;
            const padCap = 18;
            let step = 0;
            while (step < 24 && measureInjContentH() < boxH * 0.84) {
              const curTitle = injTitles.length ? (parseFloat(getComputedStyle(injTitles[0]).fontSize) || 15.5) : titleCap;
              const curDesc = injDescs.length ? (parseFloat(getComputedStyle(injDescs[0]).fontSize) || 12.5) : descCap;
              const curStat = injStats.length ? (parseFloat(getComputedStyle(injStats[0]).fontSize) || 11.5) : statCap;
              const curPad = parseFloat(getComputedStyle(injBox).paddingTop) || 12;

              const nextTitle = Math.min(titleCap, Math.round((curTitle + 0.5) * 2) / 2);
              const nextDesc = Math.min(descCap, Math.round((curDesc + 0.5) * 2) / 2);
              const nextStat = Math.min(statCap, Math.round((curStat + 0.25) * 4) / 4);
              const canGrowFont = (injTitles.length && nextTitle > curTitle + 0.01) || (injDescs.length && nextDesc > curDesc + 0.01);
              const nextPad = (!canGrowFont && curPad < padCap) ? Math.min(padCap, curPad + 1) : curPad;

              if (!canGrowFont && nextPad <= curPad + 0.01) break;

              const prevTitleFs = injTitles.map((el) => el.style.fontSize);
              const prevNumFs = injNums.map((el) => el.style.fontSize);
              const prevDescFs = injDescs.map((el) => el.style.fontSize);
              const prevStatFs = injStats.map((el) => el.style.fontSize);
              const prevPad = injBox.style.paddingTop;

              if (injTitles.length && nextTitle > curTitle + 0.01) {
                injTitles.forEach((el) => { el.style.fontSize = `${nextTitle}px`; });
                injNums.forEach((el) => { el.style.fontSize = `${nextTitle}px`; });
              }
              if (injDescs.length && nextDesc > curDesc + 0.01) {
                injDescs.forEach((el) => { el.style.fontSize = `${nextDesc}px`; });
              }
              if (injStats.length && nextStat > curStat + 0.01) {
                injStats.forEach((el) => { el.style.fontSize = `${nextStat}px`; });
              }
              if (nextPad > curPad + 0.01) {
                injBox.style.paddingTop = `${nextPad}px`;
              }

              if (hasInjOverflow()) {
                injTitles.forEach((el, i) => { el.style.fontSize = prevTitleFs[i]; });
                injNums.forEach((el, i) => { el.style.fontSize = prevNumFs[i]; });
                injDescs.forEach((el, i) => { el.style.fontSize = prevDescFs[i]; });
                injStats.forEach((el, i) => { el.style.fontSize = prevStatFs[i]; });
                injBox.style.paddingTop = prevPad;
                break;
              }
              fitted++;
              step++;
            }
          } else {
            // Vertical stack: grow title (cap 24px, 22px for 4+ rows), desc (cap 18px, 16.5px for 4+ rows), then rowGap/paddingTop (cap 26px)
            const titleCap = rowCount >= 4 ? 22 : 24;
            const descCap = rowCount >= 4 ? 16.5 : 18;
            const statCap = rowCount >= 4 ? 13.5 : 14.5;
            const gapCap = 26;
            let step = 0;
            while (step < 40 && measureInjContentH() < boxH * 0.88) {
              const curTitle = injTitles.length ? (parseFloat(getComputedStyle(injTitles[0]).fontSize) || 16.5) : titleCap;
              const curDesc = injDescs.length ? (parseFloat(getComputedStyle(injDescs[0]).fontSize) || 13.5) : descCap;
              const curStat = injStats.length ? (parseFloat(getComputedStyle(injStats[0]).fontSize) || 12) : statCap;
              const curGap = parseFloat(getComputedStyle(injBox).rowGap || "10") || 10;

              const nextTitle = Math.min(titleCap, Math.round((curTitle + 0.5) * 2) / 2);
              const nextDesc = Math.min(descCap, Math.round((curDesc + 0.5) * 2) / 2);
              const nextStat = Math.min(statCap, Math.round((curStat + 0.25) * 4) / 4);
              const canGrowFont = (injTitles.length && nextTitle > curTitle + 0.01) || (injDescs.length && nextDesc > curDesc + 0.01);
              const nextGap = curGap < gapCap && (!canGrowFont || step % 2 === 1) ? Math.min(gapCap, curGap + 1) : curGap;

              if (!canGrowFont && nextGap <= curGap + 0.01) break;

              const prevTitleFs = injTitles.map((el) => el.style.fontSize);
              const prevNumFs = injNums.map((el) => el.style.fontSize);
              const prevDescFs = injDescs.map((el) => el.style.fontSize);
              const prevStatFs = injStats.map((el) => el.style.fontSize);
              const prevGap = injBox.style.rowGap;
              const prevPadTop = injBox.style.paddingTop;
              const prevRowCols = injRows.map((r) => r.style.gridTemplateColumns);
              const prevRowPads = injRows.map((r) => r.style.paddingTop);

              if (injTitles.length && nextTitle > curTitle + 0.01) {
                injTitles.forEach((el) => { el.style.fontSize = `${nextTitle}px`; });
                injNums.forEach((el) => { el.style.fontSize = `${nextTitle}px`; });
                if (nextTitle >= 19) {
                  injRows.forEach((r) => { r.style.gridTemplateColumns = "42px minmax(0,1fr)"; });
                }
              }
              if (injDescs.length && nextDesc > curDesc + 0.01) {
                injDescs.forEach((el) => { el.style.fontSize = `${nextDesc}px`; });
              }
              if (injStats.length && nextStat > curStat + 0.01) {
                injStats.forEach((el) => { el.style.fontSize = `${nextStat}px`; });
              }
              if (nextGap > curGap + 0.01) {
                injBox.style.rowGap = `${nextGap}px`;
                injBox.style.paddingTop = `${nextGap}px`;
                injRows.forEach((r, ri) => { if (ri > 0) r.style.paddingTop = `${nextGap}px`; });
              }

              if (hasInjOverflow()) {
                injTitles.forEach((el, i) => { el.style.fontSize = prevTitleFs[i]; });
                injNums.forEach((el, i) => { el.style.fontSize = prevNumFs[i]; });
                injDescs.forEach((el, i) => { el.style.fontSize = prevDescFs[i]; });
                injStats.forEach((el, i) => { el.style.fontSize = prevStatFs[i]; });
                injBox.style.rowGap = prevGap;
                injBox.style.paddingTop = prevPadTop;
                injRows.forEach((r, i) => {
                  r.style.gridTemplateColumns = prevRowCols[i];
                  if (i > 0) r.style.paddingTop = prevRowPads[i];
                });
                break;
              }
              fitted++;
              step++;
            }
          }
        }
      }
    }

    // Cap subtitle font size strictly below slide title font size
    const titleEl = slots.find((el) => el.getAttribute("data-real-kind") === "title" || el.getAttribute("data-real-slot") === "title");
    const subEl = slots.find((el) => el.getAttribute("data-real-kind") === "sub" || el.getAttribute("data-real-slot") === "sub");
    if (titleEl && subEl) {
      const titleFs = parseFloat(getComputedStyle(titleEl).fontSize) || 0;
      const subFs = parseFloat(getComputedStyle(subEl).fontSize) || 0;
      if (titleFs >= 12 && subFs > titleFs) {
        subEl.style.fontSize = `${Math.max(12, Math.round(titleFs * 0.78))}px`;
        fitted++;
      }
    }

    // Real pixel-level contrast guard: composite root bg + bg images + deco/art PNGs + opaque shapes
    // so text sitting over dark/light PNG boxes (like cv006::1 black square!) is ALWAYS readable!
    try {
      const bgImg = rootEl.querySelector("img[data-real-bg='true']");
      const decoImgs = Array.from(rootEl.querySelectorAll("img[data-real-deco='true']"));
      const shapeNodes = Array.from(rootEl.querySelectorAll("[data-real-shape]"));
      const hasAnyVisualBg = Boolean((bgImg && bgImg.complete && bgImg.naturalWidth > 0) || decoImgs.some((im) => im.complete && im.naturalWidth > 0) || shapeNodes.length > 0);
      if (hasAnyVisualBg && typeof document !== "undefined") {
        const cvs = document.createElement("canvas");
        cvs.width = 64; cvs.height = 36;
        const ctx2 = cvs.getContext("2d");
        if (ctx2) {
          const rootBgParsed = parseColor(getComputedStyle(rootEl).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 };
          ctx2.fillStyle = `rgb(${rootBgParsed.r},${rootBgParsed.g},${rootBgParsed.b})`;
          ctx2.fillRect(0, 0, 64, 36);
          if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
            ctx2.drawImage(bgImg, 0, 0, 64, 36);
          }
          // Paint frosted/vignette background scrim over bgImg so contrast sampling matches actual visible cover tone!
          const bgScrimEl = rootEl.querySelector("[data-real-bg-scrim='true']");
          if (bgScrimEl) {
            const scBg = String(getComputedStyle(bgScrimEl).backgroundImage || getComputedStyle(bgScrimEl).backgroundColor || "");
            const scAvg = extractAverageColorFromCss(scBg) || parseColor(scBg);
            if (scAvg && (scAvg.a ?? 1) > 0.05) {
              ctx2.fillStyle = `rgba(${scAvg.r},${scAvg.g},${scAvg.b},${clamp(scAvg.a ?? 1, 0, 1)})`;
              ctx2.fillRect(0, 0, 64, 36);
            }
          }
          // Paint opaque shapes and deco/bg-art PNGs onto the tiny 64x36 sampling canvas in z-order
          const bgLayers = [];
          for (const se of shapeNodes) {
            if (se.hasAttribute("data-real-hollow")) continue;
            const sr = getComputedStyle(se);
            const rawBg = parseColor(sr.backgroundColor);
            const pEl = se.querySelector("path[fill]");
            const pD = pEl?.getAttribute("d") || "";
            if (pD && (pD.match(/M/gi) || []).length >= 2) continue;
            const pathFill = pEl?.getAttribute("fill") || "";
            const bgRgb = (rawBg && rawBg.a >= 0.05) ? rawBg : (pathFill && !/^(?:none|transparent|url\()/i.test(pathFill) ? parseColor(pathFill) : null);
            const op = parseFloat(sr.opacity || "1");
            if (bgRgb && bgRgb.a * op >= 0.55) {
              bgLayers.push({
                kind: "shape",
                z: parseInt(se.style.zIndex || "1", 10) || 1,
                x: parseFloat(se.style.left) || 0,
                y: parseFloat(se.style.top) || 0,
                w: parseFloat(se.style.width) || 0,
                h: parseFloat(se.style.height) || 0,
                color: `rgba(${bgRgb.r},${bgRgb.g},${bgRgb.b},${clamp(bgRgb.a * op, 0, 1)})`
              });
            }
          }
          for (const im of decoImgs) {
            if (!im.complete || !im.naturalWidth) continue;
            bgLayers.push({
              kind: "img",
              z: parseInt(im.style.zIndex || "2", 10) || 2,
              x: parseFloat(im.style.left) || 0,
              y: parseFloat(im.style.top) || 0,
              w: parseFloat(im.style.width) || 0,
              h: parseFloat(im.style.height) || 0,
              el: im
            });
          }
          bgLayers.sort((a, b) => a.z - b.z);
          for (const ly of bgLayers) {
            const dx = (ly.x / 1280) * 64, dy = (ly.y / 720) * 36, dw = (ly.w / 1280) * 64, dh = (ly.h / 720) * 36;
            if (dw <= 0 || dh <= 0) continue;
            if (ly.kind === "shape") {
              ctx2.fillStyle = ly.color;
              ctx2.fillRect(dx, dy, dw, dh);
            } else {
              try { ctx2.drawImage(ly.el, dx, dy, dw, dh); } catch {}
            }
          }

          for (const el of slots) {
            const sx = parseFloat(el.style.left) || 0;
            const sy = parseFloat(el.style.top) || 0;
            const sw = parseFloat(el.style.width) || 0;
            const sh = parseFloat(el.style.height) || 0;
            const x0 = clamp(Math.floor((sx / 1280) * 64), 0, 63);
            const y0 = clamp(Math.floor((sy / 720) * 36), 0, 35);
            const cw = clamp(Math.ceil((sw / 1280) * 64), 1, 64 - x0);
            const ch = clamp(Math.ceil((sh / 720) * 36), 1, 36 - y0);
            const data = ctx2.getImageData(x0, y0, cw, ch).data;
            let rSum = 0, gSum = 0, bSum = 0, cnt = 0;
            for (let k = 0; k < data.length; k += 4) { rSum += data[k]; gSum += data[k + 1]; bSum += data[k + 2]; cnt++; }
            if (cnt > 0) {
              const effRgb = { r: rSum / cnt, g: gSum / cnt, b: bSum / cnt, a: 1 };
              const fgRgb = parseColor(getComputedStyle(el).color);
              if (fgRgb && contrastRatioRgb(fgRgb, effRgb) < 4.5) {
                const dk = { r: 15, g: 23, b: 42, a: 1 };
                const lt = { r: 255, g: 255, b: 255, a: 1 };
                el.style.color = contrastRatioRgb(lt, effRgb) >= contrastRatioRgb(dk, effRgb) ? "#FFFFFF" : "#0F172A";
              }
            }
          }
          // Re-check fallbackCard local pixel contrast per text/button node (handles cards straddling light+dark areas like cv005::6/12, cv031::2/7, cv034::8!)
          const fbRootRect = rootEl.getBoundingClientRect();
          const fbScale = Math.max(0.01, (fbRootRect.width || 1280) / 1280);
          for (const fbEl of rootEl.querySelectorAll("[data-real-fallback-card='true']")) {
            const dk = { r: 15, g: 23, b: 42, a: 1 };
            const lt = { r: 255, g: 255, b: 255, a: 1 };
            const sampleRectAvg = (rx, ry, rw, rh) => {
              const x0 = clamp(Math.floor((rx / 1280) * 64), 0, 63);
              const y0 = clamp(Math.floor((ry / 720) * 36), 0, 35);
              const cw = clamp(Math.ceil((rw / 1280) * 64), 1, 64 - x0);
              const ch = clamp(Math.ceil((rh / 720) * 36), 1, 36 - y0);
              const d = ctx2.getImageData(x0, y0, cw, ch).data;
              let rs = 0, gs = 0, bs = 0, cnt = 0;
              for (let k = 0; k < d.length; k += 4) { rs += d[k]; gs += d[k + 1]; bs += d[k + 2]; cnt++; }
              return cnt > 0 ? { r: rs / cnt, g: gs / cnt, b: bs / cnt, a: 1 } : null;
            };
            const cardEff = sampleRectAvg(parseFloat(fbEl.style.left) || 0, parseFloat(fbEl.style.top) || 0, parseFloat(fbEl.style.width) || 0, parseFloat(fbEl.style.height) || 0);
            if (cardEff) {
              const isDarkCard = contrastRatioRgb(lt, cardEff) >= contrastRatioRgb(dk, cardEff);
              fbEl.style.borderColor = isDarkCard ? "rgba(248,243,221,0.28)" : "rgba(15,23,42,0.22)";
              fbEl.style.background = isDarkCard ? "rgba(248,243,221,0.06)" : "rgba(15,23,42,0.04)";
            }
            for (const node of fbEl.querySelectorAll("div, span, button")) {
              if (node.children.length > 0 && node.tagName !== "BUTTON") continue;
              const nr = node.getBoundingClientRect();
              const effRgb = sampleRectAvg((nr.left - fbRootRect.left) / fbScale, (nr.top - fbRootRect.top) / fbScale, Math.max(4, nr.width / fbScale), Math.max(4, nr.height / fbScale));
              if (!effRgb) continue;
              const isDarkFb = contrastRatioRgb(lt, effRgb) >= contrastRatioRgb(dk, effRgb);
              const ink = isDarkFb ? "#F8F3DD" : "#0F172A";
              const mut = isDarkFb ? "#E2E8F0" : "#1E293B";
              const bd = isDarkFb ? "rgba(248,243,221,0.34)" : "rgba(15,23,42,0.28)";
              const fg = parseColor(getComputedStyle(node).color);
              if (fg && contrastRatioRgb(fg, effRgb) < 4.5) {
                node.style.color = node.tagName === "BUTTON" ? ink : (node.style.fontWeight === "700" ? ink : mut);
                if (node.tagName === "BUTTON") node.style.borderColor = bd;
              }
            }
          }
          // Also guard EACH injected points text node individually against its own exact background pixels
          // (fixing localized dark/light patches behind individual rows like cv005, cv009, cv024, cv033, cv040, cv050!)
          const injContrastBox = rootEl.querySelector("[data-real-injected-points='true']");
          if (injContrastBox) {
            const boxRect = rootEl.getBoundingClientRect();
            const sScale = Math.max(0.01, (boxRect.width || 1280) / 1280);
            const dk = { r: 15, g: 23, b: 42, a: 1 };
            const lt = { r: 255, g: 255, b: 255, a: 1 };
            for (const tEl of injContrastBox.querySelectorAll("[data-real-inj-title], [data-real-inj-desc], [data-real-inj-num], [data-real-inj-stat]")) {
              const tr = tEl.getBoundingClientRect();
              const tx = (tr.left - boxRect.left) / sScale;
              const ty = (tr.top - boxRect.top) / sScale;
              const tw = Math.max(4, tr.width / sScale);
              const th = Math.max(4, tr.height / sScale);
              const x0 = clamp(Math.floor((tx / 1280) * 64), 0, 63);
              const y0 = clamp(Math.floor((ty / 720) * 36), 0, 35);
              const cw = clamp(Math.ceil((tw / 1280) * 64), 1, 64 - x0);
              const ch = clamp(Math.ceil((th / 720) * 36), 1, 36 - y0);
              const idata = ctx2.getImageData(x0, y0, cw, ch).data;
              let rSum = 0, gSum = 0, bSum = 0, cnt = 0;
              for (let k = 0; k < idata.length; k += 4) { rSum += idata[k]; gSum += idata[k + 1]; bSum += idata[k + 2]; cnt++; }
              if (cnt > 0) {
                const effRgb = { r: rSum / cnt, g: gSum / cnt, b: bSum / cnt, a: 1 };
                const isDarkEff = contrastRatioRgb(lt, effRgb) >= contrastRatioRgb(dk, effRgb);
                const fgRgb = parseColor(getComputedStyle(tEl).color);
                if (fgRgb && contrastRatioRgb(fgRgb, effRgb) < 4.5) {
                  if (tEl.hasAttribute("data-real-inj-desc")) tEl.style.color = isDarkEff ? "#F1F5F9" : "#1E293B";
                  else if (tEl.hasAttribute("data-real-inj-num") || tEl.hasAttribute("data-real-inj-stat")) tEl.style.color = isDarkEff ? "#FDE68A" : "#451A03";
                  else tEl.style.color = isDarkEff ? "#FFFFFF" : "#0F172A";
                }
              }
            }
          }
        }
      }
    } catch {}

    rootEl.setAttribute("data-real-fitted", "true");
    rootEl.setAttribute("data-tpl-fitted", "true");
    return fitted;
  }

  function fit(slideRoot) {
    if (!slideRoot || slideRoot.nodeType !== 1) return { fitted: 0 };
    const targets = [];
    if (slideRoot.hasAttribute("data-real-pptx")) {
      targets.push(slideRoot);
    } else {
      targets.push(...slideRoot.querySelectorAll("[data-real-pptx='true']"));
    }
    if (!targets.length) return { fitted: 0 };
    let total = 0;
    for (const el of targets) {
      total += fitSingleSlide(el);
    }
    return { fitted: total };
  }

  root.RealPptxRenderer = {
    renderSlide,
    fit
  };
})(typeof window !== "undefined" ? window : globalThis);
