#!/usr/bin/env node
/**
 * Slide Atelier — Genuine PPTX XML Scene-Graph Decomposer
 * Zero external npm packages (uses node:fs, node:path, node:zlib only).
 *
 * Parses real .pptx files in templates/_raw/, follows full OOXML inheritance
 * (slide -> slideLayout -> slideMaster -> theme), extracts backgrounds, vector
 * shapes (including grpSp transforms and custGeom -> SVG path), media images,
 * and semantic text slots with spatial clustering & pointIndex tagging.
 *
 * Outputs:
 *   - templates/<id>/scene.json   (UTF-8, no BOM)
 *   - templates/<id>/media/*      (extracted PNG/JPG/JPEG/WEBP/GIF/SVG)
 *   - templates/real-index.json   (catalog of all decomposed templates)
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..", "..");
const TEMPLATES_DIR = path.join(ROOT, "templates");
const RAW_DIR = path.join(TEMPLATES_DIR, "_raw");
const INDEX_PATH = path.join(TEMPLATES_DIR, "index.json");
const REAL_INDEX_PATH = path.join(TEMPLATES_DIR, "real-index.json");

const CANVAS_W = 1280;
const CANVAS_H = 720;
const EMU_PER_IN = 914400;
const EMU_PER_PT = 12700;
const EMU_PER_PX96 = 9525;

const PRIORITY_IDS = [
  "sc01411", "sc01664", "sc02090", "sc02326", "sc04018",
  "sc00091", "sc00213", "sc00217", "sc00224", "sc00240",
  "sc00258", "sc00282", "sc00293", "sc00322", "sc00333",
  "sc00342", "sc00393", "sc00455", "sc01006", "sc02852"
];

const TARGET_TEMPLATES = 120;
const MIN_SLIDES_PER_TEMPLATE = 5;

const SUPPORTED_IMG_EXT = new Set(["png", "jpg", "jpeg", "webp", "gif", "svg"]);

const BOILERPLATE_SLIDE_RE =
  /slidescarnival|slidesgo|credits\b|instructions?\s+for\s+use|how\s+to\s+use|editable\s+icon|free\s+resource|extra\s+resource|resource\s+page|design\s+resources|happy\s+designing|delete\s+this\s+(?:page|slide)|keep\s+this\s+(?:page|slide)|font(?:s)?\s+used|color\s+palette|typography\b|infographic\s+elements|diagrams?\s+and\s+infographics|use\s+these\s+(?:design\s+)?(?:icons?|elements?|illustrations?)|download\s+this\s+(?:presentation|template)|click\s+on\s+the\s+["']?(?:canva|share|file|download|more)|edit\s+in\s+canva|powerpoint\s+template|google\s+slides\s+template|business\s+model\s+canvas|thank(?:s|\s+you)\b|questions\?|contact\s+us|@gmail|https?:\/\/|presentation\s+template\s+uses|feel\s+free\s+to\s+use|do\s+not\s+distribute|attribution\s+required|flaticon|unsplash\.com|pexels\.com|freepik|canva\s+elements|graphic\s+resources/i;

const FOOTER_SLOT_RE =
  /canva\s+corporation|company\s+name|your\s+company|brand\s+name|www\.|page\s+\d+|^add\s+your|^slide\s+\d+|^©|\bcopyright\b|^[‹<]\s*#\s*[›>]$|^#$|^series\s+\d+$/i;

const OFFICE_DEFAULT_HEX = new Set(["#4F81BD", "#C0504D", "#9BBB59", "#8064A2", "#4BACC6", "#F79646", "#058DC7", "#50B432", "#ED561B", "#EDEF00", "#24CBE5", "#64E572"]);

// ---------------------------------------------------------------------------
// 1. Fast Lazy Pure-Node ZIP Reader
// ---------------------------------------------------------------------------
class ZipReader {
  constructor(filePath) {
    this.filePath = filePath;
    this.fd = fs.openSync(filePath, "r");
    this.size = fs.fstatSync(this.fd).size;
    this.entries = new Map();
    this._readCentralDirectory();
  }

  _readAt(offset, length) {
    const buf = Buffer.allocUnsafe(length);
    const bytesRead = fs.readSync(this.fd, buf, 0, length, offset);
    return bytesRead === length ? buf : buf.subarray(0, bytesRead);
  }

  _readCentralDirectory() {
    const maxTail = Math.min(this.size, 65557);
    const tailOffset = this.size - maxTail;
    const tail = this._readAt(tailOffset, maxTail);

    let eocdPos = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos === -1) {
      throw new Error(`Invalid ZIP (EOCD not found): ${this.filePath}`);
    }

    let totalEntries = tail.readUInt16LE(eocdPos + 10);
    let cdSize = tail.readUInt32LE(eocdPos + 12);
    let cdOffset = tail.readUInt32LE(eocdPos + 16);

    // Handle ZIP64 if needed
    if (totalEntries === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) {
      if (eocdPos >= 20 && tail.readUInt32LE(eocdPos - 20) === 0x07064b50) {
        const z64Off = Number(tail.readBigUInt64LE(eocdPos - 12));
        const z64 = this._readAt(z64Off, 56);
        if (z64.readUInt32LE(0) === 0x06064b50) {
          totalEntries = Number(z64.readBigUInt64LE(32));
          cdSize = Number(z64.readBigUInt64LE(40));
          cdOffset = Number(z64.readBigUInt64LE(48));
        }
      }
    }

    const cdBuf = this._readAt(cdOffset, cdSize);
    let p = 0;
    while (p + 46 <= cdBuf.length) {
      if (cdBuf.readUInt32LE(p) !== 0x02014b50) break;
      const method = cdBuf.readUInt16LE(p + 10);
      const compSize = cdBuf.readUInt32LE(p + 20);
      const uncompSize = cdBuf.readUInt32LE(p + 24);
      const nameLen = cdBuf.readUInt16LE(p + 28);
      const extraLen = cdBuf.readUInt16LE(p + 30);
      const commentLen = cdBuf.readUInt16LE(p + 32);
      const localOffset = cdBuf.readUInt32LE(p + 42);
      const name = cdBuf.toString("utf8", p + 46, p + 46 + nameLen).replace(/\\/g, "/");

      if (!name.endsWith("/")) {
        this.entries.set(name, {
          name,
          method,
          compSize,
          uncompSize,
          localOffset
        });
      }
      p += 46 + nameLen + extraLen + commentLen;
    }
  }

  has(entryPath) {
    return this.entries.has(entryPath);
  }

  list() {
    return Array.from(this.entries.keys());
  }

  readBuffer(entryPath) {
    const e = this.entries.get(entryPath);
    if (!e) return null;
    const lh = this._readAt(e.localOffset, 30);
    if (lh.length < 30 || lh.readUInt32LE(0) !== 0x04034b50) return null;
    const nameLen = lh.readUInt16LE(26);
    const extraLen = lh.readUInt16LE(28);
    const dataOffset = e.localOffset + 30 + nameLen + extraLen;
    const raw = this._readAt(dataOffset, e.compSize);
    if (e.method === 0) return raw;
    if (e.method === 8) return zlib.inflateRawSync(raw);
    throw new Error(`Unsupported ZIP method ${e.method} for ${entryPath}`);
  }

  readText(entryPath) {
    const buf = this.readBuffer(entryPath);
    return buf ? buf.toString("utf8") : null;
  }

  close() {
    if (this.fd !== null) {
      fs.closeSync(this.fd);
      this.fd = null;
    }
  }
}

// ---------------------------------------------------------------------------
// 2. Lightweight Spec-Compliant XML Parser
// ---------------------------------------------------------------------------
function decodeEntities(str) {
  if (!str || !str.includes("&")) return str;
  return str.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, ent) => {
    if (ent === "amp") return "&";
    if (ent === "lt") return "<";
    if (ent === "gt") return ">";
    if (ent === "quot") return '"';
    if (ent === "apos") return "'";
    if (ent[0] === "#") {
      const code = ent[1] === "x" ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    }
    return _;
  });
}

function parseXml(xml) {
  const root = { tag: "#root", local: "#root", attrs: {}, children: [], text: "" };
  const stack = [root];
  const len = xml.length;
  let i = 0;

  while (i < len) {
    const lt = xml.indexOf("<", i);
    if (lt === -1) {
      const txt = xml.slice(i);
      if (txt) stack[stack.length - 1].text += decodeEntities(txt);
      break;
    }
    if (lt > i) {
      const txt = xml.slice(i, lt);
      if (txt) stack[stack.length - 1].text += decodeEntities(txt);
    }

    if (xml.startsWith("<!--", lt)) {
      const end = xml.indexOf("-->", lt + 4);
      i = end === -1 ? len : end + 3;
      continue;
    }
    if (xml.startsWith("<![CDATA[", lt)) {
      const end = xml.indexOf("]]>", lt + 9);
      const data = end === -1 ? xml.slice(lt + 9) : xml.slice(lt + 9, end);
      stack[stack.length - 1].text += data;
      i = end === -1 ? len : end + 3;
      continue;
    }
    if (xml.startsWith("<?", lt) || xml.startsWith("<!", lt)) {
      const end = xml.indexOf(">", lt + 2);
      i = end === -1 ? len : end + 1;
      continue;
    }

    const gt = xml.indexOf(">", lt + 1);
    if (gt === -1) break;

    if (xml[lt + 1] === "/") {
      if (stack.length > 1) stack.pop();
      i = gt + 1;
      continue;
    }

    const selfClose = xml[gt - 1] === "/";
    const inside = xml.slice(lt + 1, selfClose ? gt - 1 : gt);

    // Extract tag name
    let sp = 0;
    while (sp < inside.length && inside.charCodeAt(sp) > 32) sp++;
    const tag = inside.slice(0, sp);
    const colon = tag.indexOf(":");
    const local = colon === -1 ? tag : tag.slice(colon + 1);

    const attrs = {};
    let ap = sp;
    while (ap < inside.length) {
      while (ap < inside.length && inside.charCodeAt(ap) <= 32) ap++;
      if (ap >= inside.length) break;
      const eq = inside.indexOf("=", ap);
      if (eq === -1) break;
      const key = inside.slice(ap, eq).trim();
      ap = eq + 1;
      while (ap < inside.length && inside.charCodeAt(ap) <= 32) ap++;
      const quote = inside[ap];
      if (quote === '"' || quote === "'") {
        const endQ = inside.indexOf(quote, ap + 1);
        if (endQ === -1) break;
        attrs[key] = decodeEntities(inside.slice(ap + 1, endQ));
        ap = endQ + 1;
      } else {
        let endV = ap;
        while (endV < inside.length && inside.charCodeAt(endV) > 32) endV++;
        attrs[key] = decodeEntities(inside.slice(ap, endV));
        ap = endV;
      }
    }

    const node = { tag, local, attrs, children: [], text: "" };
    stack[stack.length - 1].children.push(node);
    if (!selfClose) stack.push(node);
    i = gt + 1;
  }
  return root;
}

function child(node, localName) {
  if (!node || !node.children) return null;
  for (const c of node.children) {
    if (c.local === localName) return c;
  }
  return null;
}

function children(node, localName) {
  if (!node || !node.children) return [];
  if (!localName) return node.children;
  return node.children.filter((c) => c.local === localName);
}

function findDescendant(node, localName) {
  if (!node || !node.children) return null;
  for (const c of node.children) {
    if (c.local === localName) return c;
    const hit = findDescendant(c, localName);
    if (hit) return hit;
  }
  return null;
}

function findDescendants(node, localName, out = []) {
  if (!node || !node.children) return out;
  for (const c of node.children) {
    if (c.local === localName) out.push(c);
    findDescendants(c, localName, out);
  }
  return out;
}

function parseRels(zip, relsPath) {
  const map = new Map();
  const xml = zip.readText(relsPath);
  if (!xml) return map;
  const doc = parseXml(xml);
  for (const rel of findDescendants(doc, "Relationship")) {
    const id = rel.attrs.Id;
    const target = rel.attrs.Target || "";
    const type = rel.attrs.Type || "";
    const mode = rel.attrs.TargetMode || "";
    if (id && target && mode !== "External") {
      map.set(id, { target, type });
    }
  }
  return map;
}

function resolveTarget(baseDir, target) {
  if (!target) return null;
  if (target.startsWith("/")) return target.slice(1);
  return path.posix.normalize(path.posix.join(baseDir, target));
}

function getRelAttr(node, name) {
  if (!node || !node.attrs) return null;
  return node.attrs[`r:${name}`] || node.attrs[name] || null;
}

// ---------------------------------------------------------------------------
// 3. OOXML Color Utilities (lumMod, lumOff, tint, shade, alpha, gradFill)
// ---------------------------------------------------------------------------
const PRESET_COLORS = {
  black: "#000000", white: "#FFFFFF", red: "#FF0000", green: "#008000",
  blue: "#0000FF", yellow: "#FFFF00", cyan: "#00FFFF", magenta: "#FF00FF",
  gray: "#808080", grey: "#808080", darkGray: "#A9A9A9", lightGray: "#D3D3D3",
  ltGray: "#D3D3D3", dkGray: "#A9A9A9", medGray: "#808080",
  silver: "#C0C0C0", navy: "#000080", teal: "#008080", purple: "#800080",
  orange: "#FFA500", brown: "#A52A2A", pink: "#FFC0CB", gold: "#FFD700",
  maroon: "#800000", olive: "#808000", lime: "#00FF00", aqua: "#00FFFF"
};

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp255(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function hexToRgb(hex) {
  const h = String(hex || "#000000").replace("#", "");
  if (h.length !== 6) return { r: 0, g: 0, b: 0 };
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16)
  };
}

function rgbToHex(r, g, b) {
  return (
    "#" +
    clamp255(r).toString(16).padStart(2, "0") +
    clamp255(g).toString(16).padStart(2, "0") +
    clamp255(b).toString(16).padStart(2, "0")
  ).toUpperCase();
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }
  return { h, s, l };
}

function hslToRgb(h, s, l) {
  h = ((h % 1) + 1) % 1;
  s = clamp01(s);
  l = clamp01(l);
  if (s === 0) {
    const v = l * 255;
    return { r: v, g: v, b: v };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return {
    r: hue2rgb(h + 1 / 3) * 255,
    g: hue2rgb(h) * 255,
    b: hue2rgb(h - 1 / 3) * 255
  };
}

function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const lin = (c) => {
    const n = c / 255;
    return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function colorSaturation(hex) {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHsl(r, g, b).s;
}

function hexDistance(a, b) {
  const c1 = hexToRgb(a), c2 = hexToRgb(b);
  return Math.hypot(c1.r - c2.r, c1.g - c2.g, c1.b - c2.b);
}

function parseColorFromContainer(container, clrScheme, clrMap) {
  if (!container) return null;
  const clrNode =
    child(container, "srgbClr") ||
    child(container, "schemeClr") ||
    child(container, "sysClr") ||
    child(container, "prstClr") ||
    child(container, "hslClr");
  if (!clrNode) return null;

  let hex = null;
  if (clrNode.local === "srgbClr") {
    const val = (clrNode.attrs.val || "").replace(/[^0-9a-fA-F]/g, "");
    if (val.length === 6) hex = "#" + val.toUpperCase();
  } else if (clrNode.local === "sysClr") {
    const val = (clrNode.attrs.lastClr || clrNode.attrs.val || "").replace(/[^0-9a-fA-F]/g, "");
    if (val.length === 6) hex = "#" + val.toUpperCase();
  } else if (clrNode.local === "prstClr") {
    hex = PRESET_COLORS[clrNode.attrs.val] || null;
  } else if (clrNode.local === "hslClr") {
    const h = (parseFloat(clrNode.attrs.hue || "0") / 60000) / 360;
    const s = parseFloat(clrNode.attrs.sat || "0") / 100000;
    const l = parseFloat(clrNode.attrs.lum || "0") / 100000;
    const rgb = hslToRgb(h, s, l);
    hex = rgbToHex(rgb.r, rgb.g, rgb.b);
  } else if (clrNode.local === "schemeClr") {
    let key = clrNode.attrs.val || "";
    const alias = {
      bg1: clrMap?.bg1 || "lt1",
      bg2: clrMap?.bg2 || "lt2",
      tx1: clrMap?.tx1 || "dk1",
      tx2: clrMap?.tx2 || "dk2"
    };
    if (alias[key]) key = alias[key];
    else if (clrMap && clrMap[key]) key = clrMap[key];
    hex = clrScheme?.[key] || clrScheme?.dk1 || "#000000";
  }

  if (!hex) return null;

  let { r, g, b } = hexToRgb(hex);
  let alpha = 1;

  for (const mod of clrNode.children) {
    const val = parseFloat(mod.attrs.val || "0") / 100000;
    if (mod.local === "alpha") {
      alpha = clamp01(val);
    } else if (mod.local === "alphaMod") {
      alpha = clamp01(alpha * val);
    } else if (mod.local === "alphaOff") {
      alpha = clamp01(alpha + val);
    } else if (mod.local === "lumMod" || mod.local === "lumOff" || mod.local === "satMod" || mod.local === "satOff" || mod.local === "hueMod") {
      const hsl = rgbToHsl(r, g, b);
      if (mod.local === "lumMod") hsl.l = clamp01(hsl.l * val);
      else if (mod.local === "lumOff") hsl.l = clamp01(hsl.l + val);
      else if (mod.local === "satMod") hsl.s = clamp01(hsl.s * val);
      else if (mod.local === "satOff") hsl.s = clamp01(hsl.s + val);
      else if (mod.local === "hueMod") hsl.h = (hsl.h * val) % 1;
      const rgb = hslToRgb(hsl.h, hsl.s, hsl.l);
      r = rgb.r; g = rgb.g; b = rgb.b;
    } else if (mod.local === "tint") {
      // Blend toward white (val = 0..1 of original retained in OOXML tint? No: OOXML tint = amount of original, 1-val toward white)
      r = r * val + 255 * (1 - val);
      g = g * val + 255 * (1 - val);
      b = b * val + 255 * (1 - val);
    } else if (mod.local === "shade") {
      r = r * val;
      g = g * val;
      b = b * val;
    } else if (mod.local === "inv") {
      r = 255 - r; g = 255 - g; b = 255 - b;
    }
  }

  return { hex: rgbToHex(r, g, b), alpha: Math.round(alpha * 1000) / 1000 };
}

function parseGradFill(gradNode, clrScheme, clrMap) {
  if (!gradNode) return null;
  const gsLst = child(gradNode, "gsLst");
  if (!gsLst) return null;
  const stops = [];
  for (const gs of children(gsLst, "gs")) {
    const pos = clamp01(parseFloat(gs.attrs.pos || "0") / 100000);
    const clr = parseColorFromContainer(gs, clrScheme, clrMap);
    if (!clr) continue;
    let cssClr = clr.hex;
    if (clr.alpha < 0.99) {
      const { r, g, b } = hexToRgb(clr.hex);
      cssClr = `rgba(${r},${g},${b},${clr.alpha.toFixed(2)})`;
    }
    stops.push({ pos, hex: clr.hex, alpha: clr.alpha, cssClr });
  }
  if (stops.length < 2) return null;
  stops.sort((a, b) => a.pos - b.pos);

  const lin = child(gradNode, "lin");
  let cssDeg = 135;
  if (lin && lin.attrs.ang !== undefined) {
    const ooxmlDeg = parseFloat(lin.attrs.ang) / 60000;
    cssDeg = Math.round(((ooxmlDeg + 90) % 360 + 360) % 360);
  }
  const css = `linear-gradient(${cssDeg}deg, ${stops.map((s) => `${s.cssClr} ${Math.round(s.pos * 100)}%`).join(", ")})`;
  const avgAlpha = stops.reduce((acc, s) => acc + s.alpha, 0) / stops.length;
  return { css, firstColor: stops[0].hex, lastColor: stops[stops.length - 1].hex, alpha: Math.round(avgAlpha * 1000) / 1000 };
}

function parseTheme(zip, themePath) {
  const defaults = {
    clrScheme: {
      dk1: "#000000", lt1: "#FFFFFF", dk2: "#1F2937", lt2: "#F3F4F6",
      accent1: "#2563EB", accent2: "#0D9488", accent3: "#F59E0B",
      accent4: "#EF4444", accent5: "#8B5CF6", accent6: "#EC4899",
      hlink: "#2563EB", folHlink: "#7C3AED"
    },
    majorFont: "Arial",
    minorFont: "Arial"
  };
  const xml = zip.readText(themePath);
  if (!xml) return defaults;
  const doc = parseXml(xml);
  const clrSchemeNode = findDescendant(doc, "clrScheme");
  if (clrSchemeNode) {
    for (const c of clrSchemeNode.children) {
      const parsed = parseColorFromContainer(c, defaults.clrScheme, {});
      if (parsed) defaults.clrScheme[c.local] = parsed.hex;
    }
  }
  const fontScheme = findDescendant(doc, "fontScheme");
  if (fontScheme) {
    const maj = child(child(fontScheme, "majorFont"), "latin");
    const min = child(child(fontScheme, "minorFont"), "latin");
    if (maj?.attrs?.typeface && !maj.attrs.typeface.startsWith("+")) defaults.majorFont = maj.attrs.typeface;
    if (min?.attrs?.typeface && !min.attrs.typeface.startsWith("+")) defaults.minorFont = min.attrs.typeface;
  }
  return defaults;
}

function parseClrMap(node) {
  const map = { bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2", accent1: "accent1", accent2: "accent2", accent3: "accent3", accent4: "accent4", accent5: "accent5", accent6: "accent6", hlink: "hlink", folHlink: "folHlink" };
  if (!node) return map;
  for (const k of Object.keys(map)) {
    if (node.attrs[k]) map[k] = node.attrs[k];
  }
  return map;
}

// ---------------------------------------------------------------------------
// 4. Geometry, Group Transform & Custom Path Conversion
// ---------------------------------------------------------------------------
function num(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

function identityXfrm() {
  return { sx: 1, sy: 1, tx: 0, ty: 0, rot: 0, flipH: false, flipV: false };
}

function readXfrm(xfrmNode) {
  if (!xfrmNode) return null;
  const off = child(xfrmNode, "off");
  const ext = child(xfrmNode, "ext");
  if (!off || !ext) return null;
  const chOff = child(xfrmNode, "chOff");
  const chExt = child(xfrmNode, "chExt");
  return {
    x: num(off.attrs.x, 0),
    y: num(off.attrs.y, 0),
    cx: num(ext.attrs.cx, 0),
    cy: num(ext.attrs.cy, 0),
    chX: chOff ? num(chOff.attrs.x, 0) : 0,
    chY: chOff ? num(chOff.attrs.y, 0) : 0,
    chCx: chExt ? num(chExt.attrs.cx, 0) : 0,
    chCy: chExt ? num(chExt.attrs.cy, 0) : 0,
    rot: xfrmNode.attrs.rot ? num(xfrmNode.attrs.rot, 0) / 60000 : 0,
    flipH: xfrmNode.attrs.flipH === "1" || xfrmNode.attrs.flipH === "true",
    flipV: xfrmNode.attrs.flipV === "1" || xfrmNode.attrs.flipV === "true"
  };
}

function applyParentXfrm(box, stack) {
  let { x, y, cx, cy, rot, flipH, flipV } = box;
  for (let i = stack.length - 1; i >= 0; i--) {
    const g = stack[i];
    if (g.chCx > 0 && g.chCy > 0) {
      const sx = g.cx / g.chCx;
      const sy = g.cy / g.chCy;
      if (g.flipH) {
        x = g.chX + g.chCx - (x - g.chX) - cx;
        flipH = !flipH;
      }
      if (g.flipV) {
        y = g.chY + g.chCy - (y - g.chY) - cy;
        flipV = !flipV;
      }
      x = g.x + (x - g.chX) * sx;
      y = g.y + (y - g.chY) * sy;
      cx = cx * sx;
      cy = cy * sy;
    }
    rot = rot + g.rot;
  }
  return { x, y, cx, cy, rot: ((rot % 360) + 360) % 360, flipH, flipV };
}

function mapPrstGeom(prst, w, h, avLst) {
  const p = String(prst || "rect");
  let geom = "rect";
  let rx = 0;

  if (p === "roundRect" || p === "round1Rect" || p === "round2SameRect" || p === "round2DiagRect" || p === "snipRoundRect" || p === "snip1Rect" || p === "snip2SameRect") {
    geom = "roundRect";
    let adj = 16667;
    if (avLst) {
      const gd = child(avLst, "gd");
      if (gd?.attrs?.fmla && gd.attrs.fmla.startsWith("val ")) {
        const parsed = parseFloat(gd.attrs.fmla.slice(4));
        if (Number.isFinite(parsed)) adj = Math.max(0, Math.min(50000, parsed));
      }
    }
    rx = round1(Math.min(w, h) * (adj / 100000));
  } else if (p === "ellipse" || p === "oval" || p === "pie" || p === "chord" || p === "donut" || p === "arc") {
    geom = "ellipse";
  } else if (p === "triangle" || p === "rtTriangle" || p === "isoscelesTriangle") {
    geom = "triangle";
  } else if (p === "rightArrow" || p === "leftArrow" || p === "upArrow" || p === "downArrow" || p === "homePlate" || p === "pentagon" || p === "stripedRightArrow" || p === "notchedRightArrow" || p === "bentArrow" || p === "leftRightArrow") {
    geom = "rightArrow";
  } else if (p === "chevron") {
    geom = "chevron";
  } else if (p === "diamond" || p === "parallelogram" || p === "trapezoid") {
    geom = "diamond";
  } else if (p === "hexagon" || p === "octagon" || p === "heptagon" || p === "decagon" || p === "dodecagon") {
    geom = "hexagon";
  } else if (p === "line" || p.startsWith("straightConnector") || p.startsWith("bentConnector") || p.startsWith("curvedConnector")) {
    geom = "line";
  } else if (p === "flowChartConnector") {
    geom = "ellipse";
  } else if (p === "flowChartDecision") {
    geom = "diamond";
  } else if (p === "flowChartTerminator") {
    geom = "roundRect";
    rx = round1(Math.min(w, h) * 0.5);
  }
  return { geom, rx };
}

function buildCustGeomSvg(custGeom, rawCx, rawCy) {
  const pathLst = child(custGeom, "pathLst");
  if (!pathLst) return null;
  const gdMap = new Map();
  const gdLst = child(custGeom, "gdLst");
  if (gdLst) {
    for (const gd of children(gdLst, "gd")) {
      const name = gd.attrs.name;
      const fmla = gd.attrs.fmla || "";
      if (name && fmla.startsWith("val ")) {
        const v = Number(fmla.slice(4));
        if (Number.isFinite(v)) gdMap.set(name, v);
      }
    }
  }

  const paths = children(pathLst, "path");
  if (!paths.length) return null;

  let baseW = num(paths[0].attrs.w, rawCx) || rawCx || 1000;
  let baseH = num(paths[0].attrs.h, rawCy) || rawCy || 1000;
  if (baseW <= 0 || baseH <= 0) return null;

  // Normalize viewBox to ~1000 on larger dimension to keep JSON compact
  const targetMax = 1000;
  const norm = targetMax / Math.max(baseW, baseH);
  const vbW = Math.max(1, Math.round(baseW * norm * 10) / 10);
  const vbH = Math.max(1, Math.round(baseH * norm * 10) / 10);

  const resolveCoord = (v, isX) => {
    if (v === undefined || v === null) return 0;
    const n = Number(v);
    if (Number.isFinite(n)) return n;
    if (gdMap.has(v)) return gdMap.get(v);
    if (v === "w" || v === "r") return baseW;
    if (v === "h" || v === "b") return baseH;
    if (v === "hc") return baseW / 2;
    if (v === "vc") return baseH / 2;
    if (v === "l" || v === "t") return 0;
    return isX ? 0 : 0;
  };

  const parts = [];
  let hasFill = true;
  for (const pNode of paths) {
    if (pNode.attrs.fill === "none") hasFill = false;
    const pw = num(pNode.attrs.w, baseW) || baseW;
    const ph = num(pNode.attrs.h, baseH) || baseH;
    const sx = (baseW / pw) * norm;
    const sy = (baseH / ph) * norm;
    const fmt = (val, isX) => {
      const c = resolveCoord(val, isX) * (isX ? sx : sy);
      return Number.isFinite(c) ? String(round1(c)) : "0";
    };

    let curX = 0, curY = 0;
    for (const cmd of pNode.children) {
      if (cmd.local === "moveTo") {
        const pt = child(cmd, "pt");
        if (!pt) continue;
        curX = resolveCoord(pt.attrs.x, true) * sx;
        curY = resolveCoord(pt.attrs.y, false) * sy;
        parts.push(`M${round1(curX)} ${round1(curY)}`);
      } else if (cmd.local === "lnTo") {
        const pt = child(cmd, "pt");
        if (!pt) continue;
        curX = resolveCoord(pt.attrs.x, true) * sx;
        curY = resolveCoord(pt.attrs.y, false) * sy;
        parts.push(`L${round1(curX)} ${round1(curY)}`);
      } else if (cmd.local === "cubicBezTo") {
        const pts = children(cmd, "pt");
        if (pts.length < 3) continue;
        parts.push(
          `C${fmt(pts[0].attrs.x, true)} ${fmt(pts[0].attrs.y, false)} ` +
          `${fmt(pts[1].attrs.x, true)} ${fmt(pts[1].attrs.y, false)} ` +
          `${fmt(pts[2].attrs.x, true)} ${fmt(pts[2].attrs.y, false)}`
        );
        curX = resolveCoord(pts[2].attrs.x, true) * sx;
        curY = resolveCoord(pts[2].attrs.y, false) * sy;
      } else if (cmd.local === "quadBezTo") {
        const pts = children(cmd, "pt");
        if (pts.length < 2) continue;
        parts.push(
          `Q${fmt(pts[0].attrs.x, true)} ${fmt(pts[0].attrs.y, false)} ` +
          `${fmt(pts[1].attrs.x, true)} ${fmt(pts[1].attrs.y, false)}`
        );
        curX = resolveCoord(pts[1].attrs.x, true) * sx;
        curY = resolveCoord(pts[1].attrs.y, false) * sy;
      } else if (cmd.local === "arcTo") {
        const wR = resolveCoord(cmd.attrs.wR, true) * sx;
        const hR = resolveCoord(cmd.attrs.hR, false) * sy;
        const stAng = (num(cmd.attrs.stAng, 0) / 60000) * (Math.PI / 180);
        const swAng = (num(cmd.attrs.swAng, 0) / 60000) * (Math.PI / 180);
        if (wR > 0 && hR > 0 && Math.abs(swAng) > 0.001) {
          const cx0 = curX - wR * Math.cos(stAng);
          const cy0 = curY - hR * Math.sin(stAng);
          const endAng = stAng + swAng;
          const ex = cx0 + wR * Math.cos(endAng);
          const ey = cy0 + hR * Math.sin(endAng);
          const largeArc = Math.abs(swAng) > Math.PI ? 1 : 0;
          const sweep = swAng >= 0 ? 1 : 0;
          parts.push(`A${round1(wR)} ${round1(hR)} 0 ${largeArc} ${sweep} ${round1(ex)} ${round1(ey)}`);
          curX = ex; curY = ey;
        }
      } else if (cmd.local === "close") {
        parts.push("Z");
      }
    }
  }

  const d = parts.join("");
  if (!d || d.length < 4 || d.length > 8000) return null;
  return { svgPath: d, vbW, vbH, pathNoFill: !hasFill };
}

// ---------------------------------------------------------------------------
// 5. Text Extraction & Placeholder Style Inheritance
// ---------------------------------------------------------------------------
function extractLstStyleMap(lstStyle) {
  const levels = {};
  if (!lstStyle) return levels;
  for (let lv = 1; lv <= 9; lv++) {
    const pPr = child(lstStyle, `lvl${lv}pPr`);
    if (!pPr) continue;
    const defRPr = child(pPr, "defRPr");
    levels[lv - 1] = {
      align: pPr.attrs.algn || null,
      fontSizePt: defRPr?.attrs?.sz ? parseFloat(defRPr.attrs.sz) / 100 : null,
      bold: defRPr?.attrs?.b !== undefined ? defRPr.attrs.b === "1" || defRPr.attrs.b === "true" : null,
      solidFill: defRPr ? child(defRPr, "solidFill") : null,
      fontFamily: defRPr ? child(defRPr, "latin")?.attrs?.typeface || null : null
    };
  }
  return levels;
}

function getPhKey(nvSpPr) {
  const ph = findDescendant(nvSpPr, "ph");
  if (!ph) return null;
  return {
    type: ph.attrs.type || "body",
    idx: ph.attrs.idx !== undefined ? String(ph.attrs.idx) : ""
  };
}

function collectPlaceholders(doc) {
  const byTypeIdx = new Map();
  const byType = new Map();
  const byIdx = new Map();
  if (!doc) return { byTypeIdx, byType, byIdx };
  for (const sp of findDescendants(doc, "sp")) {
    const nvSpPr = child(sp, "nvSpPr");
    const ph = getPhKey(nvSpPr);
    if (!ph) continue;
    const spPr = child(sp, "spPr");
    const xfrm = spPr ? readXfrm(child(spPr, "xfrm")) : null;
    const txBody = child(sp, "txBody");
    const bodyPr = txBody ? child(txBody, "bodyPr") : null;
    const lstStyle = txBody ? extractLstStyleMap(child(txBody, "lstStyle")) : {};
    const entry = { ph, xfrm, anchor: bodyPr?.attrs?.anchor || null, lstStyle };
    byTypeIdx.set(`${ph.type}|${ph.idx}`, entry);
    if (!byType.has(ph.type)) byType.set(ph.type, entry);
    if (ph.idx && !byIdx.has(ph.idx)) byIdx.set(ph.idx, entry);
  }
  return { byTypeIdx, byType, byIdx };
}

function mapAlign(algn) {
  if (algn === "ctr") return "center";
  if (algn === "r") return "right";
  if (algn === "just" || algn === "dist") return "left";
  return "left";
}

function mapVAnchor(anchor) {
  if (anchor === "ctr") return "middle";
  if (anchor === "b") return "bottom";
  return "top";
}

function extractTxInfo(sp, ph, layoutPhs, masterPhs, txStyles, clrScheme, clrMap, themeFonts, fontScale) {
  const txBody = child(sp, "txBody");
  if (!txBody) return null;

  const paras = children(txBody, "p");
  const lines = [];
  let firstFontSizePt = null;
  let firstBold = null;
  let firstColor = null;
  let firstAlign = null;
  let firstFontFamily = null;
  let firstLvl = 0;

  // Locate inherited placeholder styles
  let layoutPh = null, masterPh = null;
  if (ph) {
    const k = `${ph.type}|${ph.idx}`;
    layoutPh = layoutPhs.byTypeIdx.get(k) || (ph.idx ? layoutPhs.byIdx.get(ph.idx) : null) || layoutPhs.byType.get(ph.type) || null;
    masterPh = masterPhs.byTypeIdx.get(k) || (ph.idx ? masterPhs.byIdx.get(ph.idx) : null) || masterPhs.byType.get(ph.type) || null;
  }

  let masterTxStyle = txStyles?.other || {};
  if (ph) {
    if (ph.type === "title" || ph.type === "ctrTitle") masterTxStyle = txStyles?.title || {};
    else if (ph.type === "body" || ph.type === "subTitle" || ph.type === "obj") masterTxStyle = txStyles?.body || {};
  }

  const shapeLst = extractLstStyleMap(child(txBody, "lstStyle"));
  const bodyPr = child(txBody, "bodyPr");
  const vAnchor = mapVAnchor(bodyPr?.attrs?.anchor || layoutPh?.anchor || masterPh?.anchor || "t");

  for (const p of paras) {
    const pPr = child(p, "pPr");
    const lvl = pPr?.attrs?.lvl ? parseInt(pPr.attrs.lvl, 10) : 0;
    if (firstAlign === null && pPr?.attrs?.algn) firstAlign = pPr.attrs.algn;

    let lineText = "";
    for (const r of p.children) {
      if (r.local === "r") {
        const tNode = child(r, "t");
        const txt = tNode ? tNode.text : "";
        if (!txt) continue;
        lineText += txt;
        if (txt.trim().length > 0 && firstFontSizePt === null) {
          firstLvl = lvl;
          const rPr = child(r, "rPr");
          if (rPr?.attrs?.sz) firstFontSizePt = parseFloat(rPr.attrs.sz) / 100;
          if (rPr?.attrs?.b !== undefined) firstBold = rPr.attrs.b === "1" || rPr.attrs.b === "true";
          if (rPr) {
            const sf = child(rPr, "solidFill");
            if (sf) {
              const c = parseColorFromContainer(sf, clrScheme, clrMap);
              if (c) firstColor = c.hex;
            }
            const lat = child(rPr, "latin");
            if (lat?.attrs?.typeface) firstFontFamily = lat.attrs.typeface;
          }
        } else if (txt.trim().length > 0) {
          const rPr = child(r, "rPr");
          if (firstBold === null && rPr?.attrs?.b !== undefined) {
            firstBold = rPr.attrs.b === "1" || rPr.attrs.b === "true";
          }
          if (!firstColor && rPr) {
            const sf = child(rPr, "solidFill");
            if (sf) {
              const c = parseColorFromContainer(sf, clrScheme, clrMap);
              if (c) firstColor = c.hex;
            }
          }
          if (!firstFontFamily && rPr) {
            const lat = child(rPr, "latin");
            if (lat?.attrs?.typeface) firstFontFamily = lat.attrs.typeface;
          }
        }
      } else if (r.local === "br") {
        lineText += " ";
      } else if (r.local === "fld") {
        const tNode = child(r, "t");
        if (tNode?.text) lineText += tNode.text;
      }
    }
    const cleaned = lineText.replace(/\s+/g, " ").trim();
    if (cleaned) lines.push(cleaned);
  }

  const sampleText = lines.join(" ").trim();
  if (!sampleText) return null;

  // Inheritance cascade: shape run -> shape lstStyle -> layout ph -> master ph -> master txStyle
  const styleSources = [
    shapeLst[firstLvl] || shapeLst[0],
    layoutPh?.lstStyle?.[firstLvl] || layoutPh?.lstStyle?.[0],
    masterPh?.lstStyle?.[firstLvl] || masterPh?.lstStyle?.[0],
    masterTxStyle[firstLvl] || masterTxStyle[0]
  ].filter(Boolean);

  for (const src of styleSources) {
    if (firstFontSizePt === null && src.fontSizePt) firstFontSizePt = src.fontSizePt;
    if (firstBold === null && src.bold !== null) firstBold = src.bold;
    if (!firstColor && src.solidFill) {
      const c = parseColorFromContainer(src.solidFill, clrScheme, clrMap);
      if (c) firstColor = c.hex;
    }
    if (!firstAlign && src.align) firstAlign = src.align;
    if (!firstFontFamily && src.fontFamily) firstFontFamily = src.fontFamily;
  }

  if (firstFontFamily === "+mj-lt") firstFontFamily = themeFonts.majorFont;
  else if (firstFontFamily === "+mn-lt") firstFontFamily = themeFonts.minorFont;
  if (!firstFontFamily) firstFontFamily = (ph?.type === "title" || ph?.type === "ctrTitle") ? themeFonts.majorFont : themeFonts.minorFont;

  const pt = firstFontSizePt || (ph?.type === "title" || ph?.type === "ctrTitle" ? 36 : 16);
  const px = Math.max(11, Math.min(92, Math.round(pt * (96 / 72) * fontScale)));

  return {
    sampleText: sampleText.slice(0, 260),
    fontSize: px,
    bold: Boolean(firstBold),
    color: firstColor || null,
    align: mapAlign(firstAlign),
    vAnchor,
    fontFamily: firstFontFamily || "Arial",
    phType: ph?.type || null,
    layoutXfrm: layoutPh?.xfrm || masterPh?.xfrm || null
  };
}

// ---------------------------------------------------------------------------
// 6. Media Extraction & Caching
// ---------------------------------------------------------------------------
function makeMediaExtractor(zip, templateId, outMediaDir) {
  const saved = new Map(); // mediaPath -> relative src
  let counter = 0;

  return function extract(mediaPath) {
    if (!mediaPath) return null;
    if (saved.has(mediaPath)) return saved.get(mediaPath);
    const ext = path.posix.extname(mediaPath).slice(1).toLowerCase();
    if (!SUPPORTED_IMG_EXT.has(ext)) return null;
    const buf = zip.readBuffer(mediaPath);
    if (!buf || buf.length < 100) return null;

    if (!fs.existsSync(outMediaDir)) {
      fs.mkdirSync(outMediaDir, { recursive: true });
    }
    counter++;
    const base = path.posix.basename(mediaPath, path.posix.extname(mediaPath)).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "img";
    const filename = `${base}-${counter}.${ext}`;
    const absPath = path.join(outMediaDir, filename);
    fs.writeFileSync(absPath, buf);
    const relSrc = `templates/${templateId}/media/${filename}`;
    saved.set(mediaPath, relSrc);
    return relSrc;
  };
}

// ---------------------------------------------------------------------------
// 7. Parse Slide Background
// ---------------------------------------------------------------------------
function parseBgNode(bgNode, rels, relBaseDir, clrScheme, clrMap, extractMedia) {
  if (!bgNode) return null;
  const bgPr = child(bgNode, "bgPr");
  if (bgPr) {
    const sf = child(bgPr, "solidFill");
    if (sf) {
      const c = parseColorFromContainer(sf, clrScheme, clrMap);
      if (c) return { type: "solid", color: c.hex };
    }
    const gf = child(bgPr, "gradFill");
    if (gf) {
      const g = parseGradFill(gf, clrScheme, clrMap);
      if (g) return { type: "gradient", color: g.firstColor, css: g.css };
    }
    const bf = child(bgPr, "blipFill");
    if (bf) {
      const blip = child(bf, "blip");
      const rid = blip ? getRelAttr(blip, "embed") : null;
      if (rid && rels.has(rid)) {
        const mediaPath = resolveTarget(relBaseDir, rels.get(rid).target);
        const src = extractMedia(mediaPath);
        if (src) {
          return { type: "image", src, color: clrScheme.lt1 || "#FFFFFF" };
        }
      }
    }
  }
  const bgRef = child(bgNode, "bgRef");
  if (bgRef) {
    const c = parseColorFromContainer(bgRef, clrScheme, clrMap);
    if (c) return { type: "solid", color: c.hex };
  }
  return null;
}

// ---------------------------------------------------------------------------
// 8. Parse spTree recursively (shapes, connectors, images, text slots)
// ---------------------------------------------------------------------------
function parseSpTree(spTree, ctx) {
  if (!spTree) return;
  const {
    layer, scaleX, scaleY, rels, relBaseDir, clrScheme, clrMap,
    themeFonts, fontScale, layoutPhs, masterPhs, txStyles,
    extractMedia, shapes, images, slots, zCounter
  } = ctx;

  function resolveFill(spPr, styleNode) {
    if (spPr) {
      if (child(spPr, "noFill")) return { fill: "", fillGradient: "", opacity: 1 };
      const sf = child(spPr, "solidFill");
      if (sf) {
        const c = parseColorFromContainer(sf, clrScheme, clrMap);
        if (c) return { fill: c.hex, fillGradient: "", opacity: c.alpha };
      }
      const gf = child(spPr, "gradFill");
      if (gf) {
        const g = parseGradFill(gf, clrScheme, clrMap);
        if (g) return { fill: g.firstColor, fillGradient: g.css, opacity: g.alpha };
      }
    }
    if (styleNode) {
      const fillRef = child(styleNode, "fillRef");
      if (fillRef && num(fillRef.attrs.idx, 0) > 0) {
        const c = parseColorFromContainer(fillRef, clrScheme, clrMap);
        if (c) return { fill: c.hex, fillGradient: "", opacity: c.alpha };
      }
    }
    return { fill: "", fillGradient: "", opacity: 1 };
  }

  function resolveStroke(spPr, styleNode) {
    const ln = spPr ? child(spPr, "ln") : null;
    if (ln) {
      if (child(ln, "noFill")) return { stroke: "", strokeWidth: 0, strokeAlpha: 1 };
      const sf = child(ln, "solidFill");
      const widthPx = ln.attrs.w ? round1(Math.max(0.5, (num(ln.attrs.w, 12700) / EMU_PER_PX96) * scaleX)) : 1;
      if (sf) {
        const c = parseColorFromContainer(sf, clrScheme, clrMap);
        if (c && c.alpha > 0.02) {
          return { stroke: c.hex, strokeWidth: widthPx, strokeAlpha: c.alpha };
        }
      }
      const gf = child(ln, "gradFill");
      if (gf) {
        const g = parseGradFill(gf, clrScheme, clrMap);
        if (g) return { stroke: g.firstColor, strokeWidth: widthPx, strokeAlpha: g.alpha };
      }
    }
    if (styleNode) {
      const lnRef = child(styleNode, "lnRef");
      if (lnRef && num(lnRef.attrs.idx, 0) > 0) {
        const c = parseColorFromContainer(lnRef, clrScheme, clrMap);
        if (c && c.alpha > 0.02) return { stroke: c.hex, strokeWidth: 1, strokeAlpha: c.alpha };
      }
    }
    return { stroke: "", strokeWidth: 0, strokeAlpha: 1 };
  }

  function walk(node, xfrmStack) {
    for (const el of node.children) {
      if (el.local === "grpSp") {
        const grpPr = child(el, "grpSpPr");
        const gx = grpPr ? readXfrm(child(grpPr, "xfrm")) : null;
        walk(el, gx ? [...xfrmStack, gx] : xfrmStack);
        continue;
      }

      if (el.local === "pic") {
        const spPr = child(el, "spPr");
        const rawX = spPr ? readXfrm(child(spPr, "xfrm")) : null;
        if (!rawX || rawX.cx <= 0 || rawX.cy <= 0) continue;
        const abs = applyParentXfrm(rawX, xfrmStack);
        const x = round1(abs.x * scaleX);
        const y = round1(abs.y * scaleY);
        const w = round1(abs.cx * scaleX);
        const h = round1(abs.cy * scaleY);
        if (w < 6 || h < 6) continue;
        // Drop off-canvas images
        if (x + w < 4 || x > CANVAS_W - 4 || y + h < 4 || y > CANVAS_H - 4) continue;

        const blipFill = child(el, "blipFill");
        const blip = blipFill ? child(blipFill, "blip") : null;
        const rid = blip ? getRelAttr(blip, "embed") : null;
        if (!rid || !rels.has(rid)) continue;
        const mediaPath = resolveTarget(relBaseDir, rels.get(rid).target);
        const src = extractMedia(mediaPath);
        if (!src) continue;

        // Determine borderRadius from clipping geometry
        let borderRadius = 0;
        const prstGeom = spPr ? child(spPr, "prstGeom") : null;
        if (prstGeom) {
          const mapped = mapPrstGeom(prstGeom.attrs.prst, w, h, child(prstGeom, "avLst"));
          if (mapped.geom === "ellipse") borderRadius = 9999;
          else if (mapped.geom === "roundRect") borderRadius = mapped.rx;
        }

        const ext = path.posix.extname(src).slice(1).toLowerCase();
        const isPhoto = w >= 260 && h >= 180 && (ext === "jpg" || ext === "jpeg" || ext === "png" || ext === "webp" || ext === "gif");
        const role = (layer === "slide" && isPhoto) || (w >= 480 && h >= 280 && isPhoto) ? "contentPhoto" : "decoImg";

        // Skip tiny branding footer logos on master/layout
        if (layer !== "slide" && w < 140 && y > 635) continue;

        images.push({
          x, y, w, h,
          rot: round1(abs.rot),
          z: zCounter.val++,
          src,
          role,
          borderRadius,
          pointIndex: null,
          _layer: layer
        });
        continue;
      }

      if (el.local === "sp" || el.local === "cxnSp") {
        const nvPrNode = el.local === "sp" ? child(el, "nvSpPr") : child(el, "nvCxnSpPr");
        const ph = getPhKey(nvPrNode);
        const spPr = child(el, "spPr");
        const styleNode = child(el, "style");

        // On master/layout, skip placeholder boxes entirely (they're templates for slide placeholders)
        if (layer !== "slide" && ph) continue;

        const isConn = el.local === "cxnSp";
        let txInfo = null;
        if (!isConn && layer === "slide") {
          txInfo = extractTxInfo(el, ph, layoutPhs, masterPhs, txStyles, clrScheme, clrMap, themeFonts, fontScale);
        }

        let rawX = spPr ? readXfrm(child(spPr, "xfrm")) : null;
        if (!rawX && txInfo?.layoutXfrm) {
          rawX = txInfo.layoutXfrm;
        }
        if (!rawX || (rawX.cx <= 0 && rawX.cy <= 0)) continue;

        const abs = applyParentXfrm(rawX, xfrmStack);
        const x = round1(abs.x * scaleX);
        const y = round1(abs.y * scaleY);
        const w = round1(abs.cx * scaleX);
        const h = round1(abs.cy * scaleY);

        // Skip shapes completely outside canvas
        if (x + w < -8 || x > CANVAS_W + 8 || y + h < -8 || y > CANVAS_H + 8) continue;

        // Check photo fill inside a shape (<a:blipFill>)
        const blipFill = spPr ? child(spPr, "blipFill") : null;
        if (blipFill && w >= 20 && h >= 20) {
          const blip = child(blipFill, "blip");
          const rid = blip ? getRelAttr(blip, "embed") : null;
          if (rid && rels.has(rid)) {
            const mediaPath = resolveTarget(relBaseDir, rels.get(rid).target);
            const src = extractMedia(mediaPath);
            if (src) {
              let borderRadius = 0;
              const prstGeom = child(spPr, "prstGeom");
              if (prstGeom) {
                const mapped = mapPrstGeom(prstGeom.attrs.prst, w, h, child(prstGeom, "avLst"));
                if (mapped.geom === "ellipse") borderRadius = 9999;
                else if (mapped.geom === "roundRect") borderRadius = mapped.rx;
              }
              const ext = path.posix.extname(src).slice(1).toLowerCase();
              const isPhoto = w >= 260 && h >= 180 && (ext === "jpg" || ext === "jpeg" || ext === "png" || ext === "webp" || ext === "gif");
              images.push({
                x, y, w, h,
                rot: round1(abs.rot),
                z: zCounter.val++,
                src,
                role: isPhoto ? "contentPhoto" : "decoImg",
                borderRadius,
                pointIndex: null,
                _layer: layer
              });
            }
          }
        }

        // Vector shape extraction (both non-text shapes AND filled/stroked card/badge shapes with text!)
        const prstGeom = spPr ? child(spPr, "prstGeom") : null;
        const custGeom = spPr ? child(spPr, "custGeom") : null;
        const { fill, fillGradient, opacity } = resolveFill(spPr, styleNode);
        const { stroke, strokeWidth, strokeAlpha } = resolveStroke(spPr, styleNode);

        let hasVisibleFill = Boolean(fill || fillGradient) && opacity > 0.02;
        const hasVisibleStroke = Boolean(stroke) && strokeWidth > 0 && strokeAlpha > 0.02;

        if (isConn && !hasVisibleStroke) {
          // Skip invisible connectors
        } else if (hasVisibleFill || hasVisibleStroke) {
          if (w >= 2 || h >= 2) {
            let geom = isConn ? "line" : "rect";
            let rx = 0;
            let svgPath = "";
            let vbW = 100;
            let vbH = 100;

            if (custGeom) {
              const cg = buildCustGeomSvg(custGeom, rawX.cx, rawX.cy);
              if (cg) {
                geom = "svgPath";
                svgPath = cg.svgPath;
                vbW = cg.vbW;
                vbH = cg.vbH;
                if (cg.pathNoFill) hasVisibleFill = false;
              }
            } else if (prstGeom) {
              const mapped = mapPrstGeom(prstGeom.attrs.prst, w, h, child(prstGeom, "avLst"));
              geom = mapped.geom;
              rx = mapped.rx;
            }

            if (hasVisibleFill || hasVisibleStroke) {
              shapes.push({
                x, y,
                w: Math.max(geom === "line" ? 1 : 2, w),
                h: Math.max(geom === "line" ? 1 : 2, h),
                rot: round1(abs.rot),
                opacity: round1((hasVisibleFill ? opacity : strokeAlpha) * 100) / 100,
                z: zCounter.val++,
                geom,
                rx,
                svgPath,
                vbW,
                vbH,
                fill: hasVisibleFill ? fill : "",
                fillGradient: hasVisibleFill ? fillGradient : "",
                stroke: hasVisibleStroke ? stroke : "",
                strokeWidth: hasVisibleStroke ? strokeWidth : 0,
                pointIndex: null,
                _layer: layer
              });
            }
          }
        }

        // Text slot extraction (slide layer only)
        if (txInfo && w >= 12 && h >= 10) {
          slots.push({
            role: "body",
            pointIndex: null,
            x, y, w, h,
            z: zCounter.val++,
            fontSize: txInfo.fontSize,
            bold: txInfo.bold,
            color: txInfo.color,
            align: txInfo.align,
            vAnchor: txInfo.vAnchor,
            fontFamily: txInfo.fontFamily,
            sampleText: txInfo.sampleText,
            _phType: txInfo.phType
          });
        }
      }
    }
  }

  walk(spTree, []);
}

// ---------------------------------------------------------------------------
// 9. Semantic Role Mapping, Spatial Clustering & Shape Tagging
// ---------------------------------------------------------------------------
function isNumericBadge(slot) {
  const t = slot.sampleText.trim();
  return /^(?:0?\d{1,2}\.?|\d{1,2}\s*\/\s*\d{1,2})$/.test(t) && slot.w <= 155;
}

function isStatText(slot) {
  const t = slot.sampleText.trim();
  if (t.length > 18) return false;
  if (/^\d{1,2}\.?$/.test(t)) return false; // badge, not KPI
  return /^[\+\-−~$€£¥]?\s*\d[\d,.]*\s*(?:%|‰|K|M|B|T|k|m|b|\+|x|X|×|倍|億|萬|年|月|天|hr|hrs|ms|sec)?\+?$/.test(t);
}

function horizOverlap(a, b) {
  const lo = Math.max(a.x, b.x);
  const hi = Math.min(a.x + a.w, b.x + b.w);
  return Math.max(0, hi - lo);
}

function vertOverlap(a, b) {
  const lo = Math.max(a.y, b.y);
  const hi = Math.min(a.y + a.h, b.y + b.h);
  return Math.max(0, hi - lo);
}

function boxUnion(items) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const it of items) {
    if (it.x < x1) x1 = it.x;
    if (it.y < y1) y1 = it.y;
    if (it.x + it.w > x2) x2 = it.x + it.w;
    if (it.y + it.h > y2) y2 = it.y + it.h;
  }
  return { x: x1, y: y1, w: Math.max(0, x2 - x1), h: Math.max(0, y2 - y1) };
}

function boxIntersectArea(a, b) {
  const ox = horizOverlap(a, b);
  const oy = vertOverlap(a, b);
  return ox * oy;
}

function boxCenterDist(a, b) {
  const ax = a.x + a.w / 2, ay = a.y + a.h / 2;
  const bx = b.x + b.w / 2, by = b.y + b.h / 2;
  return Math.hypot(ax - bx, ay - by);
}

function boxGapDist(a, b) {
  const dx = Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w));
  const dy = Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h));
  return Math.hypot(dx, dy);
}

function assignRolesAndCluster(rawSlots, shapes, images, isFirstSlide) {
  // Filter footer noise, placeholder slide numbers, and tiny page numbers
  const slots = rawSlots.filter((s) => {
    const t = s.sampleText.trim();
    if (!t) return false;
    if (s._phType === "sldNum" || s._phType === "ftr" || s._phType === "dt") return false;
    if (/^[‹<]\s*#\s*[›>]$|^#$/.test(t)) return false;
    if (FOOTER_SLOT_RE.test(t) && s.fontSize <= 28) return false;
    if (/^\d{1,3}$/.test(t) && s.y > 620 && s.fontSize <= 24) return false;
    if (s.y > 655 && s.fontSize <= 18 && t.length <= 45) return false;
    return true;
  });

  if (slots.length === 0 || slots.length > 18) return null;

  // Pick title: prefer largest fontSize among non-badge, non-stat slots (unless all are huge stats)
  const nonBadge = slots.filter((s) => !isNumericBadge(s));
  const titleCandidates = nonBadge.filter((s) => !isStatText(s) || s.y < 200);
  const pool = titleCandidates.length ? titleCandidates : (nonBadge.length ? nonBadge : slots);

  let titleSlot = pool.slice().sort((a, b) => {
    const phBoostA = (a._phType === "title" || a._phType === "ctrTitle") ? 6 : 0;
    const phBoostB = (b._phType === "title" || b._phType === "ctrTitle") ? 6 : 0;
    const scoreA = a.fontSize + phBoostA;
    const scoreB = b.fontSize + phBoostB;
    if (Math.abs(scoreB - scoreA) > 2) return scoreB - scoreA;
    return a.y - b.y;
  })[0];

  titleSlot.role = "title";
  titleSlot.pointIndex = null;

  const remaining = slots.filter((s) => s !== titleSlot);

  // Kicker: small short slot above title
  const kickerSlot = remaining.find((s) =>
    !isNumericBadge(s) &&
    s.sampleText.length <= 48 &&
    s.fontSize < titleSlot.fontSize * 0.78 &&
    s.y + s.h <= titleSlot.y + 24 &&
    s.y < 260 &&
    horizOverlap(s, titleSlot) >= -120
  );
  if (kickerSlot) {
    kickerSlot.role = "kicker";
    kickerSlot.pointIndex = null;
  }

  let rest = remaining.filter((s) => s !== kickerSlot);

  // Sub: single slot close below title (not part of a repeating row of >= 2 equal-Y slots)
  const subCandidates = rest.filter((s) =>
    !isNumericBadge(s) &&
    !isStatText(s) &&
    s.y >= titleSlot.y + Math.min(24, titleSlot.h * 0.35) &&
    s.y - (titleSlot.y + titleSlot.h) <= 115 &&
    s.fontSize <= titleSlot.fontSize * 0.9 &&
    (isFirstSlide || s.w >= 340 || rest.length <= 2)
  ).sort((a, b) => a.y - b.y);

  let subSlot = null;
  if (subCandidates.length > 0) {
    const cand = subCandidates[0];
    // Make sure cand isn't just the first column header of a multi-column card row
    const sameRowPeers = rest.filter((s) => s !== cand && Math.abs(s.y - cand.y) <= 28 && !isNumericBadge(s));
    if (isFirstSlide || rest.length <= 2 || sameRowPeers.length === 0 || (cand._phType === "subTitle")) {
      subSlot = cand;
      subSlot.role = "sub";
      subSlot.pointIndex = null;
      rest = rest.filter((s) => s !== subSlot);
    }
  }

  // Summary: wide bottom standalone bar if >= 3 other slots exist above it
  let summarySlot = null;
  if (rest.length >= 4) {
    const bottomWide = rest.filter((s) =>
      !isNumericBadge(s) &&
      s.y >= 545 &&
      s.w >= 620 &&
      s.sampleText.length <= 180
    ).sort((a, b) => b.y - a.y);
    if (bottomWide.length === 1) {
      summarySlot = bottomWide[0];
      summarySlot.role = "summary";
      summarySlot.pointIndex = null;
      rest = rest.filter((s) => s !== summarySlot);
    }
  }

  // Cluster remaining slots into point groups 0..K-1
  const clusters = clusterPointSlots(rest);

  // Check consistency for single non-badge/non-stat slot across sibling clusters
  const singleTextClusterLens = [];
  clusters.forEach((cl) => {
    const others = cl.filter((s) => !isNumericBadge(s) && !isStatText(s));
    if (others.length === 1) singleTextClusterLens.push(others[0].sampleText.length);
  });
  const preferDescForSingle = singleTextClusterLens.length >= 2 &&
    singleTextClusterLens.filter((l) => l > 65).length >= Math.ceil(singleTextClusterLens.length / 2);

  // Assign semantic roles inside each cluster
  clusters.forEach((cl, idx) => {
    const badges = cl.filter((s) => isNumericBadge(s));
    const stats = cl.filter((s) => !isNumericBadge(s) && isStatText(s));
    const others = cl.filter((s) => !isNumericBadge(s) && !isStatText(s));

    for (const b of badges) {
      b.role = `pt-num-${idx}`;
      b.pointIndex = idx;
    }
    if (stats.length > 0) {
      const sortedStats = stats.slice().sort((a, b) => b.fontSize - a.fontSize || a.y - b.y);
      sortedStats[0].role = `pt-stat-${idx}`;
      sortedStats[0].pointIndex = idx;
      for (const extra of sortedStats.slice(1)) {
        others.push(extra);
      }
    }

    if (others.length === 1) {
      const o = others[0];
      o.role = (preferDescForSingle || o.sampleText.length > 85) ? `pt-desc-${idx}` : `pt-title-${idx}`;
      o.pointIndex = idx;
    } else if (others.length >= 2) {
      // Largest / topmost short slot -> pt-title; rest -> pt-desc
      const sorted = others.slice().sort((a, b) => {
        if (Math.abs(b.fontSize - a.fontSize) >= 2) return b.fontSize - a.fontSize;
        if (Math.abs(a.y - b.y) >= 12) return a.y - b.y;
        return a.sampleText.length - b.sampleText.length;
      });
      sorted[0].role = `pt-title-${idx}`;
      sorted[0].pointIndex = idx;
      for (let j = 1; j < sorted.length; j++) {
        sorted[j].role = `pt-desc-${idx}`;
        sorted[j].pointIndex = idx;
      }
    }
  });

  // Clean internal metadata from slots
  const finalSlots = slots.map((s) => ({
    role: s.role,
    pointIndex: s.pointIndex,
    x: s.x,
    y: s.y,
    w: s.w,
    h: s.h,
    z: s.z,
    fontSize: s.fontSize,
    bold: s.bold,
    color: s.color,
    align: s.align,
    vAnchor: s.vAnchor,
    fontFamily: s.fontFamily,
    sampleText: s.sampleText
  }));

  // Spatial shape & decoImg pointIndex tagging
  const clusterBoxes = clusters.map((cl) => boxUnion(cl));
  if (clusterBoxes.length >= 2) {
    for (const sh of shapes) {
      if (sh._layer !== "slide") continue;
      if (sh.w >= 580 || sh.h >= 580) continue;
      const matches = [];
      for (let i = 0; i < clusterBoxes.length; i++) {
        const cb = clusterBoxes[i];
        const inter = boxIntersectArea(sh, cb);
        const gap = boxGapDist(sh, cb);
        // Either overlaps the cluster text or tightly flanks it (e.g. circle/badge/accent bar)
        if (inter > 0 || gap <= 32) {
          matches.push({ i, inter, gap, cdist: boxCenterDist(sh, cb) });
        }
      }
      if (matches.length === 1) {
        sh.pointIndex = matches[0].i;
      } else if (matches.length > 1) {
        // Check if shape is clearly owned by one cluster (overlapping vs just close)
        matches.sort((a, b) => (b.inter - a.inter) || (a.gap - b.gap) || (a.cdist - b.cdist));
        const best = matches[0], second = matches[1];
        if (best.inter > 0 && second.inter === 0) {
          sh.pointIndex = best.i;
        } else if (best.inter > 0 && best.inter >= second.inter * 2.5) {
          sh.pointIndex = best.i;
        } else if (best.inter === 0 && best.gap + 22 < second.gap) {
          sh.pointIndex = best.i;
        }
      }
    }

    for (const img of images) {
      if (img._layer !== "slide" || img.role !== "decoImg") continue;
      if (img.w >= 280 || img.h >= 280) continue;
      const matches = [];
      for (let i = 0; i < clusterBoxes.length; i++) {
        const cb = clusterBoxes[i];
        const inter = boxIntersectArea(img, cb);
        const gap = boxGapDist(img, cb);
        if (inter > 0 || gap <= 38) {
          matches.push({ i, inter, gap, cdist: boxCenterDist(img, cb) });
        }
      }
      if (matches.length === 1) {
        img.pointIndex = matches[0].i;
      } else if (matches.length > 1) {
        matches.sort((a, b) => (a.gap - b.gap) || (a.cdist - b.cdist));
        if (matches[0].gap + 18 < matches[1].gap) {
          img.pointIndex = matches[0].i;
        }
      }
    }
  }

  return { slots: finalSlots, clusters, clusterBoxes, maxPoints: clusters.length };
}

function clusterPointSlots(rest) {
  if (rest.length === 0) return [];
  if (rest.length === 1) return [rest];

  // If 2..6 clean numeric badges exist, seed clusters on them!
  const badges = rest.filter((s) => isNumericBadge(s));
  if (badges.length >= 2 && badges.length <= 6) {
    const others = rest.filter((s) => !isNumericBadge(s));
    const seeded = badges
      .slice()
      .sort((a, b) => {
        if (Math.abs(a.y - b.y) > 70) return a.y - b.y;
        return a.x - b.x;
      })
      .map((b) => [b]);

    for (const o of others) {
      let bestIdx = 0;
      let bestScore = Infinity;
      for (let i = 0; i < seeded.length; i++) {
        const anchor = seeded[i][0];
        const dx = (o.x + o.w / 2) - (anchor.x + anchor.w / 2);
        const dy = (o.y + o.h / 2) - (anchor.y + anchor.h / 2);
        const ovX = horizOverlap(o, anchor);
        const ovY = vertOverlap(o, anchor);
        // Strong preference if directly below or directly right of badge
        let score = Math.hypot(dx, dy);
        if (ovX > 0 && o.y >= anchor.y - 10) score *= 0.72;
        if (ovY > 0 && o.x >= anchor.x - 10) score *= 0.75;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      seeded[bestIdx].push(o);
    }
    return seeded;
  }

  // General spatial clustering (Union-Find)
  const n = rest.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = rest[i], b = rest[j];
      const ovX = horizOverlap(a, b);
      const minW = Math.min(a.w, b.w);
      const dy = Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h));
      const sameCol = ovX >= Math.max(24, minW * 0.32) && Math.abs((a.x + a.w / 2) - (b.x + b.w / 2)) <= 125;

      // Vertical stack: e.g. title over desc, stat over label
      if (sameCol && dy <= 58) {
        const bothShortTitles = Math.abs(a.fontSize - b.fontSize) <= 1 && a.sampleText.length <= 36 && b.sampleText.length <= 36 && a.bold && b.bold;
        if (!bothShortTitles) {
          union(i, j);
          continue;
        }
      }

      // Tight horizontal pair: e.g. big stat left + short label right
      const ovY = vertOverlap(a, b);
      const minH = Math.min(a.h, b.h);
      const dx = Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w));
      if (ovY >= minH * 0.45 && dx <= 34 && (isStatText(a) || isStatText(b))) {
        union(i, j);
      }
    }
  }

  const groupsMap = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (!groupsMap.has(r)) groupsMap.set(r, []);
    groupsMap.get(r).push(rest[i]);
  }
  const groups = Array.from(groupsMap.values());

  // Sort reading order (row bands, then left-to-right)
  groups.sort((ga, gb) => {
    const ba = boxUnion(ga), bb = boxUnion(gb);
    if (Math.abs(ba.y - bb.y) > 90) return ba.y - bb.y;
    return ba.x - bb.x;
  });

  // Cap at 6 clusters if noisy single lines scattered (merge excess smallest into nearest neighbor)
  while (groups.length > 6) {
    let minI = 0;
    for (let i = 1; i < groups.length; i++) {
      if (groups[i].length < groups[minI].length) minI = i;
    }
    const target = groups.splice(minI, 1)[0];
    const tb = boxUnion(target);
    let bestJ = 0, bestD = Infinity;
    for (let j = 0; j < groups.length; j++) {
      const d = boxCenterDist(tb, boxUnion(groups[j]));
      if (d < bestD) { bestD = d; bestJ = j; }
    }
    groups[bestJ].push(...target);
  }

  return groups;
}

// ---------------------------------------------------------------------------
// 10. Slide Classification (kind + Chinese label)
// ---------------------------------------------------------------------------
function classifySlide(origSlideIdx, slots, clusterBoxes, shapes, images, maxPoints) {
  const photos = images.filter((im) => im.role === "contentPhoto");
  const statCount = slots.filter((s) => /^pt-stat-\d+$/.test(s.role)).length;
  const numCount = slots.filter((s) => /^pt-num-\d+$/.test(s.role)).length;
  const titleSlot = slots.find((s) => s.role === "title");
  const allText = slots.map((s) => s.sampleText).join(" ");

  if (origSlideIdx === 0 || (origSlideIdx <= 1 && maxPoints === 0 && (titleSlot?.fontSize || 0) >= 34 && slots.length <= 4)) {
    const hasPhoto = photos.length > 0;
    return {
      kind: "cover",
      label: hasPhoto ? "封面 · 圖文主視覺" : "封面 · 原版幾何"
    };
  }

  if (photos.length > 0) {
    const mainPhoto = photos.slice().sort((a, b) => (b.w * b.h) - (a.w * a.h))[0];
    const cx = mainPhoto.x + mainPhoto.w / 2;
    let side = "主圖";
    if (photos.length >= 2) side = `${photos.length}圖拼貼`;
    else if (cx > 680) side = "右側主圖";
    else if (cx < 600) side = "左側主圖";
    return {
      kind: "image",
      label: `圖文 · ${side}`
    };
  }

  if (maxPoints === 0) {
    return {
      kind: "section",
      label: "章節 · 過場標題"
    };
  }

  if (statCount >= 2) {
    return {
      kind: "kpi",
      label: `數據 · ${maxPoints}項KPI`
    };
  }

  // Timeline detection: horizontal row of 3-6 clusters with lines/arrows/chevrons/ellipses or years/phase
  if (maxPoints >= 3 && clusterBoxes.length >= 3) {
    const ys = clusterBoxes.map((b) => b.y);
    const ySpread = Math.max(...ys) - Math.min(...ys);
    const hasConnector = shapes.some((sh) => sh.geom === "line" || sh.geom === "rightArrow" || sh.geom === "chevron");
    const hasYearOrPhase = /\b(19|20)\d{2}\b|\bphase\s*\d|\bstep\s*\d|\bq[1-4]\b/i.test(allText);
    if ((ySpread <= 120 && (hasConnector || hasYearOrPhase || numCount >= 3)) || (hasConnector && hasYearOrPhase)) {
      return {
        kind: "timeline",
        label: `時間軸 · ${maxPoints}節點`
      };
    }
  }

  if (maxPoints === 2 && clusterBoxes.length === 2) {
    const [b0, b1] = clusterBoxes;
    if (Math.abs(b0.x - b1.x) >= 240 && Math.abs(b0.y - b1.y) <= 130) {
      return {
        kind: "compare",
        label: "對比 · 雙欄比較"
      };
    }
  }

  if (maxPoints >= 3 && clusterBoxes.length >= 3) {
    const ys = clusterBoxes.map((b) => b.y);
    const ySpread = Math.max(...ys) - Math.min(...ys);
    if (ySpread <= 90) {
      return {
        kind: "cards",
        label: `卡片 · ${maxPoints}欄並列`
      };
    }
    if (maxPoints === 4 || maxPoints === 6) {
      const xs = clusterBoxes.map((b) => Math.round(b.x / 180));
      const distinctCols = new Set(xs).size;
      if (distinctCols >= 2) {
        return {
          kind: "cards",
          label: `卡片 · ${maxPoints}格矩陣`
        };
      }
    }
  }

  return {
    kind: "list",
    label: `清單 · ${maxPoints}項條列`
  };
}

// ---------------------------------------------------------------------------
// 11. Derive Accurate Theme Palette From Real Decomposed Slides
// ---------------------------------------------------------------------------
function deriveTheme(slides, rawTheme, fallbackTheme) {
  const bgCounts = new Map();
  const accentCounts = new Map();
  const textCounts = new Map();
  const majorFonts = new Map();
  const minorFonts = new Map();

  const inc = (map, k, w = 1) => {
    if (!k) return;
    map.set(k, (map.get(k) || 0) + w);
  };

  for (const s of slides) {
    if (s.background?.color) {
      const bgc = s.background.color.toUpperCase();
      inc(bgCounts, bgc, 3);
      if (colorSaturation(bgc) >= 0.14 && relativeLuminance(bgc) > 0.04 && relativeLuminance(bgc) < 0.94) {
        inc(accentCounts, bgc, 1.2);
      }
    }
    for (const sh of s.shapes) {
      if (sh.fill && sh.opacity >= 0.45 && sh.w >= 16 && sh.h >= 16) {
        const sat = colorSaturation(sh.fill);
        const lum = relativeLuminance(sh.fill);
        if (sat >= 0.16 && lum > 0.04 && lum < 0.94) {
          inc(accentCounts, sh.fill.toUpperCase(), Math.min(4, Math.sqrt(sh.w * sh.h) / 60));
        }
      } else if (sh.stroke && sh.strokeWidth >= 1) {
        const sat = colorSaturation(sh.stroke);
        const lum = relativeLuminance(sh.stroke);
        if (sat >= 0.2 && lum > 0.05 && lum < 0.92) {
          inc(accentCounts, sh.stroke.toUpperCase(), 0.8);
        }
      }
    }
    for (const sl of s.slots) {
      if (sl.color) {
        const sc = sl.color.toUpperCase();
        inc(textCounts, sc, sl.role === "title" ? 3 : 1);
        if (colorSaturation(sc) >= 0.18 && relativeLuminance(sc) > 0.04 && relativeLuminance(sc) < 0.92) {
          inc(accentCounts, sc, sl.role === "title" ? 1.8 : 0.7);
        }
      }
      if (sl.fontFamily && sl.fontFamily !== "Arial") {
        if (sl.role === "title") inc(majorFonts, sl.fontFamily, 2);
        else inc(minorFonts, sl.fontFamily, 1);
      }
    }
  }

  const topKey = (map, fallback) => {
    let best = fallback, bestV = 0;
    for (const [k, v] of map.entries()) {
      if (v > bestV) { bestV = v; best = k; }
    }
    return best;
  };

  const bg = topKey(bgCounts, rawTheme.clrScheme.lt1 || fallbackTheme?.bg || "#FFFFFF");
  const dark = relativeLuminance(bg) < 0.35;

  // Deduplicate similar accent colors
  const sortedAccents = Array.from(accentCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([hex]) => hex);

  // Merge theme clrScheme accents (skipping generic Office/Google defaults if real deck colors exist)
  const themeAccents = [
    rawTheme.clrScheme.accent1, rawTheme.clrScheme.accent2,
    rawTheme.clrScheme.accent3, rawTheme.clrScheme.accent4,
    rawTheme.clrScheme.accent5, rawTheme.clrScheme.accent6
  ].filter(Boolean).map((c) => c.toUpperCase());
  const nonDefaultThemeAccents = themeAccents.filter((c) => !OFFICE_DEFAULT_HEX.has(c));
  const themePool = nonDefaultThemeAccents.length ? nonDefaultThemeAccents : themeAccents;
  for (const ta of themePool) {
    if (!sortedAccents.includes(ta)) sortedAccents.push(ta);
  }

  // Filter out colors identical/too close to bg first so primary/accent contrast with bg
  const distinctAccents = [];
  for (const hex of sortedAccents) {
    if (hexDistance(hex, bg) < 42) continue;
    if (distinctAccents.every((d) => hexDistance(d, hex) >= 42)) {
      distinctAccents.push(hex);
    }
    if (distinctAccents.length >= 4) break;
  }
  if (distinctAccents.length === 0) {
    for (const hex of sortedAccents) {
      if (distinctAccents.every((d) => hexDistance(d, hex) >= 42)) {
        distinctAccents.push(hex);
      }
      if (distinctAccents.length >= 4) break;
    }
  }

  const fallbackPrimary = (fallbackTheme?.primary && !OFFICE_DEFAULT_HEX.has(fallbackTheme.primary.toUpperCase())) ? fallbackTheme.primary : "#2563EB";
  const fallbackAccent = (fallbackTheme?.accent && !OFFICE_DEFAULT_HEX.has(fallbackTheme.accent.toUpperCase())) ? fallbackTheme.accent : fallbackPrimary;
  const primary = distinctAccents[0] || fallbackPrimary;
  const accent = distinctAccents[1] || fallbackAccent;

  let text = topKey(textCounts, dark ? "#F8FAFC" : "#111827");
  if (dark && relativeLuminance(text) < 0.35) text = "#F8FAFC";
  if (!dark && relativeLuminance(text) > 0.65) text = "#111827";

  const surface = dark ? "#1E293B" : "#F8FAFC";
  const muted = dark ? "#CBD5E1" : "#4B5563";
  const border = dark ? "rgba(255,255,255,0.16)" : "rgba(17,24,39,0.14)";
  const majorFont = topKey(majorFonts, rawTheme.majorFont || fallbackTheme?.majorFont || "Arial");
  const minorFont = topKey(minorFonts, rawTheme.minorFont || fallbackTheme?.minorFont || "Arial");

  const palette = [];
  for (const c of [bg, surface, text, primary, accent, ...distinctAccents.slice(2)]) {
    if (c && !palette.includes(c)) palette.push(c);
  }
  while (palette.length < 5) {
    palette.push(themeAccents[palette.length % themeAccents.length] || primary);
  }

  return {
    bg,
    surface,
    text,
    muted,
    primary,
    accent,
    border,
    majorFont,
    minorFont,
    dark,
    palette: palette.slice(0, 6)
  };
}

// ---------------------------------------------------------------------------
// 12. Decompose Single PPTX File
// ---------------------------------------------------------------------------
function decomposeTemplate(meta) {
  const pptxPath = path.join(RAW_DIR, `${meta.id}.pptx`);
  if (!fs.existsSync(pptxPath)) {
    return { error: "PPTX file missing" };
  }

  const outDir = path.join(TEMPLATES_DIR, meta.id);
  const outMediaDir = path.join(outDir, "media");
  const zip = new ZipReader(pptxPath);

  try {
    const presXml = zip.readText("ppt/presentation.xml");
    if (!presXml) return { error: "Missing ppt/presentation.xml" };
    const presDoc = parseXml(presXml);
    const presRels = parseRels(zip, "ppt/_rels/presentation.xml.rels");

    const sldSz = findDescendant(presDoc, "sldSz");
    const slideCx = num(sldSz?.attrs?.cx, 9144000) || 9144000;
    const slideCy = num(sldSz?.attrs?.cy, 5143500) || 5143500;
    const scaleX = CANVAS_W / slideCx;
    const scaleY = CANVAS_H / slideCy;
    // Scale font pt -> px relative to 1280px canvas width
    const slideWidthPx96 = slideCx / EMU_PER_PX96;
    const fontScale = CANVAS_W / slideWidthPx96;

    // Collect ordered slide XML paths from p:sldIdLst
    const slidePaths = [];
    const sldIdLst = findDescendant(presDoc, "sldIdLst");
    if (sldIdLst) {
      for (const sldId of children(sldIdLst, "sldId")) {
        const rid = getRelAttr(sldId, "id");
        if (rid && presRels.has(rid)) {
          const sp = resolveTarget("ppt", presRels.get(rid).target);
          if (sp && zip.has(sp)) slidePaths.push(sp);
        }
      }
    }
    if (slidePaths.length === 0) {
      const fallback = zip.list().filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
      fallback.sort((a, b) => parseInt(a.match(/(\d+)/)[1], 10) - parseInt(b.match(/(\d+)/)[1], 10));
      slidePaths.push(...fallback);
    }

    // Caches for parsed layouts, masters, and themes
    const xmlCache = new Map();
    const relsCache = new Map();
    const themeCache = new Map();
    const getDoc = (p) => {
      if (!p || !zip.has(p)) return null;
      if (!xmlCache.has(p)) {
        const t = zip.readText(p);
        xmlCache.set(p, t ? parseXml(t) : null);
      }
      return xmlCache.get(p);
    };
    const getRels = (p) => {
      if (!p) return new Map();
      const dir = path.posix.dirname(p);
      const base = path.posix.basename(p);
      const rp = path.posix.join(dir, "_rels", `${base}.rels`);
      if (!relsCache.has(rp)) relsCache.set(rp, parseRels(zip, rp));
      return relsCache.get(rp);
    };
    const getTheme = (p) => {
      const key = p || "ppt/theme/theme1.xml";
      if (!themeCache.has(key)) themeCache.set(key, parseTheme(zip, key));
      return themeCache.get(key);
    };

    if (fs.existsSync(outMediaDir)) {
      fs.rmSync(outMediaDir, { recursive: true, force: true });
    }
    const extractMedia = makeMediaExtractor(zip, meta.id, outMediaDir);
    const defaultTheme = getTheme("ppt/theme/theme1.xml");
    let primaryTheme = defaultTheme;

    const decomposedSlides = [];
    let droppedBoilerplate = 0;
    let droppedCountFilter = 0;

    for (let origIdx = 0; origIdx < slidePaths.length; origIdx++) {
      const slidePath = slidePaths[origIdx];
      const slideDoc = getDoc(slidePath);
      if (!slideDoc) continue;
      const slideNode = child(slideDoc, "sld") || findDescendant(slideDoc, "sld");
      if (!slideNode) continue;

      const slideRels = getRels(slidePath);
      const slideDir = path.posix.dirname(slidePath);

      // Find slideLayout -> slideMaster -> theme
      let layoutPath = null, masterPath = null, themePath = null;
      for (const rel of slideRels.values()) {
        if (rel.type.endsWith("/slideLayout")) {
          layoutPath = resolveTarget(slideDir, rel.target);
          break;
        }
      }
      const layoutDoc = getDoc(layoutPath);
      const layoutNode = layoutDoc ? (child(layoutDoc, "sldLayout") || findDescendant(layoutDoc, "sldLayout")) : null;
      const layoutRels = layoutPath ? getRels(layoutPath) : new Map();
      const layoutDir = layoutPath ? path.posix.dirname(layoutPath) : "ppt/slideLayouts";

      for (const rel of layoutRels.values()) {
        if (rel.type.endsWith("/slideMaster")) {
          masterPath = resolveTarget(layoutDir, rel.target);
          break;
        }
      }
      const masterDoc = getDoc(masterPath);
      const masterNode = masterDoc ? (child(masterDoc, "sldMaster") || findDescendant(masterDoc, "sldMaster")) : null;
      const masterRels = masterPath ? getRels(masterPath) : new Map();
      const masterDir = masterPath ? path.posix.dirname(masterPath) : "ppt/slideMasters";

      for (const rel of masterRels.values()) {
        if (rel.type.endsWith("/theme")) {
          themePath = resolveTarget(masterDir, rel.target);
          break;
        }
      }
      const activeTheme = themePath && zip.has(themePath) ? getTheme(themePath) : defaultTheme;
      if (origIdx === 0) primaryTheme = activeTheme;

      const masterClrMapNode = masterNode ? child(masterNode, "clrMap") : null;
      const slideClrMapOvr = slideNode ? child(slideNode, "clrMapOvr") : null;
      const overrideNode = slideClrMapOvr ? child(slideClrMapOvr, "overrideClrMapping") : null;
      const clrMap = parseClrMap(overrideNode || masterClrMapNode);
      const clrScheme = activeTheme.clrScheme;

      // Placeholder styles & txStyles
      const layoutPhs = collectPlaceholders(layoutNode);
      const masterPhs = collectPlaceholders(masterNode);
      const txStylesNode = masterNode ? child(masterNode, "txStyles") : null;
      const txStyles = {
        title: txStylesNode ? extractLstStyleMap(child(txStylesNode, "titleStyle")) : {},
        body: txStylesNode ? extractLstStyleMap(child(txStylesNode, "bodyStyle")) : {},
        other: txStylesNode ? extractLstStyleMap(child(txStylesNode, "otherStyle")) : {}
      };

      // Quick boilerplate pre-check on slide text BEFORE extracting media
      const quickText = findDescendants(slideNode, "t").map((t) => t.text).join(" ").replace(/\s+/g, " ").trim();
      if (!quickText) {
        droppedCountFilter++;
        continue;
      }
      if (BOILERPLATE_SLIDE_RE.test(quickText)) {
        droppedBoilerplate++;
        continue;
      }

      // Resolve background (slide -> layout -> master -> theme bg1)
      const slideCSld = child(slideNode, "cSld");
      const layoutCSld = layoutNode ? child(layoutNode, "cSld") : null;
      const masterCSld = masterNode ? child(masterNode, "cSld") : null;

      let background =
        parseBgNode(child(slideCSld, "bg"), slideRels, slideDir, clrScheme, clrMap, extractMedia) ||
        parseBgNode(child(layoutCSld, "bg"), layoutRels, layoutDir, clrScheme, clrMap, extractMedia) ||
        parseBgNode(child(masterCSld, "bg"), masterRels, masterDir, clrScheme, clrMap, extractMedia) ||
        { type: "solid", color: clrScheme[clrMap.bg1 || "lt1"] || "#FFFFFF" };

      const shapes = [];
      const images = [];
      const rawSlots = [];
      const zCounter = { val: 1 };

      const themeFonts = { majorFont: activeTheme.majorFont, minorFont: activeTheme.minorFont };
      const layoutHideMaster = layoutNode?.attrs?.showMasterSp === "0";
      const slideHideMaster = slideNode?.attrs?.showMasterSp === "0";

      // 1. Master non-placeholder deco shapes/images
      if (masterCSld && !layoutHideMaster && !slideHideMaster) {
        parseSpTree(child(masterCSld, "spTree"), {
          layer: "master", scaleX, scaleY, rels: masterRels, relBaseDir: masterDir,
          clrScheme, clrMap, themeFonts, fontScale, layoutPhs, masterPhs, txStyles,
          extractMedia, shapes, images, slots: rawSlots, zCounter
        });
      }

      // 2. Layout non-placeholder deco shapes/images
      if (layoutCSld && !slideHideMaster) {
        parseSpTree(child(layoutCSld, "spTree"), {
          layer: "layout", scaleX, scaleY, rels: layoutRels, relBaseDir: layoutDir,
          clrScheme, clrMap, themeFonts, fontScale, layoutPhs, masterPhs, txStyles,
          extractMedia, shapes, images, slots: rawSlots, zCounter
        });
      }

      // 3. Slide own shapes, images, text slots
      if (slideCSld) {
        parseSpTree(child(slideCSld, "spTree"), {
          layer: "slide", scaleX, scaleY, rels: slideRels, relBaseDir: slideDir,
          clrScheme, clrMap, themeFonts, fontScale, layoutPhs, masterPhs, txStyles,
          extractMedia, shapes, images, slots: rawSlots, zCounter
        });
      }

      // Skip cluttered icon/diagram dumps
      const decoCount = images.filter((im) => im.role === "decoImg" && im._layer === "slide").length;
      if (decoCount > 12 && quickText.length < 300) {
        droppedCountFilter++;
        continue;
      }
      const slideShapeCount = shapes.filter((sh) => sh._layer === "slide").length;
      if (slideShapeCount > 85 || (slideShapeCount > 55 && rawSlots.length <= 3)) {
        droppedCountFilter++;
        continue;
      }

      // Promote huge full-slide image to background if slide background is still solid
      let bgImgSrc = background.type === "image" ? background.src : null;
      if (!bgImgSrc) {
        const bgCandidateIdx = images.findIndex((im) =>
          im.w >= CANVAS_W * 0.92 &&
          im.h >= CANVAS_H * 0.92 &&
          Math.abs(im.x) <= 45 &&
          Math.abs(im.y) <= 45 &&
          im.z <= Math.max(12, zCounter.val * 0.5)
        );
        if (bgCandidateIdx !== -1) {
          const cand = images.splice(bgCandidateIdx, 1)[0];
          bgImgSrc = cand.src;
          background = { type: "image", src: cand.src, color: background.color || "#FFFFFF" };
        }
      }

      // Remove duplicate images matching promoted bg src or exact duplicate full-slide rectangles
      const dedupImages = images.filter((im) => {
        if (bgImgSrc && im.src === bgImgSrc && im.w >= CANVAS_W * 0.9) return false;
        return true;
      });

      const filteredShapes = shapes.filter((sh) => {
        // Ignore full-slide duplicate solid rectangle identical to solid bg
        if (
          background.type === "solid" &&
          !sh.stroke &&
          !sh.fillGradient &&
          sh.fill &&
          sh.fill.toUpperCase() === (background.color || "").toUpperCase() &&
          sh.w >= CANVAS_W * 0.96 &&
          sh.h >= CANVAS_H * 0.96
        ) {
          return false;
        }
        return true;
      });

      // Semantic clustering & spatial tagging
      const clustered = assignRolesAndCluster(rawSlots, filteredShapes, dedupImages, origIdx === 0);
      if (!clustered) {
        droppedCountFilter++;
        continue;
      }

      // Double-check combined cleaned text against boilerplate
      const cleanAllText = clustered.slots.map((s) => s.sampleText).join(" ");
      if (BOILERPLATE_SLIDE_RE.test(cleanAllText)) {
        droppedBoilerplate++;
        continue;
      }

      // Fill missing text colors using contrast-safe fallback
      const bgLum = relativeLuminance(background.color || "#FFFFFF");
      for (const sl of clustered.slots) {
        if (!sl.color) sl.color = bgLum < 0.35 ? "#FFFFFF" : "#111827";
      }

      const { kind, label } = classifySlide(
        origIdx,
        clustered.slots,
        clustered.clusterBoxes,
        filteredShapes,
        dedupImages,
        clustered.maxPoints
      );

      // Strip internal _layer flags + centered top SlidesCarnival logo watermarks before writing JSON
      const cleanShapes = filteredShapes.map(({ _layer, ...rest }) => rest);
      const cleanImages = dedupImages
        .map(({ _layer, ...rest }) => rest)
        .filter((im) => !(im.y < 140 && im.w > 200 && im.h < 85 && Math.abs((im.x + im.w / 2) - 640) < 45 && im.role === "decoImg"));

      decomposedSlides.push({
        slideIndex: decomposedSlides.length,
        kind,
        label,
        maxPoints: clustered.maxPoints,
        background,
        shapes: cleanShapes,
        images: cleanImages,
        slots: clustered.slots
      });
    }

    if (decomposedSlides.length < MIN_SLIDES_PER_TEMPLATE) {
      return {
        error: `Too few usable slides (${decomposedSlides.length})`,
        droppedBoilerplate,
        droppedCountFilter
      };
    }

    const theme = deriveTheme(decomposedSlides, primaryTheme, meta.theme);
    const scene = {
      id: meta.id,
      name: meta.name || meta.id,
      category: meta.category || "商務",
      source: meta.source || "SlidesCarnival",
      cover: meta.cover || `templates/${meta.id}/thumb-01.jpg`,
      theme,
      slides: decomposedSlides
    };

    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "scene.json"), JSON.stringify(scene, null, 2), "utf8");

    const kinds = {};
    for (const s of decomposedSlides) {
      kinds[s.kind] = (kinds[s.kind] || 0) + 1;
    }

    return {
      ok: true,
      entry: {
        id: scene.id,
        name: scene.name,
        category: scene.category,
        source: scene.source,
        cover: scene.cover,
        palette: theme.palette,
        theme,
        slideCount: decomposedSlides.length,
        kinds,
        slidesMeta: decomposedSlides.map((s) => ({
          slideIndex: s.slideIndex,
          kind: s.kind,
          maxPoints: s.maxPoints,
          label: s.label
        }))
      },
      stats: {
        rawSlides: slidePaths.length,
        usableSlides: decomposedSlides.length,
        droppedBoilerplate,
        droppedCountFilter,
        shapesTotal: decomposedSlides.reduce((a, s) => a + s.shapes.length, 0),
        imagesTotal: decomposedSlides.reduce((a, s) => a + s.images.length, 0),
        slotsTotal: decomposedSlides.reduce((a, s) => a + s.slots.length, 0)
      }
    };
  } finally {
    zip.close();
  }
}

// ---------------------------------------------------------------------------
// 13. Main Orchestration
// ---------------------------------------------------------------------------
function main() {
  if (!fs.existsSync(INDEX_PATH)) {
    throw new Error(`Missing ${INDEX_PATH}`);
  }
  const indexRaw = fs.readFileSync(INDEX_PATH, "utf8").replace(/^\uFEFF/, "");
  const indexArr = JSON.parse(indexRaw);
  const metaMap = new Map(indexArr.map((it) => [it.id, it]));

  // Build candidate queue: 20 priority IDs first, then remaining clean .pptx files in _raw/
  const rawFiles = fs.readdirSync(RAW_DIR).filter((f) => f.toLowerCase().endsWith(".pptx"));
  const availableIds = rawFiles.map((f) => f.replace(/\.pptx$/i, ""));
  const queue = [];
  const seen = new Set();

  for (const id of PRIORITY_IDS) {
    if (availableIds.includes(id) && !seen.has(id)) {
      queue.push(id);
      seen.add(id);
    }
  }
  for (const id of availableIds) {
    if (!seen.has(id) && metaMap.has(id)) {
      queue.push(id);
      seen.add(id);
    }
  }

  const realIndex = [];
  const totalKinds = {};
  let totalSlides = 0;
  let totalShapes = 0;
  let totalImages = 0;
  let totalSlots = 0;
  const issues = [];

  for (const id of queue) {
    if (realIndex.length >= TARGET_TEMPLATES) break;
    const meta = metaMap.get(id) || {
      id,
      name: id,
      category: "商務",
      source: "SlidesCarnival",
      cover: `templates/${id}/thumb-01.jpg`
    };
    const t0 = Date.now();
    try {
      const res = decomposeTemplate(meta);
      const ms = Date.now() - t0;
      if (!res.ok) {
        issues.push(`${id}: skipped (${res.error})`);
        console.log(`[SKIP] ${id} (${res.error}) [${ms}ms]`);
        continue;
      }
      realIndex.push(res.entry);
      totalSlides += res.stats.usableSlides;
      totalShapes += res.stats.shapesTotal;
      totalImages += res.stats.imagesTotal;
      totalSlots += res.stats.slotsTotal;
      for (const [k, v] of Object.entries(res.entry.kinds)) {
        totalKinds[k] = (totalKinds[k] || 0) + v;
      }
      console.log(
        `[OK] ${id} | ${res.stats.usableSlides}/${res.stats.rawSlides} slides ` +
        `(bp:${res.stats.droppedBoilerplate}, flt:${res.stats.droppedCountFilter}) | ` +
        `shapes:${res.stats.shapesTotal} imgs:${res.stats.imagesTotal} slots:${res.stats.slotsTotal} | ` +
        `${JSON.stringify(res.entry.kinds)} [${ms}ms]`
      );
    } catch (err) {
      issues.push(`${id}: ERROR ${err.message}`);
      console.error(`[ERR] ${id}: ${err.message}`);
    }
  }

  fs.writeFileSync(REAL_INDEX_PATH, JSON.stringify(realIndex, null, 2), "utf8");

  console.log("\n=== SUMMARY ===");
  console.log(`Templates: ${realIndex.length}`);
  console.log(`Total usable slides: ${totalSlides}`);
  console.log(`Total shapes: ${totalShapes} | images: ${totalImages} | slots: ${totalSlots}`);
  console.log(`Breakdown by kind:`, totalKinds);
  if (issues.length) {
    console.log(`Issues (${issues.length}):`);
    for (const iss of issues) console.log("  -", iss);
  }
}

main();
