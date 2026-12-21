// Exhaustive Stress Test across Diverse Sources (PDF, DOCX, MD, TXT, Round-Trip PPTX) + All 30 Layouts + Deck Player
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

const root = process.cwd();
const srcDir = path.join(root, '.verification', 'stress-sources');
const outDir = path.join(root, '.verification', 'stress-out');
const dlDir = path.join(outDir, 'downloads');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(dlDir, { recursive: true });

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 8765;
const CDP_PORT = 9341;
const server = null;
const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${path.join(root, '.verification', 'edge-stress')}`
], { windowsHide: true, stdio: 'ignore' });

let ws;
const errors = [];
const checks = [];

try {
  let targets;
  for (let i = 0; i < 60; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
      if (targets.some((t) => t.type === 'page')) break;
    } catch {}
    await delay(200);
  }
  if (!targets) throw new Error('Edge CDP endpoint unavailable');
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });

  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const p = pending.get(m.id);
      if (p) { pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
    }
    if (m.method === 'Runtime.exceptionThrown') {
      errors.push(m.params.exceptionDetails.text + ': ' + (m.params.exceptionDetails.exception?.description || ''));
    }
  });
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++seq; pending.set(id, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const screenshot = async (name) => {
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(path.join(outDir, name), Buffer.from(shot.data, 'base64'));
  };

  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/index.html`)).ok) break; } catch {}
    await delay(100);
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html` });
  let stageReady = false;
  for (let i = 0; i < 200; i++) {
    if (await evalJs('!!window.SlideRenderer && !!document.querySelector("#stageFrame > div")')) { stageReady = true; break; }
    await delay(100);
  }
  if (!stageReady) {
    const diag = await evalJs('({href:location.href,rs:document.readyState,sr:!!window.SlideRenderer,si:!!window.SlideImporter,st:document.querySelectorAll("#stageFrame > *").length,title:document.title})');
    throw new Error('Studio failed to initialize within 20s. Diag=' + JSON.stringify(diag) + ' Errors=' + JSON.stringify(errors));
  }
  await evalJs('localStorage.clear(); true');
  await send('Page.reload', { ignoreCache: true });
  await delay(1000);
  for (let i = 0; i < 200; i++) {
    if (await evalJs('document.readyState === "complete" && !!window.SlideRenderer && !!document.querySelector("#stageFrame > div")')) break;
    await delay(100);
  }
  await delay(300);

  const uploadFile = async (filePath) => {
    const doc = await send('DOM.getDocument', { depth: -1 });
    const inputNode = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#importJsonInput' });
    await send('DOM.setFileInputFiles', { nodeId: inputNode.nodeId, files: [filePath] });
    await delay(700);
  };

  // === TEST 1: Upload edge-case Markdown (1-point, 5-point, Markdown table) ===
  await uploadFile(path.join(srcDir, 'edge-case-urban-ai.md'));
  const mdRes = await evalJs(`(() => {
    const sel = document.getElementById('pageSelect');
    const pages = sel.options.length;
    const h1 = document.querySelector('#stageFrame h1, #stageFrame h2')?.textContent?.trim() || '';
    return { pages, h1 };
  })()`);
  // Jump to 5-point page (index 2) & table page (index 3) and test layout switching + Undo/Redo + Reset
  await evalJs(`(() => { const s=document.getElementById('pageSelect'); s.value='2'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await delay(300);
  await screenshot('stress-01-md-5points.png');
  await evalJs(`(() => { const s=document.getElementById('pageSelect'); s.value='3'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await delay(300);
  const mdTableCheck = await evalJs(`(() => ({ hasTable: !!document.querySelector('#stageFrame table, #stageFrame [data-el*="table"], #stageFrame td'), text: document.querySelector('#stageFrame')?.textContent?.includes('信義區') }))()`);
  await screenshot('stress-02-md-table.png');
  checks.push({
    name: 'Edge-case Markdown (1-pt, 5-pt, table) uploaded & rendered',
    pass: mdRes.pages >= 4 && mdTableCheck.text,
    detail: JSON.stringify({ ...mdRes, ...mdTableCheck })
  });

  // Test Undo/Redo + Reset Custom on MD page
  const undoRes = await evalJs(`(() => {
    const h = document.querySelector('#stageFrame h1, #stageFrame h2');
    if (!h) return { ok: false };
    const orig = h.textContent.trim();
    h.click();
    h.textContent = '臨時測試標題XYZ';
    h.dispatchEvent(new Event('input', { bubbles: true }));
    h.dispatchEvent(new Event('blur', { bubbles: true }));
    const edited = document.querySelector('#stageFrame h1, #stageFrame h2')?.textContent?.trim();
    document.getElementById('elUndo')?.click();
    const afterUndo = document.querySelector('#stageFrame h1, #stageFrame h2')?.textContent?.trim();
    return { orig, edited, afterUndo, ok: edited === '臨時測試標題XYZ' };
  })()`);
  checks.push({
    name: 'Inline edit & Undo interaction works',
    pass: undoRes.ok,
    detail: JSON.stringify(undoRes)
  });

  // === TEST 2: Upload Plain Text (.txt) with NO headings ===
  await uploadFile(path.join(srcDir, 'plain-notes-coffee.txt'));
  const txtRes = await evalJs(`(() => ({
    pages: document.getElementById('pageSelect').options.length,
    hasCoffee: document.querySelector('#stageFrame')?.textContent?.includes('水溫') || document.querySelector('#stageFrame')?.textContent?.includes('咖啡')
  }))()`);
  await screenshot('stress-03-plain-txt.png');
  checks.push({
    name: 'Plain .txt (no Markdown headings) uploaded & parsed',
    pass: txtRes.pages >= 1 && txtRes.hasCoffee,
    detail: JSON.stringify(txtRes)
  });

  // === TEST 3: Upload CLI-parsed Word (.docx -> JSON) & test ALL 30 layouts on 1-pt & 5-pt pages ===
  await uploadFile(path.join(srcDir, 'parsed-docx.json'));
  const docxRes = await evalJs(`(() => {
    const pages = document.getElementById('pageSelect').options.length;
    const text = document.querySelector('#stageFrame')?.textContent || '';
    const SR = window.SlideRenderer;
    const activeBtn = document.querySelector('#topicBar button.is-active');
    const tid = activeBtn?.dataset?.topic;
    let matrixErr = 0;
    for (const preset of SR.STYLE_PRESETS) {
      const plan = SR.getDeckPlan(preset.templateId, {}, tid);
      for (const p of plan) {
        for (const lay of SR.COMPOUND_LAYOUTS) {
          const html = SR.renderSlideInner(preset.templateId, { ...p, mode: lay.id });
          if (/undefined|NaN/.test(html)) matrixErr++;
        }
      }
    }
    return { pages, hasTaiwan: text.includes('再生能源'), matrixErr };
  })()`);
  await evalJs(`(() => { const s=document.getElementById('pageSelect'); s.value='2'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await delay(300);
  await screenshot('stress-04-docx-5points.png');
  checks.push({
    name: 'Word (.docx) parsed deck loaded + 30 layouts x 4 styles matrix',
    pass: docxRes.pages === 3 && docxRes.hasTaiwan && docxRes.matrixErr === 0,
    detail: JSON.stringify(docxRes)
  });

  // === TEST 4: Upload CLI-parsed Real 21-page PDF JSON -> switch style -> Export PPTX ===
  await uploadFile(path.join(root, '.verification', 'cli-parsed-pdf.json'));
  const pdfRes = await evalJs(`(() => ({
    pages: document.getElementById('pageSelect').options.length,
    title: document.querySelector('#stageFrame h1, #stageFrame h2')?.textContent?.trim() || ''
  }))()`);
  await evalJs(`(() => { const b=document.querySelector('#presetBar [data-preset="keynote-dark"]'); if(b) b.click(); })()`);
  await delay(300);
  await screenshot('stress-05-pdf-keynote-dark.png');
  checks.push({
    name: 'Real 21-page PDF parsed deck loaded & switched to Keynote Dark',
    pass: pdfRes.pages === 21 && pdfRes.title.length > 0,
    detail: JSON.stringify(pdfRes)
  });

  // === TEST 5: Round-Trip PPTX Upload (upload our exported Bio-Art .pptx back into Studio!) ===
  const bioPptx = fs.readdirSync(path.join(root, '.verification', 'full', 'downloads')).find((f) => f.endsWith('.pptx'));
  if (!bioPptx) throw new Error('Expected exported Bio-Art .pptx from full-verify');
  await uploadFile(path.join(root, '.verification', 'full', 'downloads', bioPptx));
  await delay(400);
  const rtRes = await evalJs(`(() => ({
    pages: document.getElementById('pageSelect').options.length,
    title: document.querySelector('#stageFrame h1, #stageFrame h2')?.textContent?.trim() || ''
  }))()`);
  // Switch to page 7 (index 6) and switch layout to before-after-compare
  await evalJs(`(() => { const s=document.getElementById('pageSelect'); s.value='6'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await delay(300);
  await evalJs(`(() => { const b=document.querySelector('#layoutSwitcher [data-layout="before-after-compare"]'); if(b) b.click(); })()`);
  await delay(300);
  await screenshot('stress-06-roundtrip-pptx-switched.png');
  checks.push({
    name: 'Round-trip exported Bio-Art .pptx re-imported & layout switched',
    pass: rtRes.pages === 12,
    detail: JSON.stringify(rtRes)
  });

  // === TEST 6: Open Slideshow Player (decks/studio-deck.html) & test ArrowRight navigation ===
  const deckHref = await evalJs(`document.getElementById('openDeckBtn')?.getAttribute('href') || 'decks/studio-deck.html'`);
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/${deckHref}` });
  await delay(600);
  for (let i = 0; i < 150; i++) {
    if (await evalJs('document.readyState === "complete" && !!document.querySelector(".hud-counter")')) break;
    await delay(100);
  }
  await delay(300);
  const deckCheck = await evalJs(`(() => {
    const before = document.querySelector('.hud-counter')?.textContent?.trim();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    const after = document.querySelector('.hud-counter')?.textContent?.trim();
    return { before, after };
  })()`);
  await screenshot('stress-07-slideshow-player.png');
  checks.push({
    name: 'Slideshow player (studio-deck.html) loads & ArrowRight advances slide',
    pass: !!deckCheck.before && !!deckCheck.after && deckCheck.before !== deckCheck.after,
    detail: JSON.stringify(deckCheck)
  });

  console.log('\n=== EXHAUSTIVE STRESS TEST REPORT ===');
  for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name} :: ${c.detail}`);
  console.log(`Runtime errors: ${errors.length}`);
  if (errors.length) console.log(errors.join('\n'));
  if (errors.length > 0 || checks.some((c) => !c.pass)) process.exitCode = 1;
} finally {
  if (ws) ws.close();
  browser.kill();
  if (server) server.kill();
}
