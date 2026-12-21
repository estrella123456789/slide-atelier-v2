// Harvest free presentation .pptx templates from SlidesCarnival
// Respects 2s delay between requests and stops immediately on HTML/403/challenge responses.
import fs from 'node:fs';
import path from 'node:path';

const MAX_DOWNLOAD = Number(process.argv[2]) || 16;
const OUT_DIR = path.resolve('e:/slide-atelier/templates/_raw');
fs.mkdirSync(OUT_DIR, { recursive: true });

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const LISTINGS = [
  'https://www.slidescarnival.com/hub/business',
  'https://www.slidescarnival.com/hub/education',
  'https://www.slidescarnival.com/hub/medical',
  'https://www.slidescarnival.com/tag/pitch-deck',
  'https://www.slidescarnival.com/tag/science',
  'https://www.slidescarnival.com/tag/biology',
  'https://www.slidescarnival.com/tag/art',
  'https://www.slidescarnival.com/tag/nature',
  'https://www.slidescarnival.com/tag/research',
  'https://www.slidescarnival.com/tag/marketing',
  'https://www.slidescarnival.com/tag/strategy',
  'https://www.slidescarnival.com/tag/report'
];

const SKIP_RE = /worksheet|infographic|quiz|poster|invoice|resume|tracker|letter|sheet|game|calendar|planner|certificate|lesson-plan|bingo|menu|flyer/i;
const CHALLENGE_RE = /cf-browser-verification|captcha|just a moment|attention required|turnstile|recaptcha|hcaptcha/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const toTitle = (slug) => slug.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

const candidates = new Map();
const sourceMap = new Map();
let stopped = false;

for (const url of LISTINGS) {
  if (stopped) break;
  console.log(`Listing: ${url}`);
  try {
    const resp = await fetch(url, { headers: { 'User-Agent': UA } });
    if (resp.status !== 200) {
      console.warn(`Stopping crawl: HTTP ${resp.status} at ${url}`);
      stopped = true;
      break;
    }
    const html = await resp.text();
    if (html.length < 80000 && CHALLENGE_RE.test(html)) {
      console.warn(`Stopping crawl: challenge detected at ${url}`);
      stopped = true;
      break;
    }
    for (const m of html.matchAll(/https?:\/\/www\.slidescarnival\.com\/template\/([a-z0-9-]+)\/(\d+)/gi)) {
      if (!sourceMap.has(m[1])) {
        sourceMap.set(m[1], `https://www.slidescarnival.com/template/${m[1]}/${m[2]}`);
      }
    }
    let added = 0;
    for (const m of html.matchAll(/https?:\/\/www\.slidescarnival\.com\/download\/(sc\d+)\/([a-z0-9-]+)\/pptx/gi)) {
      const scid = m[1].toLowerCase();
      const slug = m[2].toLowerCase();
      if (SKIP_RE.test(slug)) continue;
      if (!candidates.has(scid)) {
        candidates.set(scid, {
          id: scid,
          slug,
          downloadUrl: `https://www.slidescarnival.com/download/${scid}/${slug}/pptx`,
          sourceUrl: '',
          name: toTitle(slug)
        });
        added++;
      }
    }
    console.log(`  +${added} new (total ${candidates.size})`);
  } catch (err) {
    console.warn(`Error fetching ${url}:`, err.message);
  }
  await sleep(2000);
}

console.log(`Found ${candidates.size} unique PPTX candidates.`);

const saved = [];
// Spread across categories by picking evenly from the candidate list so we get diverse styles
const allCandidates = Array.from(candidates.values());
const step = allCandidates.length > MAX_DOWNLOAD ? Math.floor(allCandidates.length / MAX_DOWNLOAD) : 1;
const picked = [];
for (let i = 0; i < allCandidates.length && picked.length < MAX_DOWNLOAD * 2; i += step) {
  picked.push(allCandidates[i]);
}

for (const item of picked) {
  if (saved.length >= MAX_DOWNLOAD || stopped) break;
  item.sourceUrl = sourceMap.get(item.slug) || '';
  const dest = path.join(OUT_DIR, `${item.id}.pptx`);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 50000) {
    console.log(`Already downloaded: ${item.id} (${item.name})`);
    saved.push(item);
    continue;
  }
  console.log(`[${saved.length + 1}/${MAX_DOWNLOAD}] Downloading ${item.id}: ${item.name}`);
  try {
    const resp = await fetch(item.downloadUrl, {
      headers: { 'User-Agent': UA },
      redirect: 'follow'
    });
    const ct = resp.headers.get('content-type') || '';
    if (resp.status !== 200 || /text\/html/i.test(ct)) {
      console.warn(`Stopping crawl: non-PPTX response for ${item.id} (status=${resp.status}, ct=${ct})`);
      stopped = true;
      break;
    }
    if (!/presentationml|octet-stream|zip/i.test(ct)) {
      console.warn(`Skip ${item.id}: unexpected content-type ${ct}`);
      await sleep(2000);
      continue;
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length < 50000 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
      console.warn(`Skip ${item.id}: invalid zip bytes (${buf.length} bytes)`);
      await sleep(2000);
      continue;
    }
    fs.writeFileSync(dest, buf);
    console.log(`  OK (${Math.round(buf.length / 1024)} KB)`);
    saved.push(item);
  } catch (err) {
    console.warn(`Download error for ${item.id}:`, err.message);
  }
  await sleep(2000);
}

const sourcesPath = path.join(OUT_DIR, 'sources.json');
fs.writeFileSync(sourcesPath, JSON.stringify(saved, null, 2), 'utf8');
console.log(`DONE. Saved ${saved.length} templates to ${OUT_DIR} (stopped=${stopped}).`);
