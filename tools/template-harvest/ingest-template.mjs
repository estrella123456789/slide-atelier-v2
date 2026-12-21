#!/usr/bin/env node
/**
 * Slide Atelier — Template Ingest & Normalization Pipeline
 * Zero external npm packages (uses Node built-ins + optional Headless Edge / Python Pillow).
 *
 * Usage:
 *   node tools/template-harvest/ingest-template.mjs <file.pptx | folder> [--prefix cv] [--category 編輯] [--source "Canva (使用者提供)"] [--skip-thumbs]
 *   node tools/template-harvest/ingest-template.mjs --normalize-only cv001,cv002,cv003,cv004,cv005
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..", "..");
const TEMPLATES_DIR = path.join(ROOT, "templates");
const RAW_DIR = path.join(TEMPLATES_DIR, "_raw");
const REAL_INDEX_PATH = path.join(TEMPLATES_DIR, "real-index.json");
const XML_DECOMPOSE_PATH = path.join(__dirname, "xml-decompose.mjs");

const MS_OFFICE_JUNK_HEX = new Set([
  "#4F81BD",
  "#C0504D",
  "#9BBB59",
  "#8064A2",
  "#4BACC6",
  "#F79646"
]);

const EDGE_CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "Microsoft", "Edge", "Application", "msedge.exe")
    : null
].filter(Boolean);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml"
};

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

function parseArgs(argv) {
  const opts = {
    input: null,
    prefix: "cv",
    category: "編輯",
    source: "Canva (使用者提供)",
    normalizeOnly: null,
    skipThumbs: false
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--prefix" && i + 1 < argv.length) {
      opts.prefix = argv[++i].trim();
    } else if (a.startsWith("--prefix=")) {
      opts.prefix = a.slice("--prefix=".length).trim();
    } else if (a === "--category" && i + 1 < argv.length) {
      opts.category = argv[++i].trim();
    } else if (a.startsWith("--category=")) {
      opts.category = a.slice("--category=".length).trim();
    } else if (a === "--source" && i + 1 < argv.length) {
      opts.source = argv[++i].trim();
    } else if (a.startsWith("--source=")) {
      opts.source = a.slice("--source=".length).trim();
    } else if (a === "--normalize-only" && i + 1 < argv.length) {
      opts.normalizeOnly = argv[++i]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (a.startsWith("--normalize-only=")) {
      opts.normalizeOnly = a
        .slice("--normalize-only=".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (a === "--skip-thumbs") {
      opts.skipThumbs = true;
    } else if (!a.startsWith("-") && !opts.input) {
      opts.input = a;
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }

  return opts;
}

function printUsage() {
  console.log(
    [
      "Usage:",
      '  node tools/template-harvest/ingest-template.mjs <file.pptx | folder> [--prefix cv] [--category 編輯] [--source "Canva (使用者提供)"] [--skip-thumbs]',
      "  node tools/template-harvest/ingest-template.mjs --normalize-only cv001,cv002,cv003,cv004,cv005"
    ].join("\n")
  );
}

// ---------------------------------------------------------------------------
// 1. Idempotent ID assignment
// ---------------------------------------------------------------------------
function getNextSeqNumber(prefix, realIndex) {
  const re = new RegExp(`^${escapeRegex(prefix)}(\\d+)$`, "i");
  let maxNum = 0;

  if (fs.existsSync(RAW_DIR)) {
    for (const f of fs.readdirSync(RAW_DIR)) {
      if (!f.toLowerCase().endsWith(".pptx")) continue;
      const base = f.replace(/\.pptx$/i, "");
      const m = base.match(re);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
  }

  for (const entry of realIndex) {
    if (!entry || !entry.id) continue;
    const m = String(entry.id).match(re);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }

  return maxNum + 1;
}

function formatTemplateId(prefix, num) {
  return `${prefix}${String(num).padStart(3, "0")}`;
}

function deriveTemplateName(filePath, fallbackId) {
  const base = path.basename(filePath, path.extname(filePath));
  const cleaned = base.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return cleaned || fallbackId;
}

function collectPptxFiles(inputPath) {
  const resolved = path.resolve(inputPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Input path not found: ${resolved}`);
  }
  const st = fs.statSync(resolved);
  if (st.isFile()) {
    if (!resolved.toLowerCase().endsWith(".pptx")) {
      throw new Error(`Expected a .pptx file: ${resolved}`);
    }
    return [resolved];
  }
  if (st.isDirectory()) {
    return fs
      .readdirSync(resolved)
      .filter((f) => f.toLowerCase().endsWith(".pptx"))
      .sort((a, b) => a.localeCompare(b))
      .map((f) => path.join(resolved, f));
  }
  throw new Error(`Unsupported input path: ${resolved}`);
}

// ---------------------------------------------------------------------------
// 2. Isolated decomposition via temporary wrapper around xml-decompose.mjs
// ---------------------------------------------------------------------------
function runIsolatedDecompose(metaList) {
  if (!fs.existsSync(XML_DECOMPOSE_PATH)) {
    throw new Error(`Missing decomposer: ${XML_DECOMPOSE_PATH}`);
  }
  const src = fs.readFileSync(XML_DECOMPOSE_PATH, "utf8");
  const rootRe = /const ROOT = path\.resolve\(__dirname,\s*"\.\.",\s*"\.\."\);/;
  const mainCallRe = /\bmain\(\);\s*$/;

  if (!rootRe.test(src)) {
    throw new Error("Could not locate ROOT constant in xml-decompose.mjs");
  }
  if (!mainCallRe.test(src)) {
    throw new Error("Could not locate trailing main() call in xml-decompose.mjs");
  }

  const patched = src
    .replace(rootRe, `const ROOT = ${JSON.stringify(ROOT)};`)
    .replace(
      mainCallRe,
      `
const __INGEST_METAS = ${JSON.stringify(metaList)};
const __INGEST_RESULTS = [];
for (const __meta of __INGEST_METAS) {
  try {
    const __res = decomposeTemplate(__meta);
    if (__res && __res.ok) {
      __INGEST_RESULTS.push({ id: __meta.id, ok: true, entry: __res.entry, stats: __res.stats });
    } else {
      __INGEST_RESULTS.push({ id: __meta.id, ok: false, error: __res?.error || "Unknown error" });
    }
  } catch (__err) {
    __INGEST_RESULTS.push({ id: __meta.id, ok: false, error: __err?.message || String(__err) });
  }
}
process.stdout.write("__INGEST_JSON__" + JSON.stringify(__INGEST_RESULTS) + "\\n");
`
    );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "slide-atelier-ingest-"));
  const tmpScript = path.join(tmpDir, "run-decompose.mjs");

  try {
    fs.writeFileSync(tmpScript, patched, "utf8");
    const proc = spawnSync(process.execPath, [tmpScript], {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024
    });

    if (proc.error) throw proc.error;
    if (proc.status !== 0) {
      throw new Error(
        `Isolated decompose failed (exit ${proc.status}): ${(proc.stderr || proc.stdout || "").trim()}`
      );
    }

    const marker = "__INGEST_JSON__";
    const lines = String(proc.stdout || "").split(/\r?\n/);
    const markerLine = [...lines].reverse().find((l) => l.startsWith(marker));
    if (!markerLine) {
      throw new Error(`Missing decompose output marker. stdout=${proc.stdout}`);
    }
    return JSON.parse(markerLine.slice(marker.length));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// 3. Normalization pass
// ---------------------------------------------------------------------------
function stripJunkPalette(arr) {
  if (!Array.isArray(arr)) return { arr, removed: 0 };
  let removed = 0;
  const cleaned = [];
  for (const c of arr) {
    if (typeof c === "string" && MS_OFFICE_JUNK_HEX.has(c.trim().toUpperCase())) {
      removed++;
      continue;
    }
    cleaned.push(c);
  }
  return { arr: cleaned, removed };
}

function isValidHex(color) {
  return typeof color === "string" && /^#[0-9a-fA-F]{6}$/.test(color.trim());
}

function sampleBgColorViaPython(imgRelSrc) {
  if (!imgRelSrc) return null;
  const absPath = path.join(ROOT, imgRelSrc);
  if (!fs.existsSync(absPath)) return null;
  const pyCode = [
    "import sys",
    "from PIL import Image",
    "im = Image.open(sys.argv[1]).convert('RGB').resize((32, 32))",
    "px = list(im.getdata())",
    "r = sum(p[0] for p in px) // len(px)",
    "g = sum(p[1] for p in px) // len(px)",
    "b = sum(p[2] for p in px) // len(px)",
    "print(f'#{r:02X}{g:02X}{b:02X}')"
  ].join("; ");

  try {
    const res = spawnSync("python", ["-c", pyCode, absPath], {
      encoding: "utf8",
      timeout: 4000,
      windowsHide: true
    });
    if (res.status !== 0) return null;
    const hex = String(res.stdout || "").trim();
    return isValidHex(hex) ? hex.toUpperCase() : null;
  } catch {
    return null;
  }
}

function isOrphanPillShape(sh, slots) {
  const x = Number(sh?.x) || 0;
  const y = Number(sh?.y) || 0;
  const w = Number(sh?.w) || 0;
  const h = Number(sh?.h) || 0;

  const isHeaderOrFooterBand =
    (y < 110 && h > 10 && h <= 76 && w <= 380) ||
    (y > 635 && h > 10 && h <= 65 && w <= 380);
  if (!isHeaderOrFooterBand) return false;

  const minX = x - 8;
  const maxX = x + w + 8;
  const minY = y - 8;
  const maxY = y + h + 8;

  for (const slot of slots || []) {
    const cx = (Number(slot?.x) || 0) + (Number(slot?.w) || 0) * 0.5;
    const cy = (Number(slot?.y) || 0) + (Number(slot?.h) || 0) * 0.5;
    if (cx >= minX && cx <= maxX && cy >= minY && cy <= maxY) {
      return false;
    }
  }
  return true;
}

function unifySiblingRolesOnSlide(slide) {
  const slots = Array.isArray(slide?.slots) ? slide.slots : [];
  if (slots.length < 2) return 0;

  const roleRe = /^pt-(title|desc)-(\d+)$/;
  const pointSlotCounts = new Map();
  for (const sl of slots) {
    if (sl && sl.pointIndex !== null && sl.pointIndex !== undefined) {
      pointSlotCounts.set(sl.pointIndex, (pointSlotCounts.get(sl.pointIndex) || 0) + 1);
    }
  }

  const candidates = [];
  for (const sl of slots) {
    if (!sl || sl.pointIndex === null || sl.pointIndex === undefined) continue;
    if (pointSlotCounts.get(sl.pointIndex) !== 1) continue;
    const m = String(sl.role || "").match(roleRe);
    if (!m) continue;
    candidates.push({
      slot: sl,
      kind: m[1],
      suffix: m[2],
      pointIndex: sl.pointIndex,
      x: Number(sl.x) || 0,
      y: Number(sl.y) || 0
    });
  }
  if (candidates.length < 2) return 0;

  let unifiedCount = 0;

  const unifyAxis = (axis) => {
    const sorted = [...candidates].sort((a, b) => a[axis] - b[axis]);
    const groups = [];
    for (const item of sorted) {
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && Math.abs(item[axis] - lastGroup[0][axis]) <= 28) {
        lastGroup.push(item);
      } else {
        groups.push([item]);
      }
    }

    for (const grp of groups) {
      const distinctPts = new Set(grp.map((g) => g.pointIndex));
      if (distinctPts.size < 2) continue;

      let titleCount = 0;
      let descCount = 0;
      for (const g of grp) {
        if (g.kind === "title") titleCount++;
        else descCount++;
      }
      if (titleCount === 0 || descCount === 0) continue;

      // Majority role; desc on tie
      const targetKind = titleCount > descCount ? "title" : "desc";
      for (const g of grp) {
        if (g.kind !== targetKind) {
          g.kind = targetKind;
          g.slot.role = `pt-${targetKind}-${g.suffix}`;
          unifiedCount++;
        }
      }
    }
  };

  unifyAxis("y");
  unifyAxis("x");

  return unifiedCount;
}

function normalizeScene(tplId, scene) {
  let paletteStripped = 0;
  let orphanPillsDropped = 0;
  let rolesUnified = 0;
  let bgSampled = null;

  // 1. Strip MS Office default junk palette colors
  if (Array.isArray(scene.palette)) {
    const res = stripJunkPalette(scene.palette);
    scene.palette = res.arr;
    paletteStripped += res.removed;
  }
  if (scene.theme && Array.isArray(scene.theme.palette)) {
    const res = stripJunkPalette(scene.theme.palette);
    scene.theme.palette = res.arr;
    paletteStripped += res.removed;
  }

  // 2 & 3. Drop orphan header/footer pill shapes & unify mismatched sibling roles
  const slides = Array.isArray(scene.slides) ? scene.slides : [];
  for (const slide of slides) {
    if (Array.isArray(slide.shapes) && slide.shapes.length > 0) {
      const before = slide.shapes.length;
      slide.shapes = slide.shapes.filter((sh) => !isOrphanPillShape(sh, slide.slots));
      orphanPillsDropped += before - slide.shapes.length;
    }
    rolesUnified += unifySiblingRolesOnSlide(slide);
  }

  // 4. Optional fallback: sample true background color if theme.bg missing/suspicious
  if (!scene.theme) scene.theme = {};
  const bg = scene.theme.bg;
  const suspiciousBg = !isValidHex(bg);
  if (suspiciousBg) {
    const bgSlide = slides.find((s) => s?.background?.type === "image" && s.background.src);
    if (bgSlide) {
      const sampled = sampleBgColorViaPython(bgSlide.background.src);
      if (sampled) {
        scene.theme.bg = sampled;
        bgSampled = sampled;
      }
    }
  }

  return {
    tplId,
    paletteStripped,
    orphanPillsDropped,
    rolesUnified,
    bgSampled
  };
}

function buildCatalogMetaFromScene(scene, existingEntry = null) {
  const slides = Array.isArray(scene.slides) ? scene.slides : [];
  const kinds = {};
  for (const s of slides) {
    const k = s.kind || "image";
    kinds[k] = (kinds[k] || 0) + 1;
  }

  const theme = scene.theme ? { ...scene.theme } : {};
  if (Array.isArray(theme.palette)) {
    theme.palette = stripJunkPalette(theme.palette).arr;
  }

  const rawPalette = Array.isArray(scene.palette)
    ? scene.palette
    : Array.isArray(existingEntry?.palette)
      ? existingEntry.palette
      : Array.isArray(theme.palette)
        ? theme.palette
        : [];
  const palette = stripJunkPalette(rawPalette).arr;

  const slidesMeta = slides.map((s) => ({
    slideIndex: s.slideIndex,
    kind: s.kind,
    maxPoints: s.maxPoints ?? 0,
    hasContentPhoto: Array.isArray(s.images) && s.images.some((im) => im.role === "contentPhoto"),
    slotRoles: [...new Set((Array.isArray(s.slots) ? s.slots : []).map((sl) => sl.role).filter(Boolean))].sort(),
    label: s.label || ""
  }));

  return {
    id: scene.id || existingEntry?.id,
    name: scene.name || existingEntry?.name || scene.id,
    category: scene.category || existingEntry?.category || "編輯",
    source: scene.source || existingEntry?.source || "Canva (使用者提供)",
    cover: scene.cover || existingEntry?.cover || `templates/${scene.id}/preview.jpg`,
    palette,
    theme,
    slideCount: slides.length,
    kinds,
    slidesMeta
  };
}

function upsertRealIndex(realIndex, updatedEntries) {
  const byId = new Map();
  for (const entry of updatedEntries) {
    if (entry && entry.id) byId.set(entry.id, entry);
  }

  const result = [];
  const seen = new Set();

  for (const item of realIndex) {
    if (!item || !item.id || seen.has(item.id)) continue;
    seen.add(item.id);
    if (byId.has(item.id)) {
      result.push(byId.get(item.id));
    } else {
      result.push(item);
    }
  }

  for (const [id, entry] of byId.entries()) {
    if (!seen.has(id)) {
      seen.add(id);
      result.push(entry);
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// 4. Preview thumbnail generation via Headless Edge
// ---------------------------------------------------------------------------
function findEdgeExecutable() {
  for (const candidate of EDGE_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function renderSlideToHtml(slide, theme) {
  const bg = slide?.background || {};
  const bgColor = bg.color || theme?.bg || "#FFFFFF";
  const bgStyle =
    bg.type === "image" && bg.src
      ? `background-color:${bgColor};background-image:url('/${bg.src.replace(/^\/+/, "")}');background-size:cover;background-position:center;`
      : `background-color:${bgColor};`;

  const elements = [];

  for (const sh of slide?.shapes || []) {
    const x = Number(sh.x) || 0;
    const y = Number(sh.y) || 0;
    const w = Math.max(0, Number(sh.w) || 0);
    const h = Math.max(0, Number(sh.h) || 0);
    const rot = Number(sh.rot) || 0;
    const op = sh.opacity !== undefined ? Number(sh.opacity) : 1;
    const z = Number(sh.z) || 1;
    const transform = rot ? `transform:rotate(${rot}deg);transform-origin:center;` : "";

    if (sh.geom === "svgPath" && sh.svgPath) {
      const vbW = Number(sh.vbW) || 1000;
      const vbH = Number(sh.vbH) || 1000;
      const fill = sh.fill || "none";
      const stroke = sh.stroke || "none";
      const sw = sh.strokeWidth ? (Number(sh.strokeWidth) * vbW) / Math.max(1, w) : 0;
      elements.push(
        `<svg viewBox="0 0 ${vbW} ${vbH}" preserveAspectRatio="none" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;opacity:${op};z-index:${z};${transform};overflow:visible;">` +
          `<path d="${escapeHtml(sh.svgPath)}" fill="${escapeHtml(fill)}" stroke="${escapeHtml(stroke)}" stroke-width="${sw}"/>` +
          `</svg>`
      );
    } else {
      const rx = Number(sh.rx) || 0;
      const fillCss = sh.fillGradient
        ? `background:${sh.fillGradient};`
        : sh.fill
          ? `background:${sh.fill};`
          : "";
      const borderCss = sh.stroke ? `border:${Number(sh.strokeWidth) || 1}px solid ${sh.stroke};` : "";
      elements.push(
        `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;border-radius:${rx}px;opacity:${op};z-index:${z};${fillCss}${borderCss}${transform}"></div>`
      );
    }
  }

  for (const im of slide?.images || []) {
    if (!im?.src) continue;
    const x = Number(im.x) || 0;
    const y = Number(im.y) || 0;
    const w = Math.max(0, Number(im.w) || 0);
    const h = Math.max(0, Number(im.h) || 0);
    const rot = Number(im.rot) || 0;
    const z = Number(im.z) || 1;
    const rx = Number(im.borderRadius) || 0;
    const transform = rot ? `transform:rotate(${rot}deg);transform-origin:center;` : "";
    elements.push(
      `<img src="/${im.src.replace(/^\/+/, "")}" alt="" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;object-fit:cover;border-radius:${rx}px;z-index:${z};${transform}" />`
    );
  }

  for (const sl of slide?.slots || []) {
    const x = Number(sl.x) || 0;
    const y = Number(sl.y) || 0;
    const w = Math.max(0, Number(sl.w) || 0);
    const h = Math.max(0, Number(sl.h) || 0);
    const z = Number(sl.z) || 10;
    const fsPx = Number(sl.fontSize) || 20;
    const fw = sl.bold ? 700 : 400;
    const color = sl.color || theme?.text || "#111111";
    const align = sl.align || "left";
    const vAlign =
      sl.vAnchor === "middle" || sl.vAnchor === "ctr"
        ? "center"
        : sl.vAnchor === "bottom" || sl.vAnchor === "b"
          ? "flex-end"
          : "flex-start";
    const ff = sl.fontFamily
      ? `'${String(sl.fontFamily).replace(/'/g, "")}', 'Microsoft JhengHei', sans-serif`
      : `'Microsoft JhengHei', sans-serif`;
    elements.push(
      `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:${z};display:flex;flex-direction:column;justify-content:${vAlign};overflow:hidden;">` +
        `<div style="font-family:${ff};font-size:${fsPx}px;font-weight:${fw};color:${escapeHtml(color)};text-align:${escapeHtml(align)};line-height:1.18;word-break:break-word;white-space:pre-wrap;">${escapeHtml(sl.sampleText || "")}</div>` +
        `</div>`
    );
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1280px; height: 720px; overflow: hidden; background: #fff; }
  .stage { position: relative; width: 1280px; height: 720px; overflow: hidden; ${bgStyle} }
</style>
</head>
<body><div class="stage">${elements.join("")}</div></body>
</html>`;
}

async function generatePreviews(tplIds) {
  if (tplIds.length === 0) return { generated: 0, skipped: 0, failed: 0 };
  const edgePath = findEdgeExecutable();
  if (!edgePath) {
    console.warn("[WARN] Microsoft Edge not found; skipping preview.jpg generation.");
    return { generated: 0, skipped: tplIds.length, failed: 0 };
  }

  const sceneMap = new Map();
  for (const id of tplIds) {
    const scenePath = path.join(TEMPLATES_DIR, id, "scene.json");
    if (!fs.existsSync(scenePath)) continue;
    const scene = readJson(scenePath);
    if (Array.isArray(scene.slides) && scene.slides.length > 0) {
      sceneMap.set(id, scene);
    }
  }
  if (sceneMap.size === 0) return { generated: 0, skipped: tplIds.length, failed: 0 };

  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    const previewMatch = urlPath.match(/^\/__preview__\/([^/]+)\.html$/);
    if (previewMatch) {
      const scene = sceneMap.get(previewMatch[1]);
      if (!scene) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const slide0 = scene.slides[0];
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderSlideToHtml(slide0, scene.theme));
      return;
    }

    const safeRel = path.normalize(urlPath).replace(/^(\.\.(\/|\\|$))+/, "").replace(/^[/\\]+/, "");
    const absFile = path.join(ROOT, safeRel);
    if (!absFile.startsWith(ROOT) || !fs.existsSync(absFile) || fs.statSync(absFile).isDirectory()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(absFile).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    fs.createReadStream(absFile).pipe(res);
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const dbgPort = 9400 + Math.floor(Math.random() * 400);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "slide-atelier-edge-"));

  const browser = spawn(
    edgePath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      `--remote-debugging-port=${dbgPort}`,
      `--user-data-dir=${userDataDir}`
    ],
    { windowsHide: true, stdio: "ignore" }
  );

  let ws;
  let generated = 0;
  let failed = 0;

  try {
    let targets;
    for (let i = 0; i < 60; i++) {
      try {
        targets = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
        if (Array.isArray(targets) && targets.some((t) => t.type === "page")) break;
      } catch {
        // retry until Edge CDP is ready
      }
      await delay(150);
    }
    const pageTarget = Array.isArray(targets) ? targets.find((t) => t.type === "page") : null;
    if (!pageTarget) throw new Error("Failed to connect to Headless Edge CDP target.");

    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.addEventListener("open", res, { once: true });
      ws.addEventListener("error", rej, { once: true });
    });

    let seq = 0;
    const pending = new Map();
    ws.addEventListener("message", (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
      }
    });

    const send = (method, params = {}) =>
      new Promise((res, rej) => {
        const id = ++seq;
        pending.set(id, { resolve: res, reject: rej });
        ws.send(JSON.stringify({ id, method, params }));
      });

    const evalJs = async (expression) => {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      }
      return r.result?.value;
    };

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Network.enable");
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1280,
      height: 720,
      deviceScaleFactor: 1,
      mobile: false
    });

    for (const id of sceneMap.keys()) {
      try {
        await send("Page.navigate", { url: `http://127.0.0.1:${port}/__preview__/${id}.html` });
        for (let i = 0; i < 60; i++) {
          const ready = await evalJs("document.readyState === 'complete'");
          if (ready) break;
          await delay(100);
        }
        await evalJs(
          `Promise.all(Array.from(document.querySelectorAll('img')).map(im => im.complete ? Promise.resolve() : new Promise(r => { im.addEventListener('load', r, { once: true }); im.addEventListener('error', r, { once: true }); setTimeout(r, 2000); })))`
        );
        await delay(80);
        const shot = await send("Page.captureScreenshot", {
          format: "jpeg",
          quality: 82,
          clip: { x: 0, y: 0, width: 1280, height: 720, scale: 0.35 }
        });
        const outPath = path.join(TEMPLATES_DIR, id, "preview.jpg");
        fs.writeFileSync(outPath, Buffer.from(shot.data, "base64"));
        generated++;
        console.log(`[THUMB] ${id} -> templates/${id}/preview.jpg`);
      } catch (err) {
        failed++;
        console.warn(`[THUMB-ERR] ${id}: ${err.message}`);
      }
    }
  } finally {
    if (ws) ws.close();
    browser.kill();
    server.close();
    await delay(120);
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }

  return { generated, skipped: tplIds.length - sceneMap.size, failed };
}

// ---------------------------------------------------------------------------
// 5. Main workflows
// ---------------------------------------------------------------------------
async function runNormalizeOnly(ids) {
  const realIndex = fs.existsSync(REAL_INDEX_PATH) ? readJson(REAL_INDEX_PATH) : [];
  const existingMap = new Map(realIndex.map((it) => [it.id, it]));
  const updatedEntries = [];
  const missingThumbs = [];

  for (const id of ids) {
    const scenePath = path.join(TEMPLATES_DIR, id, "scene.json");
    if (!fs.existsSync(scenePath)) {
      console.warn(`[SKIP] ${id}: missing ${scenePath}`);
      continue;
    }

    const scene = readJson(scenePath);
    const stats = normalizeScene(id, scene);
    writeJson(scenePath, scene);

    const entry = buildCatalogMetaFromScene(scene, existingMap.get(id) || null);
    updatedEntries.push(entry);

    const bgInfo = stats.bgSampled ? `, bgSampled=${stats.bgSampled}` : "";
    console.log(
      `[NORM] ${id} | paletteStripped=${stats.paletteStripped} | orphanPillsDropped=${stats.orphanPillsDropped} | rolesUnified=${stats.rolesUnified}${bgInfo}`
    );

    const previewPath = path.join(TEMPLATES_DIR, id, "preview.jpg");
    if (!fs.existsSync(previewPath)) {
      missingThumbs.push(id);
    }
  }

  if (updatedEntries.length > 0) {
    const merged = upsertRealIndex(realIndex, updatedEntries);
    writeJson(REAL_INDEX_PATH, merged);
    console.log(`[INDEX] Updated ${updatedEntries.length} template(s) in templates/real-index.json (total=${merged.length})`);
  }

  if (missingThumbs.length > 0) {
    await generatePreviews(missingThumbs);
  }
}

async function runIngest(opts) {
  const files = collectPptxFiles(opts.input);
  if (files.length === 0) {
    console.log("No .pptx files found to ingest.");
    return;
  }

  if (!fs.existsSync(RAW_DIR)) fs.mkdirSync(RAW_DIR, { recursive: true });
  const realIndex = fs.existsSync(REAL_INDEX_PATH) ? readJson(REAL_INDEX_PATH) : [];
  let nextNum = getNextSeqNumber(opts.prefix, realIndex);

  const metaList = [];
  for (const srcFile of files) {
    const id = formatTemplateId(opts.prefix, nextNum++);
    const dstRaw = path.join(RAW_DIR, `${id}.pptx`);
    fs.copyFileSync(srcFile, dstRaw);
    const name = deriveTemplateName(srcFile, id);
    metaList.push({
      id,
      name,
      category: opts.category,
      source: opts.source,
      cover: `templates/${id}/preview.jpg`
    });
    console.log(`[COPY] ${path.basename(srcFile)} -> templates/_raw/${id}.pptx (name="${name}")`);
  }

  console.log(`[DECOMPOSE] Running isolated xml-decompose on: ${metaList.map((m) => m.id).join(", ")}`);
  const decomposeResults = runIsolatedDecompose(metaList);
  const metaMap = new Map(metaList.map((m) => [m.id, m]));
  const updatedEntries = [];
  const needThumbs = [];

  for (const res of decomposeResults) {
    if (!res.ok) {
      console.error(`[ERR] ${res.id}: ${res.error}`);
      continue;
    }

    const scenePath = path.join(TEMPLATES_DIR, res.id, "scene.json");
    if (!fs.existsSync(scenePath)) {
      console.error(`[ERR] ${res.id}: scene.json was not written`);
      continue;
    }

    const scene = readJson(scenePath);
    const normStats = normalizeScene(res.id, scene);
    writeJson(scenePath, scene);

    const entry = buildCatalogMetaFromScene(scene, metaMap.get(res.id) || res.entry);
    updatedEntries.push(entry);

    const bgInfo = normStats.bgSampled ? `, bgSampled=${normStats.bgSampled}` : "";
    console.log(
      `[OK] ${res.id} | ${entry.slideCount} slides | paletteStripped=${normStats.paletteStripped} | orphanPillsDropped=${normStats.orphanPillsDropped} | rolesUnified=${normStats.rolesUnified}${bgInfo}`
    );

    if (!opts.skipThumbs) {
      needThumbs.push(res.id);
    }
  }

  if (updatedEntries.length > 0) {
    const merged = upsertRealIndex(realIndex, updatedEntries);
    writeJson(REAL_INDEX_PATH, merged);
    console.log(`[INDEX] Upserted ${updatedEntries.length} template(s) into templates/real-index.json (total=${merged.length})`);
  }

  if (needThumbs.length > 0) {
    await generatePreviews(needThumbs);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.normalizeOnly && opts.normalizeOnly.length > 0) {
    await runNormalizeOnly(opts.normalizeOnly);
    return;
  }
  if (!opts.input) {
    printUsage();
    process.exitCode = 1;
    return;
  }
  await runIngest(opts);
}

main().catch((err) => {
  console.error(`[FATAL] ${err?.message || err}`);
  process.exitCode = 1;
});
