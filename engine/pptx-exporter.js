/* ==========================================================================
   Slide Atelier V5 — True Element-By-Element PowerPoint (.pptx) Exporter
   - Fixes the black background bug (`rgba(0,0,0,0)` -> null instead of `#000000`)
   - Walks live unscaled 1280x720 DOM nodes to emit separate, independently
     movable & editable PowerPoint shapes, rich text boxes, images & SVG art
   ========================================================================== */
window.SlidePptxExporter = (() => {
  const SLIDE_W_PX = 1280;
  const SLIDE_H_PX = 720;
  const PPT_W_IN = 10.0;
  const PPT_H_IN = 5.625;

  function toInX(px) { return (px / SLIDE_W_PX) * PPT_W_IN; }
  function toInY(px) { return (px / SLIDE_H_PX) * PPT_H_IN; }

  function parseColorToHex(cssColor) {
    if (!cssColor || typeof cssColor !== "string") return null;
    const raw = cssColor.trim().toLowerCase();
    if (!raw || raw === "transparent" || raw === "none" || raw === "inherit") return null;

    if (raw.startsWith("#")) {
      let h = raw.slice(1);
      if (h.length === 3) h = h.split("").map((c) => c + c).join("");
      if (h.length === 8) {
        const alpha = parseInt(h.slice(6, 8), 16) / 255;
        if (alpha <= 0.02) return null;
        h = h.slice(0, 6);
      }
      if (/^[0-9a-f]{6}$/i.test(h)) return h.toUpperCase();
      return null;
    }

    const m = raw.match(/rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/);
    if (!m) return null;
    if (m[4] !== undefined && parseFloat(m[4]) <= 0.02) return null;
    const hex = [m[1], m[2], m[3]]
      .map((n) => Math.max(0, Math.min(255, Math.round(parseFloat(n)))).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
    return hex;
  }

  function parseAlpha(cssColor) {
    if (!cssColor || typeof cssColor !== "string") return 1;
    const m = cssColor.trim().match(/rgba?\([^)]*[,/]\s*([\d.]+)\s*\)/i);
    return m && m[1] !== undefined ? parseFloat(m[1]) : 1;
  }

  function extractFirstGradientColorHex(bgImage) {
    if (!bgImage || typeof bgImage !== "string" || !bgImage.includes("linear-gradient(")) return null;
    const matches = bgImage.match(/rgba?\([^)]+\)|#[0-9a-f]{3,8}\b/gi);
    if (!matches) return null;
    for (const token of matches) {
      const hex = parseColorToHex(token);
      if (hex && parseAlpha(token) >= 0.15) return hex;
    }
    return null;
  }

  async function ensurePptxGen() {
    if (window.PptxGenJS) return window.PptxGenJS;
    const sources = [
      "engine/vendor/pptxgen.bundle.js",
      "https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js"
    ];
    for (const src of sources) {
      try {
        await new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = src;
          s.onload = resolve;
          s.onerror = reject;
          document.head.appendChild(s);
        });
        if (window.PptxGenJS) return window.PptxGenJS;
      } catch {}
    }
    throw new Error("無法載入 PptxGenJS（請確認本地套件或網路連線）");
  }

  async function svgElementToPngData(svgEl, targetW, targetH, opacityOverride = null) {
    try {
      const clone = svgEl.cloneNode(true);
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", String(Math.max(10, Math.round(targetW))));
      clone.setAttribute("height", String(Math.max(10, Math.round(targetH))));
      if (!clone.getAttribute("viewBox")) {
        clone.setAttribute("viewBox", `0 0 ${Math.max(10, Math.round(targetW))} ${Math.max(10, Math.round(targetH))}`);
      }
      const xml = new XMLSerializer().serializeToString(clone);
      const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
      const img = await new Promise((res, rej) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = rej;
        im.src = url;
      });
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(20, Math.round(targetW * scale));
      canvas.height = Math.max(20, Math.round(targetH * scale));
      const ctx = canvas.getContext("2d");
      const opacity = opacityOverride !== null && !Number.isNaN(opacityOverride)
        ? opacityOverride
        : parseFloat(getComputedStyle(svgEl).opacity || "1");
      ctx.globalAlpha = Number.isNaN(opacity) ? 1 : opacity;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png");
    } catch {
      return null;
    }
  }

  async function waitForImages(rootEl) {
    const imgs = Array.from(rootEl.querySelectorAll("img"));
    await Promise.all(imgs.map((im) => {
      if (im.complete && im.naturalWidth > 0) return Promise.resolve();
      return new Promise((res) => {
        const done = () => {
          im.removeEventListener("load", done);
          im.removeEventListener("error", done);
          res();
        };
        im.addEventListener("load", done);
        im.addEventListener("error", done);
        setTimeout(done, 4000);
      });
    }));
  }

  function imgElementToPngData(imgEl, targetW, targetH, objectFit = "cover", useJpeg = false) {
    try {
      if (!imgEl.complete || !imgEl.naturalWidth || !imgEl.naturalHeight) return null;
      const scale = useJpeg ? 1.25 : 1.5;
      const cw = Math.max(20, Math.round(targetW * scale));
      const ch = Math.max(20, Math.round(targetH * scale));
      const canvas = document.createElement("canvas");
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext("2d");

      const iw = imgEl.naturalWidth;
      const ih = imgEl.naturalHeight;
      const ir = iw / ih;
      const cr = cw / ch;

      if (objectFit === "contain") {
        let dw = cw, dh = ch, dx = 0, dy = 0;
        if (ir > cr) {
          dh = cw / ir;
          dy = (ch - dh) / 2;
        } else {
          dw = ch * ir;
          dx = (cw - dw) / 2;
        }
        ctx.drawImage(imgEl, 0, 0, iw, ih, dx, dy, dw, dh);
      } else {
        // Simulate object-fit: cover
        let sx = 0, sy = 0, sw = iw, sh = ih;
        if (ir > cr) {
          sw = ih * cr;
          sx = (iw - sw) / 2;
        } else {
          sh = iw / cr;
          sy = (ih - sh) / 2;
        }
        ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, cw, ch);
      }
      return useJpeg ? canvas.toDataURL("image/jpeg", 0.88) : canvas.toDataURL("image/png");
    } catch {
      return null;
    }
  }

  // Exact rotated bounding box in stage px (1280x720)
  function rotatedBounds(x, y, w, h, rotDeg = 0) {
    if (!rotDeg || Math.abs(rotDeg) < 0.01) {
      return { minX: x, minY: y, maxX: x + w, maxY: y + h };
    }
    const rad = rotDeg * Math.PI / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const cx = x + w / 2, cy = y + h / 2;
    const hw = w / 2, hh = h / 2;
    const xs = [], ys = [];
    for (const [dx, dy] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
      xs.push(cx + dx * cos - dy * sin);
      ys.push(cy + dx * sin + dy * cos);
    }
    return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
  }

  // Crop any overflowing / rotated image or SVG cleanly to the 1280x720 slide frame (matches browser overflow:hidden!)
  function renderClippedMediaToDataUrl(drawable, x, y, w, h, rotDeg, objectFit = "contain", opacity = 1, srcW = 0, srcH = 0) {
    try {
      const b = rotatedBounds(x, y, w, h, rotDeg);
      const cx0 = Math.max(0, Math.floor(b.minX));
      const cy0 = Math.max(0, Math.floor(b.minY));
      const cx1 = Math.min(SLIDE_W_PX, Math.ceil(b.maxX));
      const cy1 = Math.min(SLIDE_H_PX, Math.ceil(b.maxY));
      const cwPx = cx1 - cx0;
      const chPx = cy1 - cy0;
      if (cwPx < 2 || chPx < 2) return null;

      const scale = 1.5;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(2, Math.round(cwPx * scale));
      canvas.height = Math.max(2, Math.round(chPx * scale));
      const ctx = canvas.getContext("2d");
      ctx.scale(scale, scale);
      ctx.translate(-cx0, -cy0);
      ctx.globalAlpha = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;

      const centerX = x + w / 2, centerY = y + h / 2;
      ctx.translate(centerX, centerY);
      if (rotDeg && Math.abs(rotDeg) >= 0.01) ctx.rotate(rotDeg * Math.PI / 180);

      const iw = srcW || drawable.naturalWidth || w;
      const ih = srcH || drawable.naturalHeight || h;
      const ir = iw / Math.max(1, ih);
      const br = w / Math.max(1, h);

      if (objectFit === "contain") {
        let dw = w, dh = h, dx = -w / 2, dy = -h / 2;
        if (ir > br) {
          dh = w / ir;
          dy = -dh / 2;
        } else {
          dw = h * ir;
          dx = -dw / 2;
        }
        ctx.drawImage(drawable, 0, 0, iw, ih, dx, dy, dw, dh);
      } else if (objectFit === "fill") {
        ctx.drawImage(drawable, 0, 0, iw, ih, -w / 2, -h / 2, w, h);
      } else {
        let sx = 0, sy = 0, sw = iw, sh = ih;
        if (ir > br) {
          sw = ih * br;
          sx = (iw - sw) / 2;
        } else {
          sh = iw / br;
          sy = (ih - sh) / 2;
        }
        ctx.drawImage(drawable, sx, sy, sw, sh, -w / 2, -h / 2, w, h);
      }
      return { data: canvas.toDataURL("image/png"), xPx: cx0, yPx: cy0, wPx: cwPx, hPx: chPx };
    } catch {
      return null;
    }
  }

  function addClippedImage(s, imgEl, xPx, yPx, wPx, hPx, rot, objectFit = "contain") {
    const b = rotatedBounds(xPx, yPx, wPx, hPx, rot);
    const bleeds = b.minX < -0.5 || b.minY < -0.5 || b.maxX > SLIDE_W_PX + 0.5 || b.maxY > SLIDE_H_PX + 0.5;
    if (bleeds) {
      const clipped = renderClippedMediaToDataUrl(imgEl, xPx, yPx, wPx, hPx, rot, objectFit, 1);
      if (clipped) {
        s.addImage({
          data: clipped.data,
          x: toInX(clipped.xPx),
          y: toInY(clipped.yPx),
          w: toInX(clipped.wPx),
          h: toInY(clipped.hPx)
        });
      }
      return;
    }
    const png = imgElementToPngData(imgEl, wPx, hPx, objectFit);
    if (png) {
      const imgOpts = { data: png, x: toInX(xPx), y: toInY(yPx), w: toInX(wPx), h: toInY(hPx) };
      if (rot) imgOpts.rotate = rot;
      s.addImage(imgOpts);
    }
  }

  function clampRectToSlide(xPx, yPx, wPx, hPx) {
    const x0 = Math.max(0, xPx);
    const y0 = Math.max(0, yPx);
    const x1 = Math.min(SLIDE_W_PX, xPx + wPx);
    const y1 = Math.min(SLIDE_H_PX, yPx + hPx);
    return { xPx: x0, yPx: y0, wPx: Math.max(0, x1 - x0), hPx: Math.max(0, y1 - y0) };
  }

  function parseRotateDeg(el) {
    if (!el || !el.style || !el.style.transform) return 0;
    const m = el.style.transform.match(/rotate\(\s*(-?[\d.]+)deg\s*\)/i);
    if (!m) return 0;
    const deg = parseFloat(m[1]);
    return Number.isFinite(deg) ? deg : 0;
  }

  function isBlockLike(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName.toLowerCase();
    if (["div", "p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "section", "header", "footer", "svg"].includes(tag)) {
      return true;
    }
    const disp = getComputedStyle(el).display;
    return disp === "block" || disp === "flex" || disp === "grid";
  }

  function hasBlockChild(el) {
    return Array.from(el.children).some((ch) => isBlockLike(ch));
  }

  // Preserve the browser's measured line breaks. Desktop font substitution must
  // not wrap a four-character heading or split "50%" into separate lines.
  function buildRenderedRuns(el, baseColorHex, baseBold) {
    const lines=[];
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    let node;
    while((node=walker.nextNode())){
      const parent=node.parentElement,style=getComputedStyle(parent);
      if(style.display==="none" || style.visibility==="hidden")continue;
      const weight=parseInt(style.fontWeight,10);
      const options={color:parseColorToHex(style.color)||baseColorHex,bold:Number.isNaN(weight)?baseBold:weight>=600};
      for(let i=0;i<node.nodeValue.length;i++){
        const range=document.createRange();range.setStart(node,i);range.setEnd(node,i+1);
        const rect=range.getBoundingClientRect();
        if(rect.width<0.1 || rect.height<0.1)continue;
        let line=lines.find(line=>Math.abs(line.y-rect.top)<3);
        if(!line){line={y:rect.top,runs:[]};lines.push(line);}
        let run=line.runs.at(-1);
        if(!run || run.options.color!==options.color || run.options.bold!==options.bold){run={text:"",options:{...options}};line.runs.push(run);}
        run.text+=node.nodeValue[i];
      }
    }
    lines.sort((a,b)=>a.y-b.y);
    const runs=[];
    lines.forEach((line,i)=>{
      if(i>0 && runs.length)runs.at(-1).options.breakLine=true;
      runs.push(...line.runs);
    });
    return runs;
  }

  async function renderRealPptxSlideToPptx(pptx, slideRoot, fallbackBgHex = "FFFFFF") {
    const s = pptx.addSlide();
    const rootRect = slideRoot.getBoundingClientRect();
    const rootCs = getComputedStyle(slideRoot);
    const bgHex = parseColorToHex(rootCs.backgroundColor)
      || extractFirstGradientColorHex(rootCs.backgroundImage)
      || fallbackBgHex.replace("#", "").toUpperCase();
    s.background = { color: bgHex };

    const relRect = (el) => {
      const r = el.getBoundingClientRect();
      return {
        xPx: r.left - rootRect.left,
        yPx: r.top - rootRect.top,
        wPx: r.width,
        hPx: r.height
      };
    };

    // Background image layer (full-bleed, JPEG for crisp compact size)
    const bgImg = slideRoot.querySelector('img[data-real-bg="true"]');
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      const jpg = imgElementToPngData(bgImg, SLIDE_W_PX, SLIDE_H_PX, "cover", true);
      if (jpg) {
        s.addImage({ data: jpg, x: 0, y: 0, w: PPT_W_IN, h: PPT_H_IN });
      }
    }

    // Collect direct children excluding background layer, sorted strictly by z-index then DOM order
    const items = Array.from(slideRoot.children)
      .filter((el) => el.getAttribute("data-real-bg") !== "true")
      .map((el, idx) => ({
        el,
        idx,
        z: parseInt(getComputedStyle(el).zIndex, 10) || 0
      }))
      .sort((a, b) => (a.z - b.z) || (a.idx - b.idx));

    for (const { el } of items) {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;

      const rr = relRect(el);
      const sx = parseFloat(el.style.left);
      const sy = parseFloat(el.style.top);
      const sw = parseFloat(el.style.width);
      const sh = parseFloat(el.style.height);
      const xPx = Number.isFinite(sx) ? sx : rr.xPx;
      const yPx = Number.isFinite(sy) ? sy : rr.yPx;
      const wPx = Number.isFinite(sw) ? sw : rr.wPx;
      const hPx = Number.isFinite(sh) ? sh : rr.hPx;
      const rot = parseRotateDeg(el);

      if (el.hasAttribute("data-real-shape")) {
        if (wPx < 0.5 || hPx < 0.5) continue;
        const opacityRaw = parseFloat(cs.opacity);
        const opacity = Number.isNaN(opacityRaw) ? 1 : Math.max(0, Math.min(1, opacityRaw));
        if (opacity <= 0.001) continue;

        const svg = el.querySelector("svg");
        if (svg) {
          const b = rotatedBounds(xPx, yPx, wPx, hPx, rot);
          const bleeds = b.minX < -0.5 || b.minY < -0.5 || b.maxX > SLIDE_W_PX + 0.5 || b.maxY > SLIDE_H_PX + 0.5;
          const png = await svgElementToPngData(svg, wPx, hPx, bleeds ? 1 : opacity);
          if (png) {
            if (bleeds) {
              const svgImg = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = png; }).catch(() => null);
              const clipped = svgImg ? renderClippedMediaToDataUrl(svgImg, xPx, yPx, wPx, hPx, rot, "fill", opacity) : null;
              if (clipped) {
                s.addImage({ data: clipped.data, x: toInX(clipped.xPx), y: toInY(clipped.yPx), w: toInX(clipped.wPx), h: toInY(clipped.hPx) });
              }
            } else {
              const imgOpts = {
                data: png,
                x: toInX(xPx),
                y: toInY(yPx),
                w: toInX(wPx),
                h: toInY(hPx)
              };
              if (rot) imgOpts.rotate = rot;
              s.addImage(imgOpts);
            }
          }
          continue;
        }

        const geom = el.getAttribute("data-real-shape") || "rect";
        const solidFillHex = parseColorToHex(cs.backgroundColor);
        const fillHex = solidFillHex || extractFirstGradientColorHex(cs.backgroundImage);
        const fillAlpha = (solidFillHex ? parseAlpha(cs.backgroundColor) : 1) * opacity;

        const borders = ["Top", "Right", "Bottom", "Left"].map((side) => ({
          side,
          width: parseFloat(cs[`border${side}Width`]) || 0,
          color: parseColorToHex(cs[`border${side}Color`]),
          style: cs[`border${side}Style`]
        })).filter((b) => b.width > 0 && b.color && b.style !== "none" && b.style !== "hidden");
        const uniformBorder = borders.length === 4 && borders.every((b) => b.width === borders[0].width && b.color === borders[0].color);
        const borderHex = uniformBorder ? borders[0].color : null;
        const bwTop = uniformBorder ? borders[0].width : 0;
        const radiusPx = parseFloat(cs.borderRadius) || 0;

        if (geom === "line" && (fillHex || borderHex)) {
          const shapeOpts = {
            x: toInX(xPx),
            y: toInY(yPx),
            w: Math.max(0.014, toInX(wPx)),
            h: Math.max(0.014, toInY(hPx)),
            fill: { color: fillHex || borderHex, transparency: fillAlpha < 0.98 ? Math.round((1 - fillAlpha) * 100) : 0 },
            line: { type: "none" }
          };
          if (rot) shapeOpts.rotate = rot;
          s.addShape(pptx.ShapeType.rect, shapeOpts);
          continue;
        }

        if (fillHex || borderHex) {
          const cr = rot ? { xPx, yPx, wPx, hPx } : clampRectToSlide(xPx, yPx, wPx, hPx);
          if (cr.wPx < 0.5 || cr.hPx < 0.5) continue;
          const shapeOpts = {
            x: toInX(cr.xPx),
            y: toInY(cr.yPx),
            w: toInX(cr.wPx),
            h: toInY(cr.hPx),
            line: borderHex
              ? { color: borderHex, width: bwTop * PPT_W_IN / SLIDE_W_PX * 72 }
              : { type: "none" }
          };
          if (fillHex) {
            shapeOpts.fill = {
              color: fillHex,
              transparency: fillAlpha < 0.98 ? Math.round((1 - fillAlpha) * 100) : 0
            };
          }
          if (rot) shapeOpts.rotate = rot;
          const shapeType = geom === "ellipse"
            ? pptx.ShapeType.ellipse
            : ((geom === "roundRect" || radiusPx >= 4) ? pptx.ShapeType.roundRect : pptx.ShapeType.rect);
          if (shapeType === pptx.ShapeType.roundRect) {
            const maxRadIn = Math.min(toInX(cr.wPx), toInY(cr.hPx)) / 2;
            shapeOpts.rectRadius = radiusPx > 0 ? Math.min(maxRadIn, Math.max(0.02, toInX(radiusPx))) : 0.08;
          }
          s.addShape(shapeType, shapeOpts);
        }
        continue;
      }

      if (el.hasAttribute("data-real-deco")) {
        if (wPx < 2 || hPx < 2) continue;
        if (!el.complete || !el.naturalWidth) continue;
        addClippedImage(s, el, xPx, yPx, wPx, hPx, rot, cs.objectFit || "contain");
        continue;
      }

      if (el.hasAttribute("data-real-photo-frame")) {
        if (wPx < 2 || hPx < 2) continue;
        const im = el.querySelector("img[data-real-photo]");
        if (!im || !im.complete || !im.naturalWidth) continue;
        addClippedImage(s, im, xPx, yPx, wPx, hPx, rot, getComputedStyle(im).objectFit || "cover");
        continue;
      }

      if (el.hasAttribute("data-real-slot")) {
        const rawText = (el.innerText || "").trim();
        if (!rawText || wPx < 4 || hPx < 4) continue;

        const colorHex = parseColorToHex(cs.color) || "141413";
        const weightNum = parseInt(cs.fontWeight, 10);
        const bold = !Number.isNaN(weightNum) ? weightNum >= 600 : (cs.fontWeight === "bold");
        const fontSizePt = parseFloat(cs.fontSize) * PPT_W_IN / SLIDE_W_PX * 72;
        const align = cs.textAlign === "center" ? "center" : (cs.textAlign === "right" ? "right" : (cs.textAlign === "justify" ? "justify" : "left"));
        const valign = cs.justifyContent === "center" ? "middle" : (cs.justifyContent === "flex-end" ? "bottom" : "top");

        const runs = buildRenderedRuns(el, colorHex, bold);
        if (!runs.length) continue;

        const textOpts = {
          x: toInX(xPx),
          y: toInY(yPx),
          w: Math.max(toInX(wPx) + 0.04, 0.1),
          h: Math.max(toInY(hPx), 0.08),
          fontSize: fontSizePt,
          bold: runs.length === 1 ? runs[0].options.bold : undefined,
          color: runs.length === 1 ? runs[0].options.color : undefined,
          fontFace: "Microsoft JhengHei",
          align,
          valign,
          margin: 0,
          wrap: false,
          lineSpacingMultiple: Math.max(1, (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2) / parseFloat(cs.fontSize))
        };
        if (rot) textOpts.rotate = rot;
        s.addText(runs, textOpts);
        continue;
      }

      // Export 3z zero-content-loss injected points (e.g. cv017::2 Management Team 01-04 list!) as native editable PPTX shapes & text
      if (el.hasAttribute("data-real-injected-points")) {
        const subEls = Array.from(el.querySelectorAll("*"));
        // 1) Shapes & dividers
        for (const sub of subEls) {
          const scs = getComputedStyle(sub);
          if (scs.display === "none" || scs.visibility === "hidden") continue;
          const sr = relRect(sub);
          if (sr.wPx < 2 || sr.hPx < 1) continue;
          const sFill = parseColorToHex(scs.backgroundColor);
          const sAlpha = sFill ? parseAlpha(scs.backgroundColor) : 1;
          if (sFill && sr.hPx >= 2) {
            const rad = parseFloat(scs.borderRadius) || 0;
            const stype = rad >= 4 ? pptx.ShapeType.roundRect : pptx.ShapeType.rect;
            const so = {
              x: toInX(sr.xPx), y: toInY(sr.yPx),
              w: toInX(sr.wPx), h: toInY(sr.hPx),
              fill: { color: sFill, transparency: sAlpha < 0.98 ? Math.round((1 - sAlpha) * 100) : 0 },
              line: { type: "none" }
            };
            if (stype === pptx.ShapeType.roundRect) so.rectRadius = Math.min(toInX(sr.wPx), toInY(sr.hPx)) / 2;
            s.addShape(stype, so);
          }
          for (const side of ["Top", "Right", "Bottom", "Left"]) {
            const bw = parseFloat(scs[`border${side}Width`]) || 0;
            const bc = parseColorToHex(scs[`border${side}Color`]);
            const bs = scs[`border${side}Style`];
            if (bw > 0 && bc && bs !== "none" && bs !== "hidden") {
              const horiz = side === "Top" || side === "Bottom";
              s.addShape(pptx.ShapeType.rect, {
                x: toInX(sr.xPx + (side === "Right" ? sr.wPx - bw : 0)),
                y: toInY(sr.yPx + (side === "Bottom" ? sr.hPx - bw : 0)),
                w: Math.max(0.01, toInX(horiz ? sr.wPx : bw)),
                h: Math.max(0.01, toInY(horiz ? bw : sr.hPx)),
                fill: { color: bc },
                line: { type: "none" }
              });
            }
          }
        }
        // 2) Leaf text nodes
        const seenNodes = new Set();
        const markSub = (n) => { seenNodes.add(n); Array.from(n.childNodes || []).forEach(markSub); };
        for (const sub of subEls) {
          if (seenNodes.has(sub)) continue;
          const scs = getComputedStyle(sub);
          if (scs.display === "none" || scs.visibility === "hidden") continue;
          if (hasBlockChild(sub)) continue;
          const txt = (sub.innerText || "").trim();
          if (!txt) continue;
          const sr = relRect(sub);
          if (sr.wPx < 4 || sr.hPx < 4) continue;
          markSub(sub);
          const sCol = parseColorToHex(scs.color) || "141413";
          const sWt = parseInt(scs.fontWeight, 10);
          const sBold = !Number.isNaN(sWt) ? sWt >= 600 : (scs.fontWeight === "bold");
          const sFs = parseFloat(scs.fontSize) * PPT_W_IN / SLIDE_W_PX * 72;
          const sAlign = scs.textAlign === "center" ? "center" : (scs.textAlign === "right" ? "right" : "left");
          const runs = buildRenderedRuns(sub, sCol, sBold);
          if (!runs.length) continue;
          s.addText(runs, {
            x: toInX(sr.xPx),
            y: toInY(sr.yPx),
            w: Math.max(toInX(sr.wPx) + 0.04, 0.1),
            h: Math.max(toInY(sr.hPx), 0.08),
            fontSize: sFs,
            bold: runs.length === 1 ? runs[0].options.bold : undefined,
            color: runs.length === 1 ? runs[0].options.color : undefined,
            fontFace: "Microsoft JhengHei",
            align: sAlign,
            valign: "top",
            margin: 0,
            wrap: false,
            lineSpacingMultiple: Math.max(1, (parseFloat(scs.lineHeight) || parseFloat(scs.fontSize) * 1.2) / parseFloat(scs.fontSize))
          });
        }
        continue;
      }
    }

    return s;
  }

  async function renderSlideDomToPptxSlide(pptx, slideRoot, fallbackBgHex = "FAF8F3") {
    if (slideRoot && slideRoot.getAttribute && slideRoot.getAttribute("data-real-pptx") === "true") {
      return renderRealPptxSlideToPptx(pptx, slideRoot, fallbackBgHex);
    }
    const s = pptx.addSlide();
    const rootRect = slideRoot.getBoundingClientRect();
    const rootCs = getComputedStyle(slideRoot);
    const bgHex = parseColorToHex(rootCs.backgroundColor) || extractFirstGradientColorHex(rootCs.backgroundImage) || fallbackBgHex.replace("#", "").toUpperCase();
    s.background = { color: bgHex };

    const relRect = (el) => {
      const r = el.getBoundingClientRect();
      return {
        xPx: r.left - rootRect.left,
        yPx: r.top - rootRect.top,
        wPx: r.width,
        hPx: r.height
      };
    };

    // 0. Export live WebGL Shader canvas background as full-bleed JPEG so exported PPTX preserves shader artwork
    const shaderCanvas = slideRoot.querySelector("canvas[data-shader-canvas]");
    if (shaderCanvas) {
      try {
        const shaderData = shaderCanvas.toDataURL("image/jpeg", 0.90);
        if (shaderData && shaderData.startsWith("data:image/")) {
          s.addImage({ data: shaderData, x: 0, y: 0, w: PPT_W_IN, h: PPT_H_IN });
        }
      } catch {}
    }

    // 1. Export full-bleed master/template background <img> layers FIRST so cards sit on top
    const allImgs = Array.from(slideRoot.querySelectorAll("img"));
    const isBgImg = (im) => Boolean(
      im.hasAttribute("data-tpl-master-bg") ||
      im.hasAttribute("data-real-bg") ||
      im.closest("[data-tpl-native-bg]") ||
      im.closest('[data-el="bfa-bg"]')
    );
    const isDecoImg = (im) => Boolean(im.hasAttribute("data-tpl-deco-img") || im.closest("[data-tpl-deco-layer]"));
    for (const im of allImgs) {
      if (!isBgImg(im)) continue;
      const cs = getComputedStyle(im);
      if (cs.display === "none") continue;
      const rr = relRect(im);
      if (rr.wPx < 10 || rr.hPx < 10) continue;
      addClippedImage(s, im, rr.xPx, rr.yPx, rr.wPx, rr.hPx, parseRotateDeg(im), cs.objectFit || "cover");
    }

    // 2. Export optional background decorative numerals or watermark layers
    const decoBgs = Array.from(slideRoot.querySelectorAll('[data-el="watermark-bg"] > div'));
    for (const deco of decoBgs) {
      const txt = deco.innerText?.trim();
      if (!txt) continue;
      const rr = relRect(deco);
      const cs = getComputedStyle(deco);
      const col = parseColorToHex(cs.webkitTextStrokeColor || cs.color) || bgHex;
      s.addText(txt, {
        x: toInX(rr.xPx),
        y: toInY(rr.yPx),
        w: Math.max(1.2, toInX(rr.wPx) + 0.4),
        h: Math.max(0.6, toInY(rr.hPx) + 0.2),
        fontSize: Math.min(72, Math.max(24, Math.round(parseFloat(cs.fontSize) * 0.55))),
        bold: true,
        color: col,
        fontFace: "Georgia",
        margin: 0
      });
    }

    // 2.5 Export repeating template edge/corner decorative PNGs above background & below foreground cards
    for (const im of allImgs) {
      if (!isDecoImg(im) || isBgImg(im)) continue;
      const cs = getComputedStyle(im);
      if (cs.display === "none") continue;
      const rr = relRect(im);
      if (rr.wPx < 10 || rr.hPx < 10) continue;
      addClippedImage(s, im, rr.xPx, rr.yPx, rr.wPx, rr.hPx, parseRotateDeg(im), cs.objectFit || "contain");
    }

    // 3. Export card / badge / bar / border Shapes BEFORE foreground <img> & <svg> so icons are NEVER buried!
    const allEls = Array.from(slideRoot.querySelectorAll("*")).filter((el) => {
      if (el.closest("svg") || el.closest('[data-el="bfa-bg"]') || el.closest('[data-el="noir-bg"]') || el.closest("[data-pro-theme-deco]")) return false;
      const tag = el.tagName.toLowerCase();
      return tag !== "svg" && tag !== "img" && tag !== "aside";
    });

    for (const el of allEls) {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      const rr = relRect(el);
      if (rr.wPx < 4 || rr.hPx < 1.5) continue;
      // Avoid emitting an outer full-slide wrapper duplicate
      if (rr.wPx > 1270 && rr.hPx > 700) continue;

      const solidFillHex = parseColorToHex(cs.backgroundColor);
      const fillHex = solidFillHex || extractFirstGradientColorHex(cs.backgroundImage);
      const fillAlpha = solidFillHex ? parseAlpha(cs.backgroundColor) : 1;
      const borders = ["Top", "Right", "Bottom", "Left"].map(side=>({
        side, width:parseFloat(cs[`border${side}Width`]) || 0,
        color:parseColorToHex(cs[`border${side}Color`]),style:cs[`border${side}Style`]
      })).filter(b=>b.width>0 && b.color && b.style!=="none" && b.style!=="hidden");
      const uniformBorder=borders.length===4 && borders.every(b=>b.width===borders[0].width && b.color===borders[0].color);
      const borderHex=uniformBorder?borders[0].color:null;
      const bwTop=uniformBorder?borders[0].width:0;
      const radiusPx = parseFloat(cs.borderRadius) || 0;

      // Pure thin divider line (< 6px tall)
      if (rr.hPx <= 5 && fillHex) {
        s.addShape(pptx.ShapeType.rect, {
          x: toInX(rr.xPx),
          y: toInY(rr.yPx),
          w: toInX(rr.wPx),
          h: Math.max(0.018, toInY(rr.hPx)),
          fill: { color: fillHex },
          line: { type: "none" }
        });
        continue;
      }

      if (fillHex || borderHex) {
        const shapeOpts = {
          x: toInX(rr.xPx),
          y: toInY(rr.yPx),
          w: toInX(rr.wPx),
          h: toInY(rr.hPx),
          line: borderHex ? { color: borderHex, width: bwTop * PPT_W_IN / SLIDE_W_PX * 72 } : { type: "none" }
        };
        if (fillHex) {
          shapeOpts.fill = { color: fillHex, transparency: fillAlpha < 0.98 ? Math.round((1 - fillAlpha) * 100) : 0 };
        }
        const shapeType = radiusPx >= Math.min(rr.wPx, rr.hPx) * 0.45 && Math.abs(rr.wPx - rr.hPx) < 10
          ? pptx.ShapeType.ellipse
          : (radiusPx >= 8 ? pptx.ShapeType.roundRect : pptx.ShapeType.rect);
        if (shapeType === pptx.ShapeType.roundRect) shapeOpts.rectRadius = 0.08;
        s.addShape(shapeType, shapeOpts);
      }

      // A CSS top/left divider is not a rectangular outline.
      if(!uniformBorder) for(const border of borders){
        const horizontal=border.side==="Top" || border.side==="Bottom";
        s.addShape(pptx.ShapeType.rect,{
          x:toInX(rr.xPx+(border.side==="Right"?rr.wPx-border.width:0)),
          y:toInY(rr.yPx+(border.side==="Bottom"?rr.hPx-border.width:0)),
          w:toInX(horizontal?rr.wPx:border.width),
          h:toInY(horizontal?border.width:rr.hPx),
          fill:{color:border.color},line:{type:"none"}
        });
      }

    }

    // 4. Export foreground raster <img> elements above card frames
    for (const im of allImgs) {
      if (isBgImg(im) || isDecoImg(im)) continue;
      const cs = getComputedStyle(im);
      if (cs.display === "none") continue;
      const rr = relRect(im);
      if (rr.wPx < 10 || rr.hPx < 10) continue;
      addClippedImage(s, im, rr.xPx, rr.yPx, rr.wPx, rr.hPx, parseRotateDeg(im), cs.objectFit || "cover");
    }

    // 5. Export all visible SVGs (card icons + inline rings/diagrams) ON TOP of card & badge shapes
    const svgs = Array.from(slideRoot.querySelectorAll("svg"));
    for (const svg of svgs) {
      const rr = relRect(svg);
      if (rr.wPx < 4 || rr.hPx < 4) continue;
      const png = await svgElementToPngData(svg, rr.wPx, rr.hPx);
      if (png) {
        s.addImage({
          data: png,
          x: toInX(rr.xPx),
          y: toInY(rr.yPx),
          w: toInX(rr.wPx),
          h: toInY(rr.hPx)
        });
      }
    }

    // 5. Export each visible leaf text element as an individual PowerPoint TextBox
    const exportedNodes = new Set();
    const markTree = (node) => {
      exportedNodes.add(node);
      Array.from(node.childNodes || []).forEach(markTree);
    };

    for (const el of allEls) {
      if (exportedNodes.has(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      if (hasBlockChild(el)) continue;

      const rawText = (el.innerText || "").trim();
      if (!rawText) continue;

      const rr = relRect(el);
      if (rr.wPx < 4 || rr.hPx < 4) continue;

      markTree(el);
      const colorHex = parseColorToHex(cs.color) || "141413";
      const weightNum = parseInt(cs.fontWeight, 10);
      const bold = !Number.isNaN(weightNum) ? weightNum >= 600 : (cs.fontWeight === "bold");
      // CSS pixels are stage coordinates, not physical 96-dpi pixels.
      // 1280px maps to 10 inches, so 17px must become 9.5625pt, not 12pt.
      const fontSizePt = parseFloat(cs.fontSize) * PPT_W_IN / SLIDE_W_PX * 72;
      const align = cs.textAlign === "center" ? "center" : (cs.textAlign === "right" ? "right" : "left");

      const runs = buildRenderedRuns(el, colorHex, bold);
      if (!runs.length) continue;

      s.addText(runs, {
        x: toInX(rr.xPx),
        y: toInY(rr.yPx),
        w: Math.max(toInX(rr.wPx) + 0.04, 0.1),
        h: Math.max(toInY(rr.hPx), 0.08),
        fontSize: fontSizePt,
        bold: runs.length === 1 ? runs[0].options.bold : undefined,
        color: runs.length === 1 ? runs[0].options.color : undefined,
        fontFace: "Microsoft JhengHei",
        align,
        valign: "middle",
        margin: 0,
        wrap: false,
        lineSpacingMultiple: Math.max(1, (parseFloat(cs.lineHeight)||parseFloat(cs.fontSize)*1.2)/parseFloat(cs.fontSize))
      });
    }

    return s;
  }

  async function exportDeck({
    topicId = "cafe-brand",
    recipe = {},
    pageOverrides = {},
    customHtmlByPage = {},
    assetBase = "./assets/",
    slideElements = null,
    deckTitle = "Slide Atelier 20 頁簡報",
    fallbackBg: fallbackBgOpt = null,
    renderPageHtml = null,
    postRenderSlide = null,
    returnBuffer = false
  } = {}) {
    const PptxGenJS = await ensurePptxGen();
    const pptx = new PptxGenJS();
    pptx.layout = "LAYOUT_16x9";
    pptx.title = deckTitle;

    const SR = window.SlideRenderer;
    const proTheme = window.SlideThemesPro?.getTheme?.(recipe?.templateId) || null;
    const effectiveRecipe = proTheme
      ? {
          templateId: proTheme.dark ? "keynote-dark" : "editorial-magazine",
          colorId: proTheme.dark ? "obsidian-neon" : "cafe-terracotta",
          fontId: proTheme.dark ? "sans-modern" : "serif-classic"
        }
      : recipe;
    const tpl = SR ? SR.getTemplate(effectiveRecipe) : { bg: "#FAF8F3" };
    const fallbackBg = String(fallbackBgOpt || (proTheme && proTheme.bg) || tpl.bg || "#FAF8F3").replace("#", "").toUpperCase();

    let host = null;
    try {
      if (slideElements && slideElements.length) {
        host = document.createElement("div");
        host.style.cssText = "position:fixed;left:-5000px;top:0;width:1280px;height:720px;z-index:-1;pointer-events:none;";
        document.body.appendChild(host);

        for (let idx = 0; idx < slideElements.length; idx++) {
          const orig = slideElements[idx];
          const inner = orig.firstElementChild;
          if (!inner) continue;
          host.innerHTML = "";
          const clone = inner.cloneNode(true);
          clone.style.transform = "none";
          host.appendChild(clone);
          await waitForImages(host);
          const s = await renderSlideDomToPptxSlide(pptx, clone, fallbackBg);
          const note = orig.querySelector(".notes");
          if (note) s.addNotes(note.textContent.trim());
        }
      } else if (SR) {
        const plan = SR.getDeckPlan(effectiveRecipe, pageOverrides, topicId, assetBase);
        host = document.createElement("div");
        host.style.cssText = "position:fixed;left:-5000px;top:0;width:1280px;height:720px;z-index:-1;pointer-events:none;";
        document.body.appendChild(host);

        for (let idx = 0; idx < plan.length; idx++) {
          const data = plan[idx];
          const key = `${topicId}_${idx}`;
          const hasCustom = Boolean(customHtmlByPage && customHtmlByPage[key]);
          const html = hasCustom
            ? customHtmlByPage[key]
            : (typeof renderPageHtml === "function" ? renderPageHtml(data, idx) : SR.renderSlideInner(effectiveRecipe, data));
          host.innerHTML = html;
          const slideRoot = host.firstElementChild;
          if (!slideRoot) continue;
          await waitForImages(host);
          if (!hasCustom && typeof postRenderSlide === "function") {
            postRenderSlide(slideRoot, data, idx);
          }
          const s = await renderSlideDomToPptxSlide(pptx, slideRoot, fallbackBg);
          s.addNotes(data.notes || `第 ${data.num} 頁（版面：${data.mode}）— ${data.title}`);
        }
      }
    } finally {
      if (host && host.parentNode) host.parentNode.removeChild(host);
    }

    const fileName = `${(deckTitle || "presentation").replace(/[^\w\u4e00-\u9fff-]+/g, "-")}.pptx`;
    if (returnBuffer) {
      const arrayBuffer = await pptx.write({ outputType: "arraybuffer" });
      return { fileName, arrayBuffer };
    }
    await pptx.writeFile({ fileName });
    return fileName;
  }

  return {
    parseColorToHex,
    renderSlideDomToPptxSlide,
    exportDeck,
    exportFromStageOrDeck: exportDeck
  };
})();
