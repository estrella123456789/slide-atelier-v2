import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const outDir = path.join(root, '.verification', 'density-verify');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const fixturePath = path.join(root, '.verification', 'density-test.md');
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run',
  '--remote-debugging-port=9351',
  `--user-data-dir=${path.join(root, '.verification', 'edge-density')}`
], { windowsHide: true, stdio: 'ignore' });

let ws;
try {
  let targets;
  for (let i = 0; i < 60; i++) {
    try {
      targets = await (await fetch('http://127.0.0.1:9351/json/list')).json();
      if (targets.some((t) => t.type === 'page')) break;
    } catch {}
    await delay(200);
  }
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
    }
  });
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const shot = async (name) => {
    const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(path.join(outDir, name), Buffer.from(s.data, 'base64'));
  };

  await send('Page.enable');
  await send('DOM.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  await send('Page.navigate', { url: 'http://127.0.0.1:8765/index.html' });
  for (let i = 0; i < 120; i++) {
    if (await evalJs('document.readyState === "complete" && !!window.SlideAdaptive && !!window.TemplateLibrary && !!document.querySelector("#stageFrame > div")')) break;
    await delay(100);
  }
  await evalJs('localStorage.clear(); true');
  await send('Page.reload', { ignoreCache: true });
  await delay(400);
  for (let i = 0; i < 120; i++) {
    if (await evalJs('document.readyState === "complete" && !!window.SlideAdaptive && !!window.TemplateLibrary && !!document.querySelector("#stageFrame > div")')) break;
    await delay(100);
  }

  // Upload brand-new external Markdown via #importJsonInput
  const doc = await send('DOM.getDocument', { depth: 1 });
  const inputNode = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#importJsonInput' });
  if (!inputNode.nodeId) throw new Error('#importJsonInput not found');
  await send('DOM.setFileInputFiles', { nodeId: inputNode.nodeId, files: [fixturePath] });
  await delay(900);

  const pageOptions = await evalJs(`Array.from(document.getElementById('pageSelect').options).map(o => ({ v: o.value, t: o.textContent }))`);
  console.log('IMPORTED PAGES:', JSON.stringify(pageOptions));

  const measureCurrent = async () => evalJs(`(() => {
    const stage = document.querySelector('#stageFrame > div');
    if (!stage) return { ok: false };
    const sr = stage.getBoundingClientRect();
    const textEls = Array.from(stage.querySelectorAll('h1,h2,h3,h4,p,li,td,th,span,div')).filter(el => {
      if (el.closest('[data-tpl-deco]') || el.closest('[data-pro-theme-deco]') || el.closest('svg')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
      const hasDirect = Array.from(el.childNodes).some(n => n.nodeType === 3 && n.nodeValue.trim().length > 0);
      return hasDirect;
    });
    const allSizes = textEls.map(el => ({
      tag: el.tagName,
      txt: el.textContent.trim().slice(0, 18),
      fs: Math.round(parseFloat(getComputedStyle(el).fontSize) * 10) / 10
    })).filter(x => x.fs > 0);
    const bodyCandidates = allSizes.filter(x => x.txt.length >= 10 && x.tag !== 'H1' && x.tag !== 'H2');
    const headCandidates = allSizes.filter(x => x.tag === 'H3' || x.tag === 'H4');
    const cards = Array.from(stage.querySelectorAll('[data-tpl-card]'));
    const cardOverflow = cards.filter(c => c.scrollHeight > c.clientHeight + 2).length;
    const tplBody = stage.querySelector('[data-tpl-body]');
    const outerOverflow = stage.scrollHeight > stage.clientHeight + 2;
    const bodyOverflow = tplBody ? tplBody.scrollHeight > tplBody.clientHeight + 2 : false;
    const clippedText = textEls.filter(el => {
      const r = el.getBoundingClientRect();
      return r.bottom > sr.bottom + 2 || r.right > sr.right + 2;
    }).length;
    return {
      minAll: allSizes.length ? Math.min(...allSizes.map(x => x.fs)) : null,
      bodyMin: bodyCandidates.length ? Math.min(...bodyCandidates.map(x => x.fs)) : null,
      bodyMax: bodyCandidates.length ? Math.max(...bodyCandidates.map(x => x.fs)) : null,
      headFs: headCandidates.length ? Math.round((headCandidates.reduce((a, b) => a + b.fs, 0) / headCandidates.length) * 10) / 10 : null,
      outerOverflow,
      bodyOverflow,
      cardOverflow,
      clippedText,
      adaptive: stage.getAttribute('data-adaptive-fitted') || stage.getAttribute('data-tpl-fitted') || '',
      below12: allSizes.filter(x => x.fs < 12)
    };
  })()`);

  const goPage = async (idx) => {
    await evalJs(`(() => { const s=document.getElementById('pageSelect'); s.value='${idx}'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await delay(500);
  };

  // --- Suite A: Built-in editorial-magazine (tests adaptive-engine.js) ---
  const results = {};
  for (const [idx, label] of [[1, 'sparse'], [2, 'normal'], [3, 'dense']]) {
    await goPage(idx);
    const m = await measureCurrent();
    await shot(`ed-${idx}-${label}.png`);
    results[`editorial_${label}`] = m;
    console.log(`EDITORIAL [${label}]:`, JSON.stringify(m));
  }

  // --- Suite B: Designer Template Library sc02326 (tests template-library.js) ---
  await evalJs(`document.querySelector('#designTemplateLibWrap button[data-design-tpl="sc02326"]')?.click(); true`);
  await delay(1200);
  for (const [idx, label] of [[1, 'sparse'], [2, 'normal'], [3, 'dense']]) {
    await goPage(idx);
    const m = await measureCurrent();
    await shot(`tpl-sc02326-${idx}-${label}.png`);
    results[`sc02326_${label}`] = m;
    console.log(`SC02326 [${label}]:`, JSON.stringify(m));
  }

  // --- Suite C: Template Library sc01411 forced to tpl-rows AND tpl-cards on ultra-dense slide ---
  await evalJs(`document.querySelector('#designTemplateLibWrap button[data-design-tpl="sc01411"]')?.click(); true`);
  await delay(1000);
  await goPage(3);
  await evalJs(`document.querySelector('button[data-tpl-slide="tpl-rows"]')?.click(); true`);
  await delay(500);
  const rowsM = await measureCurrent();
  await shot(`tpl-sc01411-3-dense-rows.png`);
  results['sc01411_dense_rows'] = rowsM;
  console.log(`SC01411 [dense_rows]:`, JSON.stringify(rowsM));

  await evalJs(`document.querySelector('button[data-tpl-slide="tpl-cards"]')?.click(); true`);
  await delay(500);
  const cardsM = await measureCurrent();
  await shot(`tpl-sc01411-3-dense-cards.png`);
  results['sc01411_dense_cards'] = cardsM;
  console.log(`SC01411 [dense_cards]:`, JSON.stringify(cardsM));

  // --- Suite D: EXACT User Screenshot — Bio-Art Page 10 (matrix-table-split) under editorial-magazine / botanical-line ---
  await evalJs(`document.querySelector('#stylePresetBar button[data-preset="editorial-magazine"]')?.click(); true`);
  await delay(300);
  await evalJs(`document.querySelector('#topicBar button[data-topic="bio-art"]')?.click(); true`);
  await delay(500);
  const bioP10Idx = await evalJs(`(() => {
    const opts = Array.from(document.getElementById('pageSelect').options);
    const hit = opts.find(o => o.textContent.includes('五大生物藝術媒材') || o.textContent.includes('10'));
    return hit ? hit.value : '10';
  })()`);
  console.log('BIOART P10 IDX:', bioP10Idx);
  await goPage(bioP10Idx);
  const bioP10 = await evalJs(`(() => {
    const stage = document.querySelector('#stageFrame > div');
    const sr = stage.getBoundingClientRect();
    const findFs = (substr) => {
      const els = Array.from(stage.querySelectorAll('span,p,div,td,th,strong,h3')).filter(e =>
        Array.from(e.childNodes).some(n => n.nodeType === 3 && n.nodeValue.includes(substr))
      );
      return els.length ? Math.round(parseFloat(getComputedStyle(els[0]).fontSize) * 10) / 10 : null;
    };
    const textEls = Array.from(stage.querySelectorAll('span,p,div,td,th,strong,h3,h2,h1')).filter(el =>
      !el.closest('[data-pro-theme-deco]') && !el.closest('svg') &&
      Array.from(el.childNodes).some(n => n.nodeType === 3 && n.nodeValue.trim().length > 0)
    );
    const clipped = textEls.filter(el => {
      const r = el.getBoundingClientRect();
      return r.bottom > sr.bottom + 2 || r.right > sr.right + 2;
    }).length;
    const minAll = Math.min(...textEls.map(el => Math.round(parseFloat(getComputedStyle(el).fontSize) * 10) / 10));
    return {
      adaptive: stage.getAttribute('data-adaptive-fitted'),
      outerOverflow: stage.scrollHeight > stage.clientHeight + 2,
      clipped,
      minAll,
      hdrMedia: findFs('媒材類別'),
      hdrTech: findFs('關鍵生物技術'),
      cellBio3d: findFs('3D 生物支架培養'),
      cellGfp: findFs('GFP 水母基因植入'),
      cellEthics: findFs('跨物種與生命倫理'),
      cellKac: findFs('Eduardo Kac'),
      rightTopTitle: findFs('5 大媒材'),
      rightTopBody: findFs('培養皿菌畫走向'),
      rightBotTitle: findFs('藝術作為生技社會預演'),
      rightBotBody: findFs('倫理矛盾搬進美術館')
    };
  })()`);
  await shot(`bioart-p10-botanical.png`);
  console.log('BIOART P10 [botanical-line]:', JSON.stringify(bioP10));

  // --- Suite E: Bio-Art Page 10 (tpl-table) under sc02326 ---
  await evalJs(`document.querySelector('#designTemplateLibWrap button[data-design-tpl="sc02326"]')?.click(); true`);
  await delay(1000);
  await goPage(bioP10Idx);
  const bioP10Tpl = await evalJs(`(() => {
    const stage = document.querySelector('#stageFrame > div');
    const ths = Array.from(stage.querySelectorAll('th')).map(e => Math.round(parseFloat(getComputedStyle(e).fontSize) * 10) / 10);
    const tds = Array.from(stage.querySelectorAll('td')).map(e => Math.round(parseFloat(getComputedStyle(e).fontSize) * 10) / 10);
    return {
      thMin: ths.length ? Math.min(...ths) : null,
      tdMin: tds.length ? Math.min(...tds) : null,
      outerOverflow: stage.scrollHeight > stage.clientHeight + 2,
      tableOverflow: (() => { const t = stage.querySelector('table'); return t ? t.parentElement.scrollHeight > t.parentElement.clientHeight + 2 : false; })()
    };
  })()`);
  await shot(`bioart-p10-sc02326.png`);
  console.log('BIOART P10 [sc02326]:', JSON.stringify(bioP10Tpl));

  // Assertions
  const failures = [];
  for (const [k, m] of Object.entries(results)) {
    if (m.below12 && m.below12.length > 0) failures.push(`${k}: found font < 12px (${JSON.stringify(m.below12)})`);
    if (m.outerOverflow || m.bodyOverflow || m.cardOverflow > 0 || m.clippedText > 0) {
      failures.push(`${k}: overflow/clip detected (${JSON.stringify({ outer: m.outerOverflow, body: m.bodyOverflow, card: m.cardOverflow, clipped: m.clippedText })})`);
    }
  }
  // Check true adaptivity ordering on sc02326
  const sB = results.sc02326_sparse.bodyMin;
  const nB = results.sc02326_normal.bodyMin;
  const dB = results.sc02326_dense.bodyMin;
  if (!(sB >= 20)) failures.push(`sc02326_sparse bodyMin expected >= 20, got ${sB}`);
  if (!(nB >= 15 && nB <= 22.5)) failures.push(`sc02326_normal bodyMin expected 15..22.5, got ${nB}`);
  if (!(dB >= 12 && dB <= 15)) failures.push(`sc02326_dense bodyMin expected 12..15, got ${dB}`);
  if (!(sB > nB && nB > dB)) failures.push(`sc02326 density ordering expected sparse > normal > dense, got ${sB} > ${nB} > ${dB}`);

  // Also check editorial sparse > dense
  const esB = results.editorial_sparse.bodyMax;
  const edB = results.editorial_dense.bodyMin;
  if (esB <= edB) failures.push(`editorial expected sparse (${esB}) > dense (${edB})`);

  // Check Bio-Art Page 10 fine-grained upgrades!
  if (bioP10.outerOverflow || bioP10.clipped > 0 || bioP10.minAll < 12) failures.push(`bioP10 overflow/clip/min12 failed: ${JSON.stringify(bioP10)}`);
  if (!(bioP10.cellBio3d >= 16)) failures.push(`bioP10 cellBio3d expected >= 16, got ${bioP10.cellBio3d}`);
  if (!(bioP10.cellGfp >= 16)) failures.push(`bioP10 cellGfp expected >= 16, got ${bioP10.cellGfp}`);
  if (!(bioP10.cellEthics >= 16)) failures.push(`bioP10 cellEthics expected >= 16, got ${bioP10.cellEthics}`);
  if (!(bioP10.rightTopBody >= 19.5)) failures.push(`bioP10 rightTopBody expected >= 19.5, got ${bioP10.rightTopBody}`);
  if (!(bioP10.rightBotBody >= 19.5)) failures.push(`bioP10 rightBotBody expected >= 19.5, got ${bioP10.rightBotBody}`);
  if (bioP10Tpl.outerOverflow || bioP10Tpl.tableOverflow) failures.push(`bioP10Tpl overflow: ${JSON.stringify(bioP10Tpl)}`);
  if (bioP10Tpl.tdMin < 16) failures.push(`bioP10Tpl tdMin expected >= 16, got ${bioP10Tpl.tdMin}`);

  if (failures.length) {
    console.error('ASSERTION FAILURES:\n - ' + failures.join('\n - '));
    process.exitCode = 1;
  } else {
    console.log('ALL DENSITY ASSERTIONS PASSED!');
  }
} finally {
  if (ws) ws.close();
  browser.kill();
}
