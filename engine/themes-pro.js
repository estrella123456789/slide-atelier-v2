/* ==========================================================================
   Slide Atelier — themes-pro.js (window.SlideThemesPro)
   8 visually distinct, modern, high-design slide themes + safe DOM restyler
   for built-in renderer.js slides. Does NOT modify engine/renderer.js.
   ========================================================================== */
(function (root) {
  "use strict";

  const FONT_SANS = "'Noto Sans TC', 'Microsoft JhengHei', 'PingFang TC', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  const FONT_SERIF = "'Noto Serif TC', 'PMingLiU', 'Songti TC', Georgia, serif";
  const FONT_DISPLAY = "'Cormorant Garamond', 'Noto Serif TC', Georgia, serif";
  const FONT_MONO = "'JetBrains Mono', 'SFMono-Regular', Consolas, monospace";

  const THEMES = [
    {
      id: "apple-bento",
      name: "Apple Bento 極簡白",
      desc: "純白畫布 · 霧灰圓角便當盒 · Apple 藍焦點",
      bg: "#F5F5F7",
      bgCss: "#F5F5F7",
      surface: "#FFFFFF",
      surfaceCss: "#FFFFFF",
      tint: "#ECEEF2",
      text: "#1D1D1F",
      muted: "#6E6E73",
      primary: "#0071E3",
      accent: "#34C759",
      border: "rgba(0,0,0,0.08)",
      fontHead: FONT_SANS,
      fontBody: FONT_SANS,
      fontMono: FONT_MONO,
      dark: false,
      cardRadius: "20px",
      cardShadow: "0 4px 20px rgba(0,0,0,0.05), 0 1px 3px rgba(0,0,0,0.04)",
      backdropBlur: "",
      swatches: ["#FFFFFF", "#F5F5F7", "#0071E3", "#1D1D1F"]
    },
    {
      id: "liquid-glass",
      name: "Liquid Glass 極光玻璃",
      desc: "深靛紫極光漸層 · 透光毛玻璃卡片 · 天青紫韻",
      bg: "#0F172A",
      bgCss: "linear-gradient(135deg,#0F172A 0%,#1E1B4B 48%,#312E81 100%)",
      surface: "rgba(255,255,255,0.09)",
      surfaceCss: "rgba(255,255,255,0.09)",
      tint: "rgba(255,255,255,0.14)",
      text: "#F8FAFC",
      muted: "rgba(226,232,240,0.78)",
      primary: "#38BDF8",
      accent: "#C084FC",
      border: "rgba(255,255,255,0.22)",
      fontHead: FONT_SANS,
      fontBody: FONT_SANS,
      fontMono: FONT_MONO,
      dark: true,
      cardRadius: "20px",
      cardShadow: "0 16px 40px rgba(2,6,23,0.42), inset 0 1px 0 rgba(255,255,255,0.22)",
      backdropBlur: "blur(14px)",
      swatches: ["#1E1B4B", "#38BDF8", "#C084FC", "#F8FAFC"]
    },
    {
      id: "swiss-bauhaus",
      name: "Swiss Bauhaus 國際主義",
      desc: "典藏米紙 · 瑞士大紅 · 銳利直角與高對比格線",
      bg: "#F7F5F0",
      bgCss: "#F7F5F0",
      surface: "#FFFFFF",
      surfaceCss: "#FFFFFF",
      tint: "#ECE8DF",
      text: "#111111",
      muted: "#4A4A46",
      primary: "#E63946",
      accent: "#111111",
      border: "#111111",
      fontHead: FONT_SANS,
      fontBody: FONT_SANS,
      fontMono: FONT_MONO,
      dark: false,
      cardRadius: "0px",
      cardShadow: "4px 4px 0 rgba(17,17,17,0.92)",
      backdropBlur: "",
      swatches: ["#F7F5F0", "#E63946", "#111111", "#FFFFFF"]
    },
    {
      id: "mckinsey-navy",
      name: "McKinsey 管顧深藍",
      desc: "決策級純白版面 · 深海軍藍架構 · 商務藍與金點綴",
      bg: "#F8FAFC",
      bgCss: "#F8FAFC",
      surface: "#FFFFFF",
      surfaceCss: "#FFFFFF",
      tint: "#EEF2F7",
      text: "#0B1F3A",
      muted: "#475569",
      primary: "#0B1F3A",
      accent: "#0284C7",
      gold: "#C89B3C",
      border: "#CBD5E1",
      fontHead: FONT_SERIF,
      fontBody: FONT_SANS,
      fontMono: FONT_MONO,
      dark: false,
      cardRadius: "6px",
      cardShadow: "0 4px 16px rgba(11,31,58,0.06)",
      backdropBlur: "",
      swatches: ["#F8FAFC", "#0B1F3A", "#0284C7", "#C89B3C"]
    },
    {
      id: "cyber-neon",
      name: "Cyberpunk 霓虹暗黑",
      desc: "極夜曜黑 · 電光青與霓虹桃粉光暈 · 高科技感",
      bg: "#070B14",
      bgCss: "radial-gradient(circle at 12% 18%, rgba(0,240,255,0.16) 0%, transparent 42%), radial-gradient(circle at 88% 82%, rgba(255,46,147,0.15) 0%, transparent 44%), #070B14",
      surface: "#0F172A",
      surfaceCss: "rgba(15,23,42,0.88)",
      tint: "rgba(0,240,255,0.08)",
      text: "#F1F5F9",
      muted: "#94A3B8",
      primary: "#00F0FF",
      accent: "#FF2E93",
      border: "rgba(0,240,255,0.34)",
      fontHead: FONT_SANS,
      fontBody: FONT_SANS,
      fontMono: FONT_MONO,
      dark: true,
      cardRadius: "12px",
      cardShadow: "0 0 24px rgba(0,240,255,0.10), inset 0 1px 0 rgba(255,255,255,0.08)",
      backdropBlur: "blur(8px)",
      swatches: ["#070B14", "#00F0FF", "#FF2E93", "#0F172A"]
    },
    {
      id: "pastel-startup",
      name: "Pastel Startup 柔霧新創",
      desc: "Pitch 柔霧粉彩漸層 · 雲白圓角卡 · 靛藍與珊瑚粉",
      bg: "#EEF2FF",
      bgCss: "linear-gradient(135deg,#FDF4FF 0%,#EEF2FF 55%,#F0FDF4 100%)",
      surface: "#FFFFFF",
      surfaceCss: "rgba(255,255,255,0.92)",
      tint: "#F5F3FF",
      text: "#1E1B4B",
      muted: "#5B587E",
      primary: "#6366F1",
      accent: "#EC4899",
      border: "rgba(99,102,241,0.16)",
      fontHead: FONT_SANS,
      fontBody: FONT_SANS,
      fontMono: FONT_MONO,
      dark: false,
      cardRadius: "20px",
      cardShadow: "0 10px 30px rgba(99,102,241,0.09), 0 2px 6px rgba(236,72,153,0.06)",
      backdropBlur: "blur(6px)",
      swatches: ["#FDF4FF", "#6366F1", "#EC4899", "#F0FDF4"]
    },
    {
      id: "luxury-noir",
      name: "Luxury Noir 黑金奢華",
      desc: "霧面炭黑 · 溫潤暗金卡片 · 香檳金與象牙襯線",
      bg: "#111111",
      bgCss: "radial-gradient(circle at 82% 14%, rgba(212,175,55,0.12) 0%, transparent 40%), linear-gradient(180deg,#141311 0%,#0E0E0D 100%)",
      surface: "#1C1B19",
      surfaceCss: "#1C1B19",
      tint: "#26231D",
      text: "#F5F0E6",
      muted: "#B5AA96",
      primary: "#D4AF37",
      accent: "#E5C975",
      border: "rgba(212,175,55,0.34)",
      fontHead: FONT_DISPLAY,
      fontBody: FONT_SERIF,
      fontMono: FONT_MONO,
      dark: true,
      cardRadius: "4px",
      cardShadow: "0 12px 32px rgba(0,0,0,0.45)",
      backdropBlur: "",
      swatches: ["#111111", "#1C1B19", "#D4AF37", "#F5F0E6"]
    },
    {
      id: "medical-clean",
      name: "Bio Medical 生醫純淨",
      desc: "冰藍純白漸層 · 臨床青綠與醫療藍 · 輕透潔淨框線",
      bg: "#F0F9FF",
      bgCss: "linear-gradient(180deg,#F0F9FF 0%,#FFFFFF 100%)",
      surface: "#FFFFFF",
      surfaceCss: "#FFFFFF",
      tint: "#E6F4F9",
      text: "#0C4A6E",
      muted: "#47657A",
      primary: "#0369A1",
      accent: "#0D9488",
      border: "#BAE6FD",
      fontHead: FONT_SANS,
      fontBody: FONT_SANS,
      fontMono: FONT_MONO,
      dark: false,
      cardRadius: "14px",
      cardShadow: "0 6px 20px rgba(3,105,161,0.07)",
      backdropBlur: "",
      swatches: ["#F0F9FF", "#0369A1", "#0D9488", "#FFFFFF"]
    }
  ];

  function getTheme(id) {
    if (!id) return null;
    const key = typeof id === "string" ? id : (id.themeId || id.templateId || id.id);
    return THEMES.find((t) => t.id === key) || null;
  }

  function hexToRgb(hex) {
    if (!hex || typeof hex !== "string") return null;
    const m = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})/i);
    if (!m) return null;
    let h = m[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function parseColorRgb(str) {
    if (!str || typeof str !== "string") return null;
    const s = str.trim().toLowerCase();
    if (s === "transparent" || s === "none" || s === "inherit") return null;
    if (s.startsWith("#")) return hexToRgb(s);
    const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
    if (!m) return null;
    const a = m[4] === undefined ? 1 : parseFloat(m[4]);
    if (a <= 0.04) return null;
    return { r: parseFloat(m[1]), g: parseFloat(m[2]), b: parseFloat(m[3]), a };
  }

  function luminance(rgb) {
    if (!rgb) return 0.5;
    return (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  }

  function contrastFg(hex) {
    const rgb = parseColorRgb(hex);
    if (!rgb) return "#FFFFFF";
    return luminance(rgb) > 0.62 ? "#0F172A" : "#FFFFFF";
  }

  function normalizeBuiltIn(tpl) {
    const bg = tpl.bg || "#FAF6EE";
    const surface = tpl.surface || "#FFFFFF";
    const text = tpl.fg || "#1E293B";
    const primary = tpl.primary || "#0D4F4F";
    const accent = tpl.secondary || primary;
    const radius = Number.isFinite(tpl.radius) ? `${tpl.radius}px` : (typeof tpl.radius === "string" ? tpl.radius : "10px");
    return {
      id: tpl.id || "editorial-magazine",
      name: tpl.name || "預設主題",
      desc: tpl.en || "內建樣式預設",
      bg,
      bgCss: bg,
      surface,
      surfaceCss: surface,
      tint: tpl.tint || "#F1F5F9",
      text,
      muted: tpl.muted || "#64748B",
      primary,
      accent,
      border: tpl.border || "#CBD5E1",
      fontHead: tpl.titleFont || FONT_SERIF,
      fontBody: tpl.bodyFont || FONT_SANS,
      fontMono: tpl.monoFont || FONT_MONO,
      dark: Boolean(tpl.isDark),
      cardRadius: radius,
      cardShadow: tpl.isDark ? "0 12px 30px rgba(0,0,0,0.32)" : "0 4px 16px rgba(15,23,42,0.06)",
      backdropBlur: "",
      swatches: [bg, primary, accent, text],
      isBuiltIn: true
    };
  }

  function resolveTheme(recipeOrId, SR) {
    const pro = getTheme(recipeOrId);
    if (pro) return pro;
    const renderer = SR || (root && root.SlideRenderer);
    if (renderer && typeof renderer.getTemplate === "function") {
      try {
        return normalizeBuiltIn(renderer.getTemplate(recipeOrId));
      } catch (_err) {
        // Fallback below
      }
    }
    return THEMES[0];
  }

  function isLightColor(str) {
    const rgb = parseColorRgb(str);
    return rgb ? luminance(rgb) > 0.72 : false;
  }

  function isDarkColor(str) {
    const rgb = parseColorRgb(str);
    return rgb ? luminance(rgb) < 0.34 : false;
  }

  function isNeutralGray(rgb) {
    if (!rgb) return false;
    const max = Math.max(rgb.r, rgb.g, rgb.b);
    const min = Math.min(rgb.r, rgb.g, rgb.b);
    return (max - min) <= 28;
  }

  function isAccentColor(str) {
    const rgb = parseColorRgb(str);
    if (!rgb) return false;
    return !isNeutralGray(rgb);
  }

  function findSlideInnerRoot(slideRoot) {
    if (!slideRoot) return null;
    if (slideRoot.nodeType !== 1) return null;
    if (slideRoot.getAttribute("data-design-revision") || slideRoot.getAttribute("data-pro-layout")) {
      return slideRoot;
    }
    const inner = slideRoot.querySelector("[data-design-revision], [data-pro-layout]");
    return inner || slideRoot;
  }

  function buildThemeDecoMarkup(theme) {
    if (theme.id === "liquid-glass") {
      return `<div style="position:absolute;inset:0;overflow:hidden;pointer-events:none;">
        <div style="position:absolute;left:-90px;top:-80px;width:440px;height:440px;border-radius:50%;background:radial-gradient(circle,rgba(56,189,248,0.28) 0%,transparent 70%);filter:blur(26px);"></div>
        <div style="position:absolute;right:-70px;bottom:-110px;width:520px;height:520px;border-radius:50%;background:radial-gradient(circle,rgba(192,132,252,0.30) 0%,transparent 70%);filter:blur(32px);"></div>
        <div style="position:absolute;left:42%;top:26%;width:320px;height:320px;border-radius:50%;background:radial-gradient(circle,rgba(99,102,241,0.22) 0%,transparent 70%);filter:blur(28px);"></div>
      </div>`;
    }
    if (theme.id === "swiss-bauhaus") {
      return `<div style="position:absolute;inset:0;pointer-events:none;background-image:linear-gradient(to right,rgba(17,17,17,0.045) 1px,transparent 1px),linear-gradient(to bottom,rgba(17,17,17,0.045) 1px,transparent 1px);background-size:64px 64px;"></div>
      <div style="position:absolute;right:0;top:0;width:16px;height:100%;background:${theme.primary};pointer-events:none;"></div>`;
    }
    if (theme.id === "cyber-neon") {
      return `<div style="position:absolute;inset:0;pointer-events:none;background-image:linear-gradient(to right,rgba(0,240,255,0.05) 1px,transparent 1px),linear-gradient(to bottom,rgba(0,240,255,0.05) 1px,transparent 1px);background-size:48px 48px;"></div>
      <div style="position:absolute;top:0;left:0;right:0;height:3px;background:linear-gradient(90deg,#00F0FF,#FF2E93);pointer-events:none;"></div>`;
    }
    if (theme.id === "mckinsey-navy") {
      return `<div style="position:absolute;top:0;left:0;right:0;height:6px;background:linear-gradient(90deg,#0B1F3A 0%,#0B1F3A 70%,#0284C7 70%,#0284C7 90%,#C89B3C 90%,#C89B3C 100%);pointer-events:none;"></div>`;
    }
    if (theme.id === "pastel-startup") {
      return `<div style="position:absolute;inset:0;overflow:hidden;pointer-events:none;">
        <div style="position:absolute;right:-60px;top:-60px;width:300px;height:300px;border-radius:50%;background:radial-gradient(circle,rgba(236,72,153,0.12) 0%,transparent 70%);"></div>
        <div style="position:absolute;left:-80px;bottom:-80px;width:360px;height:360px;border-radius:50%;background:radial-gradient(circle,rgba(99,102,241,0.11) 0%,transparent 70%);"></div>
      </div>`;
    }
    if (theme.id === "luxury-noir") {
      return `<div style="position:absolute;inset:14px;border:1px solid rgba(212,175,55,0.28);pointer-events:none;"></div>`;
    }
    if (theme.id === "medical-clean") {
      return `<div style="position:absolute;top:0;left:0;right:0;height:4px;background:linear-gradient(90deg,#0369A1,#0D9488);pointer-events:none;"></div>
      <div style="position:absolute;right:-100px;top:40px;width:360px;height:360px;border-radius:50%;background:radial-gradient(circle,rgba(13,148,136,0.08) 0%,transparent 70%);pointer-events:none;"></div>`;
    }
    if (theme.id === "apple-bento") {
      return `<div style="position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 86% 10%, rgba(0,113,227,0.05) 0%, transparent 45%);"></div>`;
    }
    return "";
  }

  function applyThemeToSlide(slideRoot, themeOrId) {
    const target = findSlideInnerRoot(slideRoot);
    const theme = typeof themeOrId === "string" ? resolveTheme(themeOrId) : (themeOrId || THEMES[0]);
    if (!target || !theme) return target;

    // Pro layouts already render with theme tokens natively.
    if (target.getAttribute("data-pro-layout")) {
      target.setAttribute("data-pro-theme", theme.id);
      return target;
    }

    target.setAttribute("data-pro-theme", theme.id);
    target.style.background = theme.bgCss;
    target.style.color = theme.text;
    target.style.fontFamily = theme.fontBody;

    // Inject idempotent ambient theme layer behind slide content (z-index: 0)
    const oldDeco = target.querySelector("[data-pro-theme-deco]");
    if (oldDeco && oldDeco.parentNode) oldDeco.parentNode.removeChild(oldDeco);
    const decoHtml = buildThemeDecoMarkup(theme);
    if (decoHtml && typeof target.ownerDocument !== "undefined") {
      const deco = target.ownerDocument.createElement("div");
      deco.setAttribute("data-pro-theme-deco", theme.id);
      deco.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:0;";
      deco.innerHTML = decoHtml;
      if (target.firstChild) target.insertBefore(deco, target.firstChild);
      else target.appendChild(deco);
    }

    const oldBgSvgs = target.querySelectorAll("svg[data-el$='-bg'], [data-el='editorial-frame']");
    for (let i = 0; i < oldBgSvgs.length; i++) {
      oldBgSvgs[i].style.opacity = theme.dark ? "0.14" : "0.18";
      if (theme.id === "swiss-bauhaus" || theme.id === "liquid-glass" || theme.id === "cyber-neon" || theme.id === "luxury-noir") {
        oldBgSvgs[i].style.display = "none";
      } else {
        oldBgSvgs[i].style.display = "";
      }
    }

    const els = target.querySelectorAll("*");
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (el.closest("[data-pro-theme-deco]") || el.closest("[data-pro-theme-keep]")) continue;
      const tag = (el.tagName || "").toUpperCase();
      if (tag === "IMG" || tag === "PATH" || tag === "CIRCLE" || tag === "RECT" || tag === "LINE" || tag === "POLYGON" || tag === "POLYLINE") {
        if (tag !== "IMG") {
          const fill = el.getAttribute("fill");
          const stroke = el.getAttribute("stroke");
          if (fill && fill !== "none" && fill !== "transparent") {
            if (isAccentColor(fill)) el.setAttribute("fill", theme.primary);
            else if (theme.dark && isDarkColor(fill)) el.setAttribute("fill", theme.surface);
            else if (!theme.dark && isLightColor(fill)) el.setAttribute("fill", theme.tint);
          }
          if (stroke && stroke !== "none" && stroke !== "transparent") {
            if (isAccentColor(stroke)) el.setAttribute("stroke", theme.primary);
            else el.setAttribute("stroke", theme.border);
          }
        }
        continue;
      }

      const st = el.style;
      if (!st) continue;

      // Restyle inline background colors cleanly without changing layout sizing.
      const rawBg = st.backgroundColor || st.background || "";
      let appliedSolidPrimary = false;
      if (rawBg && !rawBg.includes("gradient") && !rawBg.includes("url(") && rawBg !== "transparent") {
        const bgRgb = parseColorRgb(rawBg);
        if (bgRgb) {
          const lum = luminance(bgRgb);
          const isCardLike = el.getAttribute("data-el")?.startsWith("adaptive-point-") ||
            Boolean(st.boxShadow && st.boxShadow !== "none") ||
            Boolean(st.borderWidth && parseFloat(st.borderWidth) > 0) ||
            (st.border && st.border !== "none");

          if (!isNeutralGray(bgRgb) && (lum > 0.12 && lum < 0.78)) {
            // Solid accent / primary header / bar / badge
            st.background = theme.primary;
            st.color = contrastFg(theme.primary);
            appliedSolidPrimary = true;
          } else if (lum >= 0.88) {
            st.background = theme.surfaceCss;
            if (theme.backdropBlur && isCardLike) {
              st.backdropFilter = theme.backdropBlur;
              st.webkitBackdropFilter = theme.backdropBlur;
            }
          } else if (lum >= 0.65) {
            st.background = theme.tint;
            if (theme.backdropBlur && isCardLike) {
              st.backdropFilter = theme.backdropBlur;
              st.webkitBackdropFilter = theme.backdropBlur;
            }
          } else if (lum <= 0.28) {
            // Originally dark emphasis card or bar
            if (theme.dark) {
              st.background = theme.tint;
              st.color = theme.text;
            } else {
              st.background = theme.primary;
              st.color = contrastFg(theme.primary);
              appliedSolidPrimary = true;
            }
          }
        }
      }

      // Restyle card radius / shadow for genuine card blocks only
      const isCardBlock = el.getAttribute("data-el")?.startsWith("adaptive-point-") ||
        (st.padding && parseFloat(st.padding) >= 12 && (st.border || st.boxShadow) && tag === "DIV");
      if (isCardBlock) {
        if (theme.cardRadius) st.borderRadius = theme.cardRadius;
        if (theme.cardShadow && !rawBg.includes("transparent")) st.boxShadow = theme.cardShadow;
        if (theme.backdropBlur) {
          st.backdropFilter = theme.backdropBlur;
          st.webkitBackdropFilter = theme.backdropBlur;
        }
      }

      // Restyle borders cleanly
      const hasBorder = (st.borderTopColor && st.borderTopWidth && parseFloat(st.borderTopWidth) > 0) ||
        (st.borderLeftColor && st.borderLeftWidth && parseFloat(st.borderLeftWidth) > 0) ||
        (st.borderColor && st.borderWidth && parseFloat(st.borderWidth) > 0);
      if (hasBorder) {
        if (st.borderTopColor && isAccentColor(st.borderTopColor)) st.borderTopColor = theme.primary;
        else if (st.borderTopColor) st.borderTopColor = theme.border;
        if (st.borderLeftColor && isAccentColor(st.borderLeftColor)) st.borderLeftColor = theme.primary;
        else if (st.borderLeftColor) st.borderLeftColor = theme.border;
        if (st.borderRightColor) st.borderRightColor = theme.border;
        if (st.borderBottomColor) st.borderBottomColor = theme.border;
      }

      // Restyle text colors and heading font family
      if (tag === "H1" || tag === "H2" || tag === "H3") {
        st.fontFamily = theme.fontHead;
      }
      if (!appliedSolidPrimary && st.color) {
        const fgRgb = parseColorRgb(st.color);
        if (fgRgb) {
          const lum = luminance(fgRgb);
          const parentBg = el.parentElement && el.parentElement.style ? (el.parentElement.style.backgroundColor || el.parentElement.style.background) : "";
          const onPrimary = parentBg && (parentBg.toLowerCase() === theme.primary.toLowerCase());
          if (onPrimary) {
            st.color = contrastFg(theme.primary);
          } else if (tag === "STRONG") {
            st.color = theme.accent || theme.primary;
          } else if (!isNeutralGray(fgRgb) && lum < 0.85) {
            st.color = theme.primary;
          } else if (theme.dark) {
            st.color = (lum < 0.45) ? theme.text : (lum < 0.72 ? theme.muted : theme.text);
          } else {
            st.color = (lum > 0.75) ? theme.text : (lum > 0.34 ? theme.muted : theme.text);
          }
        }
      }
    }

    return target;
  }

  const api = {
    THEMES,
    getTheme,
    resolveTheme,
    applyThemeToSlide,
    contrastFg
  };

  root.SlideThemesPro = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
