#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('e:/slide-atelier');
const tplDir = path.join(root, 'templates');
const realIdxPath = path.join(tplDir, 'real-index.json');
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));

const dirs = fs.readdirSync(tplDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== '_raw' && fs.existsSync(path.join(tplDir, d.name, 'scene.json')))
  .map((d) => d.name)
  .sort();

let slidesBefore = 0, slidesAfter = 0, removedSlides = 0, removedPromoSlides = 0, removedBrokenDiagram = 0, fixedWatermarks = 0, removedBrokenImgs = 0, dedupedSlots = 0, missingMedia = 0;
const PROMO_SLIDE_RE = /Show and explain your web|gadget template|Place your screenshot|\b(?:MOBILE|TABLET|DESKTOP|ANDROID|iPHONE|SMARTPHONE|LAPTOP)\s+PROJECT\b|Free templates for all your presentation needs|Special thanks to all the people|Presentation design|This presentation uses the following typographies|Editable Icons|Instructions for use|Icon pack|SlidesCarnival|Fonts & colors used|resiz(?:e|able) and edit/i;
const MISMATCHED_LEGACY_IDS = new Set(['sc00001', 'sc00014', 'sc00018', 'sc00064', 'sc00091', 'sc00106', 'sc00116', 'sc00123', 'sc00130', 'sc00194']);
const realIndex = [];
const totalKinds = {};

for (const id of dirs) {
  if (MISMATCHED_LEGACY_IDS.has(id)) continue;
  const sPath = path.join(tplDir, id, 'scene.json');
  const scene = readJson(sPath);
  const s0Text = ((scene.slides?.[0]?.slots || []).map((sl) => sl.sampleText || '').join(' ')).trim();
  if (/^this is your presentation title$/i.test(s0Text)) continue;
  let dirty = false;
  const origSlides = Array.isArray(scene.slides) ? scene.slides : [];
  slidesBefore += origSlides.length;

  const cleanSlides = [];
  for (const s of origSlides) {
    if (!s || typeof s !== 'object') { removedSlides++; dirty = true; continue; }
    const slideText = `${s.label || ''} ${(s.slots || []).map((sl) => sl.sampleText || '').join(' ')}`;
    if (PROMO_SLIDE_RE.test(slideText)) { removedPromoSlides++; dirty = true; continue; }
    // Filter out stock-headshot "Meet Our Team" slides
    const portraitDecos = (s.images || []).filter((im) => {
      if (im.role !== 'decoImg') return false;
      const w = Number(im.w || 0), h = Number(im.h || 0);
      if (w < 90 || h < 90) return false;
      const ratio = w / h;
      return ratio >= 0.65 && ratio <= 1.5;
    }).length;
    if (portraitDecos >= 3 || /\b(?:our team|meet the team|team members)\b/i.test(slideText)) {
      removedBrokenDiagram++;
      dirty = true;
      continue;
    }
    // Filter out floating world-map pin slides (tiny diamonds/dots with <= 2 points or <= 3 slots)
    const mapPins = (s.shapes || []).filter((sh) =>
      (sh.geom === 'diamond' || sh.geom === 'ellipse') &&
      Number(sh.w || 0) >= 8 && Number(sh.w || 0) <= 36 &&
      Number(sh.h || 0) >= 8 && Number(sh.h || 0) <= 36
    ).length;
    if ((mapPins >= 4 && (s.maxPoints || 0) <= 2) || (mapPins >= 5 && (s.slots || []).length <= 3)) {
      removedBrokenDiagram++;
      dirty = true;
      continue;
    }
    // Background broken check
    if (s.background?.type === 'image' && s.background.src) {
      if (!fs.existsSync(path.join(root, s.background.src))) {
        s.background = { type: 'solid', color: scene.theme?.bg || '#FFFFFF' };
        removedBrokenImgs++;
        dirty = true;
      }
    }
    // Strip watermarks + broken images
    const nextImgs = [];
    for (const im of (s.images || [])) {
      const isWm = im.role === 'decoImg' && im.y < 140 && im.w > 200 && im.h < 85 && Math.abs((im.x + im.w / 2) - 640) < 45;
      if (isWm) { fixedWatermarks++; dirty = true; continue; }
      if (im.src && !fs.existsSync(path.join(root, im.src))) { removedBrokenImgs++; dirty = true; continue; }
      nextImgs.push(im);
    }
    s.images = nextImgs;

    // Deduplicate exact overlapping slots
    const seenSlot = new Set();
    const dedupedExact = [];
    for (const sl of (s.slots || [])) {
      const key = `${sl.role}|${Math.round(sl.x/2)}|${Math.round(sl.y/2)}|${Math.round(sl.w/2)}|${Math.round(sl.h/2)}`;
      if (seenSlot.has(key)) { dedupedSlots++; dirty = true; continue; }
      seenSlot.add(key);
      dedupedExact.push(sl);
    }

    // Group by semantic role to eliminate duplicate pt-* slots & broken funnel/pyramid diagrams
    const byRole = new Map();
    for (const sl of dedupedExact) {
      const r = String(sl.role || '');
      if (!byRole.has(r)) byRole.set(r, []);
      byRole.get(r).push(sl);
    }
    let brokenDiagram = false;
    const nextSlots = [];
    for (const [r, arr] of byRole.entries()) {
      if (arr.length >= 3 && /^(?:pt-desc|pt-title)/.test(r)) {
        brokenDiagram = true;
        break;
      }
      if (arr.length > 1) {
        arr.sort((a, b) => (Number(b.w || 0) * Number(b.h || 0)) - (Number(a.w || 0) * Number(a.h || 0)));
        nextSlots.push(arr[0]);
        dedupedSlots += arr.length - 1;
        dirty = true;
      } else {
        nextSlots.push(arr[0]);
      }
    }
    if (brokenDiagram) { removedBrokenDiagram++; dirty = true; continue; }

    // Filter out unrenderable dense chart/axis grids (>= 12 thin lines)
    const lineCount = (s.shapes || []).filter((sh) => sh.geom === 'line' || (sh.geom === 'rect' && (Number(sh.w || 0) <= 3 || Number(sh.h || 0) <= 3))).length;
    if (lineCount >= 12) { removedBrokenDiagram++; dirty = true; continue; }

    // Filter out Venn / opaque ellipse covering >= 2 text slots
    const overlapArea = (a, b) => {
      const ax = Number(a.x || 0), ay = Number(a.y || 0), aw = Number(a.w || 0), ah = Number(a.h || 0);
      const bx = Number(b.x || 0), by = Number(b.y || 0), bw = Number(b.w || 0), bh = Number(b.h || 0);
      const ox = Math.min(ax + aw, bx + bw) - Math.max(ax, bx);
      const oy = Math.min(ay + ah, by + bh) - Math.max(ay, by);
      return ox > 0 && oy > 0 ? ox * oy : 0;
    };
    const bigEllipses = (s.shapes || []).filter((sh) =>
      sh.geom === 'ellipse' &&
      Number(sh.w || 0) >= 140 && Number(sh.h || 0) >= 140 && Number(sh.w || 0) < 900 &&
      sh.fill && !/^(?:none|transparent)$/i.test(String(sh.fill).trim()) &&
      (sh.opacity == null || Number(sh.opacity) >= 0.5)
    );
    let vennBlocked = false;
    for (const el of bigEllipses) {
      let covered = 0;
      const elZ = Number(el.z || 0);
      for (const sl of nextSlots) {
        const slArea = Number(sl.w || 0) * Number(sl.h || 0);
        if (slArea <= 0) continue;
        if (elZ > Number(sl.z || 0) && overlapArea(el, sl) > slArea * 0.30) covered++;
      }
      if (covered >= 2) { vennBlocked = true; break; }
    }
    if (vennBlocked) { removedBrokenDiagram++; dirty = true; continue; }

    // Filter out slides with ANY severe slot-to-slot overlap (horizontal OR vertical: ox > 14 && oy > 14 && > 20% of smaller)
    let hasSlotOverlap = false;
    for (let i = 0; i < nextSlots.length && !hasSlotOverlap; i++) {
      const a = nextSlots[i];
      const aa = Number(a.w || 0) * Number(a.h || 0);
      if (aa <= 0) continue;
      for (let j = i + 1; j < nextSlots.length; j++) {
        const b = nextSlots[j];
        const ba = Number(b.w || 0) * Number(b.h || 0);
        if (ba <= 0) continue;
        const ox = Math.min(Number(a.x || 0) + Number(a.w || 0), Number(b.x || 0) + Number(b.w || 0)) - Math.max(Number(a.x || 0), Number(b.x || 0));
        const oy = Math.min(Number(a.y || 0) + Number(a.h || 0), Number(b.y || 0) + Number(b.h || 0)) - Math.max(Number(a.y || 0), Number(b.y || 0));
        if (ox > 14 && oy > 14 && (ox * oy) > Math.min(aa, ba) * 0.20) {
          hasSlotOverlap = true;
          break;
        }
      }
    }
    if (hasSlotOverlap) { removedBrokenDiagram++; dirty = true; continue; }

    // Invariant: No unowned horizontal bar-chart rectangles (>= 3 stacked bars, similar x, varying widths)
    if (s.kind !== 'cover' && s.kind !== 'section') {
      const horizBars = (s.shapes || []).filter((sh) =>
        (sh.geom === 'rect' || sh.geom === 'roundRect') &&
        sh.fill && !/^(?:none|transparent)$/i.test(String(sh.fill).trim()) &&
        (sh.pointIndex === null || sh.pointIndex === undefined || sh.pointIndex === '') &&
        Number(sh.w || 0) >= 200 && Number(sh.h || 0) >= 24 && Number(sh.h || 0) <= 95
      );
      let isBarChart = false;
      for (let i = 0; i < horizBars.length && !isBarChart; i++) {
        const baseX = Number(horizBars[i].x || 0);
        const group = horizBars.filter((b) => Math.abs(Number(b.x || 0) - baseX) <= 15);
        if (group.length >= 3) {
          const ws = group.map((b) => Number(b.w || 0));
          const maxW = Math.max(...ws), minW = Math.min(...ws);
          if (maxW - minW >= 60) {
            const ys = group.map((b) => Number(b.y || 0)).sort((a, b) => a - b);
            const distinctY = ys.filter((y, idx) => idx === 0 || y - ys[idx - 1] >= 18).length;
            if (distinctY >= 3) isBarChart = true;
          }
        }
      }
      if (isBarChart) { removedBrokenDiagram++; dirty = true; continue; }
    }

    // Invariant: Point symmetry & minimum readable width across pt-* slots
    const ptMap = new Map();
    let maxPi = -1;
    const descWidths = [];
    const descHeights = [];
    const titleWidths = [];
    for (const sl of nextSlots) {
      const role = String(sl.role || '');
      if (sl.pointIndex !== null && sl.pointIndex !== undefined && sl.pointIndex !== '') {
        const n = Number(sl.pointIndex);
        if (Number.isFinite(n) && n >= 0) {
          if (n > maxPi) maxPi = n;
          if (!ptMap.has(n)) ptMap.set(n, { hasTitle: false, hasDesc: false });
          if (/^pt-title/.test(role)) ptMap.get(n).hasTitle = true;
          if (/^pt-desc/.test(role)) ptMap.get(n).hasDesc = true;
        }
      }
      if (/^pt-desc/.test(role)) {
        descWidths.push(Number(sl.w || 0));
        descHeights.push(Number(sl.h || 0));
      }
      if (/^pt-title/.test(role)) titleWidths.push(Number(sl.w || 0));
    }
    if (maxPi >= 1) {
      let allPresent = true;
      let bothCount = 0;
      for (let i = 0; i <= maxPi; i++) {
        const entry = ptMap.get(i);
        if (!entry) { allPresent = false; break; }
        if (entry.hasTitle && entry.hasDesc) bothCount++;
      }
      if (!allPresent) { removedBrokenDiagram++; dirty = true; continue; }
      if (bothCount > 0 && bothCount < Math.ceil((maxPi + 1) * 0.75)) {
        removedBrokenDiagram++;
        dirty = true;
        continue;
      }
      if (descWidths.length > 0) {
        const minDw = Math.min(...descWidths), maxDw = Math.max(...descWidths);
        if (minDw < 160 || (minDw > 0 && maxDw / minDw > 2.2)) {
          removedBrokenDiagram++;
          dirty = true;
          continue;
        }
      }
      if (descHeights.length > 0 && Math.min(...descHeights) < 36) {
        removedBrokenDiagram++;
        dirty = true;
        continue;
      }
      if (titleWidths.length > 0) {
        const minTw = Math.min(...titleWidths), maxTw = Math.max(...titleWidths);
        if (minTw < 100 || (minTw > 0 && maxTw / minTw > 2.5)) {
          removedBrokenDiagram++;
          dirty = true;
          continue;
        }
      }
    }

    if (nextSlots.length === 0) { removedSlides++; dirty = true; continue; }
    s.slots = nextSlots;
    // Sync maxPoints after deduplicating slots
    const nextMaxPts = maxPi >= 0 ? maxPi + 1 : 0;
    if (s.maxPoints !== nextMaxPts) { s.maxPoints = nextMaxPts; dirty = true; }
    s.slideIndex = cleanSlides.length;
    cleanSlides.push(s);
  }

  if (cleanSlides.length < 5) {
    removedSlides += cleanSlides.length;
    continue;
  }
  slidesAfter += cleanSlides.length;
  scene.slides = cleanSlides;
  // Sync dominant solid slide background color into scene.theme.bg when >= 40% of slides share it
  const bgCounts = {};
  for (const sl of cleanSlides) {
    const c = String(sl.background?.color || '').toUpperCase();
    if (/^#[0-9A-F]{6}$/.test(c)) bgCounts[c] = (bgCounts[c] || 0) + 1;
  }
  const topBg = Object.entries(bgCounts).sort((a, b) => b[1] - a[1])[0];
  if (topBg && scene.theme) {
    const [domBg, domCnt] = topBg;
    if (domCnt >= Math.ceil(cleanSlides.length * 0.4) && String(scene.theme.bg || '').toUpperCase() !== domBg) {
      const r = parseInt(domBg.slice(1, 3), 16) / 255;
      const g = parseInt(domBg.slice(3, 5), 16) / 255;
      const b = parseInt(domBg.slice(5, 7), 16) / 255;
      const lin = (v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
      const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      scene.theme.bg = domBg;
      scene.theme.text = lum < 0.25 ? '#F8FAFC' : '#111827';
      dirty = true;
    }
  }
  if (dirty) fs.writeFileSync(sPath, JSON.stringify(scene, null, 2), 'utf8');

  const kinds = {};
  for (const s of cleanSlides) {
    kinds[s.kind] = (kinds[s.kind] || 0) + 1;
    totalKinds[s.kind] = (totalKinds[s.kind] || 0) + 1;
    for (const im of (s.images || [])) {
      if (im.src && !fs.existsSync(path.join(root, im.src))) missingMedia++;
    }
  }
  const previewJpg = `templates/${scene.id}/preview.jpg`;
  const previewPng = `templates/${scene.id}/preview.png`;
  const coverOk = fs.existsSync(path.join(root, previewJpg))
    ? previewJpg
    : (fs.existsSync(path.join(root, previewPng))
      ? previewPng
      : (scene.cover && fs.existsSync(path.join(root, scene.cover)) ? scene.cover : ''));
  realIndex.push({
    id: scene.id,
    name: scene.name,
    category: scene.category,
    source: scene.source,
    cover: coverOk,
    palette: scene.theme?.palette || [],
    theme: scene.theme,
    slideCount: cleanSlides.length,
    kinds,
    slidesMeta: cleanSlides.map((s) => ({
      slideIndex: s.slideIndex,
      kind: s.kind,
      maxPoints: s.maxPoints,
      label: s.label
    }))
  });
}

fs.writeFileSync(realIdxPath, JSON.stringify(realIndex, null, 2), 'utf8');
console.log(JSON.stringify({
  templates: realIndex.length,
  slidesBefore,
  slidesAfter,
  removedSlides,
  removedPromoSlides,
  removedBrokenDiagram,
  fixedWatermarks,
  removedBrokenImgs,
  dedupedSlots,
  missingMedia,
  missingCovers: realIndex.filter((t) => !t.cover).length,
  totalKinds
}, null, 2));
