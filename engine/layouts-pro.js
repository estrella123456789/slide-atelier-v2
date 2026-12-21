/* ==========================================================================
   Slide Atelier — layouts-pro.js (window.SlideLayoutsPro)
   12 modern, high-impact, full-canvas 1280×720 layouts with adaptive density
   for 1, 2, 3, 4, 5+ points. Zero undefined, zero NaN, zero lorem ipsum.
   ========================================================================== */
(function (root) {
  "use strict";

  const LAYOUTS = [
    { id: "bento-hero-grid", cat: "便當盒與卡片", category: "便當盒與卡片", label: "便當盒非對稱網格", desc: "Apple/Gamma 風 1 大主卡＋自適應副卡滿版配置" },
    { id: "feature-spotlight-grid", cat: "便當盒與卡片", category: "便當盒與卡片", label: "產品特色卡片牆", desc: "SaaS 頂部色條＋大號數字徽章自適應網格" },
    { id: "kpi-dashboard-pro", cat: "數據與圖表", category: "數據與圖表", label: "高管 KPI 數據儀表板", desc: "巨字關鍵指標卡＋誠實比例條＋底部總結列" },
    { id: "funnel-conversion", cat: "數據與圖表", category: "數據與圖表", label: "商業漏斗圖", desc: "左側梯形漏斗層級＋右側對齊說明卡片" },
    { id: "swot-quadrant", cat: "管顧模型", category: "管顧模型", label: "SWOT 四象限矩陣", desc: "滿版 S/W/O/T 色彩識別象限卡與浮水印字母" },
    { id: "pyramid-hierarchy", cat: "管顧模型", category: "管顧模型", label: "Minto 金字塔階層", desc: "左側分層金字塔視覺＋右側邏輯說明列" },
    { id: "comparison-vs-cards", cat: "管顧模型", category: "管顧模型", label: "雙欄 VS 對決卡", desc: "左右滿高對比陣營卡片與中央醒目 VS 徽章" },
    { id: "matrix-2x2-quadrant", cat: "管顧模型", category: "管顧模型", label: "策略 2×2 座標象限", desc: "雙向 X/Y 座標軸與四象限策略定位卡片" },
    { id: "roadmap-swimlanes", cat: "流程與時間軸", category: "流程與時間軸", label: "產品路線圖泳道", desc: "水平階段泳道軌道＋里程碑膠囊＋詳述卡" },
    { id: "process-chevron", cat: "流程與時間軸", category: "流程與時間軸", label: "箭頭階梯流程", desc: "滿寬推進式箭頭色塊＋對齊滿高內容卡片" },
    { id: "editorial-big-quote", cat: "圖文雜誌", category: "圖文雜誌", label: "雜誌巨字宣言", desc: "左側 45% 巨字金句主視覺＋右側結構重點卡" },
    { id: "split-fullbleed-photo", cat: "圖文雜誌", category: "圖文雜誌", label: "50/50 滿版雜誌圖文", desc: "半版滿框攝影（無圖時生成專屬幾何藝術）＋重點區" }
  ];

  function escapeHtml(str) {
    return String(str ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  function formatRich(str, accent) {
    return escapeHtml(str).replace(/\*\*(.+?)\*\*/g, `<strong style="color:${accent};font-weight:800;">$1</strong>`);
  }

  function contrastFg(hex) {
    if (!hex || typeof hex !== "string") return "#FFFFFF";
    const m = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})/i);
    if (!m) return "#FFFFFF";
    let h = m[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    if (Number.isNaN(n)) return "#FFFFFF";
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 158 ? "#0F172A" : "#FFFFFF";
  }

  function safeTheme(theme) {
    if (theme && theme.bgCss && theme.primary) return theme;
    if (root.SlideThemesPro && typeof root.SlideThemesPro.resolveTheme === "function") {
      return root.SlideThemesPro.resolveTheme(theme || "apple-bento");
    }
    return {
      id: "apple-bento",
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
      fontHead: "'Noto Sans TC', system-ui, sans-serif",
      fontBody: "'Noto Sans TC', system-ui, sans-serif",
      fontMono: "'JetBrains Mono', monospace",
      dark: false,
      cardRadius: "20px",
      cardShadow: "0 4px 20px rgba(0,0,0,0.05)",
      backdropBlur: ""
    };
  }

  function cardCss(t, opts = {}) {
    const bg = opts.bg || t.surfaceCss || t.surface;
    const border = opts.border || `1px solid ${t.border}`;
    const radius = opts.radius !== undefined ? opts.radius : t.cardRadius;
    const shadow = opts.shadow !== undefined ? opts.shadow : t.cardShadow;
    const blur = (!opts.noBlur && t.backdropBlur) ? `backdrop-filter:${t.backdropBlur};-webkit-backdrop-filter:${t.backdropBlur};` : "";
    return `background:${bg};border:${border};border-radius:${radius};box-shadow:${shadow};${blur}box-sizing:border-box;`;
  }

  function accentSolidBg(t) {
    if (t.id === "liquid-glass") return "linear-gradient(135deg,rgba(56,189,248,0.28) 0%,rgba(192,132,252,0.28) 100%)";
    if (t.id === "cyber-neon") return "linear-gradient(135deg,rgba(0,240,255,0.22) 0%,rgba(255,46,147,0.18) 100%)";
    if (t.id === "luxury-noir") return "linear-gradient(135deg,#2A2416 0%,#1C1B19 100%)";
    if (t.id === "pastel-startup") return `linear-gradient(135deg,${t.primary} 0%,${t.accent} 100%)`;
    if (t.id === "mckinsey-navy") return "linear-gradient(135deg,#0B1F3A 0%,#12345B 100%)";
    if (t.id === "medical-clean") return `linear-gradient(135deg,${t.primary} 0%,${t.accent} 100%)`;
    return t.primary;
  }

  function accentSolidFg(t) {
    if (t.id === "liquid-glass" || t.id === "cyber-neon" || t.id === "luxury-noir") return t.text;
    if (t.id === "pastel-startup" || t.id === "mckinsey-navy" || t.id === "medical-clean") return "#FFFFFF";
    return contrastFg(t.primary);
  }

  function accentMutedOnSolid(t) {
    if (t.id === "liquid-glass" || t.id === "cyber-neon" || t.id === "luxury-noir") return t.muted;
    const fg = accentSolidFg(t);
    return fg === "#FFFFFF" ? "rgba(255,255,255,0.82)" : "rgba(15,23,42,0.75)";
  }

  function accentBorderOnSolid(t) {
    if (t.id === "liquid-glass") return "1px solid rgba(56,189,248,0.45)";
    if (t.id === "cyber-neon") return "1px solid rgba(0,240,255,0.65)";
    if (t.id === "luxury-noir") return "1px solid rgba(212,175,55,0.55)";
    return "1px solid transparent";
  }

  function pickAccent(t, idx) {
    const pool = t.gold
      ? [t.primary, t.accent, t.gold, "#0F766E", "#475569"]
      : [t.primary, t.accent, t.primary, t.accent, t.muted];
    return pool[idx % pool.length];
  }

  function getPoints(data) {
    const raw = Array.isArray(data && data.points) ? data.points : [];
    return raw.map((p, idx) => ({
      num: p && p.num ? String(p.num) : String(idx + 1).padStart(2, "0"),
      title: p && p.title ? String(p.title) : "",
      stat: p && p.stat !== undefined && p.stat !== null ? String(p.stat) : "",
      statLabel: p && p.statLabel ? String(p.statLabel) : "",
      desc: p && p.desc ? String(p.desc) : "",
      action: p && p.action ? String(p.action) : ""
    }));
  }

  function extractNumeric(str) {
    if (!str) return null;
    const cleaned = String(str).replace(/,/g, "");
    const m = cleaned.match(/-?\d+(?:\.\d+)?/);
    if (!m) return null;
    const val = parseFloat(m[0]);
    if (!Number.isFinite(val)) return null;
    const isPercent = /%/.test(cleaned);
    return { val, isPercent, raw: m[0] };
  }

  function decoLayer(t) {
    if (t.id === "liquid-glass") {
      return `<div data-pro-theme-deco="liquid-glass" style="position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0;">
        <div style="position:absolute;left:-100px;top:-90px;width:460px;height:460px;border-radius:50%;background:radial-gradient(circle,rgba(56,189,248,0.28) 0%,transparent 70%);filter:blur(28px);"></div>
        <div style="position:absolute;right:-80px;bottom:-120px;width:540px;height:540px;border-radius:50%;background:radial-gradient(circle,rgba(192,132,252,0.32) 0%,transparent 70%);filter:blur(34px);"></div>
        <div style="position:absolute;left:38%;top:20%;width:340px;height:340px;border-radius:50%;background:radial-gradient(circle,rgba(99,102,241,0.22) 0%,transparent 70%);filter:blur(30px);"></div>
      </div>`;
    }
    if (t.id === "swiss-bauhaus") {
      return `<div data-pro-theme-deco="swiss-bauhaus" style="position:absolute;inset:0;pointer-events:none;z-index:0;background-image:linear-gradient(to right,rgba(17,17,17,0.045) 1px,transparent 1px),linear-gradient(to bottom,rgba(17,17,17,0.045) 1px,transparent 1px);background-size:64px 64px;">
        <div style="position:absolute;right:0;top:0;width:12px;height:100%;background:${t.primary};"></div>
      </div>`;
    }
    if (t.id === "cyber-neon") {
      return `<div data-pro-theme-deco="cyber-neon" style="position:absolute;inset:0;pointer-events:none;z-index:0;background-image:linear-gradient(to right,rgba(0,240,255,0.05) 1px,transparent 1px),linear-gradient(to bottom,rgba(0,240,255,0.05) 1px,transparent 1px);background-size:48px 48px;">
        <div style="position:absolute;top:0;left:0;right:0;height:3px;background:linear-gradient(90deg,#00F0FF,#FF2E93);"></div>
      </div>`;
    }
    if (t.id === "mckinsey-navy") {
      return `<div data-pro-theme-deco="mckinsey-navy" style="position:absolute;inset:0;pointer-events:none;z-index:0;">
        <div style="position:absolute;top:0;left:0;right:0;height:6px;background:linear-gradient(90deg,#0B1F3A 0%,#0B1F3A 72%,#0284C7 72%,#0284C7 91%,#C89B3C 91%,#C89B3C 100%);"></div>
      </div>`;
    }
    if (t.id === "pastel-startup") {
      return `<div data-pro-theme-deco="pastel-startup" style="position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0;">
        <div style="position:absolute;right:-60px;top:-60px;width:320px;height:320px;border-radius:50%;background:radial-gradient(circle,rgba(236,72,153,0.14) 0%,transparent 70%);"></div>
        <div style="position:absolute;left:-70px;bottom:-70px;width:380px;height:380px;border-radius:50%;background:radial-gradient(circle,rgba(99,102,241,0.12) 0%,transparent 70%);"></div>
      </div>`;
    }
    if (t.id === "luxury-noir") {
      return `<div data-pro-theme-deco="luxury-noir" style="position:absolute;inset:12px;border:1px solid rgba(212,175,55,0.28);pointer-events:none;z-index:0;"></div>`;
    }
    if (t.id === "medical-clean") {
      return `<div data-pro-theme-deco="medical-clean" style="position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0;">
        <div style="position:absolute;top:0;left:0;right:0;height:4px;background:linear-gradient(90deg,#0369A1,#0D9488);"></div>
        <div style="position:absolute;right:-100px;top:30px;width:380px;height:380px;border-radius:50%;background:radial-gradient(circle,rgba(13,148,136,0.09) 0%,transparent 70%);"></div>
      </div>`;
    }
    if (t.id === "apple-bento") {
      return `<div data-pro-theme-deco="apple-bento" style="position:absolute;inset:0;pointer-events:none;z-index:0;background:radial-gradient(circle at 86% 8%,rgba(0,113,227,0.06) 0%,transparent 45%);"></div>`;
    }
    return "";
  }

  function renderHeader(data, t, opts = {}) {
    const title = data.title || "";
    const sub = data.sub || "";
    const rawKicker = data.kicker ? String(data.kicker).replace(/^\d+\s*[·|｜.]\s*/, "").trim() : "";
    const kicker = rawKicker && rawKicker !== data.chapter && rawKicker !== title ? rawKicker : "";
    const titleLen = title.length;
    const titleSize = opts.titleSize || (titleLen > 24 ? 32 : titleLen > 16 ? 36 : 40);
    const padX = opts.padX !== undefined ? opts.padX : 48;
    const padTop = opts.padTop !== undefined ? opts.padTop : 26;
    const pillBg = t.dark ? "rgba(255,255,255,0.08)" : t.tint;
    const pillBorder = t.id === "swiss-bauhaus" ? `1px solid ${t.text}` : `1px solid ${t.border}`;

    return `<div data-pro-header="1" style="padding:${padTop}px ${padX}px 12px;position:relative;z-index:4;flex-shrink:0;">
      ${kicker ? `<div style="margin-bottom:8px;display:flex;align-items:center;gap:10px;">
        <span style="display:inline-flex;align-items:center;gap:7px;padding:4px 12px;font-family:${t.fontMono};font-size:13px;font-weight:700;letter-spacing:0.06em;color:${t.primary};background:${pillBg};border:${pillBorder};border-radius:${t.id === "swiss-bauhaus" ? "0px" : "999px"};">
          <span style="width:7px;height:7px;border-radius:${t.id === "swiss-bauhaus" ? "0px" : "50%"};background:${t.primary};display:inline-block;"></span>${escapeHtml(kicker)}
        </span>
      </div>` : ""}
      <h2 style="margin:0;font-family:${t.fontHead};font-size:${titleSize}px;font-weight:800;line-height:1.18;letter-spacing:-0.015em;color:${t.text};overflow-wrap:anywhere;">${escapeHtml(title)}</h2>
      ${sub ? `<p style="margin:7px 0 0;font-size:16px;line-height:1.48;color:${t.muted};max-width:86ch;overflow-wrap:anywhere;">${escapeHtml(sub)}</p>` : ""}
    </div>`;
  }

  function renderFooter(data, t, padX = 48) {
    const numRaw = parseInt(data.num || "1", 10) || 1;
    const slideIdx = Math.max(0, numRaw - 1);
    const numStr = slideIdx > 0 ? String(slideIdx).padStart(2, "0") : "";
    const chapter = data.chapter ? String(data.chapter).trim() : "";
    return `<div data-pro-footer="1" style="height:40px;padding:0 ${padX}px;display:flex;align-items:center;justify-content:space-between;position:relative;z-index:4;flex-shrink:0;">
      <div style="position:absolute;left:${padX}px;right:${padX}px;top:0;height:1px;background:${t.border};opacity:0.65;"></div>
      <span style="font-size:13px;font-weight:600;color:${t.muted};letter-spacing:0.03em;">${escapeHtml(chapter)}</span>
      ${numStr ? `<span style="font-family:${t.fontMono};font-size:13px;font-weight:700;color:${t.muted};letter-spacing:0.08em;">${numStr}</span>` : "<span></span>"}
    </div>`;
  }

  function summaryStrip(text, t, extraStyle = "") {
    if (!text) return "";
    return `<div style="${cardCss(t, { bg: t.dark ? t.tint : t.tint, radius: t.cardRadius === "0px" ? "0px" : "14px", shadow: "none" })}padding:12px 20px;display:flex;align-items:center;gap:14px;flex-shrink:0;${extraStyle}">
      <span style="width:4px;height:22px;border-radius:2px;background:${t.primary};flex-shrink:0;"></span>
      <p style="margin:0;font-size:15px;line-height:1.45;color:${t.text};overflow-wrap:anywhere;">${formatRich(text, t.primary)}</p>
    </div>`;
  }

  function emptyStateCard(data, t) {
    const msg = data.summary || data.sub || data.title || "核心重點";
    return `<div style="flex:1;min-height:0;display:flex;align-items:center;justify-content:center;">
      <div style="${cardCss(t)}padding:48px 56px;max-width:860px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:18px;">
        ${data.highlightStat && data.highlightStat.value ? `<div style="font-family:${t.fontHead};font-size:64px;font-weight:900;line-height:1.05;color:${t.primary};">${escapeHtml(data.highlightStat.value)}</div>` : ""}
        <div style="font-family:${t.fontHead};font-size:28px;font-weight:800;line-height:1.3;color:${t.text};">${formatRich(msg, t.primary)}</div>
        ${data.highlightStat && data.highlightStat.label ? `<div style="font-size:16px;color:${t.muted};">${escapeHtml(data.highlightStat.label)}</div>` : ""}
      </div>
    </div>`;
  }

  function shell(layoutId, data, t, bodyHtml, opts = {}) {
    const noChrome = Boolean(opts.noChrome);
    const padX = opts.padX !== undefined ? opts.padX : 48;
    const inner = noChrome
      ? bodyHtml
      : `${renderHeader(data, t, opts)}<div data-pro-body="1" style="flex:1;min-height:0;padding:8px ${padX}px 18px;display:flex;flex-direction:column;gap:14px;position:relative;z-index:4;">${bodyHtml}</div>${renderFooter(data, t, padX)}`;

    return `<div data-pro-layout="${layoutId}" data-pro-theme="${t.id}" style="position:relative;width:1280px;height:720px;overflow:hidden;box-sizing:border-box;display:flex;flex-direction:column;background:${t.bgCss};color:${t.text};font-family:${t.fontBody};">
      ${decoLayer(t)}
      ${inner}
    </div>`;
  }

  // -------------------- 1. bento-hero-grid --------------------
  function layoutBentoHeroGrid(data, t) {
    const pts = getPoints(data);
    const hs = data.highlightStat && data.highlightStat.value ? data.highlightStat : null;
    if (!pts.length) return shell("bento-hero-grid", data, t, emptyStateCard(data, t));

    const solidCard = (content) => `<div style="${cardCss(t, { bg: accentSolidBg(t), border: accentBorderOnSolid(t) })}padding:28px 30px;display:flex;flex-direction:column;justify-content:space-between;gap:14px;min-height:0;min-width:0;color:${accentSolidFg(t)};">${content}</div>`;
    const subCard = (pt, idx, compact) => {
      const acc = pickAccent(t, idx);
      return `<div style="${cardCss(t)}padding:${compact ? "18px 20px" : "24px 26px"};display:flex;flex-direction:column;justify-content:space-between;gap:${compact ? "8px" : "12px"};min-height:0;min-width:0;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <span style="display:inline-flex;align-items:center;justify-content:center;padding:3px 10px;border-radius:${t.id === "swiss-bauhaus" ? "0px" : "999px"};background:${t.tint};color:${acc};font-family:${t.fontMono};font-size:13px;font-weight:700;">${escapeHtml(pt.num)}</span>
          ${pt.stat ? `<span style="font-family:${t.fontHead};font-size:${compact ? "22px" : "28px"};font-weight:900;color:${acc};line-height:1.1;">${escapeHtml(pt.stat)}</span>` : ""}
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${pt.title ? `<h3 style="margin:0;font-family:${t.fontHead};font-size:${compact ? "20px" : "23px"};font-weight:800;line-height:1.25;color:${t.text};overflow-wrap:anywhere;">${escapeHtml(pt.title)}</h3>` : ""}
          ${pt.desc ? `<p style="margin:0;font-size:${compact ? "15px" : "16px"};line-height:1.5;color:${t.muted};overflow-wrap:anywhere;">${formatRich(pt.desc, acc)}</p>` : ""}
        </div>
        ${pt.action ? `<div style="padding-top:8px;border-top:1px solid ${t.border};font-size:14px;font-weight:600;color:${t.text};overflow-wrap:anywhere;">${escapeHtml(pt.action)}</div>` : ""}
      </div>`;
    };

    const heroPt = pts[0];
    const heroStat = hs ? hs.value : (heroPt.stat || heroPt.num);
    const heroLabel = hs ? hs.label : (heroPt.statLabel || "核心焦點");
    const heroHtml = solidCard(`
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
        <span style="font-family:${t.fontMono};font-size:13px;font-weight:700;letter-spacing:0.08em;color:${accentMutedOnSolid(t)};text-transform:uppercase;">${escapeHtml(heroLabel)}</span>
        <span style="width:10px;height:10px;border-radius:${t.id === "swiss-bauhaus" ? "0px" : "50%"};background:${t.gold || accentSolidFg(t)};opacity:0.9;"></span>
      </div>
      <div style="display:flex;flex-direction:column;gap:12px;">
        ${heroStat ? `<div style="font-family:${t.fontHead};font-size:${heroStat.length > 8 ? "40px" : "58px"};font-weight:900;line-height:1.08;letter-spacing:-0.02em;color:${accentSolidFg(t)};overflow-wrap:anywhere;">${escapeHtml(heroStat)}</div>` : ""}
        ${heroPt.title ? `<h3 style="margin:0;font-family:${t.fontHead};font-size:26px;font-weight:800;line-height:1.25;color:${accentSolidFg(t)};">${escapeHtml(heroPt.title)}</h3>` : ""}
        ${heroPt.desc ? `<p style="margin:0;font-size:16px;line-height:1.55;color:${accentMutedOnSolid(t)};overflow-wrap:anywhere;">${escapeHtml(heroPt.desc)}</p>` : ""}
      </div>
      ${heroPt.action ? `<div style="padding-top:12px;border-top:1px solid rgba(255,255,255,0.22);font-size:15px;font-weight:600;color:${accentSolidFg(t)};">${escapeHtml(heroPt.action)}</div>` : ""}
    `);

    const n = pts.length;
    let gridHtml = "";
    if (n === 1) {
      gridHtml = `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr;gap:16px;">${heroHtml}</div>`;
    } else if (n === 2) {
      gridHtml = `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1.25fr 1fr;gap:18px;">${heroHtml}${subCard(pts[1], 1, false)}</div>`;
    } else if (n === 3) {
      gridHtml = `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1.08fr 1fr;gap:18px;">
        ${heroHtml}
        <div style="display:grid;grid-template-rows:1fr 1fr;gap:16px;min-height:0;">
          ${subCard(pts[1], 1, false)}
          ${subCard(pts[2], 2, false)}
        </div>
      </div>`;
    } else if (n === 4) {
      gridHtml = `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1.05fr 1.25fr;gap:18px;">
        ${heroHtml}
        <div style="display:grid;grid-template-rows:1fr 1fr;gap:16px;min-height:0;">
          ${subCard(pts[1], 1, true)}
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;min-height:0;">
            ${subCard(pts[2], 2, true)}
            ${subCard(pts[3], 3, true)}
          </div>
        </div>
      </div>`;
    } else {
      const rest = pts.slice(1, 5);
      gridHtml = `<div style="flex:1;min-height:0;display:grid;grid-template-columns:0.95fr 1.35fr;gap:18px;">
        ${heroHtml}
        <div style="display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:16px;min-height:0;">
          ${rest.map((pt, i) => subCard(pt, i + 1, true)).join("")}
        </div>
      </div>`;
    }

    return shell("bento-hero-grid", data, t, `${gridHtml}${summaryStrip(data.summary, t)}`);
  }

  // -------------------- 2. kpi-dashboard-pro --------------------
  function layoutKpiDashboardPro(data, t) {
    const pts = getPoints(data);
    if (!pts.length) return shell("kpi-dashboard-pro", data, t, emptyStateCard(data, t));

    const parsed = pts.map((p) => extractNumeric(p.stat) || extractNumeric(p.desc) || extractNumeric(p.title));
    const maxNonPct = Math.max(0, ...parsed.map((x) => (x && !x.isPercent && x.val > 0 ? x.val : 0)));
    const n = pts.length;
    const cols = n === 1 ? 1 : n === 2 ? 2 : n === 3 ? 3 : n === 4 ? 2 : 3;

    const kpiCard = (pt, i, spanFull = false) => {
      const acc = pickAccent(t, i);
      const numInfo = parsed[i];
      const displayVal = pt.stat || (numInfo ? numInfo.raw : pt.num);
      let barWidth = 0;
      let hasBar = false;
      if (numInfo && numInfo.isPercent) {
        barWidth = Math.max(0, Math.min(100, numInfo.val));
        hasBar = true;
      } else if (numInfo && numInfo.val >= 0 && maxNonPct > 0) {
        barWidth = Math.max(0, Math.min(100, (numInfo.val / maxNonPct) * 100));
        hasBar = true;
      }

      const fontSz = displayVal.length > 9 ? 32 : displayVal.length > 6 ? 40 : (n <= 3 ? 52 : 44);
      return `<div style="${cardCss(t)}${spanFull ? "grid-column:span 2;" : ""}padding:22px 26px;display:flex;flex-direction:column;justify-content:space-between;gap:12px;min-height:0;min-width:0;border-top:4px solid ${acc};">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <span style="font-size:14px;font-weight:700;color:${t.muted};">${escapeHtml(pt.statLabel || pt.title || "關鍵指標")}</span>
          <span style="font-family:${t.fontMono};font-size:13px;font-weight:700;color:${acc};padding:2px 9px;border-radius:${t.id === "swiss-bauhaus" ? "0px" : "999px"};background:${t.tint};">${escapeHtml(pt.num)}</span>
        </div>
        <div style="font-family:${t.fontHead};font-size:${fontSz}px;font-weight:900;line-height:1.08;letter-spacing:-0.02em;color:${i === 0 ? acc : t.text};overflow-wrap:anywhere;">${escapeHtml(displayVal)}</div>
        ${hasBar ? `<div style="height:8px;width:100%;background:${t.tint};border-radius:999px;overflow:hidden;">
          <div style="height:100%;width:${barWidth.toFixed(1)}%;background:${acc};border-radius:999px;"></div>
        </div>` : `<div style="height:3px;width:48px;background:${acc};border-radius:2px;"></div>`}
        <div style="display:flex;flex-direction:column;gap:5px;">
          ${pt.title ? `<div style="font-size:18px;font-weight:800;line-height:1.3;color:${t.text};">${escapeHtml(pt.title)}</div>` : ""}
          ${pt.desc ? `<div style="font-size:15px;line-height:1.48;color:${t.muted};overflow-wrap:anywhere;">${formatRich(pt.desc, acc)}</div>` : ""}
        </div>
      </div>`;
    };

    const gridStyle = n === 5
      ? "display:grid;grid-template-columns:repeat(6,1fr);grid-template-rows:1fr 1fr;gap:16px;"
      : `display:grid;grid-template-columns:repeat(${cols},1fr);gap:18px;`;

    const cardsHtml = pts.map((pt, i) => {
      if (n === 5) {
        const span = i < 2 ? 3 : 2;
        return kpiCard(pt, i, false).replace('style="', `style="grid-column:span ${span};`);
      }
      return kpiCard(pt, i, false);
    }).join("");

    const hs = data.highlightStat && data.highlightStat.value
      ? `<div style="${cardCss(t, { bg: accentSolidBg(t), border: accentBorderOnSolid(t) })}padding:14px 22px;display:flex;align-items:center;justify-content:space-between;gap:20px;flex-shrink:0;color:${accentSolidFg(t)};">
          <div style="display:flex;align-items:baseline;gap:14px;">
            <span style="font-family:${t.fontHead};font-size:28px;font-weight:900;">${escapeHtml(data.highlightStat.value)}</span>
            <span style="font-size:15px;font-weight:700;color:${accentMutedOnSolid(t)};">${escapeHtml(data.highlightStat.label || "")}</span>
          </div>
          <span style="font-size:15px;color:${accentMutedOnSolid(t)};">${escapeHtml(data.summary ? data.summary.replace(/\*\*/g, "") : (data.highlightStat.desc || ""))}</span>
        </div>`
      : summaryStrip(data.summary, t);

    return shell("kpi-dashboard-pro", data, t, `<div style="flex:1;min-height:0;${gridStyle}">${cardsHtml}</div>${hs}`);
  }

  // -------------------- 3. swot-quadrant --------------------
  function layoutSwotQuadrant(data, t) {
    const pts = getPoints(data);
    if (!pts.length) return shell("swot-quadrant", data, t, emptyStateCard(data, t));

    const meta = [
      { letter: "S", label: "優勢 Strengths", color: t.dark ? "#34D399" : "#059669" },
      { letter: "W", label: "劣勢 Weaknesses", color: t.dark ? "#FBBF24" : "#D97706" },
      { letter: "O", label: "機會 Opportunities", color: t.dark ? "#38BDF8" : "#0284C7" },
      { letter: "T", label: "威脅 Threats", color: t.dark ? "#FB7185" : "#E11D48" }
    ];

    const quadCard = (pt, i) => {
      const m = meta[i % 4];
      return `<div style="${cardCss(t)}position:relative;overflow:hidden;padding:22px 26px;display:flex;flex-direction:column;justify-content:space-between;gap:10px;border-left:6px solid ${m.color};min-height:0;min-width:0;">
        <div style="position:absolute;right:18px;bottom:-18px;font-family:${t.fontHead};font-size:120px;font-weight:900;line-height:1;color:${m.color};opacity:0.09;pointer-events:none;">${m.letter}</div>
        <div style="display:flex;align-items:center;justify-content:space-between;position:relative;z-index:2;">
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="width:34px;height:34px;border-radius:${t.id === "swiss-bauhaus" ? "0px" : "10px"};background:${m.color};color:#FFFFFF;font-family:${t.fontHead};font-size:20px;font-weight:900;display:inline-flex;align-items:center;justify-content:center;">${m.letter}</span>
            <span style="font-size:14px;font-weight:800;color:${m.color};letter-spacing:0.04em;">${m.label}</span>
          </div>
          ${pt.stat ? `<span style="font-family:${t.fontMono};font-size:18px;font-weight:800;color:${t.text};">${escapeHtml(pt.stat)}</span>` : ""}
        </div>
        <div style="position:relative;z-index:2;display:flex;flex-direction:column;gap:8px;flex:1;justify-content:center;">
          ${pt.title ? `<h3 style="margin:0;font-family:${t.fontHead};font-size:22px;font-weight:800;line-height:1.25;color:${t.text};">${escapeHtml(pt.title)}</h3>` : ""}
          ${pt.desc ? `<p style="margin:0;font-size:16px;line-height:1.55;color:${t.muted};overflow-wrap:anywhere;">${formatRich(pt.desc, m.color)}</p>` : ""}
        </div>
        ${pt.action ? `<div style="position:relative;z-index:2;padding-top:8px;border-top:1px solid ${t.border};font-size:14px;font-weight:600;color:${t.text};">${escapeHtml(pt.action)}</div>` : ""}
      </div>`;
    };

    const n = pts.length;
    let body = "";
    if (n === 1) {
      body = `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr;">${quadCard(pts[0], 0)}</div>`;
    } else if (n === 2) {
      body = `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:18px;">${pts.map(quadCard).join("")}</div>`;
    } else if (n === 3) {
      body = `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:16px;">
        <div style="grid-column:span 2;display:flex;min-height:0;">${quadCard(pts[0], 0).replace('style="', 'style="flex:1;')}</div>
        ${quadCard(pts[1], 1)}
        ${quadCard(pts[2], 2)}
      </div>`;
    } else if (n === 4) {
      body = `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:16px;">${pts.map(quadCard).join("")}</div>`;
    } else {
      body = `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:14px;">${pts.slice(0, 4).map(quadCard).join("")}</div>
      ${summaryStrip(`**${pts[4].title}** — ${pts[4].desc || pts[4].action || ""}`, t)}`;
    }

    return shell("swot-quadrant", data, t, `${body}${n <= 4 ? summaryStrip(data.summary, t) : ""}`);
  }

  // -------------------- 4. funnel-conversion --------------------
  function layoutFunnelConversion(data, t) {
    const pts = getPoints(data);
    if (!pts.length) return shell("funnel-conversion", data, t, emptyStateCard(data, t));

    const n = Math.min(pts.length, 5);
    const items = pts.slice(0, n);

    const rowsHtml = items.map((pt, i) => {
      const topW = 100 - (i * (52 / Math.max(n, 1)));
      const botW = 100 - ((i + 1) * (52 / Math.max(n, 1)));
      const topInset = ((100 - topW) / 2).toFixed(1);
      const botInset = ((100 - botW) / 2).toFixed(1);
      const acc = i % 2 === 0 ? t.primary : t.accent;
      const tierFg = contrastFg(acc);
      return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:46% 54%;align-items:stretch;gap:22px;">
        <div style="display:flex;align-items:center;justify-content:center;position:relative;">
          <div style="width:100%;height:100%;min-height:56px;background:${acc};clip-path:polygon(${topInset}% 0%,${(100 - parseFloat(topInset)).toFixed(1)}% 0%,${(100 - parseFloat(botInset)).toFixed(1)}% 100%,${botInset}% 100%);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:${tierFg};padding:4px 12px;box-sizing:border-box;">
            <span style="font-family:${t.fontMono};font-size:13px;font-weight:700;opacity:0.88;">${escapeHtml(pt.num)}</span>
            <span style="font-family:${t.fontHead};font-size:${n >= 5 ? "18px" : "22px"};font-weight:900;line-height:1.15;">${escapeHtml(pt.stat || pt.title)}</span>
          </div>
          <div style="position:absolute;right:-22px;top:50%;width:22px;height:2px;background:${t.border};"></div>
        </div>
        <div style="${cardCss(t)}padding:${n >= 5 ? "12px 20px" : "16px 24px"};display:flex;flex-direction:column;justify-content:center;gap:4px;border-left:4px solid ${acc};min-width:0;">
          <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;">
            <h3 style="margin:0;font-family:${t.fontHead};font-size:${n >= 5 ? "19px" : "22px"};font-weight:800;color:${t.text};line-height:1.2;">${escapeHtml(pt.title)}</h3>
            ${pt.statLabel ? `<span style="font-family:${t.fontMono};font-size:13px;font-weight:700;color:${acc};flex-shrink:0;">${escapeHtml(pt.statLabel)}</span>` : ""}
          </div>
          ${pt.desc ? `<p style="margin:0;font-size:${n >= 5 ? "14px" : "15px"};line-height:1.45;color:${t.muted};overflow-wrap:anywhere;">${formatRich(pt.desc, acc)}</p>` : ""}
        </div>
      </div>`;
    }).join("");

    return shell("funnel-conversion", data, t, `<div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:12px;">${rowsHtml}</div>${summaryStrip(data.summary, t)}`);
  }

  // -------------------- 5. pyramid-hierarchy --------------------
  function layoutPyramidHierarchy(data, t) {
    const pts = getPoints(data);
    if (!pts.length) return shell("pyramid-hierarchy", data, t, emptyStateCard(data, t));

    const n = Math.min(pts.length, 5);
    const items = pts.slice(0, n);

    const rowsHtml = items.map((pt, i) => {
      const topW = 24 + (i * (76 / Math.max(n, 1)));
      const botW = 24 + ((i + 1) * (76 / Math.max(n, 1)));
      const topInset = Math.max(0, (100 - topW) / 2).toFixed(1);
      const botInset = Math.max(0, (100 - botW) / 2).toFixed(1);
      const acc = i === 0 ? t.primary : (i % 2 === 1 ? t.accent : t.primary);
      const opacity = (1 - i * 0.1).toFixed(2);
      const tierFg = contrastFg(acc);

      return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:44% 56%;align-items:stretch;gap:24px;">
        <div style="display:flex;align-items:center;justify-content:center;position:relative;">
          <div style="width:100%;height:100%;min-height:56px;background:${acc};opacity:${opacity};clip-path:polygon(${topInset}% 0%,${(100 - parseFloat(topInset)).toFixed(1)}% 0%,${(100 - parseFloat(botInset)).toFixed(1)}% 100%,${botInset}% 100%);display:flex;align-items:center;justify-content:center;color:${tierFg};font-family:${t.fontHead};font-size:${n >= 5 ? "18px" : "22px"};font-weight:900;text-align:center;padding:4px 10px;box-sizing:border-box;">
            ${escapeHtml(pt.stat || pt.num)}
          </div>
          <div style="position:absolute;right:-24px;top:50%;width:24px;height:2px;background:${acc};opacity:0.5;"></div>
        </div>
        <div style="${cardCss(t)}padding:${n >= 5 ? "12px 20px" : "16px 24px"};display:flex;flex-direction:column;justify-content:center;gap:5px;min-width:0;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="font-family:${t.fontMono};font-size:13px;font-weight:800;color:${acc};">L${i + 1}</span>
              <h3 style="margin:0;font-family:${t.fontHead};font-size:${n >= 5 ? "19px" : "22px"};font-weight:800;color:${t.text};">${escapeHtml(pt.title)}</h3>
            </div>
            ${pt.statLabel ? `<span style="font-size:13px;font-weight:700;color:${t.muted};">${escapeHtml(pt.statLabel)}</span>` : ""}
          </div>
          ${pt.desc ? `<p style="margin:0;font-size:${n >= 5 ? "14px" : "15px"};line-height:1.45;color:${t.muted};overflow-wrap:anywhere;">${formatRich(pt.desc, acc)}</p>` : ""}
        </div>
      </div>`;
    }).join("");

    return shell("pyramid-hierarchy", data, t, `<div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:10px;">${rowsHtml}</div>${summaryStrip(data.summary, t)}`);
  }

  // -------------------- 6. roadmap-swimlanes --------------------
  function layoutRoadmapSwimlanes(data, t) {
    const pts = getPoints(data);
    if (!pts.length) return shell("roadmap-swimlanes", data, t, emptyStateCard(data, t));

    const n = Math.min(pts.length, 5);
    const items = pts.slice(0, n);
    const lanes = items.map((pt, i) => {
      const acc = pickAccent(t, i);
      const pillLeft = n === 1 ? 30 : (6 + (i * (68 / Math.max(n - 1, 1))));
      return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:230px 1fr 390px;align-items:center;gap:18px;${cardCss(t)}padding:${n >= 5 ? "10px 20px" : "16px 24px"};">
        <div style="display:flex;flex-direction:column;gap:4px;min-width:0;">
          <span style="font-family:${t.fontMono};font-size:13px;font-weight:800;color:${acc};letter-spacing:0.06em;">PHASE ${escapeHtml(pt.num)}</span>
          <h3 style="margin:0;font-family:${t.fontHead};font-size:${n >= 5 ? "18px" : "21px"};font-weight:800;line-height:1.25;color:${t.text};overflow-wrap:anywhere;">${escapeHtml(pt.title)}</h3>
        </div>
        <div style="position:relative;height:36px;display:flex;align-items:center;">
          <div style="width:100%;height:8px;background:${t.tint};border-radius:999px;"></div>
          <div style="position:absolute;left:${pillLeft.toFixed(1)}%;width:${Math.max(18, 28 - n * 2)}%;height:28px;border-radius:${t.id === "swiss-bauhaus" ? "0px" : "999px"};background:${acc};color:${contrastFg(acc)};font-family:${t.fontMono};font-size:13px;font-weight:800;display:flex;align-items:center;justify-content:center;padding:0 12px;white-space:nowrap;box-sizing:border-box;">
            ${escapeHtml(pt.stat || pt.statLabel || pt.num)}
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:3px;min-width:0;border-left:2px solid ${t.border};padding-left:16px;">
          ${pt.desc ? `<p style="margin:0;font-size:${n >= 5 ? "14px" : "15px"};line-height:1.45;color:${t.text};overflow-wrap:anywhere;">${formatRich(pt.desc, acc)}</p>` : ""}
          ${pt.action ? `<span style="font-size:13px;font-weight:600;color:${t.muted};">${escapeHtml(pt.action)}</span>` : ""}
        </div>
      </div>`;
    }).join("");

    return shell("roadmap-swimlanes", data, t, `<div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:12px;">${lanes}</div>${summaryStrip(data.summary, t)}`);
  }

  // -------------------- 7. editorial-big-quote --------------------
  function layoutEditorialBigQuote(data, t) {
    const pts = getPoints(data);
    const quoteText = (data.summary || (pts[0] && pts[0].desc) || data.sub || data.title || "").replace(/\*\*/g, "");
    const rightPts = pts.length > 0 ? pts.slice(0, 4) : [];

    const heroBlock = `<div style="display:flex;flex-direction:column;justify-content:space-between;padding:12px 24px 12px 0;min-height:0;">
      <div style="font-family:${t.fontHead};font-size:112px;font-weight:900;line-height:0.65;color:${t.primary};opacity:0.45;">“</div>
      <div style="display:flex;flex-direction:column;gap:20px;margin:auto 0;">
        <h3 style="margin:0;font-family:${t.fontHead};font-size:${quoteText.length > 52 ? "28px" : quoteText.length > 28 ? "34px" : "42px"};font-weight:800;line-height:1.28;color:${t.text};overflow-wrap:anywhere;">${escapeHtml(quoteText)}</h3>
        <div style="width:72px;height:4px;background:${t.primary};"></div>
        ${data.highlightStat && data.highlightStat.value ? `<div style="display:flex;align-items:baseline;gap:14px;">
          <span style="font-family:${t.fontHead};font-size:38px;font-weight:900;color:${t.primary};">${escapeHtml(data.highlightStat.value)}</span>
          <span style="font-size:16px;font-weight:600;color:${t.muted};">${escapeHtml(data.highlightStat.label || "")}</span>
        </div>` : ""}
      </div>
      <div style="font-size:14px;font-weight:600;color:${t.muted};letter-spacing:0.04em;">${escapeHtml(data.chapter || "")}</div>
    </div>`;

    const rightHtml = rightPts.length
      ? rightPts.map((pt, i) => {
        const acc = pickAccent(t, i);
        return `<div style="${cardCss(t)}padding:${rightPts.length >= 4 ? "14px 22px" : "20px 26px"};display:flex;flex-direction:column;justify-content:center;gap:6px;border-left:5px solid ${acc};min-height:0;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
            <span style="font-family:${t.fontHead};font-size:21px;font-weight:800;color:${t.text};">${escapeHtml(pt.title)}</span>
            ${pt.stat ? `<span style="font-family:${t.fontMono};font-size:18px;font-weight:800;color:${acc};flex-shrink:0;">${escapeHtml(pt.stat)}</span>` : ""}
          </div>
          ${pt.desc ? `<p style="margin:0;font-size:15px;line-height:1.48;color:${t.muted};overflow-wrap:anywhere;">${formatRich(pt.desc, acc)}</p>` : ""}
        </div>`;
      }).join("")
      : `<div style="${cardCss(t)}padding:36px;display:flex;flex-direction:column;justify-content:center;gap:12px;">
          <div style="font-family:${t.fontHead};font-size:26px;font-weight:800;color:${t.text};">${escapeHtml(data.title)}</div>
          ${data.sub ? `<p style="margin:0;font-size:18px;line-height:1.6;color:${t.muted};">${escapeHtml(data.sub)}</p>` : ""}
        </div>`;

    return shell("editorial-big-quote", data, t, `<div style="flex:1;min-height:0;display:grid;grid-template-columns:45% 55%;gap:26px;align-items:stretch;">
      ${heroBlock}
      <div style="display:flex;flex-direction:column;gap:14px;min-height:0;justify-content:stretch;">
        ${rightHtml}
      </div>
    </div>`);
  }

  // -------------------- 8. split-fullbleed-photo --------------------
  function renderArtPanel(t, data) {
    const hsVal = data.highlightStat && data.highlightStat.value ? data.highlightStat.value : "";
    const hsLabel = data.highlightStat && data.highlightStat.label ? data.highlightStat.label : "";
    const artBg = t.id === "swiss-bauhaus" ? "#E63946"
      : t.id === "luxury-noir" ? "linear-gradient(155deg,#1C1B19 0%,#2E2514 100%)"
      : t.id === "cyber-neon" ? "linear-gradient(145deg,#070B14 0%,#12233E 55%,#2E103A 100%)"
      : t.id === "liquid-glass" ? "linear-gradient(145deg,#1E1B4B 0%,#312E81 55%,#0C4A6E 100%)"
      : t.id === "mckinsey-navy" ? "linear-gradient(145deg,#0B1F3A 0%,#123C69 100%)"
      : t.id === "pastel-startup" ? "linear-gradient(145deg,#6366F1 0%,#A855F7 50%,#EC4899 100%)"
      : t.id === "medical-clean" ? "linear-gradient(145deg,#0369A1 0%,#0D9488 100%)"
      : "linear-gradient(145deg,#0071E3 0%,#38BDF8 100%)";

    return `<div style="position:relative;width:100%;height:100%;overflow:hidden;background:${artBg};display:flex;flex-direction:column;justify-content:flex-end;padding:44px;box-sizing:border-box;">
      <svg viewBox="0 0 640 720" width="640" height="720" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;">
        <circle cx="480" cy="180" r="240" fill="rgba(255,255,255,0.10)"></circle>
        <circle cx="160" cy="540" r="200" fill="rgba(255,255,255,0.08)"></circle>
        <circle cx="320" cy="340" r="120" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2"></circle>
        <line x1="0" y1="720" x2="640" y2="0" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"></line>
        <rect x="80" y="100" width="140" height="140" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="2" transform="rotate(18 150 170)"></rect>
      </svg>
      <div style="position:relative;z-index:2;color:#FFFFFF;display:flex;flex-direction:column;gap:12px;">
        ${data.chapter ? `<span style="display:inline-flex;align-self:flex-start;padding:5px 14px;border-radius:999px;background:rgba(255,255,255,0.16);border:1px solid rgba(255,255,255,0.28);font-family:${t.fontMono};font-size:13px;font-weight:700;letter-spacing:0.06em;">${escapeHtml(data.chapter)}</span>` : ""}
        ${hsVal ? `<div style="font-family:${t.fontHead};font-size:60px;font-weight:900;line-height:1.05;color:#FFFFFF;">${escapeHtml(hsVal)}</div>` : ""}
        ${hsLabel ? `<div style="font-size:20px;font-weight:700;color:rgba(255,255,255,0.92);">${escapeHtml(hsLabel)}</div>` : ""}
      </div>
    </div>`;
  }

  function layoutSplitFullbleedPhoto(data, t) {
    const pts = getPoints(data);
    const hasImg = Boolean(data.image);
    const leftMedia = hasImg
      ? `<div style="position:relative;width:100%;height:100%;overflow:hidden;">
          <img src="${escapeHtml(data.image)}" alt="${escapeHtml(data.title || "")}" style="width:100%;height:100%;object-fit:cover;display:block;">
          <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,0.06) 0%,rgba(0,0,0,0.58) 100%);"></div>
          ${(data.highlightStat && data.highlightStat.value) || data.chapter ? `<div style="position:absolute;left:36px;right:36px;bottom:34px;color:#FFFFFF;display:flex;flex-direction:column;gap:6px;">
            ${data.highlightStat && data.highlightStat.value ? `<div style="font-family:${t.fontHead};font-size:46px;font-weight:900;line-height:1.08;">${escapeHtml(data.highlightStat.value)}</div>` : ""}
            ${data.highlightStat && data.highlightStat.label ? `<div style="font-size:16px;font-weight:600;opacity:0.9;">${escapeHtml(data.highlightStat.label)}</div>` : ""}
          </div>` : ""}
        </div>`
      : renderArtPanel(t, data);

    const numRaw = parseInt(data.num || "1", 10) || 1;
    const slideIdx = Math.max(0, numRaw - 1);
    const rawKicker = data.kicker ? String(data.kicker).replace(/^\d+\s*[·|｜.]\s*/, "").trim() : "";

    const cards = pts.length
      ? pts.slice(0, 5).map((pt, i) => {
        const acc = pickAccent(t, i);
        return `<div style="${cardCss(t)}padding:${pts.length >= 4 ? "12px 18px" : "18px 22px"};display:flex;flex-direction:column;gap:4px;border-left:4px solid ${acc};flex:1;justify-content:center;min-height:0;">
          <div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px;">
            <span style="font-family:${t.fontHead};font-size:${pts.length >= 4 ? "18px" : "21px"};font-weight:800;color:${t.text};">${escapeHtml(pt.title)}</span>
            ${pt.stat ? `<span style="font-family:${t.fontMono};font-size:16px;font-weight:800;color:${acc};flex-shrink:0;">${escapeHtml(pt.stat)}</span>` : ""}
          </div>
          ${pt.desc ? `<p style="margin:0;font-size:${pts.length >= 4 ? "14px" : "15px"};line-height:1.45;color:${t.muted};overflow-wrap:anywhere;">${formatRich(pt.desc, acc)}</p>` : ""}
        </div>`;
      }).join("")
      : `<div style="${cardCss(t)}padding:28px;font-size:18px;line-height:1.6;color:${t.text};">${formatRich(data.summary || data.sub || data.title, t.primary)}</div>`;

    const fullHtml = `<div style="position:relative;z-index:2;width:100%;height:100%;display:grid;grid-template-columns:50% 50%;">
      ${leftMedia}
      <div style="padding:36px 46px 28px;display:flex;flex-direction:column;gap:16px;min-height:0;box-sizing:border-box;">
        <div style="flex-shrink:0;">
          ${rawKicker ? `<span style="display:inline-block;margin-bottom:8px;font-family:${t.fontMono};font-size:13px;font-weight:700;letter-spacing:0.06em;color:${t.primary};">${escapeHtml(rawKicker)}</span>` : ""}
          <h2 style="margin:0;font-family:${t.fontHead};font-size:${(data.title || "").length > 18 ? "30px" : "36px"};font-weight:800;line-height:1.2;color:${t.text};">${escapeHtml(data.title || "")}</h2>
          ${data.sub ? `<p style="margin:8px 0 0;font-size:15px;line-height:1.5;color:${t.muted};">${escapeHtml(data.sub)}</p>` : ""}
        </div>
        <div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:12px;">${cards}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid ${t.border};padding-top:10px;font-size:13px;color:${t.muted};flex-shrink:0;">
          <span>${escapeHtml(data.chapter || "")}</span>
          ${slideIdx > 0 ? `<span style="font-family:${t.fontMono};font-weight:700;">${String(slideIdx).padStart(2, "0")}</span>` : ""}
        </div>
      </div>
    </div>`;

    return shell("split-fullbleed-photo", data, t, fullHtml, { noChrome: true });
  }

  // -------------------- 9. comparison-vs-cards --------------------
  function layoutComparisonVsCards(data, t) {
    const pts = getPoints(data);
    let leftGroup = { label: "方案 A · 現況觀察", items: [] };
    let rightGroup = { label: "方案 B · 突破策略", items: [] };

    if (Array.isArray(data.dualGroups) && data.dualGroups.length >= 2) {
      leftGroup = {
        label: data.dualGroups[0].title || "陣營 A",
        items: (data.dualGroups[0].stats || []).map((s, i) => ({ num: `0${i + 1}`, title: s.label || "", stat: s.value || "", desc: i === 0 ? (data.dualGroups[0].summary || "") : "" }))
      };
      rightGroup = {
        label: data.dualGroups[1].title || "陣營 B",
        items: (data.dualGroups[1].stats || []).map((s, i) => ({ num: `0${i + 1}`, title: s.label || "", stat: s.value || "", desc: i === 0 ? (data.dualGroups[1].summary || "") : "" }))
      };
    } else if (pts.length === 1) {
      leftGroup = { label: "核心現況", items: [pts[0]] };
      rightGroup = { label: "關鍵行動與結論", items: [{ num: "02", title: pts[0].action || "目標成果", stat: data.highlightStat?.value || "", desc: data.summary || pts[0].desc || "" }] };
    } else if (pts.length >= 2) {
      const mid = Math.ceil(pts.length / 2);
      leftGroup = { label: "現況 / 對比組 A", items: pts.slice(0, mid) };
      rightGroup = { label: "策略 / 對比組 B", items: pts.slice(mid) };
    } else {
      return shell("comparison-vs-cards", data, t, emptyStateCard(data, t));
    }

    const sideCard = (grp, isRight) => {
      const hdrBg = isRight ? accentSolidBg(t) : t.tint;
      const hdrFg = isRight ? accentSolidFg(t) : t.text;
      const acc = isRight ? t.primary : (t.muted);
      return `<div style="${cardCss(t)}display:flex;flex-direction:column;overflow:hidden;min-height:0;">
        <div style="padding:16px 26px;background:${hdrBg};color:${hdrFg};border-bottom:${isRight ? "none" : `1px solid ${t.border}`};display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">
          <span style="font-family:${t.fontHead};font-size:22px;font-weight:800;">${escapeHtml(grp.label)}</span>
          <span style="font-family:${t.fontMono};font-size:13px;font-weight:700;opacity:0.85;">${isRight ? "SIDE B" : "SIDE A"}</span>
        </div>
        <div style="flex:1;min-height:0;padding:22px 26px;display:flex;flex-direction:column;justify-content:space-evenly;gap:16px;">
          ${grp.items.map((it) => `<div style="display:flex;flex-direction:column;gap:5px;padding-bottom:12px;border-bottom:1px solid ${t.border};">
            <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;">
              <h3 style="margin:0;font-family:${t.fontHead};font-size:21px;font-weight:800;color:${t.text};">${escapeHtml(it.title)}</h3>
              ${it.stat ? `<span style="font-family:${t.fontHead};font-size:26px;font-weight:900;color:${isRight ? t.primary : acc};flex-shrink:0;">${escapeHtml(it.stat)}</span>` : ""}
            </div>
            ${it.desc ? `<p style="margin:0;font-size:15px;line-height:1.5;color:${t.muted};overflow-wrap:anywhere;">${formatRich(it.desc, t.primary)}</p>` : ""}
          </div>`).join("")}
        </div>
      </div>`;
    };

    const vsHtml = `<div style="flex:1;min-height:0;position:relative;display:grid;grid-template-columns:1fr 1fr;gap:34px;">
      ${sideCard(leftGroup, false)}
      ${sideCard(rightGroup, true)}
      <div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:64px;height:64px;border-radius:50%;background:${t.accent};color:${contrastFg(t.accent)};border:4px solid ${t.bg};box-shadow:0 8px 24px rgba(0,0,0,0.22);display:flex;align-items:center;justify-content:center;font-family:${t.fontHead};font-size:22px;font-weight:900;letter-spacing:0.04em;z-index:5;">VS</div>
    </div>`;

    return shell("comparison-vs-cards", data, t, `${vsHtml}${summaryStrip(data.summary, t)}`);
  }

  // -------------------- 10. process-chevron --------------------
  function layoutProcessChevron(data, t) {
    const pts = getPoints(data);
    if (!pts.length) return shell("process-chevron", data, t, emptyStateCard(data, t));

    const n = Math.min(pts.length, 5);
    const items = pts.slice(0, n);

    const chevrons = items.map((pt, i) => {
      const acc = i === 0 ? t.primary : (i % 2 === 1 ? t.accent : t.primary);
      const opacity = (1 - i * 0.08).toFixed(2);
      const fg = contrastFg(acc);
      const clip = i === 0
        ? "polygon(0 0,calc(100% - 22px) 0,100% 50%,calc(100% - 22px) 100%,0 100%)"
        : "polygon(0 0,calc(100% - 22px) 0,100% 50%,calc(100% - 22px) 100%,0 100%,22px 50%)";
      return `<div style="height:82px;background:${acc};opacity:${opacity};clip-path:${clip};color:${fg};display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 28px;text-align:center;box-sizing:border-box;">
        <span style="font-family:${t.fontMono};font-size:13px;font-weight:800;opacity:0.88;">STEP ${escapeHtml(pt.num)}</span>
        <span style="font-family:${t.fontHead};font-size:${n >= 5 ? "16px" : "20px"};font-weight:800;line-height:1.15;">${escapeHtml(pt.stat || pt.statLabel || pt.title)}</span>
      </div>`;
    }).join("");

    const cards = items.map((pt, i) => {
      const acc = pickAccent(t, i);
      return `<div style="${cardCss(t)}padding:22px 20px;display:flex;flex-direction:column;justify-content:space-between;gap:12px;border-top:4px solid ${acc};min-height:0;min-width:0;">
        <div style="display:flex;flex-direction:column;gap:8px;">
          <h3 style="margin:0;font-family:${t.fontHead};font-size:${n >= 5 ? "19px" : "22px"};font-weight:800;line-height:1.25;color:${t.text};overflow-wrap:anywhere;">${escapeHtml(pt.title)}</h3>
          ${pt.desc ? `<p style="margin:0;font-size:${n >= 5 ? "14px" : "16px"};line-height:1.55;color:${t.muted};overflow-wrap:anywhere;">${formatRich(pt.desc, acc)}</p>` : ""}
        </div>
        ${pt.action ? `<div style="padding:10px 12px;border-radius:${t.id === "swiss-bauhaus" ? "0px" : "10px"};background:${t.tint};font-size:14px;font-weight:700;color:${t.text};overflow-wrap:anywhere;">${escapeHtml(pt.action)}</div>` : ""}
      </div>`;
    }).join("");

    return shell("process-chevron", data, t, `<div style="display:grid;grid-template-columns:repeat(${n},1fr);gap:8px;flex-shrink:0;">${chevrons}</div>
    <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${n},1fr);gap:14px;">${cards}</div>
    ${summaryStrip(data.summary, t)}`);
  }

  // -------------------- 11. feature-spotlight-grid --------------------
  function layoutFeatureSpotlightGrid(data, t) {
    const pts = getPoints(data);
    if (!pts.length) return shell("feature-spotlight-grid", data, t, emptyStateCard(data, t));

    const n = pts.length;
    const card = (pt, i, span) => {
      const acc = pickAccent(t, i);
      return `<div style="${cardCss(t)}${span ? `grid-column:span ${span};` : ""}padding:24px 26px;display:flex;flex-direction:column;justify-content:space-between;gap:14px;border-top:5px solid ${acc};min-height:0;min-width:0;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <span style="width:42px;height:42px;border-radius:${t.id === "swiss-bauhaus" ? "0px" : "12px"};background:${acc};color:${contrastFg(acc)};font-family:${t.fontMono};font-size:18px;font-weight:900;display:inline-flex;align-items:center;justify-content:center;">${escapeHtml(pt.num)}</span>
          ${pt.stat ? `<span style="padding:4px 12px;border-radius:999px;background:${t.tint};color:${acc};font-family:${t.fontMono};font-size:16px;font-weight:800;">${escapeHtml(pt.stat)}</span>` : ""}
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <h3 style="margin:0;font-family:${t.fontHead};font-size:${n <= 2 ? "26px" : "22px"};font-weight:800;line-height:1.25;color:${t.text};overflow-wrap:anywhere;">${escapeHtml(pt.title)}</h3>
          ${pt.desc ? `<p style="margin:0;font-size:${n <= 2 ? "18px" : "16px"};line-height:1.55;color:${t.muted};overflow-wrap:anywhere;">${formatRich(pt.desc, acc)}</p>` : ""}
        </div>
        ${pt.action ? `<div style="font-size:14px;font-weight:700;color:${acc};padding-top:10px;border-top:1px solid ${t.border};overflow-wrap:anywhere;">→ ${escapeHtml(pt.action)}</div>` : ""}
      </div>`;
    };

    let gridStyle = "";
    let cardsHtml = "";
    if (n === 1) {
      gridStyle = "display:grid;grid-template-columns:1fr;";
      cardsHtml = card(pts[0], 0);
    } else if (n === 2) {
      gridStyle = "display:grid;grid-template-columns:1fr 1fr;gap:22px;";
      cardsHtml = pts.map((p, i) => card(p, i)).join("");
    } else if (n === 3) {
      gridStyle = "display:grid;grid-template-columns:repeat(3,1fr);gap:18px;";
      cardsHtml = pts.map((p, i) => card(p, i)).join("");
    } else if (n === 4) {
      gridStyle = "display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:18px;";
      cardsHtml = pts.map((p, i) => card(p, i)).join("");
    } else {
      gridStyle = "display:grid;grid-template-columns:repeat(6,1fr);grid-template-rows:1fr 1fr;gap:16px;";
      cardsHtml = pts.slice(0, 5).map((p, i) => card(p, i, i < 2 ? 3 : 2)).join("");
    }

    return shell("feature-spotlight-grid", data, t, `<div style="flex:1;min-height:0;${gridStyle}">${cardsHtml}</div>${summaryStrip(data.summary, t)}`);
  }

  // -------------------- 12. matrix-2x2-quadrant --------------------
  function layoutMatrix2x2Quadrant(data, t) {
    const pts = getPoints(data);
    if (!pts.length) return shell("matrix-2x2-quadrant", data, t, emptyStateCard(data, t));

    const labels = data.axisLabels || { xLow: "基礎 / 短期", xHigh: "前瞻 / 長期", yHigh: "高影響力", yLow: "低門檻" };
    const n = pts.length;
    const quad = (pt, i) => {
      const acc = pickAccent(t, i);
      return `<div style="${cardCss(t)}padding:20px 24px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;min-height:0;min-width:0;border-top:3px solid ${acc};">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <span style="font-family:${t.fontMono};font-size:13px;font-weight:800;color:${acc};">Q${i + 1} · ${escapeHtml(pt.statLabel || "策略象限")}</span>
          ${pt.stat ? `<span style="font-family:${t.fontHead};font-size:22px;font-weight:900;color:${acc};">${escapeHtml(pt.stat)}</span>` : ""}
        </div>
        <h3 style="margin:0;font-family:${t.fontHead};font-size:22px;font-weight:800;line-height:1.25;color:${t.text};">${escapeHtml(pt.title)}</h3>
        ${pt.desc ? `<p style="margin:0;font-size:15px;line-height:1.5;color:${t.muted};overflow-wrap:anywhere;">${formatRich(pt.desc, acc)}</p>` : ""}
      </div>`;
    };

    let gridInner = "";
    if (n === 1) gridInner = `<div style="display:grid;grid-template-columns:1fr;height:100%;">${quad(pts[0], 0)}</div>`;
    else if (n === 2) gridInner = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:22px;height:100%;">${pts.map(quad).join("")}</div>`;
    else if (n === 3) gridInner = `<div style="display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:20px;height:100%;">${quad(pts[0], 0)}${quad(pts[1], 1)}<div style="grid-column:span 2;display:flex;min-height:0;">${quad(pts[2], 2).replace('style="', 'style="flex:1;')}</div></div>`;
    else gridInner = `<div style="display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:20px;height:100%;">${pts.slice(0, 4).map(quad).join("")}</div>`;

    const matrix = `<div style="flex:1;min-height:0;display:grid;grid-template-columns:44px 1fr;grid-template-rows:1fr 30px;gap:8px 12px;">
      <div style="display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:8px 0;font-size:13px;font-weight:700;color:${t.primary};">
        <span style="writing-mode:vertical-rl;letter-spacing:0.12em;">↑ ${escapeHtml(labels.yHigh)}</span>
        <span style="writing-mode:vertical-rl;letter-spacing:0.12em;color:${t.muted};">${escapeHtml(labels.yLow)}</span>
      </div>
      <div style="position:relative;min-height:0;">
        <div style="position:absolute;left:50%;top:-4px;bottom:-4px;width:2px;background:${t.border};pointer-events:none;"></div>
        <div style="position:absolute;top:50%;left:-4px;right:-4px;height:2px;background:${t.border};pointer-events:none;"></div>
        <div style="position:relative;z-index:2;height:100%;">${gridInner}</div>
      </div>
      <div></div>
      <div style="display:flex;align-items:center;justify-content:space-between;padding:0 8px;font-size:13px;font-weight:700;color:${t.muted};">
        <span>← ${escapeHtml(labels.xLow)}</span>
        <span style="color:${t.primary};">${escapeHtml(labels.xHigh)} →</span>
      </div>
    </div>`;

    const extraStrip = n >= 5
      ? summaryStrip(`**${pts[4].title}** — ${pts[4].desc || pts[4].action || ""}`, t)
      : summaryStrip(data.summary, t);

    return shell("matrix-2x2-quadrant", data, t, `${matrix}${extraStrip}`);
  }

  const RENDERERS = {
    "bento-hero-grid": layoutBentoHeroGrid,
    "kpi-dashboard-pro": layoutKpiDashboardPro,
    "swot-quadrant": layoutSwotQuadrant,
    "funnel-conversion": layoutFunnelConversion,
    "pyramid-hierarchy": layoutPyramidHierarchy,
    "roadmap-swimlanes": layoutRoadmapSwimlanes,
    "editorial-big-quote": layoutEditorialBigQuote,
    "split-fullbleed-photo": layoutSplitFullbleedPhoto,
    "comparison-vs-cards": layoutComparisonVsCards,
    "process-chevron": layoutProcessChevron,
    "feature-spotlight-grid": layoutFeatureSpotlightGrid,
    "matrix-2x2-quadrant": layoutMatrix2x2Quadrant
  };

  function getLayout(id) {
    return LAYOUTS.find((l) => l.id === id) || null;
  }

  function isProLayout(id) {
    return Boolean(RENDERERS[id]);
  }

  function renderLayout(layoutId, data, theme) {
    const fn = RENDERERS[layoutId] || layoutBentoHeroGrid;
    const t = safeTheme(theme);
    return fn(data || {}, t);
  }

  const api = {
    LAYOUTS,
    getLayout,
    isProLayout,
    renderLayout,
    render: renderLayout
  };

  root.SlideLayoutsPro = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
