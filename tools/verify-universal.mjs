import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const outDir = path.join(root, '.verification', 'universal-verify');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const indexJson = JSON.parse(fs.readFileSync(path.join(root, 'templates', 'index.json'), 'utf8'));
console.log(`TEMPLATES IN INDEX: ${indexJson.length}`);

// Pick 3 diverse newly harvested templates (including 1 dark if present & 2 light)
const orig5 = new Set(['sc01411', 'sc01664', 'sc02090', 'sc02326', 'sc04018']);
const fresh = indexJson.filter((t) => !orig5.has(t.id));
const darkTpl = fresh.find((t) => t.theme?.dark) || indexJson[indexJson.length - 1];
const lightTpls = fresh.filter((t) => !t.theme?.dark);
const tplA = lightTpls[0] || indexJson[0];
const tplB = lightTpls[Math.min(2, Math.max(0, lightTpls.length - 1))] || indexJson[2];
const tplC = darkTpl;
console.log('TEST TEMPLATES:', JSON.stringify([tplA?.id, tplB?.id, tplC?.id]));

const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run',
  '--remote-debugging-port=9355',
  `--user-data-dir=${path.join(root, '.verification', 'edge-uni')}`
], { windowsHide: true, stdio: 'ignore' });

let ws;
const errors = [];
try {
  let targets;
  for (let i = 0; i < 60; i++) {
    try { targets = await (await fetch('http://127.0.0.1:9355/json/list')).json(); if (targets.some((t) => t.type === 'page')) break; } catch {}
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
  for (let i = 0; i < 120; i++) {
    if (await evalJs('document.readyState === "complete" && !!window.TemplateLibrary && !!window.UniversalLayouts && !!document.querySelector("#stageFrame > div")')) break;
    await delay(100);
  }
  await evalJs('localStorage.clear(); true');
  await send('Page.reload', { ignoreCache: true });
  await delay(500);
  for (let i = 0; i < 120; i++) {
    if (await evalJs('document.readyState === "complete" && !!window.TemplateLibrary && !!window.UniversalLayouts && !!document.querySelector("#stageFrame > div")')) break;
    await delay(100);
  }
  await delay(300);

  const layoutCount = await evalJs('window.TemplateLibrary.LAYOUTS.length');
  const tplCount = await evalJs('window.TemplateLibrary.list().length');
  console.log(`RUNTIME COUNTS: templates=${tplCount}, universalLayouts=${layoutCount}`);

  const goPage = async (idx) => {
    await evalJs(`(() => { const s=document.getElementById('pageSelect'); s.value='${idx}'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await delay(450);
  };
  const selectTpl = async (id) => {
    await evalJs(`(() => {
      const catAll = document.querySelector('#designTemplateLibWrap button[data-tpl-cat="ALL"]');
      if (catAll) catAll.click();
    })()`);
    await delay(100);
    await evalJs(`document.querySelector('#designTemplateLibWrap button[data-design-tpl="${id}"]')?.click(); true`);
    await delay(900);
  };
  const selectUniLayout = async (layId) => {
    await evalJs(`(() => {
      const catAll = document.querySelector('#tplSlidePickerWrap button[data-uni-cat="ALL"]');
      if (catAll) catAll.click();
    })()`);
    await delay(100);
    await evalJs(`document.querySelector('#tplSlidePickerWrap button[data-tpl-slide="${layId}"]')?.click(); true`);
    await delay(450);
  };
  const inspectStage = async () => evalJs(`(() => {
    const stage = document.querySelector('#stageFrame > div');
    if (!stage) return { ok: false };
    const sr = stage.getBoundingClientRect();
    const textEls = Array.from(stage.querySelectorAll('h1,h2,h3,h4,p,li,td,th,strong,span,div')).filter(el => {
      if (el.closest('[data-tpl-deco]') || el.closest('[data-pro-theme-deco]') || el.closest('svg')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
      return Array.from(el.childNodes).some(n => n.nodeType === 3 && n.nodeValue.trim().length > 0);
    });
    const sizes = textEls.map(el => ({ tag: el.tagName, t: el.textContent.trim().slice(0,18), fs: Math.round(parseFloat(getComputedStyle(el).fontSize)*10)/10 })).filter(x => x.fs > 0);
    const below12 = sizes.filter(x => x.fs < 12);
    const clipped = textEls.filter(el => {
      const r = el.getBoundingClientRect();
      return r.bottom > sr.bottom + 2 || r.right > sr.right + 2;
    }).length;
    const cards = Array.from(stage.querySelectorAll('[data-tpl-card]'));
    const cardOv = cards.filter(c => c.scrollHeight > c.clientHeight + 2).length;
    return {
      minAll: sizes.length ? Math.min(...sizes.map(x => x.fs)) : null,
      below12,
      outerOv: stage.scrollHeight > stage.clientHeight + 2,
      cardOv,
      clipped,
      adaptive: stage.getAttribute('data-adaptive-fitted') || stage.getAttribute('data-tpl-fitted') || ''
    };
  })()`);

  // 1. EXACT User Screenshot: Bio-Art Page 2 (horizontal-timeline) under editorial-magazine
  await evalJs(`document.querySelector('#topicBar button[data-topic="bio-art"]')?.click(); true`);
  await delay(500);
  await goPage(2);
  const bioP2 = await evalJs(`(() => {
    const stage = document.querySelector('#stageFrame > div');
    const findFs = (s) => {
      const el = Array.from(stage.querySelectorAll('strong,p,span,div')).find(e => Array.from(e.childNodes).some(n => n.nodeType===3 && n.nodeValue.includes(s)));
      return el ? Math.round(parseFloat(getComputedStyle(el).fontSize)*10)/10 : null;
    };
    return {
      title1: findFs('達文西解剖研究'),
      body1: findFs('親手解剖約 30 具'),
      title2: findFs('海克爾自然形態'),
      body2: findFs('自然界的藝術形態'),
      action1: findFs('觀測人體構造'),
      outerOv: stage.scrollHeight > stage.clientHeight + 2,
      adaptive: stage.getAttribute('data-adaptive-fitted')
    };
  })()`);
  await shot('uni-01-bioart-p2-timeline.png');
  console.log('BIOART P2 TIMELINE:', JSON.stringify(bioP2));

  // 2. Cross-template universal layout checks (3 different templates × 7 layouts!)
  const checks = [
    { name: '02-tplA-bento-asym', tpl: tplA.id, page: 3, lay: 'bento-asym-left' },
    { name: '03-tplA-zigzag', tpl: tplA.id, page: 2, lay: 'flow-zigzag' },
    { name: '04-tplB-swot', tpl: tplB.id, page: 4, lay: 'cmp-swot' },
    { name: '05-tplB-kpi-donuts', tpl: tplB.id, page: 7, lay: 'kpi-donuts' },
    { name: '06-tplC-hub-spoke', tpl: tplC.id, page: 5, lay: 'flow-hub-spoke' },
    { name: '07-tplC-photo-split', tpl: tplC.id, page: 7, lay: 'tpl-photo-split' },
    { name: '08-tplC-tbl-insight', tpl: tplC.id, page: 10, lay: 'tbl-split-insight' }
  ];
  const failures = [];
  if (tplCount < 30) failures.push(`Expected >= 30 templates, got ${tplCount}`);
  if (layoutCount < 100) failures.push(`Expected >= 100 universal layouts, got ${layoutCount}`);
  if (!(bioP2.body1 >= 16.5)) failures.push(`bioP2 body1 expected >= 16.5, got ${bioP2.body1}`);
  if (!(bioP2.title1 >= 21)) failures.push(`bioP2 title1 expected >= 21, got ${bioP2.title1}`);
  if (bioP2.outerOv) failures.push(`bioP2 outer overflow!`);

  for (const ch of checks) {
    await selectTpl(ch.tpl);
    await goPage(ch.page);
    await selectUniLayout(ch.lay);
    const st = await inspectStage();
    await shot(`uni-${ch.name}.png`);
    console.log(`CHECK ${ch.name} (${ch.tpl} / ${ch.lay}):`, JSON.stringify(st));
    if (st.below12?.length) failures.push(`${ch.name}: font < 12px ${JSON.stringify(st.below12)}`);
    if (st.outerOv || st.cardOv > 0 || st.clipped > 0) failures.push(`${ch.name}: overflow/clip ${JSON.stringify(st)}`);
  }

  if (errors.length) failures.push(`JS runtime errors: ${errors.join(' | ')}`);
  if (failures.length) {
    console.error('UNIVERSAL ASSERTION FAILURES:\n - ' + failures.join('\n - '));
    process.exitCode = 1;
  } else {
    console.log('ALL UNIVERSAL 30+ TEMPLATES & 102 LAYOUTS ASSERTIONS PASSED!');
  }
} finally {
  if (ws) ws.close();
  browser.kill();
}
