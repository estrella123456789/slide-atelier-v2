import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const outDir = path.join(root, '.verification', 'real-pptx-verify');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run',
  '--remote-debugging-port=9361',
  `--user-data-dir=${path.join(root, '.verification', 'edge-real-pptx')}`
], { windowsHide: true, stdio: 'ignore' });

let ws;
const errors = [];
try {
  let targets;
  for (let i = 0; i < 60; i++) {
    try { targets = await (await fetch('http://127.0.0.1:9361/json/list')).json(); if (targets.some((t) => t.type === 'page')) break; } catch {}
    await delay(200);
  }
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  let seq = 0; const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || 'exception');
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
  });
  const send = (m, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id, method: m, params })); });
  const evalJs = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const shot = async (name) => { const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(outDir, name), Buffer.from(s.data, 'base64')); };

  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:8765/index.html' });
  for (let i = 0; i < 150; i++) {
    const ok = await evalJs('document.readyState === "complete" && !!window.RealPptxRenderer && !!window.TemplateLibrary && window.TemplateLibrary.listRealSlides().length >= 150');
    if (ok) break;
    await delay(150);
  }
  await evalJs('localStorage.clear(); true');
  await send('Page.reload', { ignoreCache: true });
  await delay(600);
  for (let i = 0; i < 150; i++) {
    const ok = await evalJs('document.readyState === "complete" && !!window.RealPptxRenderer && !!window.TemplateLibrary && window.TemplateLibrary.listRealSlides().length >= 150');
    if (ok) break;
    await delay(150);
  }
  await delay(400);

  const stats = await evalJs(`(() => {
    const tpls = window.TemplateLibrary.list();
    const real = window.TemplateLibrary.listRealSlides();
    const byKind = real.reduce((a, s) => { a[s.kind] = (a[s.kind] || 0) + 1; return a; }, {});
    const pick = (tplId, kind, minPts = 0) => {
      const hit = real.find(s => s.tplId === tplId && s.kind === kind && (s.maxPoints || 0) >= minPts);
      return hit ? hit.uid : null;
    };
    return {
      tplCount: tpls.length,
      realCount: real.length,
      byKind,
      sampleUids: {
        cover_any: real.find(s => s.kind === 'cover')?.uid,
        cards_240: pick('sc00240', 'cards', 3),
        cards_333: pick('sc00333', 'cards', 3),
        timeline_282: real.find(s => s.kind === 'timeline' && s.maxPoints >= 4)?.uid,
        img_322: pick('sc00322', 'image', 3) || real.find(s => s.kind === 'image' && s.maxPoints >= 3)?.uid,
        dark_455: pick('sc00455', 'cards', 2) || real.find(s => s.tplId === 'sc00455' && s.maxPoints >= 2)?.uid || real.find(s => s.tplId === 'sc00455')?.uid,
        dark_224: real.find(s => s.tplId === 'sc00224' && s.kind === 'cards')?.uid || real.find(s => s.tplId === 'sc00224')?.uid
      }
    };
  })()`);
  console.log('LOADED:', JSON.stringify(stats, null, 2));

  await evalJs(`document.querySelector('#topicBar button[data-topic="bio-art"]')?.click(); true`);
  await delay(500);

  const selectTpl = async (id) => {
    await evalJs(`document.querySelector('#designTemplateLibWrap button[data-design-tpl="${id}"]')?.click(); true`);
    await delay(700);
  };
  const goPage = async (idx) => {
    await evalJs(`(() => { const s=document.getElementById('pageSelect'); s.value='${idx}'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await delay(450);
  };
  const switchScopeAllAndPick = async (uid) => {
    await evalJs(`document.querySelector('#tplSlidePickerWrap button[data-real-scope="ALL"]')?.click(); true`);
    await delay(200);
    await evalJs(`document.querySelector('#tplSlidePickerWrap button[data-real-kind="ALL"]')?.click(); true`);
    await delay(200);
    const clicked = await evalJs(`(() => { const b = document.querySelector('#tplSlidePickerWrap button[data-tpl-slide="${uid}"]'); if (b) { b.click(); return true; } return false; })()`);
    await delay(650);
    return clicked;
  };
  const inspect = async () => evalJs(`(() => {
    const stage = document.querySelector('#stageFrame > div');
    if (!stage) return { ok: false };
    const isReal = stage.getAttribute('data-real-pptx') === 'true';
    const uid = stage.getAttribute('data-real-uid') || '';
    const txt = stage.innerText || '';
    const badWords = ['Lorem ipsum', 'SlidesCarnival', 'CANVA CORPORATION', 'Insert your title'].filter(w => txt.toLowerCase().includes(w.toLowerCase()));
    const imgs = Array.from(stage.querySelectorAll('img'));
    const brokenImgs = imgs.filter(im => !im.complete || im.naturalWidth === 0).map(im => im.getAttribute('src'));
    const slots = Array.from(stage.querySelectorAll('[data-real-slot]'));
    const sizes = slots.map(el => Math.round(parseFloat(getComputedStyle(el).fontSize) * 10) / 10).filter(n => n > 0);
    const minSlotFs = sizes.length ? Math.min(...sizes) : null;
    const shapes = stage.querySelectorAll('svg, div[style*="position:absolute"]').length;
    const slotOv = slots.filter(s => {
      const inner = s.querySelector('[data-real-text]');
      if (inner) return inner.offsetHeight > s.clientHeight + 4 || inner.scrollHeight > s.clientHeight + 4 || inner.scrollWidth > s.clientWidth + 4;
      return s.scrollHeight > s.clientHeight + 4 || s.scrollWidth > s.clientWidth + 4;
    }).length;
    return { isReal, uid, badWords, imgCount: imgs.length, brokenImgs, shapeCount: shapes, slotCount: slots.length, minSlotFs, slotOv, outerOv: stage.scrollHeight > stage.clientHeight + 2 };
  })()`);

  const shots = [
    { name: 'real-01-sc02090-cover.png', tpl: (stats.sampleUids.cover_any || 'sc00213').split('::')[0], page: 0, uid: stats.sampleUids.cover_any },
    { name: 'real-02-sc00240-cards.png', tpl: 'sc00240', page: 4, uid: stats.sampleUids.cards_240 },
    { name: 'real-03-sc00333-cards.png', tpl: 'sc00333', page: 4, uid: stats.sampleUids.cards_333 },
    { name: 'real-04-timeline-real.png', tpl: (stats.sampleUids.timeline_282 || 'sc00213').split('::')[0], page: 2, uid: stats.sampleUids.timeline_282 },
    { name: 'real-05-sc00322-image.png', tpl: (stats.sampleUids.img_322 || 'sc00322').split('::')[0], page: 3, uid: stats.sampleUids.img_322 },
    { name: 'real-06-sc00455-dark.png', tpl: 'sc00455', page: 5, uid: stats.sampleUids.dark_455 },
    { name: 'real-07-cross-tpl-recolor.png', tpl: 'sc00333', page: 4, uid: stats.sampleUids.cards_240 } // cross-template: sc00240 real layout recolored into sc00333 theme!
  ];

  const failures = [];
  if (stats.tplCount < 50) failures.push(`Expected >= 50 templates, got ${stats.tplCount}`);
  if (stats.realCount < 800) failures.push(`Expected >= 800 real slides, got ${stats.realCount}`);

  for (const sc of shots) {
    if (!sc.uid) { console.log(`SKIP ${sc.name} (no uid)`); continue; }
    await selectTpl(sc.tpl);
    await goPage(sc.page);
    const ok = await switchScopeAllAndPick(sc.uid);
    const info = await inspect();
    await shot(sc.name);
    console.log(`SHOT ${sc.name} (clicked=${ok}):`, JSON.stringify(info));
    if (!ok) failures.push(`${sc.name}: failed to click ${sc.uid}`);
    if (!info.isReal) failures.push(`${sc.name}: did not render data-real-pptx="true"`);
    if (info.badWords.length) failures.push(`${sc.name}: boilerplate leaked ${JSON.stringify(info.badWords)}`);
    if (info.brokenImgs.length) failures.push(`${sc.name}: broken images ${JSON.stringify(info.brokenImgs)}`);
    if (info.minSlotFs !== null && info.minSlotFs < 12) failures.push(`${sc.name}: font < 12px (${info.minSlotFs})`);
    if (info.outerOv) failures.push(`${sc.name}: outer overflow`);
    if (info.slotOv > 0) failures.push(`${sc.name}: slot overflow (${info.slotOv})`);
  }

  if (errors.length) failures.push(`JS errors: ${errors.join(' | ')}`);
  if (failures.length) {
    console.error('REAL PPTX ASSERTION FAILURES:\n - ' + failures.join('\n - '));
    process.exitCode = 1;
  } else {
    console.log('ALL REAL PPTX XML SCENE-GRAPH ASSERTIONS PASSED!');
  }
} finally {
  if (ws) ws.close();
  browser.kill();
}
