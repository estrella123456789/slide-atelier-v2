/* ==========================================================================
   Slide Atelier — Universal Adaptive Layout System (window.UniversalLayouts)
   102 distinct, pure CSS Flex/Grid adaptive layouts shared across ALL 30+
   harvested SlidesCarnival & user-imported Canva .pptx templates.
     - Zero template lock-in (every template can pick any of the 102 layouts)
     - Exact N-node rendering (no ghost dots, no empty grid slots)
     - WCAG-safe contrast for BOTH light and dark harvested templates
     - Parameterized by active template theme (t) & continuous density (ds)
     - Graceful fallback when a slide lacks image or table data
   ========================================================================== */
(function (root) {
  "use strict";

  const CATEGORIES = [
    { id: "editorial", label: "雜誌編輯精選" },
    { id: "cover", label: "封面與章節" },
    { id: "bento", label: "卡片與便當盒" },
    { id: "flow", label: "時間軸與流程" },
    { id: "media", label: "圖文與視覺" },
    { id: "kpi", label: "數據與 KPI" },
    { id: "compare", label: "對比與決策" },
    { id: "list", label: "條列與導讀" },
    { id: "table", label: "表格與架構" }
  ];

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }
  function md(s) { return String(s ?? "").replace(/\*\*/g, "").trim(); }
  function lum(hex) {
    const h = String(hex || "#FFFFFF").replace("#", "");
    if (h.length !== 6) return 0.9;
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    const l = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * l(r) + 0.7152 * l(g) + 0.0722 * l(b);
  }
  function onColor(hex) { return lum(hex) > 0.48 ? "#0F172A" : "#FFFFFF"; }
  function rgba(hex, a) {
    const h = String(hex || "#111827").replace("#", "");
    if (h.length !== 6) return `rgba(17,24,39,${a})`;
    return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
  }
  function parseNum(s, fallback = 50) {
    const m = String(s || "").match(/(\d+(?:\.\d+)?)/);
    return m ? parseFloat(m[1]) : fallback;
  }
  function resolveImg(src, assetBase) {
    if (!src) return "";
    const s = String(src).trim();
    if (/^(?:data:|https?:\/\/|\.\.?\/|\/)/i.test(s)) return s;
    const base = typeof assetBase === "string" ? assetBase : "";
    if (s.startsWith("assets/") && base) {
      const norm = base.endsWith("/") ? base : `${base}/`;
      return `${norm}${s.slice("assets/".length)}`;
    }
    return s;
  }
  function resolvePageImg(page, assetBase, opts = {}) {
    // STRICT PER-SLIDE ISOLATION: only use THIS slide's own image (never steal images from other slides)
    const raw = page?.image || "";
    return raw ? resolveImg(raw, assetBase) : "";
  }
  function photoBox(t, src, alt, extra = "") {
    return `<div data-tpl-photo-box="true" style="position:relative;border-radius:${t.radius};overflow:hidden;background:${t.surface};border:1px solid ${t.border};display:flex;align-items:center;justify-content:center;${extra}"><img data-tpl-content-img="true" src="${esc(src)}" alt="${esc(alt)}" style="width:100%;height:100%;object-fit:cover;display:block;" /></div>`;
  }
  function numPill(t, idx, size = 30, filled = false) {
    const num = String(idx + 1).padStart(2, "0");
    const bg = filled ? (idx % 2 === 0 ? t.primary : t.accent) : t.pillBg;
    const fg = filled ? onColor(bg) : t.pillFg;
    return `<span style="display:inline-flex;align-items:center;justify-content:center;min-width:${size}px;height:${size}px;padding:0 7px;border-radius:${filled ? "50%" : "6px"};background:${bg};color:${fg};font-size:${Math.max(12, Math.round(size * 0.44))}px;font-weight:800;flex-shrink:0;">${num}</span>`;
  }
  function cardShell(t, inner, opts = {}) {
    const bg = opts.filled ? (opts.tone === "accent" ? t.accent : t.primary) : (opts.soft ? t.pillBg : t.surface);
    const border = opts.filled ? "none" : (opts.borderless ? "none" : `1px solid ${t.border}`);
    const accentEdge = opts.edge === "top" ? `border-top:4px solid ${opts.edgeColor || t.primary};`
      : opts.edge === "left" ? `border-left:5px solid ${opts.edgeColor || t.primary};`
      : opts.edge === "bottom" ? `border-bottom:4px solid ${opts.edgeColor || t.primary};`
      : "";
    const shadow = opts.shadow ? `box-shadow:0 8px 24px ${t.dark ? "rgba(0,0,0,0.35)" : "rgba(15,23,42,0.08)"};` : "";
    const rad = opts.rad !== undefined ? opts.rad : t.radius;
    const glass = (t.hasBgArt && !opts.filled) ? "backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);" : "";
    return `<div data-tpl-card="true" style="background:${bg};${glass}border:${border};${accentEdge}border-radius:${rad};padding:${opts.pad || 18}px;display:flex;flex-direction:column;justify-content:${opts.jc || "flex-start"};gap:${opts.gap || 10}px;min-height:0;min-width:0;overflow:hidden;box-sizing:border-box;${shadow}${opts.extra || ""}">${inner}</div>`;
  }
  function ptTitleDesc(t, pt, i, ds, opts = {}) {
    const title = md(pt?.title || "");
    const desc = md(pt?.desc || pt?.action || "");
    const stat = md(pt?.stat || "");
    const fg = opts.fg || t.text;
    const mut = opts.mut || t.muted;
    const hFs = opts.hFs || ds.head;
    const bFs = opts.bFs || ds.body;
    const badge = opts.noNum
      ? ""
      : (opts.useIcon !== false && !opts.noNum && root.SlideIconLibrary && typeof root.SlideIconLibrary.pickForPoint === "function"
          ? (() => {
              const ic = root.SlideIconLibrary.pickForPoint((title + " " + desc).trim(), i);
              const icColor = opts.iconColor || (opts.fg && opts.fg !== t.text ? opts.fg : t.pillFg);
              const icBg = opts.iconBg || (opts.fg && opts.fg !== t.text ? "rgba(255,255,255,0.18)" : t.pillBg);
              const sz = opts.badgeSz || 36;
              return ic ? `<span style="display:inline-flex;align-items:center;justify-content:center;width:${sz}px;height:${sz}px;border-radius:10px;background:${icBg};color:${icColor};flex-shrink:0;">${root.SlideIconLibrary.getSvg(ic.id, Math.round(sz * 0.62), icColor)}</span>` : numPill(t, i, opts.badgeSz || 28, opts.filledBadge);
            })()
          : numPill(t, i, opts.badgeSz || 28, opts.filledBadge));
    const statHtml = (stat && !opts.noStat) ? `<span style="font-size:${Math.max(12, opts.statFs || Math.min(20, bFs + 1))}px;font-weight:800;color:${opts.statFg || t.primary};white-space:nowrap;">${esc(stat)}</span>` : "";
    return `
      ${(badge || statHtml) ? `<div style="display:flex;align-items:center;justify-content:${opts.align === "center" ? "center" : "space-between"};gap:8px;">${badge}${statHtml}</div>` : ""}
      <h3 data-tpl-slot="pt-title-${i}" style="margin:0;font-family:${t.fontHead};font-size:${hFs}px;line-height:1.28;font-weight:800;color:${fg};${opts.align === "center" ? "text-align:center;" : ""}">${esc(title)}</h3>
      ${desc ? `<p data-tpl-slot="pt-desc-${i}" style="margin:0;font-family:${t.fontBody};font-size:${bFs}px;line-height:${ds.lh || 1.5};color:${mut};${opts.align === "center" ? "text-align:center;" : ""}">${esc(desc)}</p>` : ""}
    `;
  }
  function balancedGrid(t, pts, ds, opts = {}) {
    const n = pts.length;
    if (!n) return "";
    const gap = opts.gap || ds.gap;
    const mk = (pt, i, extraOpts = {}) => {
      const filled = opts.fillFirst && i === 0;
      const altEdge = i % 2 === 0 ? t.primary : t.accent;
      const fg = filled ? onColor(t.primary) : t.text;
      const mut = filled ? rgba(onColor(t.primary), 0.86) : t.muted;
      return cardShell(t, ptTitleDesc(t, pt, i, ds, {
        fg, mut,
        statFg: filled ? onColor(t.primary) : altEdge,
        edge: opts.edge,
        edgeColor: altEdge,
        noNum: opts.noNum,
        useIcon: opts.useIcon,
        align: opts.align,
        filledBadge: opts.filledBadge,
        hFs: extraOpts.hFs || opts.hFs,
        bFs: extraOpts.bFs || opts.bFs
      }), {
        filled,
        soft: opts.soft && !filled,
        borderless: opts.borderless,
        edge: filled ? null : opts.edge,
        edgeColor: altEdge,
        shadow: opts.shadow,
        rad: opts.rad,
        pad: opts.pad || Math.max(12, ds.pad),
        gap: opts.innerGap || 10,
        jc: opts.jc || "flex-start"
      });
    };

    if (opts.forceCols) {
      const cols = Math.min(opts.forceCols, n);
      return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:${gap}px;align-items:stretch;">${pts.map((p, i) => mk(p, i)).join("")}</div>`;
    }
    if (n === 1) return `<div style="flex:1;min-height:0;display:flex;align-items:center;justify-content:center;"><div style="width:${opts.singleW || "82%"};">${mk(pts[0], 0)}</div></div>`;
    if (n === 2) return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:${gap}px;align-items:stretch;">${pts.map((p, i) => mk(p, i)).join("")}</div>`;
    if (n === 3) return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:${gap}px;align-items:stretch;">${pts.map((p, i) => mk(p, i)).join("")}</div>`;
    if (n === 4) return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));gap:${gap}px;">${pts.map((p, i) => mk(p, i, { hFs: Math.max(15, ds.head - 1), bFs: Math.max(12.5, ds.body - 0.5) })).join("")}</div>`;
    const top = pts.slice(0, 3);
    const bot = pts.slice(3, 6);
    return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:${gap}px;">
      <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${top.length},minmax(0,1fr));gap:${gap}px;">${top.map((p, i) => mk(p, i, { hFs: Math.max(14.5, ds.head - 1), bFs: Math.max(12, ds.body - 0.5) })).join("")}</div>
      <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${bot.length},minmax(0,1fr));gap:${gap}px;">${bot.map((p, i) => mk(p, i + 3, { hFs: Math.max(14.5, ds.head - 1), bFs: Math.max(12, ds.body - 0.5) })).join("")}</div>
    </div>`;
  }

  // ---- 1. COVER & SECTION (12) ----
  function renderCoverVariant(variant, t, page, assetBase, opts = {}) {
    const title = md(page?.title || "");
    const sub = md(page?.sub || page?.summary || "");
    const kicker = md(page?.kicker || "");
    const imSrc = resolvePageImg(page, assetBase, opts);
    const tFs = title.length <= 16 ? 58 : title.length <= 28 ? 46 : 38;
    const pill = kicker ? `<div style="display:inline-flex;align-self:${variant.includes("center") ? "center" : "flex-start"};padding:6px 15px;border-radius:999px;background:${t.pillBg};color:${t.pillFg};font-size:15px;font-weight:700;">${esc(kicker)}</div>` : "";
    const bar = `<div style="width:88px;height:6px;border-radius:3px;background:${t.accent};${variant.includes("center") ? "align-self:center;" : ""}"></div>`;
    const onP = onColor(t.primary);
    const onA = onColor(t.accent);

    switch (variant) {
      case "tpl-cover":
        if (imSrc) {
          return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1.08fr 0.92fr;gap:48px;align-items:center;">
            <div style="display:flex;flex-direction:column;gap:22px;">${pill}<h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${Math.min(tFs, 50)}px;line-height:1.18;font-weight:900;color:${t.text};">${esc(title)}</h1>${bar}${sub ? `<p data-tpl-slot="sub" style="margin:0;font-size:21px;line-height:1.55;color:${t.muted};">${esc(sub)}</p>` : ""}</div>
            ${photoBox(t, imSrc, title, "width:100%;height:100%;max-height:520px;")}
          </div>`;
        }
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:26px;padding:0 48px;">${pill}<h1 data-tpl-slot="title" style="margin:0;max-width:1020px;font-family:${t.fontHead};font-size:${tFs}px;line-height:1.18;font-weight:900;color:${t.text};">${esc(title)}</h1>${bar}${sub ? `<p data-tpl-slot="sub" style="margin:0;max-width:880px;font-size:24px;line-height:1.55;color:${t.muted};">${esc(sub)}</p>` : ""}</div>`;
      case "cov-center-clean":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:24px;padding:0 80px;">${pill}<h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${tFs}px;line-height:1.18;font-weight:900;color:${t.text};">${esc(title)}</h1>${bar}${sub ? `<p data-tpl-slot="sub" style="margin:0;max-width:780px;font-size:22px;line-height:1.55;color:${t.muted};">${esc(sub)}</p>` : ""}</div>`;
      case "cov-split-solid":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1.25fr 0.75fr;gap:0;border-radius:${t.radius};overflow:hidden;border:1px solid ${t.border};">
          <div style="background:${t.surface};padding:52px;display:flex;flex-direction:column;justify-content:center;gap:22px;">${pill}<h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${Math.min(tFs, 48)}px;line-height:1.18;font-weight:900;color:${t.text};">${esc(title)}</h1>${sub ? `<p data-tpl-slot="sub" style="margin:0;font-size:20px;line-height:1.55;color:${t.muted};">${esc(sub)}</p>` : ""}</div>
          <div style="background:${t.primary};color:${onP};padding:40px;display:flex;flex-direction:column;justify-content:flex-end;gap:16px;">${imSrc ? photoBox(t, imSrc, title, "width:100%;height:300px;") : `<div style="width:72px;height:6px;background:${t.accent};border-radius:3px;"></div><div style="font-size:20px;font-weight:700;opacity:0.9;">${esc(kicker || "簡報焦點")}</div>`}</div>
        </div>`;
      case "cov-hero-dark":
        return `<div style="flex:1;min-height:0;background:${t.primary};color:${onP};border-radius:${t.radius};padding:64px;display:flex;flex-direction:column;justify-content:center;gap:24px;">
          ${kicker ? `<div style="display:inline-flex;align-self:flex-start;padding:6px 14px;border-radius:999px;background:${rgba(onP, 0.16)};color:${onP};font-size:15px;font-weight:700;">${esc(kicker)}</div>` : ""}
          <h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${tFs}px;line-height:1.18;font-weight:900;color:${onP};">${esc(title)}</h1>
          <div style="width:96px;height:6px;background:${t.accent};border-radius:3px;"></div>
          ${sub ? `<p data-tpl-slot="sub" style="margin:0;max-width:860px;font-size:22px;line-height:1.55;color:${rgba(onP, 0.86)};">${esc(sub)}</p>` : ""}
        </div>`;
      case "cov-frame-editorial":
        return `<div style="flex:1;min-height:0;border:2px solid ${t.primary};padding:48px 56px;display:flex;flex-direction:column;justify-content:space-between;background:${t.surface};">
          <div style="display:flex;justify-content:space-between;align-items:center;">${pill}<span style="font-size:14px;font-weight:700;color:${t.muted};">EDITION</span></div>
          <div style="display:flex;flex-direction:column;gap:18px;"><h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${tFs}px;line-height:1.18;font-weight:900;color:${t.text};">${esc(title)}</h1>${bar}</div>
          <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:32px;">${sub ? `<p data-tpl-slot="sub" style="margin:0;max-width:740px;font-size:20px;line-height:1.5;color:${t.muted};">${esc(sub)}</p>` : "<span></span>"}</div>
        </div>`;
      case "cov-bottom-title":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:space-between;padding:24px 0;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;">${pill}${imSrc ? photoBox(t, imSrc, title, "width:380px;height:220px;") : `<div style="width:120px;height:120px;border-radius:50%;background:${t.pillBg};border:3px solid ${t.accent};"></div>`}</div>
          <div style="border-top:3px solid ${t.primary};padding-top:28px;display:flex;flex-direction:column;gap:16px;"><h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${tFs}px;line-height:1.15;font-weight:900;color:${t.text};">${esc(title)}</h1>${sub ? `<p data-tpl-slot="sub" style="margin:0;font-size:21px;color:${t.muted};line-height:1.5;">${esc(sub)}</p>` : ""}</div>
        </div>`;
      case "cov-accent-band":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:28px;">
          <div style="background:${t.accent};color:${onA};padding:44px 52px;border-radius:${t.radius};"><h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${Math.min(tFs, 50)}px;line-height:1.18;font-weight:900;color:${onA};">${esc(title)}</h1></div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:28px;padding:0 12px;">${sub ? `<p data-tpl-slot="sub" style="margin:0;font-size:22px;color:${t.text};line-height:1.5;max-width:800px;">${esc(sub)}</p>` : ""}${pill}</div>
        </div>`;
      case "cov-left-rail":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:18px 1fr;gap:40px;align-items:center;padding:24px 0;">
          <div style="height:82%;border-radius:9px;background:linear-gradient(180deg,${t.primary},${t.accent});"></div>
          <div style="display:flex;flex-direction:column;gap:24px;">${pill}<h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${tFs}px;line-height:1.18;font-weight:900;color:${t.text};">${esc(title)}</h1>${sub ? `<p data-tpl-slot="sub" style="margin:0;max-width:860px;font-size:23px;line-height:1.55;color:${t.muted};">${esc(sub)}</p>` : ""}</div>
        </div>`;
      case "cov-section-num":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:280px 1fr;gap:48px;align-items:center;">
          <div style="font-family:${t.fontHead};font-size:150px;font-weight:900;line-height:1;color:${t.primary};opacity:0.22;text-align:center;">${esc((kicker.match(/\d+/) || ["01"])[0])}</div>
          <div style="display:flex;flex-direction:column;gap:20px;border-left:4px solid ${t.accent};padding-left:36px;">${pill}<h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${Math.min(tFs, 50)}px;line-height:1.18;font-weight:900;color:${t.text};">${esc(title)}</h1>${sub ? `<p data-tpl-slot="sub" style="margin:0;font-size:21px;line-height:1.55;color:${t.muted};">${esc(sub)}</p>` : ""}</div>
        </div>`;
      case "cov-section-split":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:36px;align-items:center;">
          <div style="background:${t.primary};color:${onP};border-radius:${t.radius};padding:48px;height:78%;display:flex;flex-direction:column;justify-content:center;gap:18px;">${kicker ? `<span style="font-size:15px;font-weight:700;opacity:0.85;">${esc(kicker)}</span>` : ""}<h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${Math.min(tFs, 44)}px;line-height:1.2;font-weight:900;color:${onP};">${esc(title)}</h1></div>
          <div style="display:flex;flex-direction:column;gap:18px;padding:0 16px;">${bar}${sub ? `<p data-tpl-slot="sub" style="margin:0;font-size:23px;line-height:1.6;color:${t.text};">${esc(sub)}</p>` : ""}</div>
        </div>`;
      case "cov-quote-opener":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:18px;padding:0 96px;">
          <div style="font-family:Georgia,serif;font-size:96px;line-height:0.6;color:${t.accent};font-weight:900;">“</div>
          <h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${Math.min(tFs, 46)}px;line-height:1.28;font-weight:800;color:${t.text};">${esc(title)}</h1>
          ${bar}${sub ? `<p data-tpl-slot="sub" style="margin:0;font-size:20px;color:${t.muted};">${esc(sub)}</p>` : ""}
        </div>`;
      default: // cov-minimal-grid
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:22px;padding:36px 48px;background:${t.surface};border:1px solid ${t.border};border-radius:${t.radius};border-top:8px solid ${t.primary};">
          ${pill}<h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${tFs}px;line-height:1.18;font-weight:900;color:${t.text};">${esc(title)}</h1>
          ${sub ? `<p data-tpl-slot="sub" style="margin:0;font-size:22px;line-height:1.55;color:${t.muted};max-width:880px;">${esc(sub)}</p>` : ""}
        </div>`;
    }
  }

  // ---- 2. BENTO & CARDS (16) ----
  function renderBento(id, t, page, pts, ds) {
    const n = pts.length;
    if (!n) return "";
    const mk = (pt, i, opts = {}) => cardShell(t, ptTitleDesc(t, pt, i, ds, opts), {
      filled: opts.filled, soft: opts.soft, edge: opts.edge, edgeColor: i % 2 === 0 ? t.primary : t.accent,
      shadow: opts.shadow, borderless: opts.borderless, rad: opts.rad, pad: opts.pad || Math.max(12, ds.pad), gap: opts.gap || 8, jc: opts.jc || "flex-start"
    });
    switch (id) {
      case "tpl-cards": return balancedGrid(t, pts, ds, { edge: "top" });
      case "bento-left-edge": return balancedGrid(t, pts, ds, { edge: "left" });
      case "bento-bottom-bar": return balancedGrid(t, pts, ds, { edge: "bottom" });
      case "bento-soft-tint": return balancedGrid(t, pts, ds, { soft: true, borderless: true, useIcon: true });
      case "bento-shadow-float": return balancedGrid(t, pts, ds, { shadow: true, rad: "16px", borderless: true, useIcon: true });
      case "bento-centered-clean": return balancedGrid(t, pts, ds, { align: "center", filledBadge: true, jc: "center" });
      case "bento-hero-first": return balancedGrid(t, pts, ds, { fillFirst: true });
      case "bento-asym-left":
        if (n < 2) return balancedGrid(t, pts, ds);
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1.25fr 1fr;gap:${ds.gap}px;">
          ${mk(pts[0], 0, { filled: true, fg: onColor(t.primary), mut: rgba(onColor(t.primary), 0.86), statFg: onColor(t.primary), jc: "center", hFs: Math.min(30, ds.head + 4), bFs: Math.min(22, ds.body + 2) })}
          <div style="display:flex;flex-direction:column;gap:${ds.gap}px;min-height:0;">${pts.slice(1).map((p, i) => `<div style="flex:1;min-height:0;display:flex;">${mk(p, i + 1, { edge: "left", extra: "flex:1;" })}</div>`).join("")}</div>
        </div>`;
      case "bento-asym-right":
        if (n < 2) return balancedGrid(t, pts, ds);
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1.25fr;gap:${ds.gap}px;">
          <div style="display:flex;flex-direction:column;gap:${ds.gap}px;min-height:0;">${pts.slice(1).map((p, i) => `<div style="flex:1;min-height:0;display:flex;">${mk(p, i + 1, { edge: "left", extra: "flex:1;" })}</div>`).join("")}</div>
          ${mk(pts[0], 0, { filled: true, fg: onColor(t.accent), mut: rgba(onColor(t.accent), 0.88), statFg: onColor(t.accent), jc: "center", hFs: Math.min(30, ds.head + 4), bFs: Math.min(22, ds.body + 2) })}
        </div>`;
      case "bento-top-banner":
        if (n < 2) return balancedGrid(t, pts, ds);
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:${ds.gap}px;">
          ${mk(pts[0], 0, { filled: true, fg: onColor(t.primary), mut: rgba(onColor(t.primary), 0.86), statFg: onColor(t.primary), jc: "center" })}
          <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${pts.length - 1},minmax(0,1fr));gap:${ds.gap}px;">${pts.slice(1).map((p, i) => mk(p, i + 1, { edge: "top" })).join("")}</div>
        </div>`;
      case "bento-bottom-banner":
        if (n < 2) return balancedGrid(t, pts, ds);
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:${ds.gap}px;">
          <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${pts.length - 1},minmax(0,1fr));gap:${ds.gap}px;">${pts.slice(0, -1).map((p, i) => mk(p, i, { edge: "top" })).join("")}</div>
          ${mk(pts[n - 1], n - 1, { filled: true, fg: onColor(t.primary), mut: rgba(onColor(t.primary), 0.86), statFg: onColor(t.primary), jc: "center" })}
        </div>`;
      case "bento-staggered":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${Math.min(n, 5)},minmax(0,1fr));gap:${ds.gap}px;align-items:center;">
          ${pts.slice(0, 5).map((p, i) => `<div style="transform:translateY(${i % 2 === 0 ? -12 : 12}px);">${mk(p, i, { edge: "top", shadow: true })}</div>`).join("")}
        </div>`;
      case "bento-2col-stack":
        return balancedGrid(t, pts, ds, { forceCols: 2, edge: "left" });
      case "bento-pill-cards":
        return balancedGrid(t, pts, ds, { rad: "24px", soft: true, filledBadge: true, borderless: true });
      case "bento-editorial-lines":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${Math.min(n, 4)},minmax(0,1fr));gap:24px;align-items:stretch;">
          ${pts.slice(0, 4).map((p, i) => `<div data-tpl-card="true" style="border-top:3px solid ${i === 0 ? t.primary : t.border};padding:18px 6px;display:flex;flex-direction:column;gap:12px;overflow:hidden;">${ptTitleDesc(t, p, i, ds, { noNum: false })}</div>`).join("")}
        </div>`;
      default: // bento-masonry-mix
        return balancedGrid(t, pts, ds, { edge: "left", shadow: true, filledBadge: true });
    }
  }

  // ---- 3. TIMELINE & FLOW (14) ----
  function renderFlow(id, t, page, pts, ds) {
    const n = Math.min(pts.length, 5);
    if (!n) return "";
    const items = pts.slice(0, n);
    const lineSpan = n > 1 ? `left:${(50 / n).toFixed(2)}%;right:${(50 / n).toFixed(2)}%;` : "display:none;";

    switch (id) {
      case "tpl-timeline":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:24px;">
          <div style="position:relative;display:grid;grid-template-columns:repeat(${n},minmax(0,1fr));gap:${ds.gap}px;align-items:stretch;">
            <div style="position:absolute;top:24px;height:3px;background:${t.primary};opacity:0.35;${lineSpan}z-index:0;"></div>
            ${items.map((pt, i) => `<div style="position:relative;z-index:1;display:flex;flex-direction:column;gap:14px;min-width:0;">
              <div style="display:flex;justify-content:center;">${numPill(t, i, 48, true)}</div>
              ${cardShell(t, ptTitleDesc(t, pt, i, ds, { noNum: true }), { pad: Math.max(12, ds.pad - 2), gap: 8, extra: "flex:1;" })}
            </div>`).join("")}
          </div>
        </div>`;
      case "flow-zigzag":
        return `<div style="flex:1;min-height:0;position:relative;display:grid;grid-template-columns:repeat(${n},minmax(0,1fr));gap:${ds.gap}px;align-items:center;">
          <div style="position:absolute;left:4%;right:4%;top:50%;height:3px;background:${t.primary};opacity:0.32;"></div>
          ${items.map((pt, i) => {
            const top = i % 2 === 0;
            return `<div style="position:relative;height:100%;z-index:1;">
              <div style="position:absolute;left:0;right:0;${top ? "bottom:calc(50% + 28px);" : "top:calc(50% + 28px);"}">
                ${cardShell(t, ptTitleDesc(t, pt, i, ds, { noNum: true, hFs: Math.max(15, ds.head - 1), bFs: Math.max(12.5, ds.body - 1) }), { edge: top ? "bottom" : "top", edgeColor: i % 2 === 0 ? t.primary : t.accent, pad: 14, gap: 6 })}
              </div>
              <div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);">${numPill(t, i, 40, true)}</div>
            </div>`;
          }).join("")}
        </div>`;
      case "flow-chevron":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:20px;">
          <div style="display:grid;grid-template-columns:repeat(${n},minmax(0,1fr));gap:10px;">
            ${items.map((pt, i) => {
              const bg = i % 2 === 0 ? t.primary : t.accent;
              return `<div style="background:${bg};color:${onColor(bg)};padding:14px 18px;font-weight:800;font-size:${Math.max(14, ds.head - 2)}px;text-align:center;clip-path:polygon(0 0,92% 0,100% 50%,92% 100%,0 100%,${i === 0 ? "0 0" : "8% 50%"});">${String(i + 1).padStart(2, "0")} · ${esc(md(pt?.title || "").slice(0, 10))}</div>`;
            }).join("")}
          </div>
          <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${n},minmax(0,1fr));gap:14px;">
            ${items.map((pt, i) => cardShell(t, ptTitleDesc(t, pt, i, ds, { noNum: true }), { pad: Math.max(12, ds.pad - 2), gap: 8 })).join("")}
          </div>
        </div>`;
      case "flow-vertical-spine":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:${Math.max(8, ds.gap - 4)}px;position:relative;padding-left:24px;">
          <div style="position:absolute;left:42px;top:24px;bottom:24px;width:3px;background:${t.primary};opacity:0.35;"></div>
          ${items.map((pt, i) => `<div style="display:grid;grid-template-columns:40px 1fr;gap:18px;align-items:center;position:relative;z-index:1;flex:1;min-height:0;">
            ${numPill(t, i, 38, true)}
            ${cardShell(t, ptTitleDesc(t, pt, i, ds, { noNum: true }), { edge: "left", edgeColor: i % 2 === 0 ? t.primary : t.accent, pad: Math.max(10, ds.pad - 4), gap: 4, extra: "height:100%;justify-content:center;" })}
          </div>`).join("")}
        </div>`;
      case "flow-stairs":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${n},minmax(0,1fr));gap:14px;align-items:end;padding-bottom:8px;">
          ${items.map((pt, i) => {
            const pct = Math.round(50 + (i / Math.max(1, n - 1)) * 46);
            return `<div style="height:${pct}%;display:flex;flex-direction:column;">${cardShell(t, ptTitleDesc(t, pt, i, ds, { filledBadge: true, hFs: Math.max(14.5, ds.head - 1), bFs: Math.max(12, ds.body - 1) }), { edge: "top", edgeColor: i % 2 === 0 ? t.primary : t.accent, pad: 14, gap: 6, extra: "flex:1;" })}</div>`;
          }).join("")}
        </div>`;
      case "flow-funnel":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:10px;">
          ${items.map((pt, i) => {
            const w = Math.round(100 - i * (42 / Math.max(1, n - 1)));
            const bg = i % 2 === 0 ? t.primary : t.accent;
            return `<div data-tpl-card="true" style="width:${w}%;flex:1;min-height:0;background:${bg};color:${onColor(bg)};border-radius:${t.radius};padding:12px 24px;display:flex;align-items:center;justify-content:space-between;gap:20px;overflow:hidden;">
              <strong style="font-size:${Math.max(15, ds.head - 1)}px;white-space:nowrap;">${String(i + 1).padStart(2, "0")} · ${esc(md(pt?.title || ""))}</strong>
              <span style="font-size:${Math.max(12.5, ds.body - 1)}px;opacity:0.92;">${esc(md(pt?.desc || pt?.action || ""))}</span>
            </div>`;
          }).join("")}
        </div>`;
      case "flow-roadmap-lanes":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:${Math.max(8, ds.gap - 4)}px;">
          ${items.map((pt, i) => `<div data-tpl-card="true" style="flex:1;min-height:0;display:grid;grid-template-columns:130px 1fr;border-radius:${t.radius};overflow:hidden;border:1px solid ${t.border};">
            <div style="background:${i % 2 === 0 ? t.primary : t.accent};color:${onColor(i % 2 === 0 ? t.primary : t.accent)};display:flex;flex-direction:column;align-items:center;justify-content:center;padding:8px;font-weight:800;">
              <span style="font-size:12px;opacity:0.85;">STAGE</span>
              <span style="font-size:24px;">${String(i + 1).padStart(2, "0")}</span>
            </div>
            <div style="background:${t.surface};padding:12px 20px;display:flex;flex-direction:column;justify-content:center;gap:4px;">
              <h3 style="margin:0;font-size:${Math.max(15, ds.head - 1)}px;font-weight:800;color:${t.text};">${esc(md(pt?.title || ""))}${pt?.stat ? ` <span style="color:${t.accent};font-size:13px;">(${esc(md(pt.stat))})</span>` : ""}</h3>
              <p style="margin:0;font-size:${Math.max(12.5, ds.body - 0.5)}px;color:${t.muted};line-height:1.45;">${esc(md(pt?.desc || pt?.action || ""))}</p>
            </div>
          </div>`).join("")}
        </div>`;
      case "flow-arrows-row":
        return `<div style="flex:1;min-height:0;display:flex;align-items:stretch;gap:8px;">
          ${items.map((pt, i) => `${cardShell(t, ptTitleDesc(t, pt, i, ds, { filledBadge: true }), { edge: "top", edgeColor: i % 2 === 0 ? t.primary : t.accent, pad: 14, gap: 8, extra: "flex:1;" })}${i < n - 1 ? `<div style="display:flex;align-items:center;color:${t.accent};font-size:26px;font-weight:900;">→</div>` : ""}`).join("")}
        </div>`;
      case "flow-milestone-bars":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:14px;">
          ${items.map((pt, i) => {
            const left = Math.round((i / n) * 40);
            const width = Math.round(60);
            return `<div data-tpl-card="true" style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:6px;">
              <div style="display:flex;justify-content:space-between;align-items:baseline;"><strong style="font-size:${Math.max(15, ds.head - 1)}px;color:${t.text};">${String(i + 1).padStart(2, "0")} · ${esc(md(pt?.title || ""))}</strong><span style="font-size:13px;color:${t.accent};font-weight:700;">${esc(md(pt?.stat || ""))}</span></div>
              <div style="height:12px;border-radius:6px;background:${t.pillBg};overflow:hidden;position:relative;"><div style="position:absolute;left:${left}%;width:${width}%;top:0;bottom:0;border-radius:6px;background:${i % 2 === 0 ? t.primary : t.accent};"></div></div>
              <p style="margin:0;font-size:${Math.max(12.5, ds.body - 1)}px;color:${t.muted};">${esc(md(pt?.desc || pt?.action || ""))}</p>
            </div>`;
          }).join("")}
        </div>`;
      case "flow-hub-spoke":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 220px 1fr;gap:20px;align-items:center;">
          <div style="display:flex;flex-direction:column;gap:14px;height:100%;justify-content:center;">${items.slice(0, Math.ceil(n / 2)).map((p, i) => cardShell(t, ptTitleDesc(t, p, i, ds, { filledBadge: true }), { edge: "left", pad: 14, gap: 6, extra: "flex:1;" })).join("")}</div>
          <div style="width:200px;height:200px;margin:0 auto;border-radius:50%;background:${t.primary};color:${onColor(t.primary)};display:flex;align-items:center;justify-content:center;text-align:center;padding:20px;font-weight:900;font-size:22px;line-height:1.3;box-shadow:0 10px 30px ${rgba(t.primary, 0.28)};">${esc(md(page?.chapter || page?.kicker || page?.title || "").slice(0, 14))}</div>
          <div style="display:flex;flex-direction:column;gap:14px;height:100%;justify-content:center;">${items.slice(Math.ceil(n / 2)).map((p, i) => cardShell(t, ptTitleDesc(t, p, i + Math.ceil(n / 2), ds, { filledBadge: true }), { edge: "left", edgeColor: t.accent, pad: 14, gap: 6, extra: "flex:1;" })).join("")}</div>
        </div>`;
      case "flow-cycle-grid":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;align-items:stretch;">
          ${items.slice(0, 4).map((p, i) => cardShell(t, `<div style="display:flex;align-items:center;justify-content:space-between;">${numPill(t, i, 36, true)}<span style="font-size:22px;color:${t.accent};font-weight:900;">${["↻", "↘", "↙", "↖"][i] || "→"}</span></div><h3 style="margin:0;font-size:${ds.head}px;font-weight:800;color:${t.text};">${esc(md(p?.title || ""))}</h3><p style="margin:0;font-size:${ds.body}px;color:${t.muted};line-height:${ds.lh};">${esc(md(p?.desc || p?.action || ""))}</p>`, { pad: Math.max(14, ds.pad - 2), gap: 8 })).join("")}
        </div>`;
      case "flow-pyramid":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:10px;">
          ${items.map((pt, i) => {
            const w = Math.round(52 + i * (48 / Math.max(1, n - 1)));
            const bg = i === 0 ? t.accent : t.primary;
            return `<div data-tpl-card="true" style="width:${w}%;flex:1;min-height:0;background:${bg};color:${onColor(bg)};border-radius:${t.radius};padding:10px 20px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:2px;overflow:hidden;">
              <strong style="font-size:${Math.max(14.5, ds.head - 1)}px;">${esc(md(pt?.title || ""))}</strong>
              <span style="font-size:${Math.max(12, ds.body - 1)}px;opacity:0.9;">${esc(md(pt?.desc || pt?.action || ""))}</span>
            </div>`;
          }).join("")}
        </div>`;
      case "flow-numbered-rail":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${n},minmax(0,1fr));gap:18px;align-items:center;">
          ${items.map((pt, i) => `<div data-tpl-card="true" style="height:100%;display:flex;flex-direction:column;justify-content:center;gap:10px;border-top:5px solid ${i % 2 === 0 ? t.primary : t.accent};padding-top:16px;">
            <div style="font-size:44px;font-weight:900;color:${i % 2 === 0 ? t.primary : t.accent};line-height:1;">${String(i + 1).padStart(2, "0")}</div>
            <h3 style="margin:0;font-size:${ds.head}px;font-weight:800;color:${t.text};">${esc(md(pt?.title || ""))}</h3>
            <p style="margin:0;font-size:${ds.body}px;color:${t.muted};line-height:${ds.lh};">${esc(md(pt?.desc || pt?.action || ""))}</p>
          </div>`).join("")}
        </div>`;
      default: // flow-step-dots
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:14px;">
          ${items.map((pt, i) => `<div style="display:grid;grid-template-columns:28px 200px 1fr;gap:18px;align-items:center;border-bottom:1px solid ${t.border};padding-bottom:12px;">
            <div style="width:16px;height:16px;border-radius:50%;background:${i % 2 === 0 ? t.primary : t.accent};margin:auto;"></div>
            <strong style="font-size:${ds.head}px;color:${t.text};">${esc(md(pt?.title || ""))}</strong>
            <span style="font-size:${ds.body}px;color:${t.muted};line-height:${ds.lh};">${esc(md(pt?.desc || pt?.action || ""))}</span>
          </div>`).join("")}
        </div>`;
    }
  }

  // ---- 4. MEDIA & VISUAL (12) ----
  function renderMedia(id, t, page, pts, ds, assetBase, opts = {}) {
    const imSrc = resolvePageImg(page, assetBase, opts);
    if (!imSrc) return balancedGrid(t, pts, ds, { edge: "left" });
    const title = md(page?.title || "");
    const listHtml = (items, opts = {}) => `<div style="display:flex;flex-direction:column;justify-content:center;gap:${Math.max(8, ds.gap - 4)}px;min-height:0;height:100%;">
      ${items.map((pt, i) => cardShell(t, ptTitleDesc(t, pt, i, ds, { hFs: Math.max(15, ds.head - 1), bFs: Math.max(12.5, ds.body - 1), filledBadge: opts.filledBadge }), { edge: opts.edge || "left", edgeColor: i % 2 === 0 ? t.primary : t.accent, pad: Math.max(10, ds.pad - 4), gap: 4, extra: "flex:1;justify-content:center;" })).join("")}
    </div>`;
    switch (id) {
      case "tpl-photo-split":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:0.95fr 1.05fr;gap:26px;align-items:stretch;">${photoBox(t, imSrc, title, "width:100%;height:100%;min-height:0;")}${listHtml(pts.slice(0, 4))}</div>`;
      case "media-split-right":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1.05fr 0.95fr;gap:26px;align-items:stretch;">${listHtml(pts.slice(0, 4))}${photoBox(t, imSrc, title, "width:100%;height:100%;min-height:0;")}</div>`;
      case "media-top-banner":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:18px;">${photoBox(t, imSrc, title, "width:100%;height:260px;flex-shrink:0;")}<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${Math.min(pts.length, 4)},minmax(0,1fr));gap:14px;">${pts.slice(0, 4).map((p, i) => cardShell(t, ptTitleDesc(t, p, i, ds, { noNum: true, hFs: Math.max(15, ds.head - 1), bFs: Math.max(12.5, ds.body - 1) }), { edge: "top", pad: 12, gap: 4 })).join("")}</div></div>`;
      case "media-bottom-banner":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:18px;"><div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${Math.min(pts.length, 4)},minmax(0,1fr));gap:14px;">${pts.slice(0, 4).map((p, i) => cardShell(t, ptTitleDesc(t, p, i, ds, { noNum: true, hFs: Math.max(15, ds.head - 1), bFs: Math.max(12.5, ds.body - 1) }), { edge: "bottom", pad: 12, gap: 4 })).join("")}</div>${photoBox(t, imSrc, title, "width:100%;height:250px;flex-shrink:0;")}</div>`;
      case "media-wide-left":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1.35fr 0.65fr;gap:24px;align-items:stretch;">${photoBox(t, imSrc, title, "width:100%;height:100%;min-height:0;")}${listHtml(pts.slice(0, 3), { edge: "top" })}</div>`;
      case "media-wide-right":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:0.65fr 1.35fr;gap:24px;align-items:stretch;">${listHtml(pts.slice(0, 3), { edge: "top" })}${photoBox(t, imSrc, title, "width:100%;height:100%;min-height:0;")}</div>`;
      case "media-center-focus":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:0.85fr 1.15fr 0.85fr;gap:18px;align-items:center;">
          ${listHtml(pts.slice(0, 2), { filledBadge: true })}
          ${photoBox(t, imSrc, title, "width:100%;height:100%;max-height:460px;")}
          ${listHtml(pts.slice(2, 4), { filledBadge: true })}
        </div>`;
      case "media-framed-gallery":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:32px;align-items:center;">
          <div style="padding:14px;background:${t.surface};border:2px solid ${t.primary};border-radius:${t.radius};height:92%;display:flex;">${photoBox(t, imSrc, title, "width:100%;height:100%;border:none;")}</div>
          ${listHtml(pts.slice(0, 4), { edge: "left" })}
        </div>`;
      case "media-caption-card":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1.1fr 0.9fr;gap:24px;align-items:stretch;">
          <div style="display:flex;flex-direction:column;gap:10px;min-height:0;">${photoBox(t, imSrc, title, "flex:1;width:100%;min-height:0;")}<div style="padding:10px 16px;background:${t.pillBg};color:${t.pillFg};border-radius:8px;font-size:14px;font-weight:700;">${esc(md(page?.summary || page?.sub || title))}</div></div>
          ${listHtml(pts.slice(0, 4), { edge: "top" })}
        </div>`;
      case "media-soft-frame":
        return `<div style="flex:1;min-height:0;background:${t.surface};border:1px solid ${t.border};border-radius:18px;padding:20px;display:grid;grid-template-columns:1fr 1fr;gap:24px;">${photoBox(t, imSrc, title, "width:100%;height:100%;border-radius:12px;")}${listHtml(pts.slice(0, 3), { edge: "left" })}</div>`;
      case "media-rounded-split":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:0.88fr 1.12fr;gap:28px;align-items:center;">${photoBox(t, imSrc, title, "width:100%;height:88%;border-radius:28px;")}${listHtml(pts.slice(0, 4), { filledBadge: true })}</div>`;
      default: // media-overlay-side
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1.15fr 0.85fr;gap:22px;">${photoBox(t, imSrc, title, "width:100%;height:100%;")}<div style="background:${t.primary};color:${onColor(t.primary)};border-radius:${t.radius};padding:24px;display:flex;flex-direction:column;justify-content:center;gap:14px;">${pts.slice(0, 4).map((p, i) => `<div><strong style="font-size:${Math.max(15, ds.head - 1)}px;">${String(i + 1).padStart(2, "0")} · ${esc(md(p?.title || ""))}</strong><p style="margin:4px 0 0;font-size:${Math.max(12.5, ds.body - 1)}px;opacity:0.88;line-height:1.45;">${esc(md(p?.desc || p?.action || ""))}</p></div>`).join("")}</div></div>`;
    }
  }

  // ---- 5. DATA & KPI (14) ----
  function renderKpi(id, t, page, pts, ds) {
    const n = Math.min(pts.length, 5);
    if (!n) return "";
    const items = pts.slice(0, n);
    const maxVal = Math.max(1, ...items.map((p) => parseNum(p?.stat, 40)));
    const barVals = items.map((pt, i) => (
      /\d/.test(String(pt?.stat || ""))
        ? parseNum(pt?.stat, 85 - i * 16)
        : parseNum(String(pt?.title || "") + " " + String(pt?.desc || ""), 85 - i * 16)
    ));
    const barMax = Math.max(1, ...barVals);
    const barMin = Math.min(...barVals);
    const barClustered = barVals.length >= 2 && barMin > 0 && barMax > barMin && (barMin / barMax) > 0.85;
    const barPctOf = (v) => {
      if (barClustered) return Math.max(24, Math.min(100, Math.round(30 + ((v - barMin) / (barMax - barMin)) * 70)));
      return Math.max(18, Math.min(100, Math.round((v / barMax) * 100)));
    };
    const mkKpi = (pt, i, filled = false) => {
      const stat = md(pt?.stat || String(i + 1).padStart(2, "0"));
      const statFs = stat.length > 8 ? Math.min(ds.stat, 26) : stat.length > 5 ? Math.min(ds.stat, 34) : ds.stat;
      const fg = filled ? onColor(t.primary) : t.text;
      const mut = filled ? rgba(onColor(t.primary), 0.86) : t.muted;
      const stC = filled ? onColor(t.primary) : (i % 2 === 0 ? t.primary : t.accent);
      return cardShell(t, `
        <div style="font-family:${t.fontHead};font-size:${statFs}px;line-height:1.1;font-weight:900;color:${stC};">${esc(stat)}</div>
        <div style="width:44px;height:3px;background:${filled ? rgba(onColor(t.primary), 0.4) : t.border};"></div>
        <h3 data-tpl-slot="pt-title-${i}" style="margin:0;font-size:${ds.head}px;font-weight:800;color:${fg};">${esc(md(pt?.title || ""))}</h3>
        <p data-tpl-slot="pt-desc-${i}" style="margin:0;font-size:${ds.body}px;color:${mut};line-height:${ds.lh};">${esc(md(pt?.desc || pt?.action || ""))}</p>
      `, { filled, jc: "center", pad: Math.max(12, ds.pad - 2), gap: 8 });
    };

    switch (id) {
      case "tpl-kpi":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${n <= 3 ? n : 2},minmax(0,1fr));gap:${ds.gap}px;">${items.map((p, i) => mkKpi(p, i, false)).join("")}</div>`;
      case "kpi-solid-accent":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${n <= 3 ? n : 2},minmax(0,1fr));gap:${ds.gap}px;">${items.map((p, i) => mkKpi(p, i, i === 0)).join("")}</div>`;
      case "kpi-hero-left":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:0.85fr 1.15fr;gap:24px;">
          ${mkKpi(items[0], 0, true)}
          <div style="display:flex;flex-direction:column;gap:14px;">${items.slice(1).map((p, i) => `<div style="flex:1;display:flex;">${cardShell(t, ptTitleDesc(t, p, i + 1, ds, { edge: "left", hFs: Math.max(15, ds.head - 1) }), { edge: "left", extra: "flex:1;justify-content:center;" })}</div>`).join("")}</div>
        </div>`;
      case "kpi-bars-horiz":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:16px;">
          ${items.map((pt, i) => {
            const pct = barPctOf(barVals[i]);
            return `<div data-tpl-card="true" style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:6px;">
              <div style="display:flex;justify-content:space-between;align-items:baseline;"><strong style="font-size:${Math.max(15, ds.head - 1)}px;color:${t.text};">${esc(md(pt?.title || ""))}</strong><span style="font-size:20px;font-weight:900;color:${i % 2 === 0 ? t.primary : t.accent};">${esc(md(pt?.stat || `${pct}%`))}</span></div>
              <div style="height:22px;border-radius:11px;background:${t.pillBg};overflow:hidden;"><div style="height:100%;width:${pct}%;border-radius:11px;background:${i % 2 === 0 ? t.primary : t.accent};"></div></div>
              <span style="font-size:${Math.max(12.5, ds.body - 1)}px;color:${t.muted};">${esc(md(pt?.desc || pt?.action || ""))}</span>
            </div>`;
          }).join("")}
        </div>`;
      case "kpi-bars-vert":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${n},minmax(0,1fr));gap:20px;align-items:end;">
          ${items.map((pt, i) => {
            const pct = Math.max(22, barPctOf(barVals[i]));
            const bg = i % 2 === 0 ? t.primary : t.accent;
            return `<div style="height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:8px;text-align:center;">
              <strong style="font-size:22px;color:${bg};">${esc(md(pt?.stat || `${pct}%`))}</strong>
              <div style="width:68%;height:${Math.round(pct * 0.62)}%;background:${bg};border-radius:10px 10px 0 0;"></div>
              <div style="font-size:${Math.max(14, ds.head - 2)}px;font-weight:800;color:${t.text};">${esc(md(pt?.title || ""))}</div>
              <div style="font-size:${Math.max(12, ds.body - 1.5)}px;color:${t.muted};">${esc(md(pt?.desc || "").slice(0, 26))}</div>
            </div>`;
          }).join("")}
        </div>`;
      case "kpi-donuts":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${Math.min(n, 4)},minmax(0,1fr));gap:18px;align-items:center;">
          ${items.slice(0, 4).map((pt, i) => {
            const rawPct = Math.max(15, Math.min(100, Math.round(parseNum(pt?.stat, 75 - i * 12))));
            const deg = Math.round(rawPct * 3.6);
            const col = i % 2 === 0 ? t.primary : t.accent;
            return cardShell(t, `
              <div style="width:128px;height:128px;margin:0 auto;border-radius:50%;background:conic-gradient(${col} ${deg}deg, ${t.pillBg} 0);display:flex;align-items:center;justify-content:center;">
                <div style="width:94px;height:94px;border-radius:50%;background:${t.surface};display:flex;align-items:center;justify-content:center;font-weight:900;font-size:20px;color:${col};">${esc(md(pt?.stat || `${rawPct}%`).slice(0, 7))}</div>
              </div>
              <h3 style="margin:0;text-align:center;font-size:${Math.max(15, ds.head - 1)}px;color:${t.text};">${esc(md(pt?.title || ""))}</h3>
              <p style="margin:0;text-align:center;font-size:${Math.max(12.5, ds.body - 1)}px;color:${t.muted};line-height:1.45;">${esc(md(pt?.desc || ""))}</p>
            `, { pad: 16, gap: 10, jc: "center" });
          }).join("")}
        </div>`;
      case "kpi-strip-top":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:20px;">
          <div style="display:grid;grid-template-columns:repeat(${n},minmax(0,1fr));gap:14px;">
            ${items.map((pt, i) => `<div style="background:${i % 2 === 0 ? t.primary : t.accent};color:${onColor(i % 2 === 0 ? t.primary : t.accent)};border-radius:${t.radius};padding:18px;text-align:center;"><div style="font-size:32px;font-weight:900;">${esc(md(pt?.stat || String(i + 1).padStart(2, "0")))}</div><div style="font-size:13px;font-weight:700;opacity:0.9;">${esc(md(pt?.title || ""))}</div></div>`).join("")}
          </div>
          <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${Math.min(n, 3)},minmax(0,1fr));gap:14px;">
            ${items.slice(0, 3).map((pt, i) => cardShell(t, ptTitleDesc(t, pt, i, ds, { noStat: true }), { pad: 16 })).join("")}
          </div>
        </div>`;
      case "kpi-big-center":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:20px;">
          <div style="font-family:${t.fontHead};font-size:108px;line-height:1;font-weight:900;color:${t.primary};">${esc(md(page?.highlightStat?.value || items[0]?.stat || "01"))}</div>
          <div style="font-size:28px;font-weight:800;color:${t.text};">${esc(md(page?.highlightStat?.label || items[0]?.title || ""))}</div>
          <div style="display:grid;grid-template-columns:repeat(${Math.min(items.length, 3)},minmax(0,1fr));gap:16px;width:100%;">
            ${items.slice(0, 3).map((p, i) => cardShell(t, ptTitleDesc(t, p, i, ds, { noNum: true, align: "center" }), { pad: 14, gap: 6 })).join("")}
          </div>
        </div>`;
      case "kpi-row-metrics":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:14px;">
          ${items.map((pt, i) => {
            const statText = md(pt?.stat || String(i + 1).padStart(2, "0"));
            const statFs = statText.length > 8 ? 20 : statText.length > 5 ? 24 : 30;
            return cardShell(t, `<div style="display:grid;grid-template-columns:minmax(180px,230px) minmax(170px,220px) 1fr;gap:20px;align-items:center;">
            <div style="font-size:${statFs}px;line-height:1.18;font-weight:900;color:${i % 2 === 0 ? t.primary : t.accent};">${esc(statText)}</div>
            <strong style="font-size:${ds.head}px;color:${t.text};">${esc(md(pt?.title || ""))}</strong>
            <span style="font-size:${ds.body}px;color:${t.muted};line-height:1.45;">${esc(md(pt?.desc || pt?.action || ""))}</span>
          </div>`, { edge: "left", edgeColor: i % 2 === 0 ? t.primary : t.accent, pad: 14, extra: "flex:1;justify-content:center;" });
          }).join("")}
        </div>`;
      case "kpi-scorecard":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${Math.min(n, 4)},minmax(0,1fr));gap:14px;background:${t.surface};border:1px solid ${t.border};border-radius:${t.radius};padding:20px;align-items:center;">
          ${items.slice(0, 4).map((p, i) => `<div style="padding:12px 18px;${i > 0 ? `border-left:1px solid ${t.border};` : ""}display:flex;flex-direction:column;gap:10px;">
            <span style="font-size:13px;font-weight:700;color:${t.muted};">${esc(md(p?.statLabel || `指標 0${i + 1}`))}</span>
            <strong style="font-size:${ds.stat}px;color:${i % 2 === 0 ? t.primary : t.accent};">${esc(md(p?.stat || String(i + 1).padStart(2, "0")))}</strong>
            <div style="font-size:${ds.head}px;font-weight:800;color:${t.text};">${esc(md(p?.title || ""))}</div>
            <p style="margin:0;font-size:${ds.body}px;color:${t.muted};line-height:1.45;">${esc(md(p?.desc || ""))}</p>
          </div>`).join("")}
        </div>`;
      case "kpi-progress-rings":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:14px;">
          ${items.map((pt, i) => {
            const pct = Math.max(20, Math.min(100, Math.round((parseNum(pt?.stat, 70) / maxVal) * 100)));
            return cardShell(t, `<div style="display:grid;grid-template-columns:90px 1fr;gap:18px;align-items:center;">
              <div style="width:72px;height:72px;border-radius:50%;border:6px solid ${i % 2 === 0 ? t.primary : t.accent};display:flex;align-items:center;justify-content:center;font-weight:900;font-size:18px;color:${t.text};">${esc(md(pt?.stat || `${pct}%`).slice(0, 6))}</div>
              <div><strong style="font-size:${ds.head}px;color:${t.text};">${esc(md(pt?.title || ""))}</strong><p style="margin:4px 0 0;font-size:${ds.body}px;color:${t.muted};">${esc(md(pt?.desc || ""))}</p></div>
            </div>`, { pad: 12, extra: "flex:1;justify-content:center;" });
          }).join("")}
        </div>`;
      case "kpi-dual-highlight":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:22px;">
          ${items.slice(0, 2).map((p, i) => mkKpi(p, i, i === 0)).join("")}
        </div>`;
      case "kpi-bars-insight":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1.25fr 0.75fr;gap:24px;">
          <div style="display:flex;flex-direction:column;justify-content:center;gap:14px;">
            ${items.map((pt, i) => {
              const pct = Math.max(20, Math.min(100, Math.round((parseNum(pt?.stat, 75 - i * 10) / maxVal) * 100)));
              return `<div><div style="display:flex;justify-content:space-between;margin-bottom:4px;"><strong style="font-size:15px;">${esc(md(pt?.title || ""))}</strong><span style="font-weight:800;color:${t.primary};">${esc(md(pt?.stat || `${pct}%`))}</span></div><div style="height:16px;background:${t.pillBg};border-radius:8px;overflow:hidden;"><div style="height:100%;width:${pct}%;background:${i % 2 === 0 ? t.primary : t.accent};"></div></div></div>`;
            }).join("")}
          </div>
          <div style="background:${t.primary};color:${onColor(t.primary)};border-radius:${t.radius};padding:28px;display:flex;flex-direction:column;justify-content:center;gap:14px;">
            <span style="font-size:13px;font-weight:700;opacity:0.85;">核心洞察</span>
            <p style="margin:0;font-size:${Math.max(18, ds.head)}px;font-weight:800;line-height:1.45;">${esc(md(page?.summary || page?.sub || items[0]?.desc || ""))}</p>
          </div>
        </div>`;
      default: // kpi-summary-grid
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${n <= 3 ? n : 2},minmax(0,1fr));gap:16px;">${items.map((p, i) => mkKpi(p, i, i === n - 1)).join("")}</div>`;
    }
  }

  // ---- 6. COMPARE & DECISION (12) ----
  function renderCompare(id, t, page, pts, ds) {
    const half = Math.ceil(pts.length / 2);
    const left = pts.slice(0, Math.max(1, half));
    const right = pts.slice(Math.max(1, half));
    const renderCol = (items, offset, bgColor, label, filled = false) => {
      const fg = filled ? onColor(bgColor) : t.text;
      const mut = filled ? rgba(fg, 0.86) : t.muted;
      return cardShell(t, `
        <div style="display:inline-flex;align-self:flex-start;padding:4px 12px;border-radius:999px;background:${filled ? rgba(fg, 0.16) : rgba(bgColor, 0.14)};color:${filled ? fg : bgColor};font-size:13px;font-weight:800;">${esc(label)}</div>
        ${items.map((pt, j) => `<div style="display:flex;flex-direction:column;gap:5px;">
          <h3 style="margin:0;font-size:${ds.head}px;font-weight:800;color:${fg};">${esc(md(pt?.title || ""))}${pt?.stat ? ` <span style="color:${filled ? fg : bgColor};font-size:15px;">(${esc(md(pt.stat))})</span>` : ""}</h3>
          <p style="margin:0;font-size:${ds.body}px;line-height:${ds.lh};color:${mut};">${esc(md(pt?.desc || pt?.action || ""))}</p>
        </div>`).join(`<div style="height:1px;background:${filled ? rgba(fg, 0.22) : t.border};"></div>`)}
      `, { filled, tone: bgColor === t.accent ? "accent" : "primary", edge: filled ? null : "top", edgeColor: bgColor, pad: Math.max(14, ds.pad - 2), gap: 12 });
    };

    switch (id) {
      case "tpl-compare":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:${ds.gap}px;">${renderCol(left, 0, t.primary, "重點面向 A")}${renderCol(right, left.length, t.accent, "重點面向 B")}</div>`;
      case "cmp-vs-center":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 64px 1fr;gap:14px;align-items:stretch;">
          ${renderCol(left, 0, t.primary, "方案 A")}
          <div style="display:flex;align-items:center;justify-content:center;"><div style="width:52px;height:52px;border-radius:50%;background:${t.text};color:${onColor(t.text)};display:flex;align-items:center;justify-content:center;font-weight:900;font-size:18px;">VS</div></div>
          ${renderCol(right, left.length, t.accent, "方案 B")}
        </div>`;
      case "cmp-pros-cons":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:${ds.gap}px;">${renderCol(left, 0, t.primary, "優勢 / 利多")}${renderCol(right, left.length, t.accent, "風險 / 限制")}</div>`;
      case "cmp-before-after":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:${ds.gap}px;">${renderCol(left, 0, t.primary, "現況 / BEFORE")}${renderCol(right, left.length, t.accent, "目標 / AFTER", true)}</div>`;
      case "cmp-swot":
        const sw = ["S · 優勢", "W · 劣勢", "O · 機會", "T · 威脅"];
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:14px;">
          ${pts.slice(0, 4).map((p, i) => cardShell(t, `<span style="font-size:13px;font-weight:800;color:${i % 2 === 0 ? t.primary : t.accent};">${sw[i] || `0${i + 1}`}</span><h3 style="margin:0;font-size:${Math.max(15, ds.head - 1)}px;color:${t.text};">${esc(md(p?.title || ""))}</h3><p style="margin:0;font-size:${Math.max(12.5, ds.body - 0.5)}px;color:${t.muted};line-height:1.45;">${esc(md(p?.desc || p?.action || ""))}</p>`, { edge: "left", edgeColor: i % 2 === 0 ? t.primary : t.accent, pad: 14, gap: 6 })).join("")}
        </div>`;
      case "cmp-quadrant":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:14px;">
          ${pts.slice(0, 4).map((p, i) => cardShell(t, ptTitleDesc(t, p, i, ds, { filledBadge: true, align: "center", hFs: Math.max(15, ds.head - 1) }), { soft: i === 0 || i === 3, pad: 14, gap: 6, jc: "center" })).join("")}
        </div>`;
      case "cmp-do-dont":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:${ds.gap}px;">${renderCol(left, 0, t.primary, "✓ 建議執行")}${renderCol(right, left.length, t.accent, "✕ 應避免")}</div>`;
      case "cmp-problem-solution":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:${ds.gap}px;">${renderCol(left, 0, t.primary, "核心問題")}${renderCol(right, left.length, t.accent, "解決方案")}</div>`;
      case "cmp-3tier":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${Math.min(pts.length, 3)},minmax(0,1fr));gap:18px;align-items:stretch;">
          ${pts.slice(0, 3).map((p, i) => cardShell(t, ptTitleDesc(t, p, i, ds, { align: "center", filledBadge: true, fg: i === 1 ? onColor(t.primary) : t.text, mut: i === 1 ? rgba(onColor(t.primary), 0.86) : t.muted, statFg: i === 1 ? onColor(t.primary) : t.accent }), { filled: i === 1, jc: "center", shadow: i === 1, pad: 20 })).join("")}
        </div>`;
      case "cmp-dual-solid":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:${ds.gap}px;">${renderCol(left, 0, t.primary, "面向 A", true)}${renderCol(right, left.length, t.accent, "面向 B", true)}</div>`;
      case "cmp-asym-split":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1.3fr 0.7fr;gap:${ds.gap}px;">${renderCol(left, 0, t.primary, "主要論點")}${renderCol(right, left.length, t.accent, "補充觀察")}</div>`;
      default: // cmp-mirror-rows
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:12px;">
          ${pts.slice(0, 4).map((p, i) => `<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
            ${cardShell(t, `<strong style="font-size:${ds.head}px;color:${t.text};">${String(i + 1).padStart(2, "0")} · ${esc(md(p?.title || ""))}</strong>`, { soft: true, borderless: true, pad: 12, jc: "center" })}
            ${cardShell(t, `<p style="margin:0;font-size:${ds.body}px;color:${t.muted};line-height:1.45;">${esc(md(p?.desc || p?.action || ""))}</p>`, { edge: "left", edgeColor: i % 2 === 0 ? t.primary : t.accent, pad: 12, jc: "center" })}
          </div>`).join("")}
        </div>`;
    }
  }

  // ---- 7. LIST & READING (12) ----
  function renderList(id, t, page, pts, ds) {
    const n = Math.min(pts.length, 5);
    const items = pts.slice(0, n);
    const compact = n >= 4 || ds.body <= 14;
    switch (id) {
      case "tpl-rows":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:${compact ? 10 : 14}px;">
          ${items.map((pt, i) => cardShell(t, `<div style="display:grid;grid-template-columns:48px 230px 1fr auto;gap:16px;align-items:center;">${numPill(t, i, compact ? 36 : 42, true)}<h3 style="margin:0;font-size:${Math.max(14.5, ds.head - (compact ? 1 : 0))}px;color:${t.text};">${esc(md(pt?.title || ""))}</h3><p style="margin:0;font-size:${Math.max(12, ds.body - (compact ? 0.5 : 0))}px;color:${t.muted};line-height:${ds.lh};">${esc(md(pt?.desc || pt?.action || ""))}</p>${pt?.stat ? `<span style="font-weight:800;color:${t.primary};font-size:15px;white-space:nowrap;">${esc(md(pt.stat))}</span>` : `<span></span>`}</div>`, { pad: Math.max(10, ds.pad - 4), extra: "flex:1;justify-content:center;" })).join("")}
        </div>`;
      case "list-big-num":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:12px;">
          ${items.map((pt, i) => `<div style="display:grid;grid-template-columns:72px 1fr;gap:18px;align-items:center;border-bottom:1px solid ${t.border};padding-bottom:10px;flex:1;">
            <div style="font-size:38px;font-weight:900;color:${i % 2 === 0 ? t.primary : t.accent};line-height:1;">${String(i + 1).padStart(2, "0")}</div>
            <div><strong style="font-size:${ds.head}px;color:${t.text};">${esc(md(pt?.title || ""))}</strong><p style="margin:4px 0 0;font-size:${ds.body}px;color:${t.muted};line-height:1.45;">${esc(md(pt?.desc || pt?.action || ""))}</p></div>
          </div>`).join("")}
        </div>`;
      case "list-check":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:12px;">
          ${items.map((pt, i) => cardShell(t, `<div style="display:grid;grid-template-columns:36px 1fr;gap:14px;align-items:start;">
            <span style="width:28px;height:28px;border-radius:6px;background:${t.primary};color:${onColor(t.primary)};display:flex;align-items:center;justify-content:center;font-weight:900;">✓</span>
            <div><strong style="font-size:${ds.head}px;color:${t.text};">${esc(md(pt?.title || ""))}</strong><p style="margin:4px 0 0;font-size:${ds.body}px;color:${t.muted};line-height:1.45;">${esc(md(pt?.desc || pt?.action || ""))}</p></div>
          </div>`, { pad: 12, extra: "flex:1;justify-content:center;" })).join("")}
        </div>`;
      case "list-2col":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:18px 32px;align-content:center;">
          ${items.map((pt, i) => `<div style="display:flex;gap:14px;align-items:flex-start;border-bottom:1px solid ${t.border};padding-bottom:12px;">${numPill(t, i, 32, true)}<div><strong style="font-size:${ds.head}px;color:${t.text};">${esc(md(pt?.title || ""))}</strong><p style="margin:4px 0 0;font-size:${ds.body}px;color:${t.muted};line-height:1.45;">${esc(md(pt?.desc || pt?.action || ""))}</p></div></div>`).join("")}
        </div>`;
      case "list-left-lead":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:0.8fr 1.2fr;gap:28px;align-items:center;">
          <div style="background:${t.primary};color:${onColor(t.primary)};border-radius:${t.radius};padding:32px;height:86%;display:flex;flex-direction:column;justify-content:center;gap:14px;"><span style="font-size:13px;font-weight:700;opacity:0.85;">核心重點</span><p style="margin:0;font-size:${Math.max(20, ds.head)}px;font-weight:800;line-height:1.45;">${esc(md(page?.summary || page?.sub || items[0]?.desc || ""))}</p></div>
          <div style="display:flex;flex-direction:column;gap:12px;height:100%;justify-content:center;">${items.map((p, i) => cardShell(t, ptTitleDesc(t, p, i, ds, { edge: "left" }), { edge: "left", pad: 12, extra: "flex:1;justify-content:center;" })).join("")}</div>
        </div>`;
      case "list-right-lead":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1.2fr 0.8fr;gap:28px;align-items:center;">
          <div style="display:flex;flex-direction:column;gap:12px;height:100%;justify-content:center;">${items.map((p, i) => cardShell(t, ptTitleDesc(t, p, i, ds, { edge: "left" }), { edge: "left", pad: 12, extra: "flex:1;justify-content:center;" })).join("")}</div>
          <div style="background:${t.accent};color:${onColor(t.accent)};border-radius:${t.radius};padding:32px;height:86%;display:flex;flex-direction:column;justify-content:center;gap:14px;"><span style="font-size:13px;font-weight:700;opacity:0.85;">關鍵結論</span><p style="margin:0;font-size:${Math.max(20, ds.head)}px;font-weight:800;line-height:1.45;">${esc(md(page?.summary || page?.sub || items[0]?.desc || ""))}</p></div>
        </div>`;
      case "list-quote-pillars":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:20px;">
          <div style="background:${t.pillBg};border-left:6px solid ${t.primary};padding:20px 28px;border-radius:10px;font-size:21px;font-weight:800;color:${t.text};line-height:1.45;">“ ${esc(md(page?.summary || page?.sub || page?.title || ""))} ”</div>
          <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${Math.min(n, 3)},minmax(0,1fr));gap:16px;">${items.slice(0, 3).map((p, i) => cardShell(t, ptTitleDesc(t, p, i, ds, { filledBadge: true }), { edge: "top", pad: 16 })).join("")}</div>
        </div>`;
      case "list-zebra":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;border:1px solid ${t.border};border-radius:${t.radius};overflow:hidden;">
          ${items.map((pt, i) => `<div style="flex:1;display:grid;grid-template-columns:56px 220px 1fr;gap:18px;align-items:center;padding:12px 22px;background:${i % 2 === 0 ? t.surface : t.pillBg};">
            <strong style="color:${t.primary};font-size:16px;">${String(i + 1).padStart(2, "0")}</strong>
            <strong style="font-size:${ds.head}px;color:${t.text};">${esc(md(pt?.title || ""))}</strong>
            <span style="font-size:${ds.body}px;color:${t.muted};line-height:1.45;">${esc(md(pt?.desc || pt?.action || ""))}</span>
          </div>`).join("")}
        </div>`;
      case "list-divider-pure":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;">
          ${items.map((pt, i) => `<div style="display:grid;grid-template-columns:260px 1fr;gap:28px;align-items:baseline;padding:16px 4px;${i < n - 1 ? `border-bottom:1px solid ${t.border};` : ""}flex:1;">
            <strong style="font-size:${ds.head}px;color:${t.primary};">${esc(md(pt?.title || ""))}</strong>
            <span style="font-size:${ds.body}px;color:${t.text};line-height:1.5;">${esc(md(pt?.desc || pt?.action || ""))}</span>
          </div>`).join("")}
        </div>`;
      case "list-accent-pills":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:12px;">
          ${items.map((pt, i) => `<div style="flex:1;display:flex;align-items:center;gap:18px;background:${t.surface};border:1px solid ${t.border};border-radius:999px;padding:10px 26px;">
            ${numPill(t, i, 36, true)}
            <strong style="font-size:${ds.head}px;color:${t.text};white-space:nowrap;">${esc(md(pt?.title || ""))}</strong>
            <span style="font-size:${ds.body}px;color:${t.muted};line-height:1.4;">${esc(md(pt?.desc || pt?.action || ""))}</span>
          </div>`).join("")}
        </div>`;
      case "list-stacked-cards":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:12px;">
          ${items.map((pt, i) => cardShell(t, ptTitleDesc(t, pt, i, ds, { edge: "left", useIcon: true }), { edge: "left", edgeColor: i % 2 === 0 ? t.primary : t.accent, pad: 14, shadow: true, extra: "flex:1;justify-content:center;" })).join("")}
        </div>`;
      default: // list-editorial-index
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${Math.min(n, 3)},minmax(0,1fr));gap:24px;align-items:start;padding-top:12px;">
          ${items.slice(0, 3).map((pt, i) => `<div style="display:flex;flex-direction:column;gap:10px;">
            <span style="font-size:13px;font-weight:800;color:${t.accent};letter-spacing:0.08em;">POINT ${String(i + 1).padStart(2, "0")}</span>
            <h3 style="margin:0;font-size:${ds.head + 1}px;font-weight:900;color:${t.text};border-bottom:2px solid ${t.primary};padding-bottom:8px;">${esc(md(pt?.title || ""))}</h3>
            <p style="margin:0;font-size:${ds.body}px;color:${t.muted};line-height:1.6;">${esc(md(pt?.desc || pt?.action || ""))}</p>
          </div>`).join("")}
        </div>`;
    }
  }

  // ---- 8. TABLE & ARCHITECTURE (10) ----
  function renderTableArch(id, t, page, pts, ds) {
    const tbl = page?.matrixTable;
    const headers = (tbl && Array.isArray(tbl.headers) && tbl.headers.length) ? tbl.headers : ["項目", "關鍵內容", "指標 / 補充"];
    const rows = (tbl && Array.isArray(tbl.rows) && tbl.rows.length) ? tbl.rows.slice(0, 8) : pts.map((p) => [p.title, p.desc, p.stat || "—"]);
    const tableHtml = (headerBg = t.primary) => `<div style="background:${t.surface};border:1px solid ${t.border};border-radius:${t.radius};overflow:hidden;">
      <table style="width:100%;border-collapse:collapse;font-family:${t.fontBody};">
        <thead><tr style="background:${headerBg};color:${onColor(headerBg)};">${headers.map((h) => `<th style="padding:13px 16px;text-align:left;font-size:16px;font-weight:800;">${esc(md(h))}</th>`).join("")}</tr></thead>
        <tbody>${rows.map((r, ri) => `<tr style="background:${ri % 2 === 0 ? t.surface : t.pillBg};border-top:1px solid ${t.border};">${(Array.isArray(r) ? r : []).map((c) => `<td style="padding:12px 16px;font-size:15.5px;color:${t.text};line-height:1.42;">${esc(md(c))}</td>`).join("")}</tr>`).join("")}</tbody>
      </table>
    </div>`;

    switch (id) {
      case "tpl-table":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;">${tableHtml(t.primary)}</div>`;
      case "tbl-split-insight":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:1.42fr 0.58fr;gap:22px;align-items:center;">
          ${tableHtml(t.primary)}
          <div style="background:${t.primary};color:${onColor(t.primary)};border-radius:${t.radius};padding:26px;height:82%;display:flex;flex-direction:column;justify-content:center;gap:12px;"><span style="font-size:13px;font-weight:700;opacity:0.85;">核心結論</span><p style="margin:0;font-size:${Math.max(18, ds.head - 1)}px;font-weight:800;line-height:1.5;">${esc(md(tbl?.conclusionBody || page?.summary || page?.sub || ""))}</p></div>
        </div>`;
      case "tbl-accent-header":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;">${tableHtml(t.accent)}</div>`;
      case "tbl-summary-bottom":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:18px;">${tableHtml(t.primary)}<div style="padding:14px 20px;border-left:5px solid ${t.accent};background:${t.pillBg};border-radius:8px;font-size:17px;color:${t.text};font-weight:700;">${esc(md(tbl?.conclusionBody || page?.summary || page?.sub || ""))}</div></div>`;
      case "arch-3layer":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:14px;">
          ${pts.slice(0, 3).map((p, i) => `<div data-tpl-card="true" style="flex:1;display:grid;grid-template-columns:160px 1fr;border-radius:${t.radius};overflow:hidden;border:1px solid ${t.border};">
            <div style="background:${i === 0 ? t.primary : i === 1 ? t.accent : t.text};color:${onColor(i === 0 ? t.primary : i === 1 ? t.accent : t.text)};display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px;">LAYER 0${i + 1}</div>
            <div style="background:${t.surface};padding:16px 24px;display:flex;flex-direction:column;justify-content:center;gap:4px;"><strong style="font-size:${ds.head}px;color:${t.text};">${esc(md(p?.title || ""))}</strong><span style="font-size:${ds.body}px;color:${t.muted};">${esc(md(p?.desc || p?.action || ""))}</span></div>
          </div>`).join("")}
        </div>`;
      case "arch-pillars":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:12px;">
          <div style="background:${t.primary};color:${onColor(t.primary)};padding:18px;border-radius:${t.radius};text-align:center;font-size:22px;font-weight:900;">${esc(md(page?.title || ""))}</div>
          <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${Math.min(pts.length, 4)},minmax(0,1fr));gap:14px;">${pts.slice(0, 4).map((p, i) => cardShell(t, ptTitleDesc(t, p, i, ds, { align: "center", filledBadge: true }), { edge: "top", jc: "center" })).join("")}</div>
          <div style="background:${t.accent};color:${onColor(t.accent)};padding:12px 18px;border-radius:${t.radius};text-align:center;font-size:15px;font-weight:700;">${esc(md(page?.summary || page?.sub || "系統核心底座與治理框架"))}</div>
        </div>`;
      case "arch-tree":
        return `<div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:20px;align-items:center;">
          <div style="background:${t.primary};color:${onColor(t.primary)};padding:14px 36px;border-radius:999px;font-size:20px;font-weight:800;">${esc(md(page?.chapter || page?.kicker || page?.title || "").slice(0, 22))}</div>
          <div style="width:76%;height:3px;background:${t.border};"></div>
          <div style="width:100%;flex:1;min-height:0;display:grid;grid-template-columns:repeat(${Math.min(pts.length, 4)},minmax(0,1fr));gap:14px;">${pts.slice(0, 4).map((p, i) => cardShell(t, ptTitleDesc(t, p, i, ds, { filledBadge: true, align: "center" }), { edge: "top" })).join("")}</div>
        </div>`;
      case "arch-core-ring":
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:280px 1fr;gap:26px;align-items:center;">
          <div style="width:240px;height:240px;margin:auto;border-radius:50%;border:18px solid ${t.primary};background:${t.surface};display:flex;align-items:center;justify-content:center;text-align:center;padding:18px;font-weight:900;font-size:20px;color:${t.text};">${esc(md(page?.chapter || page?.kicker || "CORE"))}</div>
          <div style="display:flex;flex-direction:column;gap:12px;height:100%;justify-content:center;">${pts.slice(0, 4).map((p, i) => cardShell(t, ptTitleDesc(t, p, i, ds, { edge: "left" }), { edge: "left", pad: 12, extra: "flex:1;justify-content:center;" })).join("")}</div>
        </div>`;
      case "arch-grid-matrix":
        return balancedGrid(t, pts, ds, { forceCols: Math.min(3, Math.max(2, pts.length)), soft: true, filledBadge: true });
      default: // arch-deck-cards
        return `<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${Math.min(pts.length, 3)},minmax(0,1fr));gap:18px;align-items:stretch;">
          ${pts.slice(0, 3).map((p, i) => cardShell(t, `<div style="background:${i % 2 === 0 ? t.primary : t.accent};color:${onColor(i % 2 === 0 ? t.primary : t.accent)};margin:-18px -18px 8px;padding:12px 18px;font-weight:800;font-size:15px;">模組 0${i + 1}</div><h3 style="margin:0;font-size:${ds.head}px;color:${t.text};">${esc(md(p?.title || ""))}</h3><p style="margin:0;font-size:${ds.body}px;color:${t.muted};line-height:${ds.lh};">${esc(md(p?.desc || p?.action || ""))}</p>`, { pad: 18, gap: 10 })).join("")}
        </div>`;
    }
  }

  // ---- 98 UNIQUE EXPANDED CATALOG ENTRIES (7+12+16+11+12+13+9+10+8 = 98) ----
  // Removed 11 duplicates/near-identical layouts (flow-hub-spoke, flow-zigzag, flow-chevron,
  // kpi-bars-insight, tbl-split-insight, list-left-lead, list-quote-pillars,
  // cmp-pros-cons, cmp-do-dont, cmp-problem-solution, tbl-accent-header).
  const CATALOG = [
    // Editorial Magazine Spreads (7)
    { id: "ed-3col-triptych", cat: "editorial", kind: "image", label: "三欄主視覺雜誌頁", desc: "左上大標、中滿高主圖、右下內文，無副圖時自動補插圖或重點說明（源自 cv002 Slide 02）" },
    { id: "ed-4col-gallery", cat: "editorial", kind: "image", label: "雜誌四欄圖卡畫廊", desc: "上標題副標、下四欄等寬圖卡（源自 cv002）" },
    { id: "ed-split-fullbleed", cat: "editorial", kind: "image", label: "編輯右滿版圖文", desc: "左編號細線條列、右滿高主圖（源自 cv004）" },
    { id: "ed-bw-collage", cat: "editorial", kind: "image", label: "雙圖拼貼編輯頁", desc: "左標題重點、右錯落雙圖拼貼（源自 cv001）" },
    { id: "ed-catalogue-3col", cat: "editorial", kind: "image", label: "型錄三圖陳列頁", desc: "三張等寬圖框搭配標籤與重點（源自 cv005）" },
    { id: "ed-hero-bottom-strip", cat: "editorial", kind: "image", label: "上主圖下多欄摘要", desc: "寬幅橫圖配下方多欄雜誌排版（源自 cv004）" },
    { id: "ed-dark-gold-split", cat: "editorial", kind: "cover", label: "雙色塊分欄封面", desc: "主深色/底色配強調色塊圖框封面（源自 cv003）" },
    // Cover & Section (12)
    { id: "tpl-cover", cat: "cover", kind: "cover", label: "自適應雙模封面", desc: "無圖純排版封面；有圖自動 50/50 平衡分欄" },
    { id: "cov-center-clean", cat: "cover", kind: "cover", label: "極簡置中封面", desc: "置中大標題與主題膠囊" },
    { id: "cov-split-solid", cat: "cover", kind: "cover", label: "主色色塊分欄封面", desc: "左白底文字、右主色視覺塊" },
    { id: "cov-hero-dark", cat: "cover", kind: "cover", label: "滿版深色英雄封面", desc: "大面積主色底高對比封面" },
    { id: "cov-frame-editorial", cat: "cover", kind: "cover", label: "雜誌邊框封面", desc: "典雅雙線框編輯風封面" },
    { id: "cov-bottom-title", cat: "cover", kind: "cover", label: "低重心圖標封面", desc: "右上圖形焦點＋下方大標題" },
    { id: "cov-accent-band", cat: "cover", kind: "cover", label: "強調橫帶封面", desc: "滿版強調色橫條托舉標題" },
    { id: "cov-left-rail", cat: "cover", kind: "cover", label: "垂直漸層軸封面", desc: "左側色條貫穿視覺" },
    { id: "cov-section-num", cat: "cover", kind: "cover", label: "巨字編號章節頁", desc: "大型半透明數字襯托章節" },
    { id: "cov-section-split", cat: "cover", kind: "cover", label: "雙塊過場章節頁", desc: "左主色標題塊＋右副標說明" },
    { id: "cov-quote-opener", cat: "cover", kind: "cover", label: "引號宣言開場頁", desc: "引言焦點極簡過場" },
    { id: "cov-minimal-grid", cat: "cover", kind: "cover", label: "頂線白卡封面", desc: "俐落頂線框定主題卡片" },
    // Bento & Cards (16)
    { id: "tpl-cards", cat: "bento", kind: "points", label: "頂線自適應卡片", desc: "依 1–5 筆重點自動變換欄數" },
    { id: "bento-left-edge", cat: "bento", kind: "points", label: "左色條卡片網格", desc: "左側重點色邊條整齊分欄" },
    { id: "bento-bottom-bar", cat: "bento", kind: "points", label: "底色條卡片網格", desc: "底部對稱強調線平衡視覺" },
    { id: "bento-soft-tint", cat: "bento", kind: "points", label: "柔霧無框便當盒", desc: "無邊框淺底色塊極簡便當" },
    { id: "bento-shadow-float", cat: "bento", kind: "points", label: "懸浮圓角卡片牆", desc: "大圓角柔和陰影立體卡片" },
    { id: "bento-centered-clean", cat: "bento", kind: "points", label: "置中膠囊卡片", desc: "置中排版搭配圓形編號" },
    { id: "bento-hero-first", cat: "bento", kind: "points", label: "首卡強調網格", desc: "第一項自動套用主色高亮" },
    { id: "bento-asym-left", cat: "bento", kind: "points", label: "左大右小便當盒", desc: "左側主焦點大卡＋右側堆疊" },
    { id: "bento-asym-right", cat: "bento", kind: "points", label: "左小右大便當盒", desc: "右側強調色大卡＋左側堆疊" },
    { id: "bento-top-banner", cat: "bento", kind: "points", label: "上橫幅下分欄", desc: "頂部主色總覽卡＋下方並列" },
    { id: "bento-bottom-banner", cat: "bento", kind: "points", label: "上分欄下結論", desc: "上方展開重點＋底部收斂條" },
    { id: "bento-staggered", cat: "bento", kind: "points", label: "錯落起伏卡片列", desc: "高低交錯創造閱讀節奏" },
    { id: "bento-2col-stack", cat: "bento", kind: "points", label: "雙欄齊高卡片", desc: "強制兩欄對稱展開" },
    { id: "bento-pill-cards", cat: "bento", kind: "points", label: "大圓角軟糖卡", desc: "24px 圓角友善視覺" },
    { id: "bento-editorial-lines", cat: "bento", kind: "points", label: "編輯雜誌分隔線", desc: "純頂線無框雜誌版式" },
    { id: "bento-masonry-mix", cat: "bento", kind: "points", label: "立體邊條混排卡", desc: "陰影與左色條雙重層次" },
    // Timeline & Flow (11)
    { id: "tpl-timeline", cat: "flow", kind: "points", label: "等寬節點時間軸", desc: "有幾點畫幾個節點，無空圓點" },
    { id: "flow-vertical-spine", cat: "flow", kind: "points", label: "垂直脊柱流程", desc: "左軸圓點串聯橫向重點卡" },
    { id: "flow-stairs", cat: "flow", kind: "points", label: "階梯成長步驟", desc: "由低到高展現階段躍升" },
    { id: "flow-funnel", cat: "flow", kind: "points", label: "漸縮漏斗模型", desc: "寬到窄呈現層層收斂" },
    { id: "flow-roadmap-lanes", cat: "flow", kind: "points", label: "泳道式路線圖", desc: "色塊階段頭搭配橫向內容" },
    { id: "flow-arrows-row", cat: "flow", kind: "points", label: "橫向箭頭步驟", desc: "卡片之間清楚箭頭導引" },
    { id: "flow-milestone-bars", cat: "flow", kind: "points", label: "甘特進度里程碑", desc: "交錯進度條呈現時程節奏" },
    { id: "flow-cycle-grid", cat: "flow", kind: "points", label: "四象限循環圖", desc: "箭頭循環表達持續迭代" },
    { id: "flow-pyramid", cat: "flow", kind: "points", label: "金字塔層級模型", desc: "上尖下寬表現價值階層" },
    { id: "flow-numbered-rail", cat: "flow", kind: "points", label: "大數字軌道步驟", desc: "極簡大號數字配頂部色條" },
    { id: "flow-step-dots", cat: "flow", kind: "points", label: "圓點對照清單軸", desc: "俐落圓點配標題與說明" },
    // Media & Visual (12)
    { id: "tpl-photo-split", cat: "media", kind: "image", label: "左圖右重點分欄", desc: "完整呈現主圖不壓扁不裁切" },
    { id: "media-split-right", cat: "media", kind: "image", label: "左重點右圖分欄", desc: "視覺收束在右側" },
    { id: "media-top-banner", cat: "media", kind: "image", label: "上寬圖下重點列", desc: "頂部橫幅主視覺配卡片" },
    { id: "media-bottom-banner", cat: "media", kind: "image", label: "上重點列下寬圖", desc: "文字先行、圖像收尾" },
    { id: "media-wide-left", cat: "media", kind: "image", label: "大圖主導左欄", desc: "圖像佔比 68% 的震撼構圖" },
    { id: "media-wide-right", cat: "media", kind: "image", label: "大圖主導右欄", desc: "左文精要、右圖放大" },
    { id: "media-center-focus", cat: "media", kind: "image", label: "中圖兩側環繞", desc: "主視覺置中、重點左右對稱" },
    { id: "media-framed-gallery", cat: "media", kind: "image", label: "畫框藝術展覽", desc: "主色細框襯托主圖" },
    { id: "media-caption-card", cat: "media", kind: "image", label: "圖說強調卡分欄", desc: "主圖下方附重點圖說條" },
    { id: "media-soft-frame", cat: "media", kind: "image", label: "圓角白卡圖文框", desc: "整合式圓角容器包覆圖文" },
    { id: "media-rounded-split", cat: "media", kind: "image", label: "大圓角柔和分欄", desc: "28px 圓角主圖配圓標卡片" },
    { id: "media-overlay-side", cat: "media", kind: "image", label: "左圖右深色面板", desc: "高對比主色文字側欄" },
    // Data & KPI (14)
    { id: "tpl-kpi", cat: "kpi", kind: "points", label: "數據指標儀表板", desc: "放大重點數字與指標說明" },
    { id: "kpi-solid-accent", cat: "kpi", kind: "points", label: "首指標高亮看板", desc: "第一張 KPI 卡主色滿版" },
    { id: "kpi-hero-left", cat: "kpi", kind: "points", label: "左巨數右細項", desc: "左側超大單一數據焦點" },
    { id: "kpi-bars-horiz", cat: "kpi", kind: "points", label: "橫向比例長條圖", desc: "依數值自動比例繪製長條" },
    { id: "kpi-bars-vert", cat: "kpi", kind: "points", label: "垂直柱狀比較圖", desc: "柱狀高低直覺呈現差異" },
    { id: "kpi-donuts", cat: "kpi", kind: "points", label: "環形進度 KPI 卡", desc: "CSS 圓環視覺化百分比" },
    { id: "kpi-strip-top", cat: "kpi", kind: "points", label: "頂部數據色條", desc: "上方指標快顯、下方詳解" },
    { id: "kpi-big-center", cat: "kpi", kind: "points", label: "置中超大焦點數", desc: "108px 主數字搭底排細項" },
    { id: "kpi-row-metrics", cat: "kpi", kind: "points", label: "橫帶指標清單", desc: "左數中標右說快速掃讀" },
    { id: "kpi-scorecard", cat: "kpi", kind: "points", label: "一體式記分板", desc: "垂直分隔線整合多項數據" },
    { id: "kpi-progress-rings", cat: "kpi", kind: "points", label: "圓框徽章指標列", desc: "高對比外環數字徽章" },
    { id: "kpi-dual-highlight", cat: "kpi", kind: "points", label: "雙巨數對焦卡", desc: "集中呈現兩項關鍵 KPI" },
    { id: "kpi-summary-grid", cat: "kpi", kind: "points", label: "尾卡強調數據格", desc: "最後一格高亮總結趨勢" },
    // Compare & Decision (9)
    { id: "tpl-compare", cat: "compare", kind: "points", label: "雙欄對比卡", desc: "左右兩欄對稱比較面向" },
    { id: "cmp-vs-center", cat: "compare", kind: "points", label: "中圓 VS 對決卡", desc: "中央醒目 VS 圓標分割" },
    { id: "cmp-before-after", cat: "compare", kind: "points", label: "前後改善對照", desc: "左側現況、右側滿版目標" },
    { id: "cmp-swot", cat: "compare", kind: "points", label: "SWOT 四象限矩陣", desc: "優勢／劣勢／機會／威脅" },
    { id: "cmp-quadrant", cat: "compare", kind: "points", label: "2×2 策略象限", desc: "對角柔霧色塊區分象限" },
    { id: "cmp-3tier", cat: "compare", kind: "points", label: "三方案中欄強調", desc: "中間主推方案主色凸顯" },
    { id: "cmp-dual-solid", cat: "compare", kind: "points", label: "滿版雙色對抗卡", desc: "主色與強調色強烈對比" },
    { id: "cmp-asym-split", cat: "compare", kind: "points", label: "主次比例雙欄", desc: "65/35 區分核心與補充" },
    { id: "cmp-mirror-rows", cat: "compare", kind: "points", label: "成對鏡像橫列", desc: "每列左標右解精準對齊" },
    // List & Reading (10)
    { id: "tpl-rows", cat: "list", kind: "points", label: "條列重點橫帶", desc: "編號橫帶依數量自動調高" },
    { id: "list-big-num", cat: "list", kind: "points", label: "巨字編號條列", desc: "極簡細線配醒目數字" },
    { id: "list-check", cat: "list", kind: "points", label: "勾選清單卡片", desc: "方框打勾強化行動項目" },
    { id: "list-2col", cat: "list", kind: "points", label: "雙欄清爽清單", desc: "節省高度容納更多重點" },
    { id: "list-right-lead", cat: "list", kind: "points", label: "左條列右結論", desc: "右側強調色收斂重點" },
    { id: "list-zebra", cat: "list", kind: "points", label: "斑馬紋掃讀表列", desc: "交替底色降低閱讀疲勞" },
    { id: "list-divider-pure", cat: "list", kind: "points", label: "純線雜誌條列", desc: "零卡片邊框高質感排印" },
    { id: "list-accent-pills", cat: "list", kind: "points", label: "膠囊圓條清單", desc: "全圓角橫條俐落活潑" },
    { id: "list-stacked-cards", cat: "list", kind: "points", label: "陰影層疊橫卡", desc: "左色條搭配微立體層次" },
    { id: "list-editorial-index", cat: "list", kind: "points", label: "期刊專欄索引", desc: "英文眉標與細底線分欄" },
    // Table & Architecture (8)
    { id: "tpl-table", cat: "table", kind: "table", label: "結構化矩陣表", desc: "自動排版表頭與斑馬紋列" },
    { id: "tbl-summary-bottom", cat: "table", kind: "table", label: "表格＋底總結條", desc: "表下附帶醒目重點解讀" },
    { id: "arch-3layer", cat: "table", kind: "points", label: "三層系統架構圖", desc: "垂直分層清楚劃分職責" },
    { id: "arch-pillars", cat: "table", kind: "points", label: "神廟支柱框架圖", desc: "頂層目標＋支柱＋底座" },
    { id: "arch-tree", cat: "table", kind: "points", label: "樹狀拆解架構圖", desc: "根節點向下展開子構面" },
    { id: "arch-core-ring", cat: "table", kind: "points", label: "核心環＋側列", desc: "粗外環核點配右清單" },
    { id: "arch-grid-matrix", cat: "table", kind: "points", label: "模組矩陣總覽", desc: "淺色無框模組格網" },
    { id: "arch-deck-cards", cat: "table", kind: "points", label: "頂標色塊模組卡", desc: "每張卡片獨立深色標題條" }
  ];

  // ---- 0. EDITORIAL MAGAZINE SPREADS (6) ----
  function renderEditorial(id, t, page, pts, ds, assetBase, opts = {}) {
    const title = md(page?.title || "");
    const sub = md(page?.sub || page?.summary || "");
    const kicker = md(page?.kicker || page?.chapter || "");
    const items = Array.isArray(pts) ? pts : [];

    // STRICT PER-SLIDE SOURCE ISOLATION: ONLY use images belonging to THIS slide (never steal other pages' photos)
    const photoPool = [];
    const pushPhoto = (raw) => {
      const resolved = raw ? resolveImg(raw, assetBase) : "";
      if (resolved && !photoPool.includes(resolved)) photoPool.push(resolved);
    };
    pushPhoto(page?.image);
    if (Array.isArray(page?.images)) {
      page.images.forEach((pi) => pushPhoto(typeof pi === "string" ? pi : pi?.src));
    }

    const pickPhoto = (offset = 0) => {
      if (offset >= photoPool.length) return "";
      return photoPool[offset] || "";
    };

    const imgOrPlaceholder = (src, alt, extraStyle = "", fallbackIdx = 0) => {
      const baseStyle = `position:relative;border:1px solid ${t.border};overflow:hidden;border-radius:${t.radius};background:${t.surface};`;
      if (src) {
        return `<div data-tpl-photo-box="true" data-tpl-fullbleed="true" style="${baseStyle}${extraStyle}"><img data-tpl-content-img="true" src="${esc(src)}" alt="${esc(alt || title)}" style="width:100%;height:100%;object-fit:cover;display:block;" /></div>`;
      }
      let iconHtml = "";
      if (root.SlideIconLibrary && typeof root.SlideIconLibrary.pickForPoint === "function" && typeof root.SlideIconLibrary.getSvg === "function") {
        const ic = root.SlideIconLibrary.pickForPoint(alt || title, fallbackIdx);
        if (ic && ic.id) iconHtml = root.SlideIconLibrary.getSvg(ic.id, 34, t.primary);
      }
      return `<div data-tpl-photo-box="true" data-tpl-fullbleed="true" style="${baseStyle}background:${rgba(t.primary, 0.06)};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:16px;text-align:center;color:${t.muted};font-family:${t.fontHead};font-size:13px;font-weight:700;letter-spacing:0.06em;box-sizing:border-box;${extraStyle}">${iconHtml}<span>${esc((alt || kicker || title).slice(0, 22))}</span></div>`;
    };

    const kickerHtml = kicker
      ? `<div style="display:inline-flex;align-items:center;gap:8px;align-self:flex-start;color:${t.primary};font-family:${t.fontBody};font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;border-bottom:1px solid ${t.border};padding-bottom:4px;">${esc(kicker)}</div>`
      : "";
    const hFs = title.length <= 16 ? 38 : title.length <= 28 ? 32 : 26;
    const headFs = Math.max(15, ds?.head || 17);
    const bodyFs = Math.max(12.5, ds?.body || 14.5);
    const lh = ds?.lh || 1.5;

    let html = "";
    switch (id) {
      case "ed-3col-triptych": {
        // Faithful reproduction of cv002 Slide 02 (What is Casual Fashion?):
        // Real measured geometry: #24130B canvas, left 431px / gap 17px / center 383px / gap 17px / right 432px
        // Title: Perandory 92px (scaled CJK serif display), Body: Aileron 19px, Cream ink #F8F3DD
        // Smart 3-tier image fallback: unique photos -> icon + supplemental point note -> clean editorial highlight
        const isCv002 = String(opts?.tplId || "").toLowerCase() === "cv002" || t.dark;
        const canvasBg = String(opts?.tplId || "").toLowerCase() === "cv002" ? "#24130B" : t.bg;
        const inkColor = String(opts?.tplId || "").toLowerCase() === "cv002" ? "#F8F3DD" : t.text;
        const mutedInk = rgba(inkColor, 0.80);
        const lineCol = rgba(inkColor, 0.30);
        const pillSolidFg = onColor(inkColor);
        const slideNumLabel = `Slide ${String(Math.max(1, (Number(opts?.pageIdx ?? 1) || 0) + 1)).padStart(2, "0")}`;
        const pillLeftText = kicker || md(page?.chapter || "") || "EDITORIAL";

        const uniquePhotos = photoPool.slice(0, 3);
        const heroSrc = uniquePhotos[0] || "";
        const blSrc = uniquePhotos[1] || "";
        const trSrc = uniquePhotos[2] || "";

        const displayTitleFs = title.length <= 10 ? 64 : title.length <= 16 ? 50 : title.length <= 24 ? 42 : 34;
        const bodyText = sub || (items.length ? md(items[0]?.desc || items[0]?.action || "") : "");
        const extraBodyPts = items.slice(0, 2).filter((p) => p && (md(p.title || "") || md(p.desc || ""))).map((p, idx) =>
          `<div style="margin-top:${idx === 0 ? 12 : 8}px;padding-top:8px;border-top:1px solid ${rgba(inkColor, 0.16)};font-family:${t.fontBody};font-size:13.5px;line-height:1.45;color:${mutedInk};"><strong style="color:${inkColor};font-weight:700;">${esc(md(p.title || ""))}</strong>${md(p.stat || "") ? ` <span style="opacity:0.75;">· ${esc(md(p.stat))}</span>` : ""}${md(p.desc || "") ? `<div style="margin-top:2px;">${esc(md(p.desc))}</div>` : ""}</div>`
        ).join("");

        const renderIconSvg = (hintText, idx, sz, colorHex) => {
          if (root.SlideIconLibrary && typeof root.SlideIconLibrary.pickForPoint === "function" && typeof root.SlideIconLibrary.getSvg === "function") {
            const ic = root.SlideIconLibrary.pickForPoint(hintText || title, idx);
            if (ic && ic.id) {
              return `<div style="width:${sz}px;height:${sz}px;color:${colorHex};flex-shrink:0;display:flex;align-items:center;justify-content:center;">${root.SlideIconLibrary.getSvg(ic.id, sz, colorHex)}</div>`;
            }
          }
          return `<span style="font-family:${t.fontHead};font-size:${Math.round(sz * 0.6)}px;font-weight:700;color:${colorHex};">${String(idx + 1).padStart(2, "0")}</span>`;
        };

        const supplementalCard = (pt, idx, fallbackLabel, hPx) => {
          const pTitle = md(pt?.title || fallbackLabel);
          const pStat = md(pt?.stat || "");
          const pDesc = md(pt?.desc || pt?.action || "");
          return `<div style="height:${hPx}px;flex-shrink:0;background:${rgba(inkColor, 0.06)};border:1px solid ${rgba(inkColor, 0.18)};padding:22px 26px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:8px;overflow:hidden;">
            <div style="display:flex;align-items:center;gap:10px;">
              ${renderIconSvg(pTitle + " " + pDesc, idx, 26, inkColor)}
              <span style="font-family:${t.fontBody};font-size:11.5px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:${mutedInk};">${esc(pStat || `NOTE ${String(idx + 1).padStart(2, "0")}`)}</span>
            </div>
            <div style="font-family:${t.fontHead};font-size:20px;line-height:1.28;color:${inkColor};">${esc(pTitle)}</div>
            ${pDesc ? `<div style="font-family:${t.fontBody};font-size:13.5px;line-height:1.45;color:${mutedInk};display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;">${esc(pDesc)}</div>` : ""}
          </div>`;
        };

        const heroHtml = heroSrc
          ? `<div data-tpl-photo-box="true" data-tpl-fullbleed="true" style="width:100%;height:100%;overflow:hidden;background:${rgba(inkColor, 0.06)};"><img data-tpl-content-img="true" src="${esc(heroSrc)}" alt="${esc(title)}" style="width:100%;height:100%;object-fit:cover;display:block;" /></div>`
          : `<div style="width:100%;height:100%;background:${rgba(inkColor, 0.07)};border-left:1px solid ${rgba(inkColor, 0.15)};border-right:1px solid ${rgba(inkColor, 0.15)};padding:44px 32px;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:20px;">
              ${renderIconSvg(title + " " + bodyText, 0, 64, inkColor)}
              <div style="width:42px;height:1px;background:${rgba(inkColor, 0.38)};"></div>
              <div style="font-family:${t.fontHead};font-size:24px;line-height:1.4;color:${inkColor};">${esc(md(page?.summary || title))}</div>
              ${items[0]?.stat ? `<div style="font-family:${t.fontBody};font-size:13px;font-weight:700;letter-spacing:0.12em;color:${mutedInk};">${esc(md(items[0].stat))}</div>` : ""}
            </div>`;

        const blHtml = blSrc
          ? `<div data-tpl-photo-box="true" data-tpl-fullbleed="true" style="height:268px;width:100%;flex-shrink:0;overflow:hidden;background:${rgba(inkColor, 0.06)};"><img data-tpl-content-img="true" src="${esc(blSrc)}" alt="" style="width:100%;height:100%;object-fit:cover;display:block;" /></div>`
          : supplementalCard(items[0] || { title: "重點摘要", desc: md(page?.summary || sub) }, 0, "核心重點", 268);

        const trHtml = trSrc
          ? `<div data-tpl-photo-box="true" data-tpl-fullbleed="true" style="height:229px;width:100%;flex-shrink:0;overflow:hidden;background:${rgba(inkColor, 0.06)};"><img data-tpl-content-img="true" src="${esc(trSrc)}" alt="" style="width:100%;height:100%;object-fit:cover;display:block;" /></div>`
          : supplementalCard(items[1] || { title: "延伸說明", desc: md(page?.summary || "") }, 1, "補充說明", 229);

        html = `<div data-ed-triptych="true" style="position:relative;margin:-48px -56px;width:calc(100% + 112px);height:calc(100% + 96px);background:${canvasBg};display:grid;grid-template-columns:431px 383px 1fr;column-gap:17px;overflow:hidden;box-sizing:border-box;">
          <!-- Left column: outline pill + oversized serif title + bottom-left photo or supplemental note -->
          <div style="display:flex;flex-direction:column;justify-content:space-between;min-height:0;min-width:0;box-sizing:border-box;">
            <div style="padding:32px 24px 16px 56px;display:flex;flex-direction:column;gap:26px;min-height:0;overflow:hidden;">
              <div style="display:inline-flex;align-self:flex-start;padding:7px 22px;border-radius:999px;border:1.5px solid ${inkColor};color:${inkColor};font-family:${t.fontBody};font-size:13px;font-weight:700;letter-spacing:0.04em;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis;">${esc(pillLeftText)}</div>
              <h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${displayTitleFs}px;line-height:1.12;font-weight:400;color:${inkColor};word-break:break-word;">${esc(title)}</h1>
            </div>
            ${blHtml}
          </div>
          <!-- Center column: full-height hero focus visual -->
          <div style="height:720px;min-width:0;overflow:hidden;">${heroHtml}</div>
          <!-- Right column: solid cream pill + top-right photo or supplemental note + bottom-right editorial body -->
          <div style="display:flex;flex-direction:column;min-height:0;min-width:0;box-sizing:border-box;">
            <div style="padding:32px 56px 26px 0;display:flex;justify-content:flex-end;flex-shrink:0;">
              <div style="display:inline-flex;padding:7px 24px;border-radius:999px;background:${inkColor};color:${pillSolidFg};font-family:${t.fontBody};font-size:13px;font-weight:800;letter-spacing:0.04em;white-space:nowrap;">${esc(slideNumLabel)}</div>
            </div>
            ${trHtml}
            <div style="flex:1;min-height:0;padding:24px 56px 28px 28px;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-start;">
              ${bodyText ? `<p data-tpl-slot="sub" style="margin:0;font-family:${t.fontBody};font-size:17px;line-height:1.55;color:${inkColor};">${esc(bodyText)}</p>` : ""}
              ${extraBodyPts}
            </div>
          </div>
        </div>`;
        break;
      }
      case "ed-4col-gallery": {
        const cols = Math.max(1, Math.min(items.length || 3, 4));
        const shown = items.slice(0, cols);
        html = `<div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:22px;">
          <div style="display:grid;grid-template-columns:1.1fr 0.9fr;gap:28px;align-items:end;padding-bottom:14px;border-bottom:1px solid ${t.border};flex-shrink:0;">
            <div style="display:flex;flex-direction:column;gap:8px;min-width:0;">
              ${kickerHtml}
              <h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${hFs}px;line-height:1.16;font-weight:900;color:${t.text};">${esc(title)}</h1>
            </div>
            ${sub ? `<p data-tpl-slot="sub" style="margin:0;font-family:${t.fontBody};font-size:${Math.max(14, bodyFs)}px;line-height:${lh};color:${t.muted};">${esc(sub)}</p>` : "<div></div>"}
          </div>
          <div style="grid-template-columns:repeat(${cols},minmax(0,1fr));display:grid;gap:18px;flex:1;min-height:0;align-items:stretch;">
            ${shown.map((pt, i) => {
              const pTitle = md(pt?.title || "");
              const pDesc = md(pt?.desc || pt?.action || "");
              return `<div data-tpl-card="true" style="display:flex;flex-direction:column;gap:10px;min-width:0;min-height:0;">
                ${imgOrPlaceholder(pickPhoto(i), pTitle || title, "height:210px;width:100%;flex-shrink:0;border:1px solid rgba(15,23,42,0.08);")}
                <h3 data-tpl-slot="pt-title-${i}" style="margin:0;font-family:${t.fontHead};font-size:${headFs}px;line-height:1.25;font-weight:800;color:${t.text};">${esc(pTitle)}</h3>
                ${pDesc ? `<p data-tpl-slot="pt-desc-${i}" style="margin:0;font-family:${t.fontBody};font-size:${bodyFs}px;line-height:${lh};color:${t.muted};">${esc(pDesc)}</p>` : ""}
              </div>`;
            }).join("")}
          </div>
        </div>`;
        break;
      }
      case "ed-split-fullbleed": {
        const shown = items.slice(0, 4);
        html = `<div style="display:grid;grid-template-columns:1.12fr 0.88fr;gap:32px;flex:1;min-height:0;align-items:stretch;">
          <div style="display:flex;flex-direction:column;justify-content:space-between;gap:16px;min-width:0;min-height:0;">
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${kickerHtml}
              <h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${Math.min(40, hFs + 2)}px;line-height:1.15;font-weight:900;color:${t.text};">${esc(title)}</h1>
              ${sub ? `<p data-tpl-slot="sub" style="margin:0;font-family:${t.fontBody};font-size:${Math.max(14, bodyFs)}px;line-height:${lh};color:${t.muted};">${esc(sub)}</p>` : ""}
            </div>
            <div style="display:flex;flex-direction:column;justify-content:center;flex:1;min-height:0;">
              ${shown.map((pt, i) => {
                const pTitle = md(pt?.title || "");
                const pDesc = md(pt?.desc || pt?.action || "");
                const pStat = md(pt?.stat || "");
                return `<div style="border-top:1px solid ${t.border};padding:11px 0;display:grid;grid-template-columns:36px 1fr;gap:12px;align-items:start;">
                  <span style="font-family:${t.fontHead};font-size:15px;font-weight:900;color:${t.accent};line-height:1.3;">${String(i + 1).padStart(2, "0")}</span>
                  <div style="display:flex;flex-direction:column;gap:4px;min-width:0;">
                    <div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px;">
                      <h3 data-tpl-slot="pt-title-${i}" style="margin:0;font-family:${t.fontHead};font-size:${headFs}px;line-height:1.25;font-weight:800;color:${t.text};">${esc(pTitle)}</h3>
                      ${pStat ? `<span style="font-size:12px;font-weight:800;color:${t.primary};white-space:nowrap;">${esc(pStat)}</span>` : ""}
                    </div>
                    ${pDesc ? `<p data-tpl-slot="pt-desc-${i}" style="margin:0;font-family:${t.fontBody};font-size:${bodyFs}px;line-height:${lh};color:${t.muted};">${esc(pDesc)}</p>` : ""}
                  </div>
                </div>`;
              }).join("")}
            </div>
          </div>
          ${imgOrPlaceholder(pickPhoto(0), title, "width:100%;height:100%;min-height:0;")}
        </div>`;
        break;
      }
      case "ed-bw-collage": {
        const shown = items.slice(0, 4);
        html = `<div style="display:grid;grid-template-columns:1.05fr 0.95fr;gap:32px;flex:1;min-height:0;align-items:stretch;">
          <div style="display:flex;flex-direction:column;justify-content:center;gap:16px;min-width:0;min-height:0;">
            ${kickerHtml}
            <h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${Math.min(40, hFs + 2)}px;line-height:1.15;font-weight:900;color:${t.text};">${esc(title)}</h1>
            ${sub ? `<p data-tpl-slot="sub" style="margin:0;font-family:${t.fontBody};font-size:${Math.max(14, bodyFs)}px;line-height:${lh};color:${t.muted};">${esc(sub)}</p>` : ""}
            <div style="width:56px;height:3px;background:${t.accent};border-radius:2px;"></div>
            <div style="display:flex;flex-direction:column;gap:12px;">
              ${shown.map((pt, i) => {
                const pTitle = md(pt?.title || "");
                const pDesc = md(pt?.desc || pt?.action || "");
                return `<div style="display:flex;gap:12px;align-items:flex-start;">
                  <span style="display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;border-radius:999px;background:${t.pillBg};color:${t.pillFg};font-size:12px;font-weight:800;flex-shrink:0;margin-top:2px;">${i + 1}</span>
                  <div style="display:flex;flex-direction:column;gap:2px;min-width:0;">
                    <h3 data-tpl-slot="pt-title-${i}" style="margin:0;font-family:${t.fontHead};font-size:${headFs}px;line-height:1.25;font-weight:800;color:${t.text};">${esc(pTitle)}</h3>
                    ${pDesc ? `<p data-tpl-slot="pt-desc-${i}" style="margin:0;font-family:${t.fontBody};font-size:${bodyFs}px;line-height:${lh};color:${t.muted};">${esc(pDesc)}</p>` : ""}
                  </div>
                </div>`;
              }).join("")}
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;min-height:0;align-items:stretch;">
            ${imgOrPlaceholder(pickPhoto(0), title, "margin-bottom:44px;min-height:0;")}
            ${imgOrPlaceholder(pickPhoto(1), title, "margin-top:44px;min-height:0;")}
          </div>
        </div>`;
        break;
      }
      case "ed-catalogue-3col": {
        const cols = Math.max(1, Math.min(items.length || 3, 4));
        const shown = items.slice(0, cols);
        html = `<div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:20px;">
          <div style="display:flex;flex-direction:column;gap:6px;flex-shrink:0;">
            ${kickerHtml}
            <div style="display:flex;align-items:baseline;justify-content:space-between;gap:24px;">
              <h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${hFs}px;line-height:1.16;font-weight:900;color:${t.text};">${esc(title)}</h1>
              ${sub ? `<p data-tpl-slot="sub" style="margin:0;max-width:46%;font-family:${t.fontBody};font-size:${Math.max(13.5, bodyFs)}px;line-height:1.45;color:${t.muted};text-align:right;">${esc(sub)}</p>` : ""}
            </div>
          </div>
          <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:18px;align-items:stretch;">
            ${shown.map((pt, i) => {
              const pTitle = md(pt?.title || "");
              const pDesc = md(pt?.desc || pt?.action || "");
              const pTag = md(pt?.stat || `NO.${String(i + 1).padStart(2, "0")}`);
              return `<div data-tpl-card="true" style="background:${t.surface};border:1px solid ${t.border};border-radius:${t.radius};padding:14px;display:flex;flex-direction:column;gap:10px;min-width:0;min-height:0;">
                ${imgOrPlaceholder(pickPhoto(i), pTitle || title, "height:220px;width:100%;flex-shrink:0;")}
                <span style="display:inline-flex;align-self:flex-start;padding:3px 10px;border-radius:999px;background:${t.accent};color:${onColor(t.accent)};font-size:11.5px;font-weight:800;letter-spacing:0.04em;">${esc(pTag)}</span>
                <h3 data-tpl-slot="pt-title-${i}" style="margin:0;font-family:${t.fontHead};font-size:${headFs}px;line-height:1.25;font-weight:800;color:${t.text};">${esc(pTitle)}</h3>
                ${pDesc ? `<p data-tpl-slot="pt-desc-${i}" style="margin:0;font-family:${t.fontBody};font-size:${bodyFs}px;line-height:${lh};color:${t.muted};">${esc(pDesc)}</p>` : ""}
              </div>`;
            }).join("")}
          </div>
        </div>`;
        break;
      }
      case "ed-hero-bottom-strip": {
        const cols = Math.max(1, Math.min(items.length || 3, 4));
        const shown = items.slice(0, cols);
        html = `<div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:18px;">
          <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:24px;flex-shrink:0;">
            <div style="display:flex;flex-direction:column;gap:6px;min-width:0;">
              ${kickerHtml}
              <h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${Math.min(36, hFs)}px;line-height:1.15;font-weight:900;color:${t.text};">${esc(title)}</h1>
            </div>
            ${sub ? `<p data-tpl-slot="sub" style="margin:0;max-width:44%;font-family:${t.fontBody};font-size:${Math.max(13, bodyFs)}px;line-height:1.45;color:${t.muted};text-align:right;">${esc(sub)}</p>` : ""}
          </div>
          ${imgOrPlaceholder(pickPhoto(0), title, "height:230px;width:100%;flex-shrink:0;")}
          <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:18px;padding-top:4px;border-top:2px solid ${t.primary};">
            ${shown.map((pt, i) => {
              const pTitle = md(pt?.title || "");
              const pDesc = md(pt?.desc || pt?.action || "");
              const pStat = md(pt?.stat || "");
              return `<div style="display:flex;flex-direction:column;gap:6px;min-width:0;padding-top:10px;${i > 0 ? `border-left:1px solid ${t.border};padding-left:18px;` : ""}">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                  <span style="font-family:${t.fontHead};font-size:12px;font-weight:900;color:${t.accent};letter-spacing:0.06em;">${String(i + 1).padStart(2, "0")}</span>
                  ${pStat ? `<span style="font-size:12px;font-weight:800;color:${t.primary};">${esc(pStat)}</span>` : ""}
                </div>
                <h3 data-tpl-slot="pt-title-${i}" style="margin:0;font-family:${t.fontHead};font-size:${headFs}px;line-height:1.25;font-weight:800;color:${t.text};">${esc(pTitle)}</h3>
                ${pDesc ? `<p data-tpl-slot="pt-desc-${i}" style="margin:0;font-family:${t.fontBody};font-size:${bodyFs}px;line-height:${lh};color:${t.muted};">${esc(pDesc)}</p>` : ""}
              </div>`;
            }).join("")}
          </div>
        </div>`;
        break;
      }
      default: { // ed-dark-gold-split
        const covFs = title.length <= 14 ? 48 : title.length <= 24 ? 42 : 34;
        html = `<div style="display:grid;grid-template-columns:1.25fr 0.75fr;gap:0;flex:1;min-height:0;border-radius:${t.radius};overflow:hidden;border:1px solid ${t.border};">
          <div style="background:${t.surface};padding:44px;display:flex;flex-direction:column;justify-content:center;gap:20px;min-width:0;">
            ${kickerHtml}
            <h1 data-tpl-slot="title" style="margin:0;font-family:${t.fontHead};font-size:${covFs}px;line-height:1.14;font-weight:900;color:${t.text};">${esc(title)}</h1>
            <div style="width:76px;height:5px;border-radius:3px;background:${t.accent};"></div>
            ${sub ? `<p data-tpl-slot="sub" style="margin:0;font-family:${t.fontBody};font-size:19px;line-height:1.55;color:${t.muted};">${esc(sub)}</p>` : ""}
          </div>
          <div style="background:${t.accent};padding:36px;display:flex;align-items:center;justify-content:center;min-width:0;min-height:0;">
            ${imgOrPlaceholder(pickPhoto(0), title, `width:100%;height:100%;max-height:420px;box-shadow:0 16px 36px rgba(0,0,0,0.22);border:8px solid ${t.bg};`)}
          </div>
        </div>`;
        break;
      }
    }

    return { isCover: true, html };
  }

  function renderBody(layoutId, t, page, pts, ds, assetBase, opts = {}) {
    const entry = CATALOG.find((c) => c.id === layoutId);
    const cat = entry ? entry.cat : "bento";
    if (cat === "editorial") return renderEditorial(layoutId, t, page, pts, ds, assetBase, opts);
    if (cat === "cover") return { isCover: true, html: renderCoverVariant(layoutId, t, page, assetBase, opts) };
    if (cat === "flow") return { isCover: false, html: renderFlow(layoutId, t, page, pts, ds) };
    if (cat === "media") return { isCover: false, html: renderMedia(layoutId, t, page, pts, ds, assetBase, opts) };
    if (cat === "kpi") return { isCover: false, html: renderKpi(layoutId, t, page, pts, ds) };
    if (cat === "compare") return { isCover: false, html: renderCompare(layoutId, t, page, pts, ds) };
    if (cat === "list") return { isCover: false, html: renderList(layoutId, t, page, pts, ds) };
    if (cat === "table") return { isCover: false, html: renderTableArch(layoutId, t, page, pts, ds) };
    return { isCover: false, html: renderBento(layoutId, t, page, pts, ds) };
  }

  root.UniversalLayouts = {
    CATEGORIES,
    CATALOG,
    renderBody
  };
})(typeof window !== "undefined" ? window : globalThis);
