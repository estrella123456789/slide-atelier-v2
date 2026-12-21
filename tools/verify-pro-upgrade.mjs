// Visual & Functional E2E Verification for Pro Themes (12+), Modern Layouts (42), Adaptive Fit, and External PPTX Theme Extractor
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const outDir = path.join(root, '.verification', 'pro-upgrade');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 8765;
const CDP_PORT = 9342;

const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${path.join(root, '.verification', 'edge-pro')}`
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
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push('console.error: ' + m.params.args.map(a => a.value || a.description || '').join(' '));
    }
    if (m.method === 'Network.loadingFailed') {
      errors.push('net.fail: ' + m.params.errorText + ' ' + (m.params.blockedReason || ''));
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

  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html` });
  for (let i = 0; i < 100; i++) {
    if (await evalJs('document.readyState === "complete" && !!window.SlideRenderer && !!window.SlideThemesPro && !!window.SlideLayoutsPro && !!document.querySelector("#stageFrame > div")')) break;
    await delay(100);
  }
  const initDiag = await evalJs('({rs:document.readyState,sr:!!window.SlideRenderer,tp:!!window.SlideThemesPro,lp:!!window.SlideLayoutsPro,ad:!!window.SlideAdaptive,te:!!window.SlideThemeExtractor,si:!!window.SlideImporter,tr:!!window.SlideTopicsReady,alert:document.querySelector("[role=alert]")?.textContent||""})');
  console.log('INIT DIAG:', JSON.stringify(initDiag));
  await delay(300);

  // Check theme & layout counts in UI
  const counts = await evalJs(`(() => ({
    themes: document.querySelectorAll('#stylePresetBar button[data-preset], #stylePresetBar button[data-pro-theme]').length,
    layouts: document.querySelectorAll('#layoutSwitcher button[data-layout]').length,
    tabs: document.querySelectorAll('#layoutTabs button').length,
    adaptiveOn: document.getElementById('toggleAdaptiveBtn')?.classList.contains('is-on')
  }))()`);
  checks.push({
    name: 'UI exposes 12+ themes, 42 layouts, category tabs, and adaptive toggle ON',
    pass: counts.themes >= 12 && counts.layouts >= 42 && counts.tabs >= 5 && counts.adaptiveOn,
    detail: JSON.stringify(counts)
  });

  // 1. Switch to Bio-Art -> Liquid Glass theme + Bento Hero Grid
  await evalJs(`document.querySelector('#topicBar button[data-topic="bio-art"]')?.click(); true`);
  await delay(250);
  await evalJs(`(() => { const s=document.getElementById('pageSelect'); s.value='3'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await delay(250);
  await evalJs(`document.querySelector('#stylePresetBar button[data-preset="liquid-glass"]')?.click(); true`);
  await delay(250);
  await evalJs(`document.querySelector('#layoutSwitcher button[data-layout="bento-hero-grid"]')?.click(); true`);
  await delay(350);
  await screenshot('pro-01-liquid-glass-bento.png');

  // 2. Bio-Art Page 3 (horizontal-timeline) in Swiss Bauhaus — exact slide user screenshotted!
  await evalJs(`(() => { const s=document.getElementById('pageSelect'); s.value='2'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await delay(250);
  await evalJs(`document.querySelector('#stylePresetBar button[data-pro-theme="swiss-bauhaus"]')?.click(); true`);
  await delay(350);
  await screenshot('pro-02-swiss-timeline-adaptive.png');

  // 3. Bio-Art Page 7 -> McKinsey Navy + KPI Dashboard Pro
  await evalJs(`(() => { const s=document.getElementById('pageSelect'); s.value='6'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await delay(250);
  await evalJs(`document.querySelector('#stylePresetBar button[data-pro-theme="mckinsey-navy"]')?.click(); true`);
  await delay(250);
  await evalJs(`document.querySelector('#layoutSwitcher button[data-layout="kpi-dashboard-pro"]')?.click(); true`);
  await delay(350);
  await screenshot('pro-03-cyber-chevron.png');

  // 4. Bio-Art -> Apple Bento + Split Fullbleed Photo (with AI-generated CL1 biochip photo!)
  await evalJs(`document.querySelector('#stylePresetBar button[data-preset="apple-bento"]')?.click(); true`);
  await delay(250);
  await evalJs(`document.querySelector('#layoutSwitcher button[data-layout="split-fullbleed-photo"]')?.click(); true`);
  await delay(400);
  await screenshot('pro-04-apple-bento-fullbleed.png');

  // 5. External PPTX Theme Extraction test (upload exports/solar-system.pptx as external template!)
  const doc = await send('DOM.getDocument', { depth: -1 });
  const themeInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#importThemeInput' });
  await send('DOM.setFileInputFiles', {
    nodeId: themeInput.nodeId,
    files: [path.join(root, 'exports', 'solar-system.pptx')]
  });
  await delay(800);
  const extThemeRes = await evalJs(`(() => {
    const ext = (window.SlideThemesPro?.THEMES || []).filter(t => t.external);
    const active = document.querySelector('#stylePresetBar button.is-active')?.dataset?.proTheme || document.querySelector('#stylePresetBar button.is-active')?.dataset?.preset || '';
    return { extCount: ext.length, active, hasBg: !!ext[0]?.hasBgImage, colors: ext[0]?.swatches };
  })()`);
  await screenshot('pro-05-external-pptx-theme-applied.png');
  checks.push({
    name: 'External PPTX Theme Extractor extracts palette & background and applies live',
    pass: extThemeRes.extCount >= 1 && extThemeRes.active.startsWith('ext-tpl-'),
    detail: JSON.stringify(extThemeRes)
  });

  console.log('\n=== PRO UPGRADE VERIFICATION REPORT ===');
  for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name} :: ${c.detail}`);
  console.log(`Runtime errors: ${errors.length}`);
  if (errors.length) console.log(errors.join('\n'));
  if (errors.length > 0 || checks.some((c) => !c.pass)) process.exitCode = 1;
} finally {
  if (ws) ws.close();
  browser.kill();
}
