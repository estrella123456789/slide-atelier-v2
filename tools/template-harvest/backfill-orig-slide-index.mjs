import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = 'e:\\slide-atelier';
const rawDir = path.join(root, 'templates', '_raw');
const ri = JSON.parse(fs.readFileSync(path.join(root, 'templates', 'real-index.json'), 'utf8'));

const jszipCode = fs.readFileSync(path.join(root, 'engine', 'vendor', 'jszip.min.js'), 'utf8');
const sb = { window: {}, self: {}, globalThis: {}, console, Uint8Array, ArrayBuffer, DataView, Buffer, setTimeout, clearTimeout };
sb.window = sb; sb.self = sb; sb.globalThis = sb;
vm.runInNewContext(jszipCode, sb);
const JSZip = sb.JSZip;

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ').trim();
const tokens = (s) => new Set(norm(s).split(' ').filter((w) => w.length >= 2));

function extractXmlTexts(xml) {
  const arr = [];
  for (const m of xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)) {
    const t = m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
    if (t) arr.push(t);
  }
  return arr;
}

function getOrderedSlideFiles(presXml, relsXml) {
  const ridToTarget = new Map();
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*\/>/g)) {
    const tag = m[0];
    const idM = tag.match(/Id="([^"]+)"/);
    const tgM = tag.match(/Target="([^"]+)"/);
    if (idM && tgM) ridToTarget.set(idM[1], tgM[1].replace(/^\//, ''));
  }
  const ordered = [];
  for (const m of presXml.matchAll(/<p:sldId\b[^>]*r:id="([^"]+)"[^>]*\/?>/g)) {
    const tgt = ridToTarget.get(m[1]);
    if (tgt) ordered.push(tgt.startsWith('ppt/') ? tgt : `ppt/${tgt.replace(/^\.\.\//, '')}`);
  }
  return ordered;
}

let fixedTpls = 0;
let shiftedSlides = 0;
let dupViolations = 0;
const report = [];

for (const meta of ri) {
  const id = meta.id;
  const pptxPath = path.join(rawDir, `${id}.pptx`);
  const scenePath = path.join(root, 'templates', id, 'scene.json');
  if (!fs.existsSync(pptxPath) || !fs.existsSync(scenePath)) continue;

  const sc = JSON.parse(fs.readFileSync(scenePath, 'utf8'));
  const N = (sc.slides || []).length;
  const zip = await JSZip.loadAsync(fs.readFileSync(pptxPath));
  const presXml = await zip.file('ppt/presentation.xml').async('string');
  const relsXml = await zip.file('ppt/_rels/presentation.xml.rels').async('string');
  const slideFiles = getOrderedSlideFiles(presXml, relsXml);
  const M = slideFiles.length;
  if (N === 0 || M < N) continue;

  const origData = [];
  for (const sf of slideFiles) {
    const f = zip.file(sf);
    const xml = f ? await f.async('string') : '';
    const txts = extractXmlTexts(xml);
    const full = txts.join(' ');
    const imgCnt = (xml.match(/<p:pic\b/g) || []).length;
    const spCnt = (xml.match(/<p:sp\b/g) || []).length;
    origData.push({ norm: norm(full), first: norm(txts[0] || ''), toks: tokens(full), imgCnt, spCnt, txtLen: full.length });
  }

  // Exact strictly-increasing DP: map scene[0..N-1] -> orig[0..M-1] with orig[0] < orig[1] < ... < orig[N-1]
  const scorePair = (i, j) => {
    const sl = sc.slides[i];
    const slotTexts = (sl.slots || []).map((x) => x.sampleText || '').filter(Boolean);
    const sFull = slotTexts.join(' ');
    const sNorm = norm(sFull);
    const sTitle = norm((sl.slots || []).find((x) => x.role === 'title')?.sampleText || slotTexts[0] || '');
    const sToks = tokens(sFull);
    const od = origData[j];
    let s = 0;
    // Title exact match is strongest signal
    if (sTitle && sTitle.length >= 2 && od.norm.includes(sTitle)) s += 120;
    if (sTitle && od.first && (sTitle === od.first || od.first.includes(sTitle) || sTitle.includes(od.first))) s += 60;
    // Exact full text match (handles repeated short slides)
    if (sNorm && od.norm === sNorm) s += 80;
    else if (sToks.size > 0 && od.toks.size > 0) {
      let hit = 0;
      for (const tk of sToks) if (od.toks.has(tk)) hit++;
      s += (hit / sToks.size) * 60;
    }
    // Structural match (image count + text length similarity)
    const imgDiff = Math.abs((sl.images || []).length - od.imgCnt);
    s -= Math.min(12, imgDiff * 1.5);
    const lenRatio = Math.abs(sFull.length - od.txtLen) / Math.max(10, sFull.length, od.txtLen);
    s += (1 - Math.min(1, lenRatio)) * 12;
    // Gentle proximity bonus when tied (prefer minimal skipping)
    s -= Math.abs(j - i) * 0.25;
    return s;
  };

  const NEG = -1e9;
  const dp = Array.from({ length: N }, () => new Float64Array(M).fill(NEG));
  const prev = Array.from({ length: N }, () => new Int16Array(M).fill(-1));

  for (let j = 0; j <= M - N; j++) {
    dp[0][j] = scorePair(0, j);
  }
  for (let i = 1; i < N; i++) {
    for (let j = i; j <= M - (N - i); j++) {
      const scPair = scorePair(i, j);
      let bestP = NEG;
      let bestK = -1;
      for (let k = i - 1; k < j; k++) {
        if (dp[i - 1][k] > bestP) { bestP = dp[i - 1][k]; bestK = k; }
      }
      dp[i][j] = bestP + scPair;
      prev[i][j] = bestK;
    }
  }
  let bestLast = N - 1;
  for (let j = N; j < M; j++) {
    if (dp[N - 1][j] > dp[N - 1][bestLast]) bestLast = j;
  }
  const mapIdx = new Array(N);
  let cur = bestLast;
  for (let i = N - 1; i >= 0; i--) {
    mapIdx[i] = cur;
    cur = prev[i][cur];
  }
  if (new Set(mapIdx).size !== N) dupViolations++;

  let tplShifted = 0;
  for (let i = 0; i < N; i++) {
    sc.slides[i].origSlideIndex = mapIdx[i];
    if (mapIdx[i] !== sc.slides[i].slideIndex) { tplShifted++; shiftedSlides++; }
  }
  if (tplShifted > 0) fixedTpls++;
  fs.writeFileSync(scenePath, JSON.stringify(sc, null, 2));
  if (tplShifted > 0 || id === 'cv048' || id === 'cv006' || id === 'cv012' || id === 'cv030') {
    report.push(`${id} (M=${M},N=${N},shift=${tplShifted}): [${mapIdx.join(',')}]`);
  }
}

console.log(`DP_DONE: fixedTpls=${fixedTpls} shiftedSlides=${shiftedSlides} dupViolations=${dupViolations}`);
console.log(report.join('\n'));
