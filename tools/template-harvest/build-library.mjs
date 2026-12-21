#!/usr/bin/env node
// Builds templates/<id>/template.json and templates/index.json from raw.json files.
import fs from 'node:fs';
import path from 'node:path';

const templatesRoot = path.resolve('e:/slide-atelier/templates');
const rawDir = path.join(templatesRoot, '_raw');
const sourcesPath = path.join(rawDir, 'sources.json');

let sourcesMap = new Map();
if (fs.existsSync(sourcesPath)) {
  try {
    const arr = JSON.parse(fs.readFileSync(sourcesPath, 'utf8'));
    if (Array.isArray(arr)) {
      for (const s of arr) {
        if (s && s.id) sourcesMap.set(s.id, s);
      }
    }
  } catch (e) {
    console.warn('Warning: failed to read sources.json:', e.message);
  }
}

const dropTextRe = /slidescarnival|instructions|credits|free resources|presentation template|thank(s| you) for|@|https?:/i;

function isCreditOrInstructionSlide(slots) {
  const joined = slots.map((s) => String(s.text || '')).join(' \n ');
  if (dropTextRe.test(joined)) return true;
  if (/font(?:s)?\s+(?:used|are)|color palette|icon pack|editable icon|infographics/i.test(joined) && slots.length >= 4) return true;
  return false;
}

function median(nums) {
  if (!nums.length) return 16;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function xOverlapRatio(a, b) {
  const x1 = Math.max(a.x, b.x);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const overlap = Math.max(0, x2 - x1);
  const minW = Math.max(1, Math.min(a.w, b.w));
  return overlap / minW;
}

function sortReadingOrder(slots) {
  return [...slots].sort((a, b) => {
    if (Math.abs(a.y - b.y) <= 24) return a.x - b.x;
    return a.y - b.y;
  });
}

function isNumberText(t) {
  return /^\d{1,2}\.?$/.test(String(t || '').trim());
}

function cleanFontSize(px) {
  const n = Number(px);
  if (!Number.isFinite(n) || n <= 0) return 18;
  return Math.round(n * 10) / 10;
}

const footerNoiseRe = /^(canva corporation|company name|your company|brand name|website|www\.|page \d+|add your name.*|march \d+.*|home|about|about us|service|services|contact|contents|introduction|\d{2}\.\d{2}\.\d{2,4}|\d{2}\/\d{2}\/\d{2,4})$/i;

function classifySlide(slide, isFirstKept) {
  const slots = (slide.slots || []).filter((s) => {
    const t = String(s?.text || '').trim();
    if (!t) return false;
    if (footerNoiseRe.test(t)) return false;
    // Skip tiny header/footer chrome bars (e.g. nav links or page footers)
    if (Number(s.y) >= 640 && Number(s.fontSize) <= 18 && t.length <= 32) return false;
    if (Number(s.y) <= 58 && Number(s.fontSize) <= 18 && t.length <= 24) return false;
    // Skip slots too cramped vertically for readable Chinese body text (except number badges)
    if (!isNumberText(t) && Number(s.h) < 24) return false;
    return true;
  });
  if (slots.length === 0 || slots.length > 16) return null;
  if (isCreditOrInstructionSlide(slots)) return null;

  // Normalize slots with stable id
  const norm = slots.map((s, idx) => ({
    id: `s${idx}`,
    x: Number(s.x) || 0,
    y: Number(s.y) || 0,
    w: Math.max(24, Number(s.w) || 80),
    h: Math.max(18, Number(s.h) || 28),
    origText: String(s.text || '').trim(),
    fontSize: cleanFontSize(s.fontSize),
    bold: Boolean(s.bold),
    color: /^#[0-9A-F]{6}$/i.test(String(s.color || '')) ? String(s.color).toUpperCase() : '#1A1A1A',
    fontName: String(s.fontName || 'Noto Sans TC'),
    align: ['left', 'center', 'right', 'justify'].includes(s.align) ? s.align : 'left',
    vAnchor: ['top', 'middle', 'bottom'].includes(s.vAnchor) ? s.vAnchor : 'top'
  }));

  // 1. Separate number badges first (do not pick as title/subtitle)
  const numberSlots = [];
  const nonNum = [];
  for (const s of norm) {
    if (isNumberText(s.origText) && s.w <= 160) numberSlots.push(s);
    else nonNum.push(s);
  }
  if (nonNum.length === 0) return null;

  // 2. Title = largest fontSize (tie -> topmost)
  const bySize = [...nonNum].sort((a, b) => {
    if (Math.abs(b.fontSize - a.fontSize) > 1.5) return b.fontSize - a.fontSize;
    return a.y - b.y;
  });
  const titleSlot = bySize[0];
  const restAfterTitle = nonNum.filter((s) => s.id !== titleSlot.id);

  // Drop malformed slides where the "title" is actually one of >=3 equal giant column headers (e.g. pillar caps)
  const titleRowPeers = restAfterTitle.filter(
    (s) => Math.abs(s.y - titleSlot.y) <= 24 && Math.abs(s.fontSize - titleSlot.fontSize) <= Math.max(4, titleSlot.fontSize * 0.15)
  );
  if (titleRowPeers.length >= 2 && titleSlot.w < 380) {
    return null;
  }

  // 3. Subtitle = next-largest slot within 160px below/near title (must not be far away)
  let subtitleSlot = null;
  const subCandidates = restAfterTitle
    .filter((s) => {
      const dy = s.y - (titleSlot.y + titleSlot.h);
      const nearY = dy >= -40 && dy <= 160;
      const overlap = xOverlapRatio(s, titleSlot) >= 0.25 || Math.abs(s.x - titleSlot.x) <= 120;
      return nearY && overlap && s.w >= Math.min(240, titleSlot.w * 0.45);
    })
    .sort((a, b) => {
      if (Math.abs(b.fontSize - a.fontSize) > 1.5) return b.fontSize - a.fontSize;
      return a.y - b.y;
    });

  // Only assign subtitle when there are at least 2 remaining or it's a cover/section feel
  if (subCandidates.length > 0 && (restAfterTitle.length <= 2 || subCandidates[0].fontSize >= titleSlot.fontSize * 0.35 || subCandidates[0].origText.length >= 12)) {
    // Avoid grabbing one of several equal grid headers as subtitle
    const cand = subCandidates[0];
    const sameRowPeers = restAfterTitle.filter((p) => p.id !== cand.id && Math.abs(p.y - cand.y) <= 24 && Math.abs(p.fontSize - cand.fontSize) <= 2);
    if (sameRowPeers.length === 0) {
      subtitleSlot = cand;
    }
  }

  const bodySlots = sortReadingOrder(
    restAfterTitle.filter((s) => !subtitleSlot || s.id !== subtitleSlot.id)
  );
  const sortedNumbers = sortReadingOrder(numberSlots);

  // 4. Pair body slots into point groups: short slot (<=30 chars, font >= median body) followed directly below by overlapping x-range slot
  const medBodyFont = median(bodySlots.map((s) => s.fontSize));
  const used = new Set();
  const pointGroups = [];
  const singles = [];

  for (let i = 0; i < bodySlots.length; i++) {
    const a = bodySlots[i];
    if (used.has(a.id)) continue;

    if (a.origText.length <= 30 && a.fontSize >= medBodyFont * 0.95) {
      // Find closest slot directly below with overlapping x-range
      let bestIdx = -1;
      let bestDist = Infinity;
      for (let j = 0; j < bodySlots.length; j++) {
        if (i === j) continue;
        const b = bodySlots[j];
        if (used.has(b.id)) continue;
        const dy = b.y - (a.y + a.h);
        if (dy < -12 || dy > 110) continue;
        if (xOverlapRatio(a, b) < 0.35) continue;
        if (b.fontSize > a.fontSize + 2) continue;
        if (dy < bestDist) {
          bestDist = dy;
          bestIdx = j;
        }
      }
      if (bestIdx >= 0) {
        const b = bodySlots[bestIdx];
        used.add(a.id);
        used.add(b.id);
        pointGroups.push({ titleSlot: a, descSlot: b });
        continue;
      }
    }
  }

  for (const s of bodySlots) {
    if (!used.has(s.id)) singles.push(s);
  }

  // Strip origText from final slot objects? Keep short preview not needed; drop origText to avoid template text leaks
  const cleanSlot = (s) => {
    const { origText, ...rest } = s;
    return rest;
  };

  const hasImages = Array.isArray(slide.imageSlots) && slide.imageSlots.length > 0;
  const totalContentSlots = 1 + (subtitleSlot ? 1 : 0) + bodySlots.length;
  const capacity = pointGroups.length + singles.length;

  let kind = 'points';
  if (isFirstKept) kind = 'cover';
  else if (totalContentSlots <= 2 && titleSlot.fontSize >= 40) kind = 'section';
  else if (hasImages) kind = 'image';
  else kind = 'points';

  return {
    origIndex: slide.index,
    bg: slide.bg,
    thumb: slide.thumb,
    kind,
    capacity,
    titleSlot: cleanSlot(titleSlot),
    subtitleSlot: subtitleSlot ? cleanSlot(subtitleSlot) : null,
    numberSlots: sortedNumbers.map(cleanSlot),
    pointGroups: pointGroups.map((g) => ({
      titleSlot: cleanSlot(g.titleSlot),
      descSlot: cleanSlot(g.descSlot)
    })),
    singles: singles.map(cleanSlot),
    imageSlots: Array.isArray(slide.imageSlots) ? slide.imageSlots : []
  };
}

function titleFromId(id) {
  return String(id)
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const dirs = fs.existsSync(templatesRoot)
  ? fs.readdirSync(templatesRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
      .map((d) => d.name)
      .sort()
  : [];

const indexEntries = [];
const summary = [];

for (const id of dirs) {
  const dir = path.join(templatesRoot, id);
  const rawPath = path.join(dir, 'raw.json');
  if (!fs.existsSync(rawPath)) continue;

  const raw = JSON.parse(fs.readFileSync(rawPath, 'utf8'));
  const rawSlides = Array.isArray(raw.slides) ? raw.slides : [];
  const kept = [];

  for (const s of rawSlides) {
    const classified = classifySlide(s, kept.length === 0);
    if (classified) kept.push(classified);
  }

  if (kept.length === 0) {
    console.log(`SKIP ${id}: 0 usable slides after filtering`);
    continue;
  }

  // Re-index cover if first slide ended up with almost no slots
  const srcMeta = sourcesMap.get(id) || {};
  const isExternal = srcMeta.source === '使用者匯入' || id.startsWith('user-');
  const templateObj = {
    id,
    name: srcMeta.name || titleFromId(id),
    source: srcMeta.source || (isExternal ? '使用者匯入' : 'SlidesCarnival'),
    sourceUrl: srcMeta.sourceUrl || '',
    license: srcMeta.license || (isExternal ? '使用者匯入模板' : 'Free with attribution (SlidesCarnival)'),
    theme: raw.theme || { palette: [], majorFont: '', minorFont: '' },
    slides: kept.map((sl, i) => ({ index: i, ...sl }))
  };

  fs.writeFileSync(path.join(dir, 'template.json'), JSON.stringify(templateObj, null, 2), 'utf8');

  const kinds = {};
  for (const s of templateObj.slides) kinds[s.kind] = (kinds[s.kind] || 0) + 1;

  indexEntries.push({
    id: templateObj.id,
    name: templateObj.name,
    source: templateObj.source,
    sourceUrl: templateObj.sourceUrl,
    license: templateObj.license,
    cover: `templates/${id}/${templateObj.slides[0].thumb}`,
    palette: (templateObj.theme.palette || []).slice(0, 6),
    slideCount: templateObj.slides.length,
    kinds
  });

  summary.push({
    id,
    name: templateObj.name.slice(0, 32),
    raw: rawSlides.length,
    kept: templateObj.slides.length,
    cover: kinds.cover || 0,
    section: kinds.section || 0,
    image: kinds.image || 0,
    points: kinds.points || 0
  });
}

fs.writeFileSync(path.join(templatesRoot, 'index.json'), JSON.stringify(indexEntries, null, 2), 'utf8');

console.log('\n=== TEMPLATE LIBRARY SUMMARY ===');
if (summary.length) {
  console.table(summary);
} else {
  console.log('No templates built.');
}
console.log(`Total templates in templates/index.json: ${indexEntries.length}`);
