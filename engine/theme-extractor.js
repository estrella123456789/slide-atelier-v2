/* ==========================================================================
   Slide Atelier — External PPTX Theme & Template Extractor
   Extracts designer color palettes (ppt/theme/theme1.xml), font pairings,
   and master/slide background artwork from any Canva / Slidesgo /
   SlidesCarnival / Google Slides / PowerPoint .pptx file so users can
   apply real external designer templates directly to their own slides.
   ========================================================================== */
(function (root) {
  "use strict";

  const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
  const NS_P = "http://schemas.openxmlformats.org/presentationml/2006/main";
  const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

  function luminance(hex) {
    const h = String(hex || "#FFFFFF").replace("#", "");
    if (h.length !== 6) return 0.9;
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    const lin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }

  function readColorNode(parent, tagName) {
    if (!parent) return null;
    const el = parent.getElementsByTagNameNS(NS_A, tagName)[0];
    if (!el) return null;
    const srgb = el.getElementsByTagNameNS(NS_A, "srgbClr")[0];
    if (srgb && srgb.getAttribute("val")) return "#" + srgb.getAttribute("val").toUpperCase();
    const sys = el.getElementsByTagNameNS(NS_A, "sysClr")[0];
    if (sys && sys.getAttribute("lastClr")) return "#" + sys.getAttribute("lastClr").toUpperCase();
    return null;
  }

  function guessMime(path) {
    const ext = String(path).split(".").pop().toLowerCase();
    if (ext === "png") return "image/png";
    if (ext === "webp") return "image/webp";
    if (ext === "gif") return "image/gif";
    if (ext === "svg") return "image/svg+xml";
    return "image/jpeg";
  }

  function slugify(name) {
    const base = String(name || "template")
      .toLowerCase()
      .replace(/\.pptx$/i, "")
      .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24);
    return `ext-tpl-${base || "custom"}-${Date.now().toString(36).slice(-4)}`;
  }

  async function extractBgImageFromXml(zip, parser, xmlPath, relPath) {
    if (!zip.file(xmlPath) || !zip.file(relPath)) return null;
    const doc = parser.parseFromString(await zip.file(xmlPath).async("string"), "application/xml");
    const relDoc = parser.parseFromString(await zip.file(relPath).async("string"), "application/xml");
    const relMap = new Map();
    const rels = relDoc.getElementsByTagName("Relationship");
    for (let i = 0; i < rels.length; i++) {
      const id = rels[i].getAttribute("Id");
      const target = rels[i].getAttribute("Target") || "";
      if (id && target) relMap.set(id, target);
    }

    // 1. Explicit <p:bg> blipFill
    const bg = doc.getElementsByTagNameNS(NS_P, "bg")[0];
    let blip = bg ? bg.getElementsByTagNameNS(NS_A, "blip")[0] : null;

    // 2. Or full-slide decorative <p:pic>
    if (!blip) {
      const pics = doc.getElementsByTagNameNS(NS_P, "pic");
      for (let i = 0; i < pics.length; i++) {
        const ext = pics[i].getElementsByTagNameNS(NS_A, "ext")[0];
        const cx = ext ? parseInt(ext.getAttribute("cx") || "0", 10) : 0;
        const cy = ext ? parseInt(ext.getAttribute("cy") || "0", 10) : 0;
        if (cx >= 7800000 && cy >= 4200000) {
          blip = pics[i].getElementsByTagNameNS(NS_A, "blip")[0];
          if (blip) break;
        }
      }
    }

    if (!blip) return null;
    const rid = blip.getAttributeNS(NS_R, "embed") || blip.getAttribute("r:embed");
    if (!rid || !relMap.has(rid)) return null;
    const target = relMap.get(rid).replace(/^\.\.\//, "ppt/");
    const mediaPath = target.startsWith("ppt/") ? target : `ppt/slides/${target}`;
    const mf = zip.file(mediaPath);
    if (!mf) return null;
    const b64 = await mf.async("base64");
    return `data:${guessMime(mediaPath)};base64,${b64}`;
  }

  async function extractSlideSolidBg(zip, parser, xmlPath) {
    if (!zip.file(xmlPath)) return null;
    const doc = parser.parseFromString(await zip.file(xmlPath).async("string"), "application/xml");
    const bg = doc.getElementsByTagNameNS(NS_P, "bg")[0];
    if (!bg) return null;
    const srgb = bg.getElementsByTagNameNS(NS_A, "srgbClr")[0];
    return srgb && srgb.getAttribute("val") ? "#" + srgb.getAttribute("val").toUpperCase() : null;
  }

  async function extractThemeFromPptx(file) {
    if (typeof root.JSZip === "undefined") {
      throw new Error("找不到 JSZip，無法解析外部 .pptx 模板。");
    }
    const zip = await root.JSZip.loadAsync(await file.arrayBuffer());
    const parser = new DOMParser();

    let dk1 = "#1A1D24", lt1 = "#FFFFFF", dk2 = "#2D3748", lt2 = "#F4F6F9";
    let accent1 = "#0D6EFD", accent2 = "#E63946", accent3 = "#10B981";
    let majorFont = "", minorFont = "";

    const themePath = Object.keys(zip.files).find((k) => /^ppt\/theme\/theme\d*\.xml$/i.test(k));
    if (themePath) {
      const tDoc = parser.parseFromString(await zip.file(themePath).async("string"), "application/xml");
      const clr = tDoc.getElementsByTagNameNS(NS_A, "clrScheme")[0];
      if (clr) {
        dk1 = readColorNode(clr, "dk1") || dk1;
        lt1 = readColorNode(clr, "lt1") || lt1;
        dk2 = readColorNode(clr, "dk2") || dk2;
        lt2 = readColorNode(clr, "lt2") || lt2;
        accent1 = readColorNode(clr, "accent1") || accent1;
        accent2 = readColorNode(clr, "accent2") || accent2;
        accent3 = readColorNode(clr, "accent3") || accent3;
      }
      const fnt = tDoc.getElementsByTagNameNS(NS_A, "fontScheme")[0];
      if (fnt) {
        const maj = fnt.getElementsByTagNameNS(NS_A, "majorFont")[0];
        const min = fnt.getElementsByTagNameNS(NS_A, "minorFont")[0];
        const majLat = maj?.getElementsByTagNameNS(NS_A, "latin")[0]?.getAttribute("typeface");
        const minLat = min?.getElementsByTagNameNS(NS_A, "latin")[0]?.getAttribute("typeface");
        if (majLat && !majLat.startsWith("+")) majorFont = majLat;
        if (minLat && !minLat.startsWith("+")) minorFont = minLat;
      }
    }

    // Check slide 1 / master solid background color & decorative background image
    const slide1Bg = await extractSlideSolidBg(zip, parser, "ppt/slides/slide1.xml");
    const masterBg = await extractSlideSolidBg(zip, parser, "ppt/slideMasters/slideMaster1.xml");
    const bgHex = slide1Bg || masterBg || lt1;
    const isDark = luminance(bgHex) < 0.32;

    const bgImg =
      (await extractBgImageFromXml(zip, parser, "ppt/slideMasters/slideMaster1.xml", "ppt/slideMasters/_rels/slideMaster1.xml.rels")) ||
      (await extractBgImageFromXml(zip, parser, "ppt/slides/slide1.xml", "ppt/slides/_rels/slide1.xml.rels"));

    const textHex = isDark ? (luminance(lt1) > 0.65 ? lt1 : "#F8FAFC") : (luminance(dk1) < 0.35 ? dk1 : "#14171F");
    const mutedHex = isDark ? "rgba(248,250,252,0.72)" : "rgba(20,23,31,0.66)";
    const surfaceHex = isDark ? "rgba(255,255,255,0.08)" : (bgHex.toUpperCase() === "#FFFFFF" ? (lt2 || "#F6F7FA") : "#FFFFFF");
    const borderHex = isDark ? "rgba(255,255,255,0.18)" : "rgba(20,23,31,0.12)";

    const baseName = file.name.replace(/\.pptx$/i, "");
    const fontHead = majorFont
      ? `'${majorFont}', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif`
      : "'Noto Sans TC', 'Microsoft JhengHei', sans-serif";
    const fontBody = minorFont
      ? `'${minorFont}', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif`
      : "'Noto Sans TC', 'Microsoft JhengHei', sans-serif";

    const bgCss = bgImg
      ? `linear-gradient(${isDark ? "rgba(10,14,24,0.68),rgba(10,14,24,0.68)" : "rgba(255,255,255,0.78),rgba(255,255,255,0.78)"}), url("${bgImg}") center/cover no-repeat, ${bgHex}`
      : bgHex;

    const theme = {
      id: slugify(baseName),
      name: `${baseName.slice(0, 14)}（匯入模板）`,
      desc: `從 ${file.name} 自動抽取配色${bgImg ? "與母片底圖" : ""}`,
      category: "外部匯入",
      external: true,
      bg: bgHex,
      bgCss,
      surface: surfaceHex,
      surfaceCss: surfaceHex,
      text: textHex,
      muted: mutedHex,
      primary: accent1,
      accent: accent2,
      secondaryAccent: accent3,
      border: borderHex,
      fontHead,
      fontBody,
      dark: isDark,
      cardRadius: "16px",
      cardShadow: isDark ? "0 12px 32px rgba(0,0,0,0.35)" : "0 8px 24px rgba(15,23,42,0.07)",
      swatches: [bgHex, accent1, accent2],
      hasBgImage: !!bgImg
    };

    return {
      theme,
      stats: {
        source: file.name,
        isDark,
        hasBgImage: !!bgImg,
        colors: [bgHex, accent1, accent2, accent3],
        fonts: [majorFont || "預設標題字型", minorFont || "預設內文字型"]
      }
    };
  }

  root.SlideThemeExtractor = { extractThemeFromPptx };
})(typeof window !== "undefined" ? window : globalThis);
