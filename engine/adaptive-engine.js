/* ==========================================================================
   Slide Atelier — adaptive-engine.js (window.SlideAdaptive)
   Real DOM-based post-render adaptive layout fitter for 1280×720 slides.
   - Detects sparse slides (<62% height) -> gently scales fonts up (max +25%),
     expands gaps/padding, and centers visual body to eliminate dead whitespace.
   - Detects overflowing/clipped slides -> smoothly compacts gaps/padding and
     font sizes (never below 12px) until zero clipping remains.
   - Works safely & idempotently on both built-in renderer.js and layouts-pro.js.
   ========================================================================== */
(function (root) {
  "use strict";

  const STAGE_H = 720;
  const STAGE_W = 1280;
  const MIN_FONT_PX = 12;
  const MAX_BOOST = 1.45;
  const SPARSE_THRESHOLD = 0.68;
  const SAFE_BOTTOM_PX = 708;

  const SKIP_TAGS = { SVG: 1, PATH: 1, CIRCLE: 1, RECT: 1, LINE: 1, POLYGON: 1, POLYLINE: 1, G: 1, TEXT: 1, TSPAN: 1, IMG: 1, BR: 1, HR: 1, STYLE: 1, SCRIPT: 1 };

  const PROP_MAP = {
    fontsize: "fontSize",
    lineheight: "lineHeight",
    gap: "gap",
    rowgap: "rowGap",
    paddingtop: "paddingTop",
    paddingbottom: "paddingBottom",
    justifycontent: "justifyContent",
    gridtemplatecolumns: "gridTemplateColumns"
  };

  function saveOrig(el, key, value) {
    const attr = `data-adapt-orig-${key.toLowerCase()}`;
    if (!el.hasAttribute(attr)) {
      el.setAttribute(attr, value === undefined || value === null ? "" : String(value));
    }
  }

  function restoreElement(el) {
    if (!el || !el.attributes) return;
    const toRemove = [];
    for (let i = 0; i < el.attributes.length; i++) {
      const name = el.attributes[i].name.toLowerCase();
      if (name.startsWith("data-adapt-orig-")) {
        const key = name.slice("data-adapt-orig-".length);
        const prop = PROP_MAP[key] || key;
        const orig = el.attributes[i].value;
        el.style[prop] = orig;
        toRemove.push(el.attributes[i].name);
      }
    }
    for (let i = 0; i < toRemove.length; i++) {
      el.removeAttribute(toRemove[i]);
    }
  }

  function reset(slideRoot) {
    if (!slideRoot || slideRoot.nodeType !== 1) return;
    restoreElement(slideRoot);
    const tagged = slideRoot.querySelectorAll(
      "[data-adapt-orig-fontsize], [data-adapt-orig-lineheight], [data-adapt-orig-gap], [data-adapt-orig-rowgap], [data-adapt-orig-paddingtop], [data-adapt-orig-paddingbottom], [data-adapt-orig-justifycontent], [data-adapt-orig-gridtemplatecolumns]"
    );
    for (let i = 0; i < tagged.length; i++) {
      restoreElement(tagged[i]);
    }
    slideRoot.removeAttribute("data-adaptive-fitted");
  }

  function getSlideRoot(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.getAttribute("data-design-revision") || el.getAttribute("data-pro-layout")) return el;
    const inner = el.querySelector("[data-design-revision], [data-pro-layout]");
    return inner || el;
  }

  function isDecorative(el) {
    if (!el || el.nodeType !== 1) return true;
    if (el.getAttribute("data-pro-theme-deco") !== null) return true;
    if (el.getAttribute("data-el") === "editorial-frame") return true;
    const del = el.getAttribute("data-el") || "";
    if (del.endsWith("-bg")) return true;
    const st = el.style;
    if (st && st.pointerEvents === "none") return true;
    return false;
  }

  function findBodyContainer(slide) {
    const explicit = slide.querySelector("[data-pro-body], [data-el='adaptive-body']");
    if (explicit) return explicit;
    // Heuristic for built-in renderer.js inner pages: flex:1 middle child between header and footer
    const children = slide.children || [];
    let best = null;
    let bestH = 0;
    for (let i = 0; i < children.length; i++) {
      const ch = children[i];
      if (isDecorative(ch)) continue;
      const tag = (ch.tagName || "").toUpperCase();
      if (tag === "SVG" || tag === "ASIDE") continue;
      if (ch.style && ch.style.position === "absolute") continue;
      if (ch.getAttribute("data-pro-header") || ch.getAttribute("data-pro-footer")) continue;
      const rect = ch.getBoundingClientRect ? ch.getBoundingClientRect() : null;
      const h = rect ? rect.height : (ch.clientHeight || 0);
      if (h > bestH) {
        bestH = h;
        best = ch;
      }
    }
    return best;
  }

  function getScaleRatio(slide) {
    if (!slide.getBoundingClientRect) return 1;
    const rect = slide.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return 0; // hidden
    const sx = rect.width / STAGE_W;
    const sy = rect.height / STAGE_H;
    return Math.min(sx, sy) || 1;
  }

  function measure(slide) {
    if (!slide || slide.nodeType !== 1 || !slide.getBoundingClientRect) {
      return { valid: false, fillRatio: 1, overflow: false };
    }
    const slideRect = slide.getBoundingClientRect();
    const scale = getScaleRatio(slide);
    if (scale === 0) return { valid: false, fillRatio: 1, overflow: false };

    const bodyEl = findBodyContainer(slide);
    const bodyRect = bodyEl && bodyEl.getBoundingClientRect ? bodyEl.getBoundingClientRect() : slideRect;

    const toLocalY = (clientY) => (clientY - slideRect.top) / scale;
    const footerEl = slide.querySelector("[data-pro-footer]") ||
      (slide.children.length >= 3 ? slide.children[slide.children.length - 1] : null);
    let safeBottom = SAFE_BOTTOM_PX;
    if (footerEl && footerEl !== bodyEl && !isDecorative(footerEl)) {
      const fRect = footerEl.getBoundingClientRect();
      const fTop = toLocalY(fRect.top);
      if (fRect.height > 20 && fRect.height <= 64 && fTop > 580 && fTop < 710) {
        safeBottom = Math.min(SAFE_BOTTOM_PX, fTop - 4);
      }
    }

    let minY = STAGE_H;
    let maxY = 0;
    let bodyMinY = STAGE_H;
    let bodyMaxY = 0;
    let hasContentOverflow = false;
    let textNodeCount = 0;

    const walkerScope = slide.querySelectorAll("h1, h2, h3, h4, p, li, td, th, span, div");
    for (let i = 0; i < walkerScope.length; i++) {
      const el = walkerScope[i];
      if (el === slide || isDecorative(el)) continue;
      if (footerEl && footerEl !== bodyEl && (el === footerEl || footerEl.contains(el))) continue;
      if (el.closest("[data-pro-theme-deco]") || el.closest("svg")) continue;
      const tag = (el.tagName || "").toUpperCase();
      if (SKIP_TAGS[tag]) continue;

      // Skip absolute overlays/background wrappers
      const cs = root.getComputedStyle ? root.getComputedStyle(el) : null;
      if (cs && (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0)) continue;
      if (cs && cs.position === "absolute" && el.getBoundingClientRect().height / scale > 500) continue;

      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue;
      const top = toLocalY(r.top);
      const bottom = toLocalY(r.bottom);

      const isTextLeaf = (tag === "H1" || tag === "H2" || tag === "H3" || tag === "P" || tag === "LI" || tag === "TD" || tag === "TH") ||
        (el.children.length === 0 && (el.textContent || "").trim().length > 0);
      const isCard = tag === "DIV" && cs && (
        (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopColor !== "rgba(0, 0, 0, 0)") ||
        (cs.backgroundColor && cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent")
      ) && r.height / scale < 680 && r.width / scale < 1260 && el !== bodyEl && !el.getAttribute("data-pro-header") && !el.getAttribute("data-pro-footer");

      if (isTextLeaf || isCard) {
        if (isTextLeaf) textNodeCount++;
        if (top < minY) minY = top;
        if (bottom > maxY) maxY = bottom;
        if (bodyEl && bodyEl.contains(el)) {
          if (top < bodyMinY) bodyMinY = top;
          if (bottom > bodyMaxY) bodyMaxY = bottom;
        }
        if (isTextLeaf && bottom > safeBottom + 4) {
          hasContentOverflow = true;
        }
      }
      if (el.scrollHeight > el.clientHeight + 3 && el.clientHeight > 12 && cs && (cs.overflowY === "hidden" || cs.overflow === "hidden")) {
        hasContentOverflow = true;
      }
    }

    const slideOverflow = (slide.scrollHeight > slide.clientHeight + 3) ||
      (bodyEl ? bodyEl.scrollHeight > bodyEl.clientHeight + 3 : false) ||
      hasContentOverflow ||
      (maxY > SAFE_BOTTOM_PX + 2);

    const occupiedH = maxY > minY ? (maxY - minY) : 0;
    const bodyAvailH = bodyRect.height / scale;
    const bodyOccH = bodyMaxY > bodyMinY ? (bodyMaxY - bodyMinY) : 0;

    return {
      valid: true,
      scale,
      textNodeCount,
      minY,
      maxY,
      occupiedH,
      fillRatio: occupiedH / STAGE_H,
      bodyFillRatio: bodyAvailH > 40 ? (bodyOccH / bodyAvailH) : 1,
      overflow: slideOverflow,
      bodyEl,
      safeBottom
    };
  }

  function collectTextElements(scope) {
    const out = [];
    const nodes = scope.querySelectorAll("h1, h2, h3, h4, p, li, td, th, strong, div, span");
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (isDecorative(el) || el.closest("[data-pro-theme-deco]") || el.closest("svg") || el.closest("[data-pro-footer]")) continue;
      const tag = (el.tagName || "").toUpperCase();
      if (SKIP_TAGS[tag]) continue;
      // Only adjust elements that directly carry text or are semantic typography tags
      const hasDirectText = (() => {
        for (let c = 0; c < el.childNodes.length; c++) {
          if (el.childNodes[c].nodeType === 3 && el.childNodes[c].nodeValue.trim().length > 0) return true;
        }
        return false;
      })();
      if (hasDirectText || tag === "H1" || tag === "H2" || tag === "H3" || tag === "P") {
        const cs = root.getComputedStyle ? root.getComputedStyle(el) : null;
        const px = cs ? parseFloat(cs.fontSize) : parseFloat(el.style.fontSize || "0");
        if (Number.isFinite(px) && px > 0) {
          out.push({ el, tag, origPx: px, origLh: cs ? parseFloat(cs.lineHeight) : NaN });
        }
      }
    }
    return out;
  }

  function collectLayoutBoxes(scope) {
    const out = [];
    const candidates = [scope, ...Array.from(scope.querySelectorAll("div"))];
    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (!el || isDecorative(el) || el.closest("[data-pro-theme-deco]") || el.closest("[data-pro-footer]")) continue;
      const cs = root.getComputedStyle ? root.getComputedStyle(el) : null;
      if (!cs) continue;
      const gap = parseFloat(cs.rowGap || cs.gap || "0");
      const pt = parseFloat(cs.paddingTop || "0");
      const pb = parseFloat(cs.paddingBottom || "0");
      if (gap > 0 || pt > 6 || pb > 6) {
        out.push({ el, gap, pt, pb, display: cs.display });
      }
    }
    return out;
  }

  function applyScaleToSlide(textItems, boxItems, bodyEl, factor, opts = {}) {
    const isExpand = factor > 1;
    const isCompact = factor < 1;

    for (let i = 0; i < textItems.length; i++) {
      const { el, tag, origPx, origLh } = textItems[i];
      // Preserve giant decorative quotes / ultra-large stats from exploding
      if (isExpand && origPx >= 72) continue;
      saveOrig(el, "fontSize", el.style.fontSize || "");
      let nextPx = origPx * factor;
      if (isExpand) {
        const cap = tag === "H1" ? 68 : tag === "H2" ? 44 : tag === "H3" ? 32 : origPx >= 36 ? 64 : 26;
        nextPx = Math.min(nextPx, cap, origPx * MAX_BOOST);
      } else if (isCompact) {
        nextPx = Math.max(MIN_FONT_PX, nextPx);
      }
      el.style.fontSize = `${nextPx.toFixed(1)}px`;

      if (isCompact && Number.isFinite(origLh) && origLh > 0) {
        const ratio = origLh / origPx;
        const nextRatio = Math.max(tag.startsWith("H") ? 1.12 : 1.26, ratio * 0.92);
        saveOrig(el, "lineHeight", el.style.lineHeight || "");
        el.style.lineHeight = nextRatio.toFixed(2);
      }
    }

    const spaceFactor = isExpand ? Math.min(1.42, 1 + (factor - 1) * 1.65) : Math.max(0.42, 1 - (1 - factor) * 2.1);
    for (let i = 0; i < boxItems.length; i++) {
      const { el, gap, pt, pb } = boxItems[i];
      if (gap > 0) {
        saveOrig(el, "rowGap", el.style.rowGap || "");
        const nextGap = isExpand ? Math.min(44, gap * spaceFactor) : Math.max(4, gap * spaceFactor);
        el.style.rowGap = `${nextGap.toFixed(1)}px`;
      }
      if (pt > 6) {
        saveOrig(el, "paddingTop", el.style.paddingTop || "");
        const nextPt = isExpand ? Math.min(44, pt * spaceFactor) : Math.max(6, pt * spaceFactor);
        el.style.paddingTop = `${nextPt.toFixed(1)}px`;
      }
      if (pb > 6) {
        saveOrig(el, "paddingBottom", el.style.paddingBottom || "");
        const nextPb = isExpand ? Math.min(44, pb * spaceFactor) : Math.max(6, pb * spaceFactor);
        el.style.paddingBottom = `${nextPb.toFixed(1)}px`;
      }
    }

    if (opts.centerBody && bodyEl) {
      saveOrig(bodyEl, "justifyContent", bodyEl.style.justifyContent || "");
      bodyEl.style.justifyContent = "center";
    }
  }

  function measureInnerFill(container, scale) {
    if (!container || !container.getBoundingClientRect) return { availH: 0, contentH: 0, fill: 1 };
    const cr = container.getBoundingClientRect();
    const cs = root.getComputedStyle ? root.getComputedStyle(container) : null;
    const pt = cs ? parseFloat(cs.paddingTop || "0") : 0;
    const pb = cs ? parseFloat(cs.paddingBottom || "0") : 0;
    const availH = (cr.height / (scale || 1)) - pt - pb;
    if (availH <= 20) return { availH, contentH: 0, fill: 1 };

    let minT = Infinity;
    let maxB = -Infinity;
    const children = container.children || [];
    for (let i = 0; i < children.length; i++) {
      const ch = children[i];
      if (isDecorative(ch)) continue;
      const chCs = root.getComputedStyle ? root.getComputedStyle(ch) : null;
      if (chCs && (chCs.display === "none" || chCs.visibility === "hidden" || chCs.position === "absolute")) continue;
      const r = ch.getBoundingClientRect();
      if (r.height <= 1 || r.width <= 1) continue;
      const top = r.top / (scale || 1);
      const bot = r.bottom / (scale || 1);
      if (top < minT) minT = top;
      if (bot > maxB) maxB = bot;
    }
    const contentH = maxB > minT ? (maxB - minT) : 0;
    return { availH, contentH, fill: contentH / availH };
  }

  function snapshotInline(items) {
    return items.map((it) => ({
      el: it.el,
      fs: it.el.style.fontSize || "",
      lh: it.el.style.lineHeight || ""
    }));
  }

  function restoreInline(snap) {
    for (let i = 0; i < snap.length; i++) {
      snap[i].el.style.fontSize = snap[i].fs;
      snap[i].el.style.lineHeight = snap[i].lh;
    }
  }

  function getCardFillHeight(card, scale) {
    const cr = card.getBoundingClientRect();
    const cs = root.getComputedStyle ? root.getComputedStyle(card) : null;
    const pt = cs ? parseFloat(cs.paddingTop || "0") : 0;
    const pb = cs ? parseFloat(cs.paddingBottom || "0") : 0;
    const availH = (cr.height / (scale || 1)) - pt - pb;
    if (availH <= 20) return 1;
    // Measure actual visual text/element span ignoring flex spacers
    const nodes = card.querySelectorAll("h1, h2, h3, h4, p, li, strong, span, div");
    let minT = Infinity;
    let maxB = -Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (isDecorative(el)) continue;
      const tag = (el.tagName || "").toUpperCase();
      const hasDirect = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.nodeValue.trim().length > 0);
      if (!(hasDirect || tag === "H1" || tag === "H2" || tag === "H3" || tag === "P" || tag === "LI")) continue;
      const r = el.getBoundingClientRect();
      if (r.height <= 1 || r.width <= 1) continue;
      const t = r.top / (scale || 1);
      const b = r.bottom / (scale || 1);
      if (t < minT) minT = t;
      if (b > maxB) maxB = b;
    }
    const contentH = maxB > minT ? (maxB - minT) : 0;
    return contentH / availH;
  }

  function fitMatrixTables(slide, scale) {
    const handled = new Set();
    const scope = findBodyContainer(slide) || slide;

    const findGridRowsInfo = (box) => {
      const ch = Array.from(box.children || []).filter((c) => !isDecorative(c));
      if (ch.length < 2) return null;
      const headerRow = ch[0];
      const hCs = root.getComputedStyle ? root.getComputedStyle(headerRow) : null;
      if (!hCs || hCs.display !== "grid") return null;
      const hCells = Array.from(headerRow.children || []).filter((c) => !isDecorative(c));
      if (hCells.length < 3) return null;
      const rowsWrap = ch[1];
      const dRows = Array.from(rowsWrap.children || []).filter((c) => {
        if (isDecorative(c)) return false;
        const rCs = root.getComputedStyle ? root.getComputedStyle(c) : null;
        return rCs && rCs.display === "grid" && c.children.length >= 3;
      });
      if (dRows.length < 2) return null;
      const dCells = [];
      for (const row of dRows) {
        for (const cell of row.children) {
          if (!isDecorative(cell)) dCells.push(cell);
        }
      }
      return { tableBox: box, rowsWrap, headerRow, hCells, dRows, dCells };
    };

    const matrixGroups = [];
    // Real <table>
    const tables = scope.querySelectorAll("table");
    for (let i = 0; i < tables.length; i++) {
      const tbl = tables[i];
      if (isDecorative(tbl)) continue;
      const box = tbl.parentElement || tbl;
      const hCells = Array.from(tbl.querySelectorAll("th"));
      const dRows = Array.from(tbl.querySelectorAll("tbody tr"));
      const dCells = Array.from(tbl.querySelectorAll("td"));
      if (dCells.length >= 4) {
        matrixGroups.push({ tableBox: box, rowsWrap: tbl, headerRow: tbl.querySelector("thead tr"), hCells, dRows, dCells });
        handled.add(box);
        handled.add(tbl);
      }
    }
    // CSS-grid matrix cards (e.g. layoutMatrixTableSplit)
    const divs = scope.querySelectorAll("div");
    for (let i = 0; i < divs.length; i++) {
      const d = divs[i];
      if (handled.has(d) || isDecorative(d)) continue;
      const info = findGridRowsInfo(d);
      if (info) {
        matrixGroups.push(info);
        handled.add(d);
        handled.add(info.rowsWrap);
      }
    }

    let adjusted = 0;
    for (const grp of matrixGroups) {
      const { tableBox, rowsWrap, hCells, dRows, dCells } = grp;
      const allCellsSafe = (cells, baseHeights, maxRowH) => {
        if (tableBox.scrollHeight > tableBox.clientHeight + 2) return false;
        if (tableBox.scrollWidth > tableBox.clientWidth + 2) return false;
        if (measure(slide).overflow) return false;
        for (let i = 0; i < dRows.length; i++) {
          const r = dRows[i];
          if (r.scrollHeight > r.clientHeight + 2) return false;
          if (maxRowH && r.getBoundingClientRect().height / (scale || 1) > maxRowH) return false;
        }
        for (let i = 0; i < cells.length; i++) {
          const c = cells[i];
          if (c.scrollWidth > c.clientWidth + 1) return false;
          if (baseHeights && c.getBoundingClientRect().height / (scale || 1) > baseHeights[i] + 4) return false;
        }
        return true;
      };

      // A. Gently lift header cells (cap 17px, no extra wrapping!)
      if (hCells.length) {
        const hItems = hCells.map((el) => {
          const cs = root.getComputedStyle(el);
          return { el, origPx: parseFloat(cs.fontSize) || 13 };
        });
        const hBaseH = hCells.map((c) => c.getBoundingClientRect().height / (scale || 1));
        for (const it of hItems) saveOrig(it.el, "fontSize", it.el.style.fontSize || "");
        let step = 0;
        while (step < 8) {
          const snap = snapshotInline(hItems);
          let moved = false;
          for (const it of hItems) {
            const cur = parseFloat(root.getComputedStyle(it.el).fontSize) || it.origPx;
            if (cur < 17) {
              it.el.style.fontSize = `${Math.min(17, cur + 0.5).toFixed(1)}px`;
              moved = true;
            }
          }
          if (!moved) break;
          if (!allCellsSafe(hCells, hBaseH, null)) {
            restoreInline(snap);
            break;
          }
          adjusted++;
          step++;
        }
      }

      // B. Lift undersized data cells (e.g. cols 2 & 3 at 13px) harmoniously up toward primary column size
      const dItems = dCells.map((el) => {
        const cs = root.getComputedStyle(el);
        return { el, origPx: parseFloat(cs.fontSize) || 13 };
      });
      if (!dItems.length) continue;
      const primaryMax = Math.max(...dItems.map((it) => it.origPx));
      const equalizeCap = Math.min(18, Math.max(17, primaryMax));
      const smallItems = dItems.filter((it) => it.origPx < equalizeCap - 0.5);
      const avgRowSlotH = dRows.length ? ((rowsWrap.getBoundingClientRect().height / (scale || 1)) / dRows.length) : 80;
      const maxRowH = Math.max(48, avgRowSlotH - 2);

      if (smallItems.length) {
        for (const it of smallItems) {
          saveOrig(it.el, "fontSize", it.el.style.fontSize || "");
          saveOrig(it.el, "lineHeight", it.el.style.lineHeight || "");
        }
        let step = 0;
        while (step < 12) {
          const snap = snapshotInline(smallItems);
          let moved = false;
          for (const it of smallItems) {
            const cur = parseFloat(root.getComputedStyle(it.el).fontSize) || it.origPx;
            if (cur < equalizeCap) {
              it.el.style.fontSize = `${Math.min(equalizeCap, cur + 0.5).toFixed(1)}px`;
              it.el.style.lineHeight = "1.36";
              moved = true;
            }
          }
          if (!moved) break;
          if (!allCellsSafe(dCells, null, maxRowH)) {
            restoreInline(snap);
            break;
          }
          adjusted++;
          step++;
        }
      }

      // C. If table rows still have generous vertical slack, boost all data cells slightly (cap 19px)
      const dataTextH = dRows.reduce((acc, r) => {
        let m = 0;
        for (const c of r.children) {
          if (isDecorative(c)) continue;
          const h = c.getBoundingClientRect().height / (scale || 1);
          if (h > m) m = h;
        }
        return acc + m;
      }, 0);
      const wrapAvailH = rowsWrap.getBoundingClientRect().height / (scale || 1);
      if (wrapAvailH > 40 && dataTextH / wrapAvailH < 0.72) {
        for (const it of dItems) {
          saveOrig(it.el, "fontSize", it.el.style.fontSize || "");
          saveOrig(it.el, "lineHeight", it.el.style.lineHeight || "");
        }
        let step = 0;
        while (step < 4) {
          const snap = snapshotInline(dItems);
          let moved = false;
          for (const it of dItems) {
            const cur = parseFloat(root.getComputedStyle(it.el).fontSize) || it.origPx;
            if (cur < 17.5) {
              it.el.style.fontSize = `${Math.min(17.5, cur + 0.5).toFixed(1)}px`;
              it.el.style.lineHeight = "1.34";
              moved = true;
            }
          }
          if (!moved) break;
          if (!allCellsSafe(dCells, null, maxRowH)) {
            restoreInline(snap);
            break;
          }
          adjusted++;
          step++;
        }
      }
    }
    return { handled, adjusted };
  }

  function fitIndividualCards(slide, scale, handledContainers) {
    const scope = findBodyContainer(slide) || slide;
    const isTimelineAbsCard = (el, cs) => {
      if (!cs || cs.position !== "absolute") return false;
      const bStr = String(el.style.bottom || "");
      const tStr = String(el.style.top || "");
      if (!(bStr.includes("50%") || tStr.includes("50%"))) return false;
      const parent = el.parentElement;
      if (!parent) return false;
      const pH = parent.getBoundingClientRect().height / (scale || 1);
      const cH = el.getBoundingClientRect().height / (scale || 1);
      return pH > cH * 1.45 && pH > 220;
    };

    const isVisualCard = (el) => {
      if (!el || el.tagName !== "DIV" || el === scope || isDecorative(el)) return false;
      if (handledContainers.has(el)) return false;
      const cs = root.getComputedStyle ? root.getComputedStyle(el) : null;
      if (!cs || cs.display === "none" || cs.visibility === "hidden") return false;
      const r = el.getBoundingClientRect();
      const h = r.height / (scale || 1);
      const w = r.width / (scale || 1);
      if (h < 80 || h > 620 || w < 120 || w > 1220) return false;
      const hasBg = cs.backgroundColor && cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent";
      const hasBorder = parseFloat(cs.borderTopWidth) > 0 && cs.borderTopColor !== "rgba(0, 0, 0, 0)" && cs.borderTopColor !== "transparent";
      if (!hasBg && !hasBorder) return false;
      return (el.textContent || "").trim().length > 0;
    };

    const allDivs = Array.from(scope.querySelectorAll("div"));
    const rawCards = allDivs.filter(isVisualCard);
    // Keep only leaf visual cards (exclude containers that wrap other visual cards or handled matrices)
    const leafCards = rawCards.filter((card) => {
      for (const other of rawCards) {
        if (other !== card && card.contains(other)) return false;
      }
      for (const h of handledContainers) {
        if (h !== card && card.contains(h)) return false;
      }
      return true;
    });

    // Separate timeline absolute cards anchored at calc(50% + ...) inside the same grid row
    const timelineCards = [];
    const regularCards = [];
    for (const card of leafCards) {
      const cs = root.getComputedStyle ? root.getComputedStyle(card) : null;
      if (isTimelineAbsCard(card, cs)) timelineCards.push(card);
      else regularCards.push(card);
    }

    const groups = [];
    const visited = new Set();

    // Group timeline cards sharing the same grandparent grid
    for (const card of timelineCards) {
      if (visited.has(card)) continue;
      const gridParent = card.parentElement && card.parentElement.parentElement;
      const sibs = timelineCards.filter((o) => !visited.has(o) && o.parentElement && o.parentElement.parentElement === gridParent);
      sibs.forEach((s) => visited.add(s));
      groups.push({ cards: sibs, isTimeline: true });
    }

    // Group regular sibling cards sitting side-by-side in the same horizontal row
    for (const card of regularCards) {
      if (visited.has(card)) continue;
      const parent = card.parentElement;
      const pCs = parent && root.getComputedStyle ? root.getComputedStyle(parent) : null;
      const isHorizRow = pCs && (
        (pCs.display === "flex" && pCs.flexDirection !== "column" && pCs.flexDirection !== "column-reverse") ||
        (pCs.display === "grid" && (pCs.gridTemplateColumns || "").trim().split(/\s+/).length >= 2)
      );
      if (isHorizRow) {
        const cMid = (() => { const r = card.getBoundingClientRect(); return (r.top + r.bottom) / 2; })();
        const sibs = regularCards.filter((o) => {
          if (visited.has(o) || o.parentElement !== parent) return false;
          const r = o.getBoundingClientRect();
          return Math.abs(((r.top + r.bottom) / 2) - cMid) < 28 * (scale || 1);
        });
        sibs.forEach((s) => visited.add(s));
        groups.push({ cards: sibs, isTimeline: false });
      } else {
        visited.add(card);
        groups.push({ cards: [card], isTimeline: false });
      }
    }

    const computeCap = (it, isTimeline) => {
      if (it.tag === "H1") return 68;
      if (it.tag === "H2") return 44;
      if (isTimeline) {
        if (it.tag === "STRONG" || it.tag === "H3" || (it.fw >= 700 && it.origPx >= 16)) return 26;
        if (it.tag === "P") return 20;
        return 17.5;
      }
      if (it.tag === "H3" || (it.fw >= 700 && it.origPx >= 18 && it.origPx < 30)) return 30;
      if (it.origPx >= 30) return 56;
      if (it.origPx < 14) return 16.5;
      return 24;
    };

    const getEffFill = (card, isTimeline) => {
      if (isTimeline && card.parentElement) {
        const pH = card.parentElement.getBoundingClientRect().height / (scale || 1);
        const effAvailH = Math.max(80, (pH / 2) - 34);
        const cH = card.getBoundingClientRect().height / (scale || 1);
        return cH / effAvailH;
      }
      return getCardFillHeight(card, scale);
    };

    let adjusted = 0;

    for (const grpObj of groups) {
      const group = grpObj.cards;
      const isTimeline = grpObj.isTimeline;
      const fills = group.map((c) => getEffFill(c, isTimeline));
      const minFill = Math.min(...fills);
      if (minFill >= (isTimeline ? 0.78 : 0.76)) continue;

      const factors = isTimeline ? [1.08, 1.15, 1.22, 1.30, 1.38] : [1.06, 1.12, 1.18, 1.25, 1.32, 1.40];
      const groupEntries = group.map((card) => {
        const items = collectTextElements(card).map((it) => {
          const cs = root.getComputedStyle(it.el);
          return {
            ...it,
            fw: parseInt(cs.fontWeight, 10) || 400
          };
        });
        items.forEach((it) => {
          saveOrig(it.el, "fontSize", it.el.style.fontSize || "");
          saveOrig(it.el, "lineHeight", it.el.style.lineHeight || "");
        });
        return { card, items };
      });
      const baseSnaps = groupEntries.map((ge) => snapshotInline(ge.items));

      let bestFactor = 1;
      for (let fi = 0; fi < factors.length; fi++) {
        const f = factors[fi];
        for (const ge of groupEntries) {
          for (const it of ge.items) {
            const cap = computeCap(it, isTimeline);
            const nextPx = Math.min(cap, Math.max(it.origPx, it.origPx * f));
            it.el.style.fontSize = `${nextPx.toFixed(1)}px`;
          }
        }
        const safe = !measure(slide).overflow && groupEntries.every((ge) => {
          if (ge.card.scrollWidth > ge.card.clientWidth + 2) return false;
          if (isTimeline && ge.card.parentElement) {
            const pr = ge.card.parentElement.getBoundingClientRect();
            const cr = ge.card.getBoundingClientRect();
            const centerY = (pr.top + pr.bottom) / 2;
            const s = scale || 1;
            if (cr.top < pr.top + 2 * s || cr.bottom > pr.bottom - 2 * s) return false;
            const isTop = String(ge.card.style.bottom || "").includes("50%");
            if (isTop && cr.bottom > centerY - 22 * s) return false;
            if (!isTop && cr.top < centerY + 22 * s) return false;
            return true;
          }
          if (ge.card.scrollHeight > ge.card.clientHeight + 2) return false;
          if (getCardFillHeight(ge.card, scale) > 0.90) return false;
          return true;
        });
        if (safe) {
          bestFactor = f;
        } else {
          // Restore previous safe step
          groupEntries.forEach((ge, idx) => restoreInline(baseSnaps[idx]));
          if (bestFactor > 1) {
            for (const ge of groupEntries) {
              for (const it of ge.items) {
                const cap = computeCap(it, isTimeline);
                const nextPx = Math.min(cap, Math.max(it.origPx, it.origPx * bestFactor));
                it.el.style.fontSize = `${nextPx.toFixed(1)}px`;
              }
            }
          }
          break;
        }
      }
      if (bestFactor > 1) adjusted++;
    }
    return { adjusted };
  }

  function runFineGrainedPass(slide) {
    const m = measure(slide);
    if (!m.valid || m.overflow) return { tables: 0, cards: 0 };
    const tRes = fitMatrixTables(slide, m.scale);
    const cRes = fitIndividualCards(slide, m.scale, tRes.handled);
    return { tables: tRes.adjusted, cards: cRes.adjusted };
  }

  function fitSingleSlide(el) {
    const slide = getSlideRoot(el);
    if (!slide) return { status: "skipped" };

    reset(slide);

    // Step 0: Auto-collapse empty trailing CSS Grid columns (e.g. 4 items in a hardcoded 5-col grid)
    const grids = slide.querySelectorAll("div");
    for (let i = 0; i < grids.length; i++) {
      const g = grids[i];
      if (isDecorative(g)) continue;
      const gtc = (g.style && g.style.gridTemplateColumns) || "";
      const repMatch = gtc.match(/repeat\(\s*(\d+)\s*,/i);
      if (repMatch) {
        const declaredCols = parseInt(repMatch[1], 10);
        const visibleChildren = Array.from(g.children).filter((ch) => {
          if (isDecorative(ch)) return false;
          const txt = (ch.textContent || "").trim();
          return txt.length > 0 || ch.querySelector("img, svg");
        });
        if (declaredCols >= 3 && visibleChildren.length >= 1 && visibleChildren.length < declaredCols) {
          saveOrig(g, "gridTemplateColumns", gtc);
          g.style.gridTemplateColumns = `repeat(${visibleChildren.length}, minmax(0, 1fr))`;
        }
      }
    }

    const before = measure(slide);
    if (!before.valid) return { status: "hidden" };

    const scope = before.bodyEl || slide;
    const textItems = collectTextElements(scope);
    const boxItems = collectLayoutBoxes(scope);

    // Case 1: Overflow / clipping — smoothly compact spacing and font sizes (floor 12px)
    if (before.overflow) {
      let current = before;
      let appliedFactor = 1;
      for (let pass = 1; pass <= 10; pass++) {
        appliedFactor = Math.max(0.55, 1 - pass * 0.045);
        applyScaleToSlide(textItems, boxItems, before.bodyEl, appliedFactor, { centerBody: false });
        current = measure(slide);
        if (!current.overflow) break;
      }
      const fine = !current.overflow ? runFineGrainedPass(slide) : { tables: 0, cards: 0 };
      slide.setAttribute("data-adaptive-fitted", "compacted");
      return {
        status: "compacted",
        beforeFill: Number(before.fillRatio.toFixed(3)),
        afterFill: Number(current.fillRatio.toFixed(3)),
        beforeOverflow: true,
        afterOverflow: current.overflow,
        scaleApplied: Number(appliedFactor.toFixed(3)),
        fine
      };
    }

    // Case 2: Sparse slide (<68% canvas height or <60% body height) — expand proportionally
    if (before.fillRatio < SPARSE_THRESHOLD || (before.bodyEl && before.bodyFillRatio < 0.60)) {
      const deficit = Math.max(SPARSE_THRESHOLD - before.fillRatio, 0.62 - (before.bodyFillRatio || 0.62));
      const targetBoost = Math.min(MAX_BOOST, Math.max(1.06, 1 + deficit * 1.1));
      const candidates = [targetBoost, Math.min(targetBoost, 1.28), Math.min(targetBoost, 1.18), Math.min(targetBoost, 1.10), 1.05];
      let chosen = 1;
      let after = before;

      for (let i = 0; i < candidates.length; i++) {
        const f = candidates[i];
        reset(slide);
        applyScaleToSlide(textItems, boxItems, before.bodyEl, f, { centerBody: true });
        after = measure(slide);
        if (!after.overflow) {
          chosen = f;
          break;
        }
      }
      if (chosen === 1) {
        reset(slide);
        if (before.bodyEl) {
          saveOrig(before.bodyEl, "justifyContent", before.bodyEl.style.justifyContent || "");
          before.bodyEl.style.justifyContent = "center";
        }
        after = measure(slide);
      }
      const fine = !after.overflow ? runFineGrainedPass(slide) : { tables: 0, cards: 0 };
      slide.setAttribute("data-adaptive-fitted", "expanded");
      return {
        status: "expanded",
        beforeFill: Number(before.fillRatio.toFixed(3)),
        afterFill: Number(after.fillRatio.toFixed(3)),
        beforeOverflow: false,
        afterOverflow: after.overflow,
        scaleApplied: Number(chosen.toFixed(3)),
        fine
      };
    }

    // Case 3: Balanced overall slide — still run fine-grained per-region / per-table-cell pass!
    const fine = runFineGrainedPass(slide);
    slide.setAttribute("data-adaptive-fitted", (fine.tables || fine.cards) ? "fine-tuned" : "balanced");
    return {
      status: (fine.tables || fine.cards) ? "fine-tuned" : "balanced",
      beforeFill: Number(before.fillRatio.toFixed(3)),
      afterFill: Number(before.fillRatio.toFixed(3)),
      beforeOverflow: false,
      afterOverflow: false,
      scaleApplied: 1,
      fine
    };
  }

  function fit(stageRoot) {
    if (!stageRoot || stageRoot.nodeType !== 1) return { count: 0, results: [] };
    // Direct single slide?
    if (stageRoot.getAttribute("data-design-revision") || stageRoot.getAttribute("data-pro-layout") || (stageRoot.classList && stageRoot.classList.contains("slide"))) {
      const r = fitSingleSlide(stageRoot);
      return { count: 1, results: [r] };
    }
    const slides = stageRoot.querySelectorAll(".slide, [data-design-revision], [data-pro-layout]");
    const seen = [];
    const results = [];
    for (let i = 0; i < slides.length; i++) {
      const s = getSlideRoot(slides[i]);
      if (!s || seen.indexOf(s) >= 0) continue;
      seen.push(s);
      results.push(fitSingleSlide(s));
    }
    if (!seen.length) {
      results.push(fitSingleSlide(stageRoot));
    }
    return { count: results.length, results };
  }

  const api = {
    fit,
    measure,
    reset
  };

  root.SlideAdaptive = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
