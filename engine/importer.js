/* ==========================================================================
   Slide Atelier — Universal Browser Importer (.pptx / .md / .txt / .json)
   - Parses real PowerPoint (.pptx) ZIP/XML slides, tables & embedded images
   - Parses Markdown (.md) & plain text (.txt) into structured slide pages
   - Validates Canonical Slide JSON (.json) directly
   ========================================================================== */
(function (root) {
  "use strict";

  const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
  const NS_P = "http://schemas.openxmlformats.org/presentationml/2006/main";
  const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

  function slugify(name) {
    const base = String(name || "imported").replace(/\.[^.]+$/, "");
    const clean = base
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36);
    return (clean || "imported") + "-" + Date.now().toString(36).slice(-4);
  }

  function cleanText(s) {
    return String(s || "").replace(/\s+/g, " ").trim();
  }

  function mimeFromExt(path) {
    const ext = (path.split(".").pop() || "").toLowerCase();
    const map = {
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      webp: "image/webp",
      gif: "image/gif",
      svg: "image/svg+xml"
    };
    return map[ext] || "image/png";
  }

  function splitPointText(raw, idx) {
    const line = cleanText(raw).replace(/^[•·\-*▪▸◆]\s*/, "").replace(/^\d+[\.\)、]\s*/, "");
    const num = String(idx + 1).padStart(2, "0");
    const sepMatch = line.match(/^([^：:—]{2,18})[：:—]\s*(.+)$/) || line.match(/^(.{2,18}?)\s+-\s+(.+)$/);
    let title = "";
    let desc = "";
    if (sepMatch) {
      title = sepMatch[1].trim();
      desc = sepMatch[2].trim();
    } else if (line.length <= 16) {
      title = line;
      desc = "";
    } else {
      // Split at first natural punctuation within 16 chars instead of chopping mid-word
      const punc = line.slice(0, 18).match(/^(.{3,16}?)[，。、；,;]/);
      title = punc ? punc[1].trim() : line.slice(0, 12).trim();
      desc = line;
    }
    const statMatch = line.match(/(\d+(?:\.\d+)?\s*(?:%|萬|億|倍|年|月|日|天|小時|分鐘|KB|MB|GB|W|nm))/i);
    return {
      num,
      title,
      stat: statMatch ? statMatch[1].replace(/\s+/g, "") : "",
      desc: desc || title
    };
  }

  function chooseLayout(page, index) {
    if (index === 0) {
      return page.image ? "cover-split-photo" : "cover-centered";
    }
    if (page.matrixTable && page.matrixTable.rows && page.matrixTable.rows.length > 0) {
      return "matrix-table-split";
    }
    if (page.r2Bars && page.r2Bars.length >= 2) {
      return "bars-insight-split";
    }
    if (page.image) {
      return "photo-story-split";
    }
    const n = (page.points || []).length;
    if (n === 2) return "before-after-compare";
    if (n === 3) return "three-col-defense";
    if (n >= 4) return "banner-3-rows";
    return "banner-3-rows";
  }

  function extractParagraphs(txBody) {
    const paras = [];
    const pNodes = txBody.getElementsByTagNameNS(NS_A, "p");
    for (let i = 0; i < pNodes.length; i++) {
      const pNode = pNodes[i];
      const tNodes = pNode.getElementsByTagNameNS(NS_A, "t");
      let text = "";
      let maxSz = 0;
      for (let j = 0; j < tNodes.length; j++) {
        text += tNodes[j].textContent || "";
      }
      const rPrNodes = pNode.getElementsByTagNameNS(NS_A, "rPr");
      for (let j = 0; j < rPrNodes.length; j++) {
        const sz = parseInt(rPrNodes[j].getAttribute("sz") || "0", 10);
        if (sz > maxSz) maxSz = sz;
      }
      text = cleanText(text);
      if (text) paras.push({ text, sz: maxSz });
    }
    return paras;
  }

  async function importPptx(file) {
    if (!root.JSZip) {
      throw new Error("JSZip 尚未載入，無法解壓 .pptx 檔案。");
    }
    const buf = await file.arrayBuffer();
    const zip = await root.JSZip.loadAsync(buf);

    // Find all slide XML files sorted numerically
    const slidePaths = Object.keys(zip.files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
      .sort((a, b) => {
        const na = parseInt(a.match(/slide(\d+)\.xml/i)[1], 10);
        const nb = parseInt(b.match(/slide(\d+)\.xml/i)[1], 10);
        return na - nb;
      });

    if (slidePaths.length === 0) {
      throw new Error("此 .pptx 檔案中找不到任何投影片（ppt/slides/slide*.xml）。");
    }

    const parser = new DOMParser();
    const pages = [];
    let totalImages = 0;
    let totalTables = 0;

    for (let idx = 0; idx < slidePaths.length; idx++) {
      const slidePath = slidePaths[idx];
      const xmlStr = await zip.file(slidePath).async("string");
      const doc = parser.parseFromString(xmlStr, "application/xml");

      // Parse relationships for embedded images
      const slideFile = slidePath.split("/").pop();
      const relPath = `ppt/slides/_rels/${slideFile}.rels`;
      const relMap = new Map();
      if (zip.file(relPath)) {
        const relXml = await zip.file(relPath).async("string");
        const relDoc = parser.parseFromString(relXml, "application/xml");
        const rels = relDoc.getElementsByTagName("Relationship");
        for (let r = 0; r < rels.length; r++) {
          const rid = rels[r].getAttribute("Id");
          const target = rels[r].getAttribute("Target") || "";
          if (rid && target) relMap.set(rid, target);
        }
      }

      // 1. Extract shapes & text boxes
      const shapes = doc.getElementsByTagNameNS(NS_P, "sp");
      let titleText = "";
      let subText = "";
      const bodyLines = [];
      const candidates = [];

      for (let s = 0; s < shapes.length; s++) {
        const sp = shapes[s];
        const ph = sp.getElementsByTagNameNS(NS_P, "ph")[0];
        const phType = ph ? (ph.getAttribute("type") || "").toLowerCase() : "";
        // Skip repeating PowerPoint metadata chrome placeholders (date, footer, header, slide number)
        if (phType === "dt" || phType === "ftr" || phType === "sldnum" || phType === "hdr") continue;
        const txBody = sp.getElementsByTagNameNS(NS_P, "txBody")[0];
        if (!txBody) continue;
        const paras = extractParagraphs(txBody);
        if (!paras.length) continue;

        // Ignore tiny standalone page numbers like "01", "12"
        const joined = paras.map((p) => p.text).join(" ");
        if (/^\d{1,3}(\s*\/\s*\d{1,3})?$/.test(joined) && paras.length === 1) continue;

        if (phType === "title" || phType === "ctrtitle") {
          titleText = titleText ? `${titleText} ${joined}` : joined;
        } else if (phType === "subtitle") {
          subText = subText ? `${subText} ${joined}` : joined;
        } else {
          const maxSz = Math.max(...paras.map((p) => p.sz || 0));
          candidates.push({ paras, joined, maxSz });
        }
      }

      // Fallback title detection for PPTX exported from Slide Atelier or custom shapes
      if (!titleText && candidates.length > 0) {
        let bestIdx = 0;
        let bestScore = -1;
        candidates.forEach((c, ci) => {
          const szScore = c.maxSz || 0;
          const posScore = ci === 0 ? 500 : 0;
          const lenPenalty = c.joined.length > 65 ? -400 : 0;
          const score = szScore + posScore + lenPenalty;
          if (score > bestScore) {
            bestScore = score;
            bestIdx = ci;
          }
        });
        titleText = candidates[bestIdx].joined;
        candidates.splice(bestIdx, 1);
      }

      // Preserve ALL non-placeholder body shapes in order (never steal the 1st bullet/paragraph into subText!)
      // Only keep subText from an explicit <p:ph type="subTitle"> placeholder (e.g. slide cover author).
      for (const c of candidates) {
        const cleanParas = c.paras.map((p) => p.text).filter((t) => t && t !== titleText && t !== subText);
        if (!cleanParas.length) continue;
        if (cleanParas.length === 1) {
          bodyLines.push(cleanParas[0]);
        } else {
          // Separate <a:p> paragraphs inside the same shape (e.g. bullet list under "風險" or contact lines):
          // join with a visible delimiter so Chinese sentences NEVER smash together with zero spacing.
          bodyLines.push(cleanParas.join("；"));
        }
      }

      // 1b. Extract SmartArt diagram text (ppt/diagrams/data*.xml) referenced by this slide
      const dgmRelIds = doc.getElementsByTagNameNS("http://schemas.openxmlformats.org/drawingml/2006/diagram", "relIds");
      for (let d = 0; d < dgmRelIds.length; d++) {
        const dmId = dgmRelIds[d].getAttributeNS(NS_R, "dm") || dgmRelIds[d].getAttribute("r:dm");
        if (!dmId || !relMap.has(dmId)) continue;
        const dmTarget = relMap.get(dmId).replace(/^\.\.\//, "ppt/");
        const dmPath = dmTarget.startsWith("ppt/") ? dmTarget : `ppt/slides/${dmTarget}`;
        const dmFile = zip.file(dmPath);
        if (!dmFile) continue;
        try {
          const dmXml = await dmFile.async("string");
          const dmDoc = parser.parseFromString(dmXml, "application/xml");
          const ptNodes = dmDoc.getElementsByTagNameNS("http://schemas.openxmlformats.org/drawingml/2006/diagram", "pt");
          for (let p = 0; p < ptNodes.length; p++) {
            const ptType = ptNodes[p].getAttribute("type") || "";
            if (ptType && ptType !== "node") continue;
            const tNodes = ptNodes[p].getElementsByTagNameNS(NS_A, "t");
            const nodeText = [];
            for (let k = 0; k < tNodes.length; k++) {
              const seg = cleanText(tNodes[k].textContent || "");
              if (seg) nodeText.push(seg);
            }
            if (nodeText.length === 2 && nodeText[0].length <= 12 && nodeText[1].length <= 24) {
              bodyLines.push(`${nodeText[0]}：${nodeText[1]}`);
            } else if (nodeText.length) {
              const joinedNode = cleanText(nodeText.join(" "));
              if (joinedNode) bodyLines.push(joinedNode);
            }
          }
        } catch {
          // Ignore malformed SmartArt XML gracefully
        }
      }

      // 2. Extract tables (<a:tbl>)
      let matrixTable = null;
      const tblNodes = doc.getElementsByTagNameNS(NS_A, "tbl");
      if (tblNodes.length > 0) {
        const tbl = tblNodes[0];
        const trNodes = tbl.getElementsByTagNameNS(NS_A, "tr");
        const rows = [];
        for (let r = 0; r < trNodes.length; r++) {
          const tcNodes = trNodes[r].getElementsByTagNameNS(NS_A, "tc");
          const row = [];
          for (let c = 0; c < tcNodes.length; c++) {
            const tNodes = tcNodes[c].getElementsByTagNameNS(NS_A, "t");
            let cell = "";
            for (let k = 0; k < tNodes.length; k++) cell += tNodes[k].textContent || "";
            row.push(cleanText(cell));
          }
          if (row.some(Boolean)) rows.push(row);
        }
        if (rows.length >= 2) {
          matrixTable = { headers: rows[0], rows: rows.slice(1) };
          totalTables++;
        }
      }

      // 3. Extract first meaningful content image (skip full-slide decorative background layers)
      let imageDataUrl = null;
      const picNodes = doc.getElementsByTagNameNS(NS_P, "pic");
      const imgCandidates = [];
      for (let b = 0; b < picNodes.length; b++) {
        const pic = picNodes[b];
        const extNode = pic.getElementsByTagNameNS(NS_A, "ext")[0];
        const cx = extNode ? parseInt(extNode.getAttribute("cx") || "0", 10) : 0;
        const cy = extNode ? parseInt(extNode.getAttribute("cy") || "0", 10) : 0;
        // Skip full-slide decorative background overlays (~9.1M x 5.1M EMU) or tiny icons
        if (cx >= 8200000 && cy >= 4400000) continue;
        if (cx > 0 && cy > 0 && (cx < 600000 || cy < 600000)) continue;
        const blip = pic.getElementsByTagNameNS(NS_A, "blip")[0];
        if (!blip) continue;
        const embedId = blip.getAttributeNS(NS_R, "embed") || blip.getAttribute("r:embed");
        if (!embedId || !relMap.has(embedId)) continue;
        const relTarget = relMap.get(embedId).replace(/^\.\.\//, "ppt/");
        const mediaPath = relTarget.startsWith("ppt/") ? relTarget : `ppt/slides/${relTarget}`;
        const mediaFile = zip.file(mediaPath);
        if (!mediaFile) continue;
        const b64 = await mediaFile.async("base64");
        if (b64.length < 1800) continue;
        imgCandidates.push({ area: cx * cy, mediaPath, b64 });
      }
      if (imgCandidates.length > 0) {
        imgCandidates.sort((a, b) => b.area - a.area);
        const best = imgCandidates[0];
        imageDataUrl = `data:${mimeFromExt(best.mediaPath)};base64,${best.b64}`;
        totalImages++;
      }

      // 4. Deduplicate & intelligently pair short heading + following description into clean points
      const uniqueLines = [];
      const seen = new Set();
      for (const ln of bodyLines) {
        const norm = ln.toLowerCase();
        if (!seen.has(norm) && ln.length >= 2) {
          seen.add(norm);
          uniqueLines.push(ln);
        }
      }

      const paired = [];
      for (let i = 0; i < uniqueLines.length; i++) {
        const cur = uniqueLines[i];
        const next = uniqueLines[i + 1];
        const alreadyPaired = /[：:]/.test(cur) || (next && /[：:]/.test(next));
        const isYearOnly = /^\d{2,4}X*\s*年/.test(cur);
        const nextIsDate = !!(next && /^\d{2,4}X*\s*年/.test(next));
        const isShortHeading = cur.length <= 14 && !/[。！？；]$/.test(cur);
        if (!alreadyPaired && !isYearOnly && isShortHeading && next && (next.length > cur.length || nextIsDate || cur.length <= 4)) {
          paired.push(`${cur}：${next}`);
          i++;
        } else {
          paired.push(cur);
        }
      }

      // Preserve ALL meaningful lines (up to 12 points; never silently chop past 5)
      const summary = subText || (paired.length === 1 && paired[0].length > 36 ? paired[0] : "");
      const points = paired.slice(0, 12).map((ln, i) => splitPointText(ln, i));

      // Detect percentage bars if >=2 points have % stats
      const pctBars = points
        .map((pt) => {
          const m = (pt.stat || pt.desc || "").match(/(\d+(?:\.\d+)?)\s*%/);
          return m ? { name: pt.title, val: Math.min(100, parseFloat(m[1])), unit: "%", desc: pt.desc } : null;
        })
        .filter(Boolean);

      const pageObj = {
        kicker: idx === 0 ? "IMPORTED DECK" : `${String(idx).padStart(2, "0")} · 投影片`,
        title: titleText || `第 ${idx + 1} 頁`,
        sub: subText || "",
        summary: summary || (points[0] ? points[0].desc : ""),
        points,
        image: imageDataUrl
      };
      if (matrixTable) pageObj.matrixTable = matrixTable;
      if (pctBars.length >= 2) pageObj.r2Bars = pctBars;
      pageObj.mode = chooseLayout(pageObj, idx);
      pages.push(pageObj);
    }

    const baseName = file.name.replace(/\.pptx$/i, "");
    const deckTitle = pages[0]?.title || baseName;
    const shortLabel = baseName.slice(0, 18);
    return {
      topic: {
        id: slugify(baseName),
        label: `${shortLabel}（PPTX・${pages.length}頁）`,
        shortLabel,
        preferredStyle: "editorial-magazine",
        title: deckTitle,
        pages
      },
      stats: { pages: pages.length, images: totalImages, tables: totalTables, kind: "PPTX" }
    };
  }

  function importMarkdown(text, fileName) {
    const lines = text.replace(/\r\n/g, "\n").split("\n");
    const sections = [];
    let current = null;

    const flush = () => {
      if (current && (current.title || current.bullets.length || current.paras.length || current.tableRows.length)) {
        sections.push(current);
      }
      current = null;
    };

    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i].trim();
      if (!ln) continue;
      if (/^---+$/.test(ln)) {
        flush();
        continue;
      }
      const hMatch = ln.match(/^(#{1,3})\s+(.+)$/);
      if (hMatch) {
        if (current && (current.bullets.length || current.paras.length || current.tableRows.length)) {
          flush();
        }
        if (!current) current = { title: hMatch[2].trim(), sub: "", bullets: [], paras: [], tableRows: [], image: null };
        else if (!current.sub) current.sub = hMatch[2].trim();
        continue;
      }
      if (!current) {
        const isBulletOrTable = /^[-*+]\s+/.test(ln) || /^\d+\.\s+/.test(ln) || /^\|.+\|$/.test(ln);
        if (!isBulletOrTable && ln.length <= 36 && !/[：:]/.test(ln)) {
          current = { title: ln, sub: "", bullets: [], paras: [], tableRows: [], image: null };
          continue;
        }
        current = { title: fileName.replace(/\.[^.]+$/, ""), sub: "", bullets: [], paras: [], tableRows: [], image: null };
      }

      const imgMatch = ln.match(/!\[[^\]]*\]\(([^)]+)\)/);
      if (imgMatch && !current.image) {
        current.image = imgMatch[1].trim();
        continue;
      }
      if (/^\|.+\|$/.test(ln)) {
        if (!/^\|(?:\s*:?-{2,}:?\s*\|)+$/.test(ln)) {
          current.tableRows.push(ln.slice(1, -1).split("|").map((c) => cleanText(c)));
        }
        continue;
      }
      if (/^[-*+]\s+/.test(ln) || /^\d+\.\s+/.test(ln)) {
        current.bullets.push(ln.replace(/^([-*+]|\d+\.)\s+/, "").trim());
        continue;
      }
      if (!ln.startsWith(">")) {
        current.paras.push(ln);
      }
    }
    flush();

    if (sections.length === 0) {
      throw new Error("檔案內沒有可拆解的文字內容。");
    }

    let totalTables = 0;
    const pages = sections.map((sec, idx) => {
      const rawItems = sec.bullets.length ? sec.bullets : (sec.paras.length > 1 ? sec.paras : sec.paras);
      const points = rawItems.slice(0, 5).map((item, pi) => splitPointText(item, pi));
      const pageObj = {
        kicker: idx === 0 ? "IMPORTED DOC" : `${String(idx).padStart(2, "0")} · 章節`,
        title: sec.title || `第 ${idx + 1} 頁`,
        sub: sec.sub || (!sec.bullets.length && sec.paras.length > 1 ? "" : (sec.paras[0] || "")),
        summary: sec.sub || (sec.bullets.length ? (sec.paras[0] || "") : (points[0] ? points[0].desc : "")),
        points,
        image: sec.image || null
      };
      if (sec.tableRows.length >= 2) {
        pageObj.matrixTable = { headers: sec.tableRows[0], rows: sec.tableRows.slice(1) };
        totalTables++;
      }
      pageObj.mode = chooseLayout(pageObj, idx);
      return pageObj;
    });

    const baseName = fileName.replace(/\.[^.]+$/, "");
    const shortLabel = baseName.slice(0, 18);
    return {
      topic: {
        id: slugify(baseName),
        label: `${shortLabel}（MD・${pages.length}頁）`,
        shortLabel,
        preferredStyle: "academic-thesis",
        title: pages[0]?.title || baseName,
        pages
      },
      stats: { pages: pages.length, images: pages.filter((p) => p.image).length, tables: totalTables, kind: "Markdown" }
    };
  }

  async function importFile(file) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (ext === "pptx") {
      return await importPptx(file);
    }
    if (ext === "md" || ext === "markdown" || ext === "txt") {
      const txt = await file.text();
      return importMarkdown(txt, file.name);
    }
    if (ext === "json") {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("JSON 根節點必須是物件。");
      }
      const id = typeof parsed.id === "string" ? parsed.id.trim() : "";
      const title = typeof parsed.title === "string" ? parsed.title.trim() : "";
      const pages = Array.isArray(parsed.pages) ? parsed.pages : [];
      if (!id || !title || pages.length === 0 || !pages.every((p) => p && typeof p === "object")) {
        throw new Error("JSON 必須包含 id、title 與非空 pages 陣列。");
      }
      const shortLabel = (typeof parsed.shortLabel === "string" && parsed.shortLabel.trim()) ? parsed.shortLabel.trim() : title;
      const label = (typeof parsed.label === "string" && parsed.label.trim()) ? parsed.label.trim() : `${shortLabel}（匯入・${pages.length}頁）`;
      return {
        topic: { ...parsed, id, title, shortLabel, label, pages },
        stats: { pages: pages.length, images: pages.filter((p) => p.image).length, tables: pages.filter((p) => p.matrixTable).length, kind: "JSON" }
      };
    }
    throw new Error(`不支援的檔案格式（.${ext}），請上傳 .pptx、.md、.txt 或 .json。`);
  }

  root.SlideImporter = { importFile, importPptx, importMarkdown };
})(globalThis);
