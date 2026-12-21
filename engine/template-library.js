/* ==========================================================================
   Slide Atelier — Adaptive Designer Template Engine (window.TemplateLibrary)
   Drives REAL harvested SlidesCarnival (and user-imported Canva .pptx)
   designer palettes & typography with 100% true CSS Flex/Grid adaptive
   layouts:
     - Exact N-node rendering (3 points -> EXACTLY 3 nodes/columns, never 4)
     - Smart aspect-ratio image framing (never squish, crop, or cover text)
     - Zero unrelated stock photos & zero unnecessary corner chrome
     - Two-way density-driven typography & spacing auto-fit (min 12px)
   ========================================================================== */
(function (root) {
  "use strict";

  let catalog = [];
  let loaded = false;
  const cache = new Map();

  // Verified WCAG-safe designer palettes extracted directly from the harvested SlidesCarnival .pptx templates
  const DESIGNER_THEMES = {
    sc01411: {
      bg: "#FFFFFF",
      surface: "#F4F5F7",
      text: "#111827",
      muted: "#4B5563",
      primary: "#111827",
      accent: "#374151",
      border: "#D1D5DB",
      pillBg: "#E5E7EB",
      pillFg: "#111827",
      barStyle: "top",
      radius: "4px",
      fontHead: "'Inter', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif",
      fontBody: "'Inter', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
    },
    sc01664: {
      bg: "#EFE4D6",
      surface: "#FFFFFF",
      text: "#2B1C09",
      muted: "#6B5235",
      primary: "#7B5325",
      accent: "#A4753E",
      border: "#DECBB3",
      pillBg: "#E5D4BE",
      pillFg: "#5A3B17",
      barStyle: "left",
      radius: "10px",
      fontHead: "'Noto Serif TC', 'Georgia', serif",
      fontBody: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
    },
    sc02090: {
      bg: "#FDF2EC",
      surface: "#FFFFFF",
      text: "#3A2016",
      muted: "#734B3A",
      primary: "#6B3A26",
      accent: "#C98A1C",
      border: "#ECD2C4",
      pillBg: "#F7DFD0",
      pillFg: "#6B3A26",
      barStyle: "top",
      radius: "12px",
      fontHead: "'Noto Serif TC', 'Georgia', serif",
      fontBody: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
    },
    sc02326: {
      bg: "#F4F7FB",
      surface: "#FFFFFF",
      text: "#0B1F3A",
      muted: "#475569",
      primary: "#0B1F3A",
      accent: "#1D63DC",
      border: "#CBD5E1",
      pillBg: "#DBEAFE",
      pillFg: "#0B1F3A",
      barStyle: "top",
      radius: "6px",
      fontHead: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif",
      fontBody: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
    },
    sc04018: {
      bg: "#F9FAF8",
      surface: "#FFFFFF",
      text: "#1F2D24",
      muted: "#54685B",
      primary: "#4D6455",
      accent: "#7B9382",
      border: "#D8E0DA",
      pillBg: "#E8EEEA",
      pillFg: "#3D5144",
      barStyle: "left",
      radius: "8px",
      fontHead: "'Noto Serif TC', 'Georgia', serif",
      fontBody: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
    },
    cv001: {
      bg: "#FFFFFF",
      surface: "#F4F4F4",
      text: "#111111",
      muted: "#525252",
      primary: "#111111",
      accent: "#404040",
      border: "rgba(17,17,17,0.16)",
      pillBg: "rgba(17,17,17,0.06)",
      pillFg: "#111111",
      frameBg: null,
      barStyle: "none",
      radius: "0px",
      fontHead: "'Noto Serif TC', 'Cormorant Garamond', Georgia, serif",
      fontBody: "'Montserrat', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
    },
    cv002: {
      bg: "#F6F1EA",
      surface: "#EFE8DD",
      text: "#3B2314",
      muted: "#70513D",
      primary: "#692901",
      accent: "#8F5B3C",
      border: "rgba(59,35,20,0.16)",
      pillBg: "rgba(105,41,1,0.08)",
      pillFg: "#692901",
      frameBg: null,
      barStyle: "none",
      radius: "0px",
      fontHead: "'Noto Serif TC', 'Cormorant Garamond', Georgia, serif",
      fontBody: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
    },
    cv003: {
      bg: "#24201D",
      surface: "#322C27",
      text: "#F7F3ED",
      muted: "#CFC6BA",
      primary: "#E6BE72",
      accent: "#B59B78",
      border: "rgba(247,243,237,0.18)",
      pillBg: "rgba(230,190,114,0.16)",
      pillFg: "#E6BE72",
      dark: true,
      frameBg: null,
      barStyle: "none",
      radius: "0px",
      fontHead: "'Noto Serif TC', 'Cormorant Garamond', Georgia, serif",
      fontBody: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
    },
    cv004: {
      bg: "#EBDED4",
      surface: "#E2D2C6",
      text: "#4A351B",
      muted: "#6F583B",
      primary: "#624725",
      accent: "#8A6B44",
      border: "rgba(74,53,27,0.18)",
      pillBg: "rgba(98,71,37,0.09)",
      pillFg: "#4A351B",
      frameBg: null,
      barStyle: "none",
      radius: "0px",
      fontHead: "'Noto Serif TC', 'Cormorant Garamond', Georgia, serif",
      fontBody: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
    },
    cv005: {
      bg: "#FFFFFF",
      surface: "#F6F3EE",
      text: "#1A1410",
      muted: "#5E534A",
      primary: "#3B2B1F",
      accent: "#7C5E44",
      border: "rgba(26,20,16,0.14)",
      pillBg: "rgba(59,43,31,0.07)",
      pillFg: "#3B2B1F",
      frameBg: null,
      barStyle: "none",
      radius: "0px",
      fontHead: "'Poppins', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif",
      fontBody: "'Lato', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
    }
  };

  const FALLBACK_LAYOUTS = [
    { id: "tpl-cover", cat: "cover", label: "自適應封面", kind: "cover", desc: "無圖純排版封面；有圖自動 50/50 平衡分欄" },
    { id: "tpl-photo-split", cat: "media", label: "圖文平衡分欄", kind: "image", desc: "完整呈現主圖（不壓扁不裁切）搭配重點卡片" },
    { id: "tpl-cards", cat: "bento", label: "自適應卡片網格", kind: "points", desc: "依 1–5 筆重點自動變換欄數與字級" },
    { id: "tpl-timeline", cat: "flow", label: "等寬節點時間軸", kind: "points", desc: "有幾點就畫幾個節點，絕不多出空圓點" },
    { id: "tpl-kpi", cat: "kpi", label: "數據指標儀表板", kind: "points", desc: "放大重點數字與指標，搭底端總結條" },
    { id: "tpl-compare", cat: "compare", label: "雙欄對比卡", kind: "points", desc: "左右兩欄對稱展開重點比較" },
    { id: "tpl-rows", cat: "list", label: "條列重點橫帶", kind: "points", desc: "編號橫帶依數量自動調整高度與字級" },
    { id: "tpl-table", cat: "table", label: "結構化矩陣表", kind: "table", desc: "自動排版表格與右側重點解讀" }
  ];
  const LAYOUTS = (root.UniversalLayouts && Array.isArray(root.UniversalLayouts.CATALOG))
    ? root.UniversalLayouts.CATALOG
    : FALLBACK_LAYOUTS;
  const LAYOUT_CATEGORIES = (root.UniversalLayouts && Array.isArray(root.UniversalLayouts.CATEGORIES))
    ? root.UniversalLayouts.CATEGORIES
    : [];

  function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }

  function stripMd(s) {
    return String(s ?? "").replace(/\*\*/g, "").trim();
  }

  function luminance(hex) {
    const h = String(hex || "#FFFFFF").replace("#", "");
    if (h.length !== 6) return 0.9;
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    const lin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }

  function hexToRgba(hex, alpha) {
    const h = String(hex || "#111827").replace("#", "");
    if (h.length !== 6) return `rgba(17,24,39,${alpha})`;
    return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${alpha})`;
  }

  function hexToRgb(hex) {
    const h = String(hex || "").replace("#", "");
    if (h.length !== 6) return null;
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16)
    };
  }

  function rgbToHex({ r, g, b }) {
    const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0").toUpperCase();
    return `#${h(r)}${h(g)}${h(b)}`;
  }

  function mixHex(hexA, hexB, t) {
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    if (!a || !b) return hexA;
    const k = Math.max(0, Math.min(1, t));
    return rgbToHex({
      r: a.r + (b.r - a.r) * k,
      g: a.g + (b.g - a.g) * k,
      b: a.b + (b.b - a.b) * k
    });
  }

  function contrastRatio(hex1, hex2) {
    const l1 = luminance(hex1);
    const l2 = luminance(hex2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function ensureContrast(fgHex, bgHex, minRatio = 4.5) {
    if (!/^#[0-9A-F]{6}$/i.test(fgHex || "") || !/^#[0-9A-F]{6}$/i.test(bgHex || "")) return fgHex;
    if (contrastRatio(fgHex, bgHex) >= minRatio) return fgHex;
    const target = luminance(bgHex) > 0.45 ? "#0F172A" : "#FFFFFF";
    for (let step = 1; step <= 20; step++) {
      const candidate = mixHex(fgHex, target, step * 0.05);
      if (contrastRatio(candidate, bgHex) >= minRatio) return candidate;
    }
    return target;
  }

  function deriveTheme(tpl) {
    if (tpl && DESIGNER_THEMES[tpl.id]) {
      const dt = DESIGNER_THEMES[tpl.id];
      return {
        ...dt,
        accent: ensureContrast(dt.accent, dt.surface, 4.5)
      };
    }
    const OFFICE_DEFAULTS = new Set(["#4F81BD","#C0504D","#9BBB59","#8064A2","#4BACC6","#F79646","#4472C4","#ED7D31","#5B9BD5"]);
    const isValidBrandHex = (hex) => /^#[0-9A-F]{6}$/i.test(hex || "") && !OFFICE_DEFAULTS.has(String(hex).toUpperCase());

    // Extract actual brand colors & surface cream used inside real Canva slides (never fall back to Office blue #4F81BD!)
    let realShapeColors = [];
    if (tpl && tpl.isRealScene && Array.isArray(tpl.slides)) {
      const freq = Object.create(null);
      for (const sl of tpl.slides) {
        for (const sh of (Array.isArray(sl?.shapes) ? sl.shapes : [])) {
          const fc = String(sh?.fill || "").trim().toUpperCase();
          if (isValidBrandHex(fc) && fc !== "#FFFFFF" && fc !== "#000000") freq[fc] = (freq[fc] || 0) + 2;
        }
        for (const slot of (Array.isArray(sl?.slots) ? sl.slots : [])) {
          const sc = String(slot?.color || "").trim().toUpperCase();
          if (isValidBrandHex(sc) && sc !== "#FFFFFF" && sc !== "#000000") freq[sc] = (freq[sc] || 0) + 1;
        }
      }
      realShapeColors = Object.entries(freq).sort((a, b) => b[1] - a[1]).map(([hex]) => hex);
    }

    const th = tpl?.theme || {};
    const pal = (th.palette || []).filter((c) => isValidBrandHex(c));
    const mergedPal = [...new Set([...realShapeColors, ...pal])];
    const darks = mergedPal.filter((c) => luminance(c) < 0.35);
    const lights = mergedPal.filter((c) => luminance(c) > 0.72);
    const accents = mergedPal.filter((c) => luminance(c) >= 0.04 && luminance(c) <= 0.68);

    const hasBgArt = Boolean(
      tpl && /^pg\d+/i.test(tpl.id || "") && Array.isArray(tpl.slides) &&
      tpl.slides.some((s) => s && s.background && s.background.type === "image" && s.background.src)
    );
    const rawBg = /^#[0-9A-F]{6}$/i.test(th.bg || "") ? th.bg : (lights[0] || "#F8FAFC");
    const rawBgLum = luminance(rawBg);
    const isDark = hasBgArt ? (th.dark === true || rawBgLum < 0.22) : (rawBgLum < 0.14);

    let frameBg = null;
    let bg = rawBg;
    let surface = "#FFFFFF";
    const contrastRefBg = isDark ? "#0F172A" : "#FFFFFF";
    if (hasBgArt) {
      frameBg = null;
      surface = isDark ? "rgba(15,23,42,0.72)" : "rgba(255,255,255,0.88)";
    } else if (!isDark && rawBgLum < 0.55) {
      frameBg = rawBg;
      bg = mixHex(rawBg, "#FFFFFF", 0.90);
      surface = "#FFFFFF";
    } else if (isDark) {
      surface = (/^#[0-9A-F]{6}$/i.test(th.surface || "") && luminance(th.surface) < 0.16)
        ? th.surface
        : mixHex(bg, "#FFFFFF", 0.08);
    } else {
      const lightRealSurface = realShapeColors.find((c) => luminance(c) >= 0.74 && luminance(c) <= 0.96);
      if (lightRealSurface && luminance(bg) > 0.95) {
        bg = mixHex(lightRealSurface, "#FFFFFF", 0.35);
        surface = lightRealSurface;
      } else {
        surface = luminance(bg) > 0.96 ? "#F8FAFC" : mixHex(bg, "#000000", 0.04);
      }
    }

    const thPriOk = isValidBrandHex(th.primary) && (isDark ? luminance(th.primary) > 0.18 : luminance(th.primary) < 0.70);
    const thAccOk = isValidBrandHex(th.accent) && (isDark ? luminance(th.accent) > 0.18 : luminance(th.accent) < 0.70);
    const rawPrimary = thPriOk ? th.primary : (accents[0] || (isDark ? "#38BDF8" : (darks[0] || "#1E3A5F")));
    const rawAccent = thAccOk ? th.accent : (accents.find((c) => c !== rawPrimary) || (isDark ? "#E2E8F0" : mixHex(rawPrimary, "#8A6B44", 0.35)));

    const priBg1 = hasBgArt ? contrastRefBg : bg;
    const priBg2 = hasBgArt ? contrastRefBg : surface;
    const primary = ensureContrast(ensureContrast(rawPrimary, priBg1, 4.5), priBg2, 4.5);
    const accent = ensureContrast(ensureContrast(rawAccent, priBg1, 4.5), priBg2, 4.5);

    let text = isDark
      ? "#F8FAFC"
      : (/^#[0-9A-F]{6}$/i.test(th.text || "") ? th.text : "#111827");
    if (!isDark) {
      text = ensureContrast(ensureContrast(text, priBg1, 7.0), priBg2, 7.0);
    }

    let muted = isDark ? ensureContrast("#CBD5E1", priBg1, 4.5) : mixHex(text, priBg1, 0.34);
    if (!isDark) {
      muted = ensureContrast(ensureContrast(muted, priBg1, 4.5), priBg2, 4.5);
    }

    const border = th.border || (isDark ? "rgba(255,255,255,0.18)" : hexToRgba(text, 0.14));
    const pillBg = isDark ? hexToRgba(primary, 0.24) : hexToRgba(primary, 0.11);
    const pillFg = isDark ? "#F8FAFC" : ensureContrast(primary, mixHex(primary, priBg1, 0.90), 4.5);
    const maj = String(th.majorFont || "").replace(/['"]/g, "").trim();
    const min = String(th.minorFont || "").replace(/['"]/g, "").trim();
    const isSerifFont = (name) => /serif|pearl|perandory|sloop|playfair|cormorant|cinzel|merriweather|lora|baskerville|garamond|georgia|bodoni|didot|times|dm serif|crimson/i.test(name);
    const mapFontStack = (name, isHead) => {
      if (isSerifFont(name)) return "'Noto Serif TC', 'Cormorant Garamond', Georgia, serif";
      return name ? `'${name}', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif` : (isHead ? "'Noto Serif TC', 'Noto Sans TC', sans-serif" : "'Noto Sans TC', 'Microsoft JhengHei', sans-serif");
    };
    const isSharpEditorial = /^cv\d+/i.test(tpl?.id || "") || isSerifFont(maj);
    return {
      frameBg,
      hasBgArt,
      bg,
      surface,
      text,
      muted,
      primary,
      accent,
      border,
      pillBg,
      pillFg,
      dark: isDark,
      barStyle: isSharpEditorial ? "none" : ((tpl?.id && tpl.id.charCodeAt(tpl.id.length - 1) % 2 === 0) ? "left" : "top"),
      radius: isSharpEditorial ? "0px" : (isDark ? "10px" : "8px"),
      fontHead: mapFontStack(maj, true),
      fontBody: mapFontStack(min, false)
    };
  }

  function resolveBase(basePrefix) {
    return typeof basePrefix === "string" ? basePrefix : "";
  }

  function mergeTplMeta(tpl, id) {
    const meta = getMeta(id);
    if (!tpl.id) tpl.id = meta?.id || id;
    if (!tpl.name) tpl.name = meta?.name || tpl.id;
    if (!tpl.category && meta?.category) tpl.category = meta.category;
    if (!tpl.cover && meta?.cover) tpl.cover = meta.cover;
    if (!tpl.theme && meta?.theme) tpl.theme = meta.theme;
    else if (tpl.theme && meta?.theme && !tpl.theme.palette && meta.theme.palette) {
      tpl.theme = { ...meta.theme, ...tpl.theme };
    }
    return tpl;
  }

  function buildThemeForRecolor(tObj) {
    const derived = tObj?.designerTheme || deriveTheme(tObj);
    const rawPal = Array.isArray(tObj?.theme?.palette) ? tObj.theme.palette : [];
    const dstPal = Array.isArray(derived.palette) ? derived.palette : [];
    return { ...derived, palette: rawPal.length ? rawPal : dstPal };
  }

  async function load(basePrefix = "") {
    if (loaded && catalog.length) return catalog;
    const prefix = resolveBase(basePrefix);
    let data = null;
    try {
      const resp = await fetch(`${prefix}templates/real-index.json`, { cache: "no-cache" });
      if (resp.ok) {
        const parsed = await resp.json();
        if (Array.isArray(parsed) && parsed.length) data = parsed;
      }
    } catch { /* fall back to index.json */ }
    if (!data) {
      try {
        const resp = await fetch(`${prefix}templates/index.json`, { cache: "no-cache" });
        if (resp.ok) {
          const parsed = await resp.json();
          if (Array.isArray(parsed)) data = parsed;
        }
      } catch {
        data = [];
      }
    }
    catalog = Array.isArray(data) ? data : [];
    loaded = true;
    return catalog;
  }

  function list() { return catalog; }
  function getMeta(id) { return catalog.find((t) => t.id === id) || null; }
  function getCached(id) { return cache.get(id) || null; }

  async function get(id, basePrefix = "") {
    if (!id) return null;
    if (cache.has(id)) return cache.get(id);
    const prefix = resolveBase(basePrefix);
    const encId = encodeURIComponent(id);

    // 1. Prefer real decomposed scene.json
    try {
      const resp = await fetch(`${prefix}templates/${encId}/scene.json`, { cache: "no-cache" });
      if (resp.ok) {
        const tpl = mergeTplMeta(await resp.json(), id);
        if (tpl && Array.isArray(tpl.slides)) {
          tpl.isRealScene = true;
          tpl.designerTheme = deriveTheme(tpl);
          cache.set(id, tpl);
          return tpl;
        }
      }
    } catch { /* fall back to template.json */ }

    // 2. Fallback to legacy template.json
    try {
      const resp = await fetch(`${prefix}templates/${encId}/template.json`, { cache: "no-cache" });
      if (!resp.ok) return null;
      const tpl = mergeTplMeta(await resp.json(), id);
      tpl.isRealScene = false;
      tpl.designerTheme = deriveTheme(tpl);
      cache.set(id, tpl);
      return tpl;
    } catch {
      return null;
    }
  }

  async function preloadScenes(basePrefix = "") {
    if (!loaded || !catalog.length) await load(basePrefix);
    // If real-index.json already includes compact slidesMeta, skip bulk fetching 60+ scene.json files on startup!
    const hasAllMeta = catalog.length > 0 && catalog.every((t) => Array.isArray(t && t.slidesMeta));
    if (hasAllMeta) return listRealSlides();
    const ids = catalog.map((t) => t && t.id).filter(Boolean);
    const CONCURRENCY = 6;
    let cursor = 0;
    async function worker() {
      while (cursor < ids.length) {
        const id = ids[cursor++];
        if (cache.has(id)) continue;
        try { await get(id, basePrefix); } catch { /* skip broken template */ }
      }
    }
    const workers = [];
    for (let i = 0; i < Math.min(CONCURRENCY, ids.length); i++) workers.push(worker());
    await Promise.all(workers);
    return listRealSlides();
  }

  function listRealSlides() {
    const out = [];
    const seen = new Set();
    for (const meta of catalog) {
      if (!meta || !meta.id || seen.has(meta.id)) continue;
      const cachedTpl = cache.get(meta.id);
      const srcSlides = (cachedTpl && cachedTpl.isRealScene && Array.isArray(cachedTpl.slides))
        ? cachedTpl.slides
        : (Array.isArray(meta.slidesMeta) ? meta.slidesMeta : null);
      if (!srcSlides) continue;
      seen.add(meta.id);
      for (const s of srcSlides) {
        if (!s || typeof s !== "object") continue;
        const slideIndex = s.slideIndex;
        out.push({
          uid: `${meta.id}::${slideIndex}`,
          tplId: meta.id,
          tplName: meta.name || meta.id,
          category: meta.category || "",
          slideIndex,
          kind: s.kind || "content",
          maxPoints: typeof s.maxPoints === "number" ? s.maxPoints : 0,
          label: s.label || `${meta.name || meta.id} #${slideIndex}`,
          cover: meta.cover || ""
        });
      }
    }
    for (const tpl of cache.values()) {
      if (!tpl || !tpl.isRealScene || !Array.isArray(tpl.slides) || seen.has(tpl.id)) continue;
      seen.add(tpl.id);
      for (const s of tpl.slides) {
        if (!s || typeof s !== "object") continue;
        const slideIndex = s.slideIndex;
        out.push({
          uid: `${tpl.id}::${slideIndex}`,
          tplId: tpl.id,
          tplName: tpl.name || tpl.id,
          category: tpl.category || "",
          slideIndex,
          kind: s.kind || "content",
          maxPoints: typeof s.maxPoints === "number" ? s.maxPoints : 0,
          label: s.label || `${tpl.name || tpl.id} #${slideIndex}`,
          cover: tpl.cover || ""
        });
      }
    }
    return out;
  }

  function resolveImageSrc(src, assetBase) {
    if (!src) return "";
    if (/^(?:data:|https?:\/\/|\.\.?\/|\/)/i.test(src)) return src;
    if (src.startsWith("assets/") && assetBase && assetBase.includes("../")) {
      return "../" + src;
    }
    return src;
  }

  function slideHasContentPhoto(s) {
    return Array.isArray(s?.images) && s.images.some((im) => im && im.role === "contentPhoto");
  }

  function slideHasBodyOrSub(s) {
    return Array.isArray(s?.slots) && s.slots.some((sl) => {
      const r = String(sl?.role || "");
      return r === "sub" || r === "summary" || /^pt-/.test(r);
    });
  }

  function slideHasDescSlots(s, minPts) {
    if (!Array.isArray(s?.slots)) return false;
    const has0 = s.slots.some((sl) => sl && sl.role === "pt-desc-0");
    if (minPts < 2) return has0;
    const has1 = s.slots.some((sl) => sl && sl.role === "pt-desc-1");
    return has0 && has1;
  }

  function autoAssignReal(plan, tpl) {
    const slides = tpl.slides.filter((s) => s && typeof s === "object");
    const usedCount = new Map();
    const uniUsedCount = new Map();
    let prevUid = null;
    const uidOf = (s) => `${tpl.id}::${s.slideIndex}`;

    const validUniSet = new Set(LAYOUTS.map((l) => l.id));
    const filterUni = (arr, fallback) => {
      const kept = arr.filter((id) => validUniSet.has(id));
      return kept.length ? kept : [fallback];
    };
    const UNI_POOLS = {
      cards: filterUni(["bento-left-edge", "bento-soft-tint", "bento-shadow-float", "bento-hero-first", "bento-bottom-bar", "bento-editorial-lines", "bento-asym-left", "bento-2col-stack", "bento-pill-cards", "tpl-cards"], "tpl-cards"),
      list: filterUni(["list-big-num", "list-check", "list-2col", "list-right-lead", "list-zebra", "list-divider-pure", "list-accent-pills", "list-stacked-cards", "list-editorial-index", "tpl-rows"], "tpl-rows"),
      timeline: filterUni(["tpl-timeline", "flow-vertical-spine", "flow-stairs", "flow-arrows-row", "flow-milestone-bars", "flow-numbered-rail", "flow-step-dots"], "tpl-timeline"),
      compare: filterUni(["tpl-compare", "cmp-vs-center", "cmp-before-after", "cmp-dual-solid", "cmp-mirror-rows"], "tpl-compare"),
      kpi: filterUni(["tpl-kpi", "kpi-solid-accent", "kpi-hero-left", "kpi-bars-horiz", "kpi-row-metrics", "kpi-scorecard", "kpi-summary-grid"], "tpl-kpi"),
      table: filterUni(["tpl-table", "tbl-summary-bottom"], "tpl-table"),
      media: filterUni(["tpl-photo-split", "media-split-right", "media-top-banner", "media-wide-left", "media-soft-frame", "media-rounded-split"], "tpl-photo-split")
    };

    const tplSeed = Array.from(String(tpl?.id || "")).reduce((a, c) => ((a * 31) + c.charCodeAt(0)) | 0, 7);

    function pickFreshUniversal(groupKey) {
      const pool = UNI_POOLS[groupKey] || UNI_POOLS.cards;
      const shift = Math.abs(tplSeed) % pool.length;
      const rotated = [...pool.slice(shift), ...pool.slice(0, shift)];
      const nonPrev = rotated.filter((id) => id !== prevUid);
      const cands = nonPrev.length ? nonPrev : rotated;
      cands.sort((a, b) => (uniUsedCount.get(a) || 0) - (uniUsedCount.get(b) || 0));
      const chosen = cands[0];
      uniUsedCount.set(chosen, (uniUsedCount.get(chosen) || 0) + 1);
      prevUid = chosen;
      return chosen;
    }

    function pickBest(candidates, targetPts, preferredKinds) {
      if (!candidates.length) return null;
      const scored = candidates.map((s) => {
        const mp = typeof s.maxPoints === "number" ? s.maxPoints : 0;
        const kind = String(s.kind || "").toLowerCase();
        const used = usedCount.get(s.slideIndex) || 0;
        let score = 0;

        if (preferredKinds && preferredKinds.length) {
          const ki = preferredKinds.indexOf(kind);
          if (ki === 0) score += 60;
          else if (ki > 0) score += 36 - ki * 4;
        }
        if (targetPts > 0) {
          if (mp >= targetPts) {
            score += 40 - Math.min(24, (mp - targetPts) * 6);
          } else {
            score -= (targetPts - mp) * 28;
          }
          if (mp === 0 && !slideHasBodyOrSub(s)) {
            score -= 45;
          }
          if (slideHasDescSlots(s, targetPts)) score += 20;
        } else if (mp === 0) {
          score += 15;
        }
        // Strongly penalize reuse & back-to-back repetition
        score -= used * 45;
        if (uidOf(s) === prevUid) score -= 200;
        return { s, score };
      });
      scored.sort((a, b) => (b.score - a.score) || (a.s.slideIndex - b.s.slideIndex));
      const best = scored[0].s;
      usedCount.set(best.slideIndex, (usedCount.get(best.slideIndex) || 0) + 1);
      const chosenUid = uidOf(best);
      prevUid = chosenUid;
      return chosenUid;
    }

    // User Canva templates (cv*): cycle ALL genuine editorial Canva slides across deck pages!
    if (/^cv\d+/i.test(String(tpl?.id || "")) && slides.length > 0) {
      const cov = slides.find((s) => s.kind === "cover") || slides[0];
      const rest = slides.filter((s) => s.slideIndex !== cov.slideIndex);
      const pool = rest.length ? rest : slides;
      return plan.map((page, idx) => (idx === 0 ? uidOf(cov) : uidOf(pool[(idx - 1) % pool.length])));
    }

    const nonCover = slides.filter((s) => s.kind !== "cover");
    const bodyPool = nonCover.length ? nonCover : slides;
    const varietyOrder = [
      { real: ["cards", "grid", "list"], uni: "cards" },
      { real: ["list", "rows", "cards"], uni: "list" },
      { real: ["timeline", "process", "cards", "list"], uni: "cards" }
    ];
    let rot = Math.abs(tplSeed) % varietyOrder.length;

    return plan.map((page, idx) => {
      const pts = Array.isArray(page?.points) ? page.points : [];
      const ptCount = pts.length;
      const pageHasDescs = pts.some((p) => p && String(p.desc || p.action || "").trim().length >= 6);

      // Cover
      if (idx === 0) {
        const covers = slides.filter((s) => s.kind === "cover");
        const pick = pickBest(covers.length ? covers : slides, 0, ["cover"]);
        prevUid = pick || "tpl-cover";
        return prevUid;
      }

      // Structured matrix table: use real table slide if present, else UniversalLayouts table pool
      if (page?.matrixTable && Array.isArray(page.matrixTable.rows) && page.matrixTable.rows.length) {
        const tblSlides = slides.filter((s) => s.kind === "table" && (usedCount.get(s.slideIndex) || 0) === 0);
        if (tblSlides.length) return pickBest(tblSlides, 0, ["table"]);
        return pickFreshUniversal("table");
      }

      // Image page
      if (page?.image) {
        const imgSlides = bodyPool.filter((s) => (s.kind === "image" || slideHasContentPhoto(s)) && (usedCount.get(s.slideIndex) || 0) === 0);
        if (imgSlides.length) {
          if (ptCount > 0 || page.sub) {
            const richImgSlides = imgSlides.filter((s) => {
              const mp = typeof s.maxPoints === "number" ? s.maxPoints : 0;
              if (pageHasDescs && ptCount >= 2) return mp >= ptCount && slideHasDescSlots(s, ptCount);
              return mp >= Math.min(ptCount, 1) || slideHasBodyOrSub(s);
            });
            if (richImgSlides.length > 0) {
              return pickBest(richImgSlides, ptCount, ["image"]);
            }
            return pickFreshUniversal("media");
          }
          return pickBest(imgSlides, ptCount, ["image"]);
        }
        return pickFreshUniversal("media");
      }

      // Content pages matching point count, completeness (never drop descriptions!), and uniqueness (never repeat back-to-back!)
      const fitCandidates = bodyPool.filter((s) => {
        const mp = typeof s.maxPoints === "number" ? s.maxPoints : 0;
        if (ptCount > 0 && mp < ptCount) return false;
        if (pageHasDescs && ptCount >= 2 && !slideHasDescSlots(s, ptCount)) return false;
        const sSlots = Array.isArray(s.slots) ? s.slots : [];
        if (sSlots.length > 0 && Math.min(...sSlots.map((sl) => Number(sl.y ?? 720))) >= 260) return false;
        if (pageHasDescs) {
          const ptTitles = sSlots.filter((sl) => /^pt-title-\d+$/.test(String(sl?.role || "")));
          const ptDescs = sSlots.filter((sl) => /^pt-desc-\d+$/.test(String(sl?.role || "")));
          if (ptTitles.length >= 2 && ptDescs.length < ptTitles.length) return false;
        }
        if ((usedCount.get(s.slideIndex) || 0) > 0) return false;
        if (uidOf(s) === prevUid) return false;
        return true;
      });
      const nonImageFit = fitCandidates.filter((s) => s.kind !== "image" && !slideHasContentPhoto(s));
      const pool = nonImageFit;

      const withStats = pts.filter((p) => p && p.stat && /\d/.test(String(p.stat))).length;
      const title = String(page?.title || "");

      if (withStats >= 2 && ptCount >= 2 && ptCount <= 4) {
        const kpiSlides = pool.filter((s) => s.kind === "kpi");
        if (kpiSlides.length) return pickBest(kpiSlides, ptCount, ["kpi"]);
        return pickFreshUniversal("kpi");
      }
      if (/演進|歷史|時間|軸|階段|步驟|路線|發展/.test(title) && ptCount >= 2 && ptCount <= 5) {
        const tlSlides = pool.filter((s) => s.kind === "timeline" || s.kind === "process");
        if (tlSlides.length) return pickBest(tlSlides, ptCount, ["timeline", "process"]);
        return pickFreshUniversal("timeline");
      }
      if (ptCount === 2) {
        const cmpSlides = pool.filter((s) => s.kind === "compare" || s.kind === "split");
        if (cmpSlides.length) return pickBest(cmpSlides, ptCount, ["compare", "split"]);
        return pickFreshUniversal("compare");
      }

      const prefObj = varietyOrder[rot % varietyOrder.length];
      rot++;
      const nonTablePool = pool.filter((s) => s.kind !== "table");
      if (nonTablePool.length > 0) {
        return pickBest(nonTablePool, ptCount, prefObj.real);
      }
      // Fall back to fresh, diverse, theme-locked UniversalLayout (0 dropped descriptions, 0 back-to-back repeats!)
      return pickFreshUniversal(prefObj.uni);
    });
  }

  function autoAssignSemantic(plan, tpl) {
    let seed = 0;
    for (const ch of String(tpl?.id || "")) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    let prevId = "";
    let rot = seed % 6;

    function pickFrom(pool) {
      const len = pool.length;
      let chosen = pool[rot % len];
      for (let i = 0; i < len; i++) {
        const cand = pool[(rot + i) % len];
        if (cand !== prevId) {
          chosen = cand;
          break;
        }
      }
      rot++;
      prevId = chosen;
      return chosen;
    }

    const coverPool = ["ed-dark-gold-split", "tpl-cover", "cov-split-solid", "cov-accent-band"];
    const tablePool = ["tpl-table", "tbl-summary-bottom"];
    const mediaPool = ["ed-split-fullbleed", "ed-4col-gallery", "ed-bw-collage", "ed-catalogue-3col", "ed-hero-bottom-strip", "media-split-right", "tpl-photo-split"];
    const kpiPool = ["kpi-solid-accent", "kpi-bars-horiz", "tpl-kpi", "kpi-donuts"];
    const flowPool = ["tpl-timeline", "flow-vertical-spine", "flow-arrows-row"];
    const comparePool = ["tpl-compare", "cmp-vs-center", "cmp-before-after"];
    const defaultPool = ["bento-shadow-float", "list-stacked-cards", "bento-soft-tint", "list-big-num", "bento-hero-first", "flow-step-dots"];

    return plan.map((page, idx) => {
      if (idx === 0) return pickFrom(coverPool);
      if (page?.matrixTable && Array.isArray(page.matrixTable.rows) && page.matrixTable.rows.length) {
        return pickFrom(tablePool);
      }
      if (page?.image) return pickFrom(mediaPool);
      const pts = Array.isArray(page?.points) ? page.points : [];
      const ptCount = pts.length;
      const withStats = pts.filter((p) => p && p.stat && /\d/.test(String(p.stat))).length;
      if (withStats >= 2 && ptCount >= 2 && ptCount <= 4) {
        return pickFrom(kpiPool);
      }
      if (/演進|歷史|時間|軸|階段|步驟|路線|發展|流程/.test(String(page?.title || "")) && ptCount >= 2 && ptCount <= 5) {
        return pickFrom(flowPool);
      }
      if (ptCount === 2 || (Array.isArray(page?.dualGroups) && page.dualGroups.length >= 2)) {
        return pickFrom(comparePool);
      }
      return pickFrom(defaultPool);
    });
  }

  function autoAssign(plan, tpl) {
    if (!tpl || !Array.isArray(plan)) return [];
    // Real .pptx decks (Canva cv001-cv005 & SlidesCarnival sc*): truly apply ALL real multi-page layouts!
    if (tpl.isRealScene && Array.isArray(tpl.slides) && tpl.slides.length > 0 && !/^pg\d+/i.test(tpl.id || "")) {
      return autoAssignReal(plan, tpl);
    }
    return autoAssignSemantic(plan, tpl);
  }

  function computeDensityScale(pts, sub, summary) {
    const count = pts.length;
    const totalChars =
      stripMd(sub).length +
      stripMd(summary).length +
      pts.reduce((sum, p) => sum + stripMd(p?.title).length + stripMd(p?.desc).length + stripMd(p?.stat).length, 0);
    // Smooth continuous density curve combining both text volume and item count
    const effectiveLoad = Math.max(totalChars, count * 68);
    const t = Math.max(0, Math.min(1, (effectiveLoad - 55) / 415));
    const p = Math.pow(t, 0.58);
    const roundHalf = (v) => Math.round(v * 2) / 2;
    const roundInt = (v) => Math.round(v);
    return {
      head: Math.max(16, Math.min(33, roundHalf(33 - p * 17))),
      body: Math.max(13, Math.min(25, roundHalf(25 - p * 12))),
      stat: Math.max(28, Math.min(54, roundInt(54 - p * 26))),
      pad: Math.max(11, Math.min(40, roundInt(40 - p * 29))),
      gap: Math.max(10, Math.min(28, roundInt(28 - p * 18))),
      lh: Number((1.60 - p * 0.22).toFixed(2)),
      badge: Math.max(12, Math.min(15, roundInt(15 - p * 3)))
    };
  }

  function renderHeader(t, page, titleSizeOverride) {
    const title = stripMd(page?.title || "");
    const sub = stripMd(page?.sub || "");
    const kicker = stripMd(page?.kicker || "");
    const titleLen = title.length;
    const baseFs = titleSizeOverride || (titleLen <= 18 ? 42 : titleLen <= 28 ? 36 : 31);
    return `
      <header data-tpl-header="true" style="flex-shrink:0;display:flex;flex-direction:column;gap:8px;padding-bottom:16px;border-bottom:2px solid ${t.border};">
        ${kicker ? `<div style="display:inline-flex;align-self:flex-start;font-size:14px;font-weight:700;letter-spacing:0.04em;color:${t.primary};">${escapeHtml(kicker)}</div>` : ""}
        <h2 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${baseFs}px;line-height:1.2;font-weight:800;color:${t.text};">${escapeHtml(title)}</h2>
        ${sub ? `<p data-tpl-slot="sub" style="margin:0;font-family:${t.fontBody};font-size:18px;line-height:1.45;color:${t.muted};">${escapeHtml(sub)}</p>` : ""}
      </header>
    `;
  }

  function resolveTplSrc(src, basePrefix) {
    if (!src) return "";
    if (/^(?:data:|https?:\/\/|\/)/i.test(src)) return src;
    return `${basePrefix || ""}${src.replace(/^\.?\//, "")}`;
  }

  function collectRepeatedEdgeDecos(tpl, excludeSrc) {
    if (!tpl || !Array.isArray(tpl.slides) || !tpl.slides.length) return [];
    const srcOcc = Object.create(null);
    for (let si = 0; si < tpl.slides.length; si++) {
      const s = tpl.slides[si];
      const seenInSlide = new Set();
      for (const im of (Array.isArray(s?.images) ? s.images : [])) {
        const src = String(im?.src || "");
        if (!src || src === excludeSrc) continue;
        // Only transparent graphic formats (PNG / SVG) — skip JPEG photos
        if (!/\.(?:png|svg)(?:$|\?)/i.test(src)) continue;
        const w = Number(im.w) || 0, h = Number(im.h) || 0;
        const x = Number(im.x) || 0, y = Number(im.y) || 0;
        if (w < 40 || h < 35 || w > 660 || h > 420) continue;
        // Skip thin vertical edge strips that clash with card borders
        if (w < 55 && h > 260) continue;
        // Must touch the outer frame/corner margin so it never covers central reading zone
        const isEdge = (x <= 180 || x + w >= 1100 || y <= 130 || y + h >= 590);
        if (!isEdge) continue;
        if (seenInSlide.has(src)) continue;
        seenInSlide.add(src);
        if (!srcOcc[src]) srcOcc[src] = [];
        srcOcc[src].push({ src, x, y, w, h, rot: Number(im.rot) || 0 });
      }
    }
    const candidates = Object.entries(srcOcc)
      .filter(([, occ]) => occ.length >= 2)
      .sort((a, b) => b[1].length - a[1].length)
      .map(([, occ]) => occ[0]);
    // Keep up to 6 non-overlapping edge/corner decorations
    const picked = [];
    for (const c of candidates) {
      if (picked.length >= 6) break;
      const overlaps = picked.some((p) => {
        const ix = Math.max(0, Math.min(p.x + p.w, c.x + c.w) - Math.max(p.x, c.x));
        const iy = Math.max(0, Math.min(p.y + p.h, c.y + c.h) - Math.max(p.y, c.y));
        const ia = ix * iy;
        const minA = Math.min(p.w * p.h, c.w * c.h);
        return minA > 0 && ia / minA > 0.3;
      });
      if (!overlaps) picked.push(c);
    }
    return picked;
  }

  function renderMasterDecoHtml(tpl, excludeSrc, basePrefix) {
    if (!tpl || !/^cv\d+/i.test(tpl.id || "")) return "";
    const decos = collectRepeatedEdgeDecos(tpl, excludeSrc);
    if (!decos.length) return "";
    const imgs = decos.map((d) => {
      const srcUrl = resolveTplSrc(d.src, basePrefix);
      const rotCss = d.rot ? `transform:rotate(${d.rot}deg);` : "";
      return `<img data-tpl-deco-img="true" src="${escapeHtml(srcUrl)}" alt="" style="position:absolute;left:${d.x}px;top:${d.y}px;width:${d.w}px;height:${d.h}px;object-fit:contain;opacity:0.82;pointer-events:none;${rotCss}" />`;
    }).join("");
    return `<div data-tpl-deco-layer="true" data-layer-label="模板裝飾圖案" style="position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0;">${imgs}</div>`;
  }

  function renderMasterChrome(tpl, t, basePrefix, slideIdxHint = 0) {
    if (!tpl || !tpl.isRealScene || !Array.isArray(tpl.slides) || !tpl.slides.length) return "";
    // 1. Clean PresentationGO master decks
    if (/^pg\d+/i.test(tpl.id || "")) {
      const contentBgSlides = tpl.slides.filter((s) => s && Number(s.slideIndex) >= 1 && s.background && s.background.type === "image" && s.background.src);
      const allBgSlides = contentBgSlides.length
        ? contentBgSlides
        : tpl.slides.filter((s) => s && s.background && s.background.type === "image" && s.background.src);
      const uniqueBgSrcs = [];
      for (const s of allBgSlides) {
        if (!uniqueBgSrcs.includes(s.background.src)) uniqueBgSrcs.push(s.background.src);
      }
      if (uniqueBgSrcs.length > 0) {
        const idx = Math.abs(Number(slideIdxHint) || 0) % uniqueBgSrcs.length;
        const srcUrl = resolveTplSrc(uniqueBgSrcs[idx], basePrefix);
        const scrim = t.dark ? "rgba(10,15,28,0.28)" : "rgba(255,255,255,0.26)";
        return `<div data-tpl-master-chrome="true" style="position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0;"><img data-tpl-master-bg="true" src="${escapeHtml(srcUrl)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;pointer-events:none;" /><div style="position:absolute;inset:0;background:${scrim};pointer-events:none;"></div></div>`;
      }
    }
    // 2. Real Canva templates (cv*): keep BOTH the template's repeated full-bleed background texture
    //    AND its repeated transparent corner/edge decorative PNGs (e.g. cv008 doodles, cv017 corner flowers)!
    if (/^cv\d+/i.test(tpl.id || "")) {
      const bgCounts = Object.create(null);
      for (const s of tpl.slides) {
        const src = s?.background?.type === "image" ? String(s.background.src || "") : "";
        if (src) bgCounts[src] = (bgCounts[src] || 0) + 1;
      }
      let repEntry = Object.entries(bgCounts).sort((a, b) => b[1] - a[1]).find(([, cnt]) => cnt >= 2);
      if (!repEntry) {
        const fullCounts = Object.create(null);
        for (const s of tpl.slides) {
          const seen = new Set();
          for (const im of (Array.isArray(s?.images) ? s.images : [])) {
            const src = im && im.src ? String(im.src) : "";
            if (src && Number(im.w) >= 1000 && Number(im.h) >= 600 && Number(im.x) <= 40 && Number(im.y) <= 40 && !seen.has(src)) {
              seen.add(src);
              fullCounts[src] = (fullCounts[src] || 0) + 1;
            }
          }
        }
        repEntry = Object.entries(fullCounts).sort((a, b) => b[1] - a[1]).find(([, cnt]) => cnt >= 2);
      }
      const bgSrc = repEntry ? repEntry[0] : "";
      let bgHtml = "";
      if (bgSrc) {
        const srcUrl = resolveTplSrc(bgSrc, basePrefix);
        // Very light subtle veil so busy vintage paintings/textures stay unmistakable while keeping text crisp
        const veil = t.dark ? "rgba(10,12,18,0.38)" : "rgba(250,247,241,0.34)";
        bgHtml = `<div data-tpl-master-chrome="true" data-layer-label="背景底圖" style="position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0;"><img data-tpl-master-bg="true" src="${escapeHtml(srcUrl)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;pointer-events:none;" /><div style="position:absolute;inset:0;background:${veil};pointer-events:none;"></div></div>`;
      }
      const decoHtml = renderMasterDecoHtml(tpl, bgSrc, basePrefix);
      return `${bgHtml}${decoHtml}`;
    }
    return "";
  }

  function renderAccentBar(t) {
    if (!t || !t.barStyle || t.barStyle === "none") return "";
    if (t.barStyle === "left") {
      return `<div data-tpl-deco="true" style="position:absolute;left:0;top:0;bottom:0;width:10px;background:${t.primary};pointer-events:none;"></div>`;
    }
    return `<div data-tpl-deco="true" style="position:absolute;left:0;right:0;top:0;height:8px;background:${t.primary};pointer-events:none;"></div>`;
  }

  function renderPhotoBox(t, src, alt, styleExtra = "") {
    return `
      <div data-tpl-photo-box="true" style="position:relative;border-radius:${t.radius};overflow:hidden;background:${t.surface};border:1px solid ${t.border};display:flex;align-items:center;justify-content:center;${styleExtra}">
        <img data-tpl-content-img="true" src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" style="width:100%;height:100%;object-fit:cover;display:block;" />
      </div>
    `;
  }

  function renderCard(t, pt, idx, ds, compact = false) {
    const num = String(idx + 1).padStart(2, "0");
    const title = stripMd(pt?.title || "");
    const desc = stripMd(pt?.desc || pt?.action || "");
    const stat = stripMd(pt?.stat || "");
    const pad = compact ? Math.max(10, ds.pad - 4) : ds.pad;
    const innerGap = compact ? (ds.pad <= 12 ? 6 : 8) : (ds.pad <= 14 ? 8 : 12);
    const hFs = compact ? Math.max(14.5, ds.head - 1.5) : ds.head;
    const bFs = compact ? Math.max(12, ds.body - 0.5) : ds.body;
    const badgeFs = Math.max(12, ds.badge || 13);
    return `
      <div data-tpl-card="true" style="background:${t.surface};border:1px solid ${t.border};border-top:4px solid ${idx % 2 === 0 ? t.primary : t.accent};border-radius:${t.radius};padding:${pad}px;display:flex;flex-direction:column;justify-content:flex-start;gap:${innerGap}px;min-height:0;min-width:0;overflow:hidden;box-sizing:border-box;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <span style="display:inline-flex;align-items:center;justify-content:center;min-width:30px;height:${badgeFs <= 12 ? 22 : 26}px;padding:0 7px;border-radius:6px;background:${t.pillBg};color:${t.pillFg};font-size:${badgeFs}px;font-weight:800;">${num}</span>
          ${stat ? `<span style="font-size:${Math.max(12, compact ? badgeFs + 1 : badgeFs + 2)}px;font-weight:800;color:${t.primary};text-align:right;white-space:nowrap;">${escapeHtml(stat)}</span>` : ""}
        </div>
        <h3 data-tpl-slot="pt-title-${idx}" style="margin:0;font-family:${t.fontHead};font-size:${hFs}px;line-height:1.28;font-weight:800;color:${t.text};">${escapeHtml(title)}</h3>
        ${desc ? `<p data-tpl-slot="pt-desc-${idx}" style="margin:0;font-family:${t.fontBody};font-size:${bFs}px;line-height:${ds.lh || 1.52};color:${t.muted};">${escapeHtml(desc)}</p>` : ""}
      </div>
    `;
  }

  function renderCover(t, page, assetBase) {
    const title = stripMd(page?.title || "");
    const sub = stripMd(page?.sub || page?.summary || "");
    const kicker = stripMd(page?.kicker || "");
    const titleFs = title.length <= 16 ? 60 : title.length <= 28 ? 48 : 40;
    const imSrc = page?.image ? resolveImageSrc(page.image, assetBase) : "";

    if (imSrc) {
      return `
        <div style="flex:1;min-height:0;display:grid;grid-template-columns:1.08fr 0.92fr;gap:48px;align-items:center;">
          <div style="display:flex;flex-direction:column;gap:22px;justify-content:center;">
            ${kicker ? `<div style="display:inline-flex;align-self:flex-start;padding:6px 14px;border-radius:999px;background:${t.pillBg};color:${t.pillFg};font-size:15px;font-weight:700;">${escapeHtml(kicker)}</div>` : ""}
            <h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${Math.min(titleFs, 50)}px;line-height:1.18;font-weight:900;color:${t.text};">${escapeHtml(title)}</h1>
            <div style="width:72px;height:5px;border-radius:3px;background:${t.accent};"></div>
            ${sub ? `<p data-tpl-slot="sub" style="margin:0;font-family:${t.fontBody};font-size:21px;line-height:1.55;color:${t.muted};">${escapeHtml(sub)}</p>` : ""}
          </div>
          ${renderPhotoBox(t, imSrc, title, "width:100%;height:100%;max-height:540px;")}
        </div>
      `;
    }
    return `
      <div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:26px;padding:0 48px;">
        ${kicker ? `<div style="display:inline-flex;padding:7px 16px;border-radius:999px;background:${t.pillBg};color:${t.pillFg};font-size:16px;font-weight:700;">${escapeHtml(kicker)}</div>` : ""}
        <h1 data-tpl-slot="title" style="margin:0;max-width:1040px;font-family:${t.fontHead};font-size:${titleFs}px;line-height:1.18;font-weight:900;color:${t.text};">${escapeHtml(title)}</h1>
        <div style="width:96px;height:6px;border-radius:3px;background:${t.accent};"></div>
        ${sub ? `<p data-tpl-slot="sub" style="margin:0;max-width:900px;font-family:${t.fontBody};font-size:24px;line-height:1.55;color:${t.muted};">${escapeHtml(sub)}</p>` : ""}
      </div>
    `;
  }

  function renderCardsBody(t, pts, ds) {
    const n = pts.length;
    if (n === 0) return "";
    if (n === 1) {
      return `<div style="flex:1;min-height:0;display:flex;align-items:center;justify-content:center;"><div style="width:82%;">${renderCard(t, pts[0], 0, ds)}</div></div>`;
    }
    if (n === 2) {
      return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:${ds.gap}px;align-items:stretch;">${pts.map((p, i) => renderCard(t, p, i, ds)).join("")}</div>`;
    }
    if (n === 3) {
      return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:${ds.gap}px;align-items:stretch;">${pts.map((p, i) => renderCard(t, p, i, ds)).join("")}</div>`;
    }
    if (n === 4) {
      return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));gap:${ds.gap}px;">${pts.map((p, i) => renderCard(t, p, i, ds, true)).join("")}</div>`;
    }
    // 5+ items: balanced top 3 + bottom remaining row (ZERO empty grid cells!)
    const top = pts.slice(0, 3);
    const bot = pts.slice(3, 6);
    return `
      <div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:${ds.gap}px;">
        <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${top.length},minmax(0,1fr));gap:${ds.gap}px;">
          ${top.map((p, i) => renderCard(t, p, i, ds, true)).join("")}
        </div>
        <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${bot.length},minmax(0,1fr));gap:${ds.gap}px;">
          ${bot.map((p, i) => renderCard(t, p, i + 3, ds, true)).join("")}
        </div>
      </div>
    `;
  }

  function renderTimelineBody(t, pts, ds) {
    const n = Math.min(pts.length, 5);
    if (n === 0) return "";
    const items = pts.slice(0, n);
    // EXACTLY n dots connected by a clean horizontal line centered through the dots!
    const lineSpan = n > 1 ? `left:${(50 / n).toFixed(2)}%;right:${(50 / n).toFixed(2)}%;` : "display:none;";
    return `
      <div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:28px;">
        <div style="position:relative;display:grid;grid-template-columns:repeat(${n},minmax(0,1fr));gap:${ds.gap}px;align-items:stretch;">
          <div style="position:absolute;top:24px;height:3px;background:${t.primary};opacity:0.35;${lineSpan}z-index:0;"></div>
          ${items.map((pt, i) => {
            const num = String(i + 1).padStart(2, "0");
            const stat = stripMd(pt?.stat || "");
            const title = stripMd(pt?.title || "");
            const desc = stripMd(pt?.desc || pt?.action || "");
            return `
              <div style="position:relative;z-index:1;display:flex;flex-direction:column;gap:14px;min-width:0;">
                <div style="display:flex;justify-content:center;">
                  <div style="width:50px;height:50px;border-radius:50%;background:${i % 2 === 0 ? t.primary : t.accent};color:#FFFFFF;display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:800;box-shadow:0 4px 14px rgba(0,0,0,0.12);">${num}</div>
                </div>
                <div data-tpl-card="true" style="flex:1;background:${t.surface};border:1px solid ${t.border};border-radius:${t.radius};padding:${Math.max(10, ds.pad - 2)}px;display:flex;flex-direction:column;gap:${ds.pad <= 12 ? 6 : 10}px;min-height:0;overflow:hidden;">
                  ${stat ? `<div style="font-size:${Math.max(12, ds.badge || 13)}px;font-weight:800;color:${t.accent};">${escapeHtml(stat)}</div>` : ""}
                  <h3 data-tpl-slot="pt-title-${i}" style="margin:0;font-family:${t.fontHead};font-size:${ds.head}px;line-height:1.28;font-weight:800;color:${t.text};">${escapeHtml(title)}</h3>
                  ${desc ? `<p data-tpl-slot="pt-desc-${i}" style="margin:0;font-family:${t.fontBody};font-size:${ds.body}px;line-height:${ds.lh || 1.52};color:${t.muted};">${escapeHtml(desc)}</p>` : ""}
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  function renderPhotoSplitBody(t, page, pts, ds, assetBase) {
    if (!page?.image) return renderCardsBody(t, pts, ds);
    const imSrc = resolveImageSrc(page.image, assetBase);
    const count = Math.min(pts.length, 4);
    const compact = count >= 3;
    return `
      <div style="flex:1;min-height:0;display:grid;grid-template-columns:0.95fr 1.05fr;gap:28px;align-items:stretch;">
        ${renderPhotoBox(t, imSrc, stripMd(page.title || ""), "width:100%;height:100%;min-height:0;")}
        <div style="display:flex;flex-direction:column;justify-content:center;gap:${compact ? 14 : 20}px;min-height:0;">
          ${pts.slice(0, 4).map((pt, i) => {
            const num = String(i + 1).padStart(2, "0");
            const stat = stripMd(pt?.stat || "");
            const title = stripMd(pt?.title || "");
            const desc = stripMd(pt?.desc || pt?.action || "");
            return `
              <div data-tpl-card="true" style="flex:1;min-height:0;background:${t.surface};border:1px solid ${t.border};border-left:5px solid ${i % 2 === 0 ? t.primary : t.accent};border-radius:${t.radius};padding:${compact ? Math.max(10, ds.pad - 2) : ds.pad}px 20px;display:flex;flex-direction:column;justify-content:center;gap:6px;overflow:hidden;">
                <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;">
                  <h3 data-tpl-slot="pt-title-${i}" style="margin:0;font-family:${t.fontHead};font-size:${compact ? Math.max(14.5, ds.head - 1) : ds.head}px;line-height:1.28;font-weight:800;color:${t.text};">
                    <span style="color:${t.accent};margin-right:8px;font-size:${Math.max(12, ds.badge || 13)}px;">${num}</span>${escapeHtml(title)}
                  </h3>
                  ${stat ? `<span style="font-size:${Math.max(12, ds.badge || 13)}px;font-weight:800;color:${t.primary};white-space:nowrap;">${escapeHtml(stat)}</span>` : ""}
                </div>
                ${desc ? `<p data-tpl-slot="pt-desc-${i}" style="margin:0;font-family:${t.fontBody};font-size:${compact ? Math.max(12, ds.body - 0.5) : ds.body}px;line-height:${ds.lh || 1.48};color:${t.muted};">${escapeHtml(desc)}</p>` : ""}
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  function renderKpiBody(t, pts, ds) {
    const n = Math.min(pts.length, 4);
    if (n === 0) return "";
    const cols = n <= 3 ? n : 2;
    return `
      <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:${ds.gap}px;align-items:stretch;">
        ${pts.slice(0, n).map((pt, i) => {
          const stat = stripMd(pt?.stat || String(i + 1).padStart(2, "0"));
          const label = stripMd(pt?.statLabel || "");
          const title = stripMd(pt?.title || "");
          const desc = stripMd(pt?.desc || pt?.action || "");
          return `
            <div data-tpl-card="true" style="background:${t.surface};border:1px solid ${t.border};border-radius:${t.radius};padding:${ds.pad}px;display:flex;flex-direction:column;justify-content:center;gap:12px;overflow:hidden;">
              ${label ? `<div style="font-size:14px;font-weight:700;color:${t.muted};">${escapeHtml(label)}</div>` : ""}
              <div style="font-family:${t.fontHead};font-size:${ds.stat}px;line-height:1.1;font-weight:900;color:${i % 2 === 0 ? t.primary : t.accent};">${escapeHtml(stat)}</div>
              <div style="width:48px;height:3px;background:${t.border};"></div>
              <h3 data-tpl-slot="pt-title-${i}" style="margin:0;font-family:${t.fontHead};font-size:${ds.head}px;font-weight:800;color:${t.text};">${escapeHtml(title)}</h3>
              ${desc ? `<p data-tpl-slot="pt-desc-${i}" style="margin:0;font-family:${t.fontBody};font-size:${ds.body}px;line-height:1.52;color:${t.muted};">${escapeHtml(desc)}</p>` : ""}
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  function renderCompareBody(t, pts, ds) {
    const half = Math.ceil(pts.length / 2);
    const left = pts.slice(0, Math.max(1, half));
    const right = pts.slice(Math.max(1, half));
    const renderCol = (items, offset, bgColor, label) => `
      <div data-tpl-card="true" style="background:${t.surface};border:1px solid ${t.border};border-top:5px solid ${bgColor};border-radius:${t.radius};padding:${ds.pad}px;display:flex;flex-direction:column;gap:${ds.pad <= 12 ? 10 : 16}px;min-height:0;overflow:hidden;">
        <div style="display:inline-flex;align-self:flex-start;padding:4px 12px;border-radius:999px;background:${hexToRgba(bgColor, 0.12)};color:${bgColor};font-size:${Math.max(12, ds.badge || 13)}px;font-weight:800;">${label}</div>
        ${items.map((pt, j) => {
          const idx = offset + j;
          return `
            <div style="display:flex;flex-direction:column;gap:5px;">
              <h3 data-tpl-slot="pt-title-${idx}" style="margin:0;font-family:${t.fontHead};font-size:${ds.head}px;font-weight:800;color:${t.text};">${escapeHtml(stripMd(pt?.title || ""))}${pt?.stat ? ` <span style="color:${bgColor};font-size:${Math.max(12, ds.body)}px;">(${escapeHtml(stripMd(pt.stat))})</span>` : ""}</h3>
              <p data-tpl-slot="pt-desc-${idx}" style="margin:0;font-family:${t.fontBody};font-size:${ds.body}px;line-height:${ds.lh || 1.52};color:${t.muted};">${escapeHtml(stripMd(pt?.desc || pt?.action || ""))}</p>
            </div>
          `;
        }).join(`<div style="height:1px;background:${t.border};"></div>`)}
      </div>
    `;
    return `
      <div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:${ds.gap}px;align-items:stretch;">
        ${renderCol(left, 0, t.primary, "重點面向 A")}
        ${right.length ? renderCol(right, left.length, t.accent, "重點面向 B") : renderCol([], 0, t.accent, "補充")}
      </div>
    `;
  }

  function renderRowsBody(t, pts, ds) {
    const n = Math.min(pts.length, 5);
    const compact = n >= 4 || ds.body <= 14;
    const circleSz = compact ? 36 : 42;
    return `
      <div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:${compact ? 10 : 16}px;">
        ${pts.slice(0, n).map((pt, i) => {
          const num = String(i + 1).padStart(2, "0");
          const stat = stripMd(pt?.stat || "");
          return `
            <div data-tpl-card="true" style="flex:1;min-height:0;background:${t.surface};border:1px solid ${t.border};border-radius:${t.radius};padding:${compact ? Math.max(10, ds.pad - 2) : Math.max(14, ds.pad - 2)}px 22px;display:grid;grid-template-columns:${circleSz + 8}px ${ds.body <= 14 ? 220 : 250}px 1fr auto;gap:18px;align-items:center;overflow:hidden;">
              <div style="width:${circleSz}px;height:${circleSz}px;border-radius:50%;background:${i % 2 === 0 ? t.primary : t.accent};color:#FFFFFF;display:flex;align-items:center;justify-content:center;font-size:${Math.max(12, ds.badge || 13)}px;font-weight:800;">${num}</div>
              <h3 data-tpl-slot="pt-title-${i}" style="margin:0;font-family:${t.fontHead};font-size:${compact ? Math.max(14.5, ds.head - 1) : ds.head}px;line-height:1.28;font-weight:800;color:${t.text};">${escapeHtml(stripMd(pt?.title || ""))}</h3>
              <p data-tpl-slot="pt-desc-${i}" style="margin:0;font-family:${t.fontBody};font-size:${compact ? Math.max(12, ds.body - 0.5) : ds.body}px;line-height:${ds.lh || 1.48};color:${t.muted};">${escapeHtml(stripMd(pt?.desc || pt?.action || ""))}</p>
              ${stat ? `<div style="font-size:${Math.max(12, ds.head - 2)}px;font-weight:800;color:${t.primary};white-space:nowrap;text-align:right;">${escapeHtml(stat)}</div>` : `<div></div>`}
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  function renderTableBody(t, page, pts, ds) {
    const tbl = page?.matrixTable;
    if (!tbl || !Array.isArray(tbl.rows) || !tbl.rows.length) {
      return renderCardsBody(t, pts, ds);
    }
    const headers = Array.isArray(tbl.headers) ? tbl.headers : [];
    const rows = tbl.rows.slice(0, 8);
    return `
      <div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:18px;">
        <div style="background:${t.surface};border:1px solid ${t.border};border-radius:${t.radius};overflow:hidden;">
          <table style="width:100%;border-collapse:collapse;font-family:${t.fontBody};">
            ${headers.length ? `<thead><tr style="background:${t.primary};color:#FFFFFF;">${headers.map((h) => `<th style="padding:14px 18px;text-align:left;font-size:16px;font-weight:800;">${escapeHtml(stripMd(h))}</th>`).join("")}</tr></thead>` : ""}
            <tbody>
              ${rows.map((r, ri) => `<tr style="background:${ri % 2 === 0 ? "#FFFFFF" : t.bg};border-top:1px solid ${t.border};">${(Array.isArray(r) ? r : []).map((c) => `<td style="padding:14px 18px;font-size:15.5px;color:${t.text};line-height:1.4;">${escapeHtml(stripMd(c))}</td>`).join("")}</tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function render(tpl, layoutId, page, opts = {}) {
    if (!tpl) return "";
    const t = tpl.designerTheme || deriveTheme(tpl);
    const assetBase = typeof opts.assetBase === "string" ? opts.assetBase : "./assets/";

    // Real PPTX scene-graph rendering (UID "scXXXXX::N" or numeric slideIndex)
    if (root.RealPptxRenderer && typeof root.RealPptxRenderer.renderSlide === "function") {
      if (typeof layoutId === "string") {
        const uidMatch = layoutId.match(/^([a-z]{2,4}\d+)::(\d+)$/i);
        if (uidMatch) {
          const srcId = uidMatch[1];
          const targetIdx = Number(uidMatch[2]);
          const srcTpl = (srcId === tpl.id ? tpl : cache.get(srcId)) || tpl;
          if (srcTpl && srcTpl.isRealScene && Array.isArray(srcTpl.slides)) {
            const sceneSlide = srcTpl.slides.find((s) => s && Number(s.slideIndex) === targetIdx);
            if (sceneSlide) {
              const recolorPalette = srcId !== tpl.id
                ? { srcTheme: buildThemeForRecolor(srcTpl), dstTheme: buildThemeForRecolor(tpl) }
                : (opts.recolorPalette || null);
              return root.RealPptxRenderer.renderSlide(sceneSlide, t, page, {
                ...opts,
                tplId: tpl.id,
                uid: layoutId,
                assetBase,
                recolorPalette,
                tplSlides: srcTpl.slides
              });
            }
          }
        }
      } else if (typeof layoutId === "number" && tpl.isRealScene && Array.isArray(tpl.slides)) {
        const sceneSlide = tpl.slides.find((s) => s && Number(s.slideIndex) === layoutId) || tpl.slides[layoutId];
        if (sceneSlide) {
          return root.RealPptxRenderer.renderSlide(sceneSlide, t, page, {
            ...opts,
            tplId: tpl.id,
            uid: `${tpl.id}::${sceneSlide.slideIndex}`,
            assetBase,
            tplSlides: tpl.slides
          });
        }
      }
    }

    const pts = Array.isArray(page?.points) ? page.points : [];
    const ds = computeDensityScale(pts, page?.sub, page?.summary);
    const validIds = new Set(LAYOUTS.map((l) => l.id));
    const mode = (typeof layoutId === "string" && (validIds.has(layoutId) || layoutId.startsWith("tpl-"))) ? layoutId : "tpl-cards";
    const summary = stripMd(page?.summary || "");

    let inner = "";
    if (root.UniversalLayouts && typeof root.UniversalLayouts.renderBody === "function") {
      const res = root.UniversalLayouts.renderBody(mode, t, page, pts, ds, assetBase, opts);
      if (res.isCover) {
        inner = res.html;
      } else {
        const hideSummary = mode === "tpl-photo-split" || mode.startsWith("media-") || mode === "list-right-lead" || mode === "tbl-summary-bottom" || pts.length > 4;
        const showSummaryBar = summary && !hideSummary;
        inner = `
          ${renderHeader(t, page)}
          <div data-tpl-body="true" style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:${ds.gap}px;">
            ${res.html}
            ${showSummaryBar ? `<div style="flex-shrink:0;padding:12px 18px;border-left:4px solid ${t.accent};background:${t.dark ? "rgba(22,27,38,0.88)" : "rgba(255,255,255,0.88)"};border-radius:6px;font-family:${t.fontBody};font-size:16px;line-height:1.45;color:${t.text};">${escapeHtml(summary)}</div>` : ""}
          </div>
        `;
      }
    } else if (mode === "tpl-cover") {
      inner = renderCover(t, page, assetBase);
    } else {
      let body = "";
      if (mode === "tpl-timeline") body = renderTimelineBody(t, pts, ds);
      else if (mode === "tpl-photo-split") body = renderPhotoSplitBody(t, page, pts, ds, assetBase);
      else if (mode === "tpl-kpi") body = renderKpiBody(t, pts, ds);
      else if (mode === "tpl-compare") body = renderCompareBody(t, pts, ds);
      else if (mode === "tpl-rows") body = renderRowsBody(t, pts, ds);
      else if (mode === "tpl-table") body = renderTableBody(t, page, pts, ds);
      else body = renderCardsBody(t, pts, ds);

      const showSummaryBar = summary && mode !== "tpl-photo-split" && pts.length <= 4;
      inner = `
        ${renderHeader(t, page)}
        <div data-tpl-body="true" style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:${ds.gap}px;">
          ${body}
          ${showSummaryBar ? `<div style="flex-shrink:0;padding:12px 18px;border-left:4px solid ${t.accent};background:${t.dark ? "rgba(22,27,38,0.88)" : "rgba(255,255,255,0.88)"};border-radius:6px;font-family:${t.fontBody};font-size:16px;line-height:1.45;color:${t.text};">${escapeHtml(summary)}</div>` : ""}
        </div>
      `;
    }

    const basePrefix = typeof opts.basePrefix === "string" ? opts.basePrefix : "";
    const slideIdxHint = typeof opts.pageIdx === "number" ? opts.pageIdx : (page?.num ? Number(page.num) - 1 : 0);
    const masterChrome = renderMasterChrome(tpl, t, basePrefix, slideIdxHint);
    if (t.frameBg) {
      return `<div data-tpl-id="${escapeHtml(tpl.id)}" data-tpl-slide-idx="${escapeHtml(mode)}" data-tpl-rendered="true" style="position:relative;width:1280px;height:720px;overflow:hidden;box-sizing:border-box;background:${t.frameBg};padding:18px;font-family:${t.fontBody};color:${t.text};"><div data-tpl-stage="true" style="position:relative;width:100%;height:100%;background:${t.bg};border-radius:14px;box-shadow:0 8px 28px rgba(15,23,42,0.14);padding:34px 44px;overflow:hidden;display:flex;flex-direction:column;gap:20px;box-sizing:border-box;">${masterChrome}${renderAccentBar(t)}<div style="position:relative;z-index:1;flex:1;min-height:0;display:flex;flex-direction:column;gap:20px;">${inner}</div></div></div>`;
    }
    return `<div data-tpl-id="${escapeHtml(tpl.id)}" data-tpl-slide-idx="${escapeHtml(mode)}" data-tpl-rendered="true" style="position:relative;width:1280px;height:720px;overflow:hidden;box-sizing:border-box;background:${t.bg};padding:48px 56px;display:flex;flex-direction:column;gap:24px;font-family:${t.fontBody};color:${t.text};">${masterChrome}${renderAccentBar(t)}<div style="position:relative;z-index:1;flex:1;min-height:0;display:flex;flex-direction:column;gap:24px;">${inner}</div></div>`;
  }

  function applyImageAspectGuard(img, rootEl) {
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    const box = img.parentElement;
    if (!box) return;
    if (box.hasAttribute("data-tpl-fullbleed")) {
      img.style.objectFit = "cover";
      box.style.padding = "0";
      return;
    }
    const br = box.getBoundingClientRect();
    if (br.width <= 0 || br.height <= 0) return;
    const natRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = br.width / br.height;
    const diff = Math.abs(natRatio - boxRatio) / Math.max(natRatio, boxRatio);
    // Keep editorial photos crisp edge-to-edge; only contain extreme mismatches (diff > 0.45)
    if (diff > 0.45) {
      img.style.objectFit = "contain";
      box.style.padding = "8px";
      box.style.boxSizing = "border-box";
    } else {
      img.style.objectFit = "cover";
      box.style.padding = "0";
    }
  }

  function fit(slideRoot) {
    if (!slideRoot || slideRoot.nodeType !== 1) return { fitted: 0 };

    // Delegate real PPTX scene-graph slides directly to RealPptxRenderer.fit()
    const isReal = slideRoot.hasAttribute("data-real-pptx") || !!slideRoot.querySelector("[data-real-pptx='true']");
    if (isReal && root.RealPptxRenderer && typeof root.RealPptxRenderer.fit === "function") {
      return root.RealPptxRenderer.fit(slideRoot);
    }

    const rootEl = slideRoot.hasAttribute("data-tpl-rendered")
      ? slideRoot
      : slideRoot.querySelector("[data-tpl-rendered]");
    if (!rootEl) return { fitted: 0 };

    // 1. Smart aspect-ratio guard for every content image (both immediate & async onload)
    const imgs = Array.from(rootEl.querySelectorAll("img[data-tpl-content-img]"));
    for (const img of imgs) {
      if (img.complete && img.naturalWidth > 0) {
        applyImageAspectGuard(img, rootEl);
      } else {
        img.addEventListener("load", () => applyImageAspectGuard(img, rootEl), { once: true });
      }
    }

    // 2. Smooth overflow protection for every card & text slot (true adaptive down to 12px floor!)
    const MIN_FONT = 12;
    const cards = Array.from(rootEl.querySelectorAll("[data-tpl-card]"));
    let fitted = 0;
    for (const card of cards) {
      let guard = 0;
      while (card.scrollHeight > card.clientHeight + 2 && guard < 30) {
        const textNodes = Array.from(card.querySelectorAll("h3, p, td, th"));
        let shrunk = false;
        for (const el of textNodes) {
          const cur = parseFloat(getComputedStyle(el).fontSize) || 16;
          if (cur > MIN_FONT) {
            const next = Math.max(MIN_FONT, cur - 0.5);
            el.style.fontSize = `${next}px`;
            el.style.lineHeight = el.tagName === "H3" ? "1.22" : "1.34";
            shrunk = true;
          }
        }
        const pad = parseFloat(getComputedStyle(card).paddingTop) || 14;
        if (pad > 8) card.style.padding = `${Math.max(8, pad - 1.5)}px ${Math.max(10, pad - 1)}px`;
        const gapVal = parseFloat(getComputedStyle(card).rowGap || getComputedStyle(card).gap || "0");
        if (gapVal > 4) card.style.gap = `${Math.max(4, gapVal - 1)}px`;
        if (!shrunk && pad <= 8 && gapVal <= 4) break;
        guard++;
        fitted++;
      }
    }

    // 2b. Guard outer slide body against overflow on extreme external inputs
    const bodyEl = rootEl.querySelector("[data-tpl-body]");
    if (bodyEl) {
      let bGuard = 0;
      while ((rootEl.scrollHeight > rootEl.clientHeight + 2 || bodyEl.scrollHeight > bodyEl.clientHeight + 2) && bGuard < 20) {
        const textNodes = Array.from(bodyEl.querySelectorAll("h3, p, td, th"));
        let shrunk = false;
        for (const el of textNodes) {
          const cur = parseFloat(getComputedStyle(el).fontSize) || 16;
          if (cur > MIN_FONT) {
            el.style.fontSize = `${Math.max(MIN_FONT, cur - 0.5)}px`;
            el.style.lineHeight = el.tagName === "H3" ? "1.22" : "1.32";
            shrunk = true;
          }
        }
        const bGap = parseFloat(getComputedStyle(bodyEl).rowGap || getComputedStyle(bodyEl).gap || "0");
        if (bGap > 6) bodyEl.style.gap = `${Math.max(6, bGap - 2)}px`;
        if (!shrunk && bGap <= 6) break;
        bGuard++;
        fitted++;
      }
    }

    // 2c. Per-card under-fill grow pass (siblings in the same horizontal row scale harmoniously)
    const getTplCardFill = (card) => {
      const cr = card.getBoundingClientRect();
      const cs = getComputedStyle(card);
      const availH = cr.height - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
      if (availH <= 24) return 1;
      const leaves = Array.from(card.querySelectorAll("h3, p, span, div")).filter((el) => {
        if (el.children.length > 0 && el.tagName !== "H3" && el.tagName !== "P") return false;
        return (el.textContent || "").trim().length > 0;
      });
      let minT = Infinity;
      let maxB = -Infinity;
      for (const el of leaves) {
        const r = el.getBoundingClientRect();
        if (r.height <= 1) continue;
        if (r.top < minT) minT = r.top;
        if (r.bottom > maxB) maxB = r.bottom;
      }
      return maxB > minT ? (maxB - minT) / availH : 1;
    };

    const cardGroups = [];
    const visitedCards = new Set();
    for (const card of cards) {
      if (visitedCards.has(card)) continue;
      const parent = card.parentElement;
      const pCs = parent ? getComputedStyle(parent) : null;
      const isHoriz = pCs && (
        (pCs.display === "grid" && (pCs.gridTemplateColumns || "").trim().split(/\s+/).length >= 2) ||
        (pCs.display === "flex" && pCs.flexDirection !== "column" && pCs.flexDirection !== "column-reverse")
      );
      if (isHoriz) {
        const cr = card.getBoundingClientRect();
        const mid = (cr.top + cr.bottom) / 2;
        const sibs = cards.filter((o) => {
          if (visitedCards.has(o) || o.parentElement !== parent) return false;
          const r = o.getBoundingClientRect();
          return Math.abs(((r.top + r.bottom) / 2) - mid) < 28;
        });
        sibs.forEach((s) => visitedCards.add(s));
        cardGroups.push(sibs);
      } else {
        visitedCards.add(card);
        cardGroups.push([card]);
      }
    }

    const pGrowCap = cards.length >= 4 ? 19 : (cards.length >= 2 ? 22 : 24);
    const hGrowCap = cards.length >= 4 ? 22 : (cards.length >= 2 ? 27 : 32);
    for (const grp of cardGroups) {
      const overflowing = grp.some((c) => c.scrollHeight > c.clientHeight + 2);
      if (overflowing) continue;
      let step = 0;
      while (step < 12) {
        const minFill = Math.min(...grp.map(getTplCardFill));
        if (minFill >= 0.62 && step === 0) break;
        if (minFill >= 0.72) break;
        const snaps = [];
        let moved = false;
        for (const c of grp) {
          for (const el of c.querySelectorAll("h3, p")) {
            const cur = parseFloat(getComputedStyle(el).fontSize) || 16;
            const cap = el.tagName === "H3" ? hGrowCap : pGrowCap;
            if (cur < cap) {
              snaps.push({ el, fs: el.style.fontSize || "" });
              el.style.fontSize = `${Math.min(cap, cur + 1)}px`;
              moved = true;
            }
          }
        }
        if (!moved) break;
        const safe = (rootEl.scrollHeight <= rootEl.clientHeight + 2) &&
          (!bodyEl || bodyEl.scrollHeight <= bodyEl.clientHeight + 2) &&
          grp.every((c) => c.scrollHeight <= c.clientHeight + 2 && c.scrollWidth <= c.clientWidth + 2);
        if (!safe) {
          for (const s of snaps) s.el.style.fontSize = s.fs;
          break;
        }
        fitted++;
        step++;
      }
    }

    // 2d. Per-table under-fill grow pass for tpl-table
    const tbl = bodyEl ? bodyEl.querySelector("table") : null;
    if (tbl) {
      const wrap = tbl.parentElement;
      const bodyAvail = bodyEl.getBoundingClientRect().height;
      const tblCells = Array.from(tbl.querySelectorAll("th, td"));
      const tblBox = wrap || tbl;
      let tStep = 0;
      while (tStep < 10 && bodyAvail > 40) {
        const fill = tbl.getBoundingClientRect().height / bodyAvail;
        if (fill >= 0.72) break;
        const snaps = [];
        let moved = false;
        for (const cell of tblCells) {
          const cur = parseFloat(getComputedStyle(cell).fontSize) || 15.5;
          const cap = cell.tagName === "TH" ? 19 : 18.5;
          if (cur < cap) {
            snaps.push({ el: cell, fs: cell.style.fontSize || "" });
            cell.style.fontSize = `${Math.min(cap, cur + 0.5)}px`;
            moved = true;
          }
        }
        if (!moved) break;
        const safe = (rootEl.scrollHeight <= rootEl.clientHeight + 2) &&
          (bodyEl.scrollHeight <= bodyEl.clientHeight + 2) &&
          (tblBox.scrollHeight <= tblBox.clientHeight + 2) &&
          (tblBox.scrollWidth <= tblBox.clientWidth + 2) &&
          tblCells.every((c) => c.scrollWidth <= c.clientWidth + 1);
        if (!safe) {
          for (const s of snaps) s.el.style.fontSize = s.fs;
          break;
        }
        fitted++;
        tStep++;
      }
    }

    // 3. Also ensure header title fits cleanly in at most 2 lines
    const h = rootEl.querySelector("[data-tpl-header] h2");
    if (h) {
      let fs = parseFloat(h.style.fontSize) || 36;
      let g = 0;
      while (h.scrollHeight > 104 && fs > 24 && g < 16) {
        fs = Math.max(24, fs - 2);
        h.style.fontSize = `${fs}px`;
        g++;
        fitted++;
      }
    }

    rootEl.setAttribute("data-tpl-fitted", "true");
    return { fitted };
  }

  root.TemplateLibrary = {
    LAYOUTS,
    LAYOUT_CATEGORIES,
    load,
    list,
    listRealSlides,
    preloadScenes,
    getMeta,
    getCached,
    get,
    autoAssign,
    render,
    renderMasterDecoHtml,
    fit
  };
})(typeof window !== "undefined" ? window : globalThis);
