// Real Headless Edge E2E Verification for Slide Atelier Final Project
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const out = path.join(root, '.verification', 'e2e');
const downloads = path.join(out, 'downloads');
fs.mkdirSync(downloads, { recursive: true });

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('python', ['-m', 'http.server', '8771', '--bind', '127.0.0.1'], {
  cwd: root, windowsHide: true, stdio: 'ignore'
});
const browser = spawn(
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=9337', `--user-data-dir=${path.join(out, 'edge-profile')}`],
  { windowsHide: true, stdio: 'ignore' }
);

let ws;
const errors = [];
const checks = [];

try {
  let targets;
  for (let i = 0; i < 60; i++) {
    try {
      targets = await (await fetch('http://127.0.0.1:9337/json/list')).json();
      if (targets.some((t) => t.type === 'page')) break;
    } catch {}
    await delay(200);
  }
  if (!targets) throw new Error('Edge CDP unavailable');

  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });

  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const p = pending.get(m.id);
      if (p) {
        pending.delete(m.id);
        m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
      }
    }
    if (m.method === 'Runtime.exceptionThrown') {
      const msg = m.params.exceptionDetails.text + ': ' + (m.params.exceptionDetails.exception?.description || '');
      errors.push(msg);
      console.error('BROWSER EXCEPTION:', msg);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };

  for (let i = 0; i < 80; i++) {
    try { if ((await fetch('http://127.0.0.1:8771/index.html')).ok) break; } catch {}
    await delay(100);
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  const shot = async (name) => {
    const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(path.join(out, name), Buffer.from(s.data, 'base64'));
  };

  const setFile = async (selector, filePath) => {
    const { root: docRoot } = await send('DOM.getDocument');
    const { nodeId } = await send('DOM.querySelector', { nodeId: docRoot.nodeId, selector });
    if (!nodeId) throw new Error('Input not found: ' + selector);
    await send('DOM.setFileInputFiles', { nodeId, files: [filePath] });
  };

  // 1. Load Studio with Bio-Art
  await send('Page.navigate', { url: 'http://127.0.0.1:8771/index.html?topic=bio-art' });
  for (let i = 0; i < 100; i++) {
    const ok = await evaluate('!!document.querySelector("#stageFrame > div") && document.querySelector("#pageSelect")?.options.length === 12');
    if (ok) break;
    await delay(100);
  }
  await delay(500);
  await shot('e2e-01-bioart-studio.png');
  checks.push({
    name: 'Bio-Art loaded (12 pages, images rendered)',
    pass: await evaluate('document.querySelector("#pageSelect").options.length === 12 && document.querySelectorAll("#stageFrame img").length >= 1 && !/undefined|NaN/.test(document.querySelector("#stageFrame").textContent)')
  });

  // 2. Switch whole style preset -> editorial-magazine
  await evaluate('document.querySelector("button[data-preset=\\"editorial-magazine\\"]").click(); true');
  await delay(300);
  await shot('e2e-02-bioart-editorial.png');
  checks.push({
    name: 'Global template style switch works',
    pass: await evaluate('document.querySelector("button[data-preset=\\"editorial-magazine\\"]").classList.contains("is-active")')
  });

  // 3. Go to page 4 (index 3) & switch single-page layout + verify inline edit survives layout switch
  await evaluate('(()=>{ const s = document.querySelector("#pageSelect"); s.value = "3"; s.dispatchEvent(new Event("change")); return true; })()');
  await delay(300);
  await evaluate('(()=>{ const h = document.querySelector("#stageFrame h1, #stageFrame h2"); h.textContent = "自訂編輯保留測試標題"; h.dispatchEvent(new Event("input", { bubbles: true })); return true; })()');
  await delay(200);
  await evaluate('document.querySelector("#layoutSwitcher [data-layout=\\"three-col-defense\\"]").click(); true');
  await delay(350);
  await shot('e2e-03-bioart-layout-switch.png');
  checks.push({
    name: 'Single-page layout switch preserves edited text',
    pass: await evaluate('document.querySelector("#stageFrame").textContent.includes("自訂編輯保留測試標題") && !/undefined|NaN/.test(document.querySelector("#stageFrame").textContent)')
  });

  // 4. Upload real .pptx (exports/solar-system.pptx)
  const pptxPath = path.join(root, 'exports', 'solar-system.pptx');
  await setFile('#importJsonInput', pptxPath);
  for (let i = 0; i < 60; i++) {
    const done = await evaluate('document.querySelector(".studio-toast")?.textContent?.includes("PPTX")');
    if (done) break;
    await delay(150);
  }
  await delay(400);
  await shot('e2e-04-pptx-imported.png');
  const pptxInfo = await evaluate('({ pages: document.querySelector("#pageSelect").options.length, toast: document.querySelector(".studio-toast")?.textContent || "", title: document.querySelector("#stageFrame").textContent.slice(0, 80) })');
  checks.push({
    name: `Live PPTX upload parsed (${pptxInfo.pages} pages)`,
    pass: pptxInfo.pages === 7 && pptxInfo.toast.includes('PPTX')
  });

  // 5. Navigate to slide 2 of imported PPTX and switch its layout to horizontal-timeline
  await evaluate('(()=>{ const s = document.querySelector("#pageSelect"); s.value = "1"; s.dispatchEvent(new Event("change")); return true; })()');
  await delay(300);
  await evaluate('document.querySelector("#layoutSwitcher [data-layout=\\"horizontal-timeline\\"]").click(); true');
  await delay(350);
  await shot('e2e-05-pptx-layout-switched.png');
  checks.push({
    name: 'Imported PPTX slide switches layout cleanly (horizontal-timeline)',
    pass: await evaluate('!/undefined|NaN/.test(document.querySelector("#stageFrame").textContent) && document.querySelector("#stageFrame").textContent.trim().length > 20')
  });

  // 6. Upload real Markdown file (examples/moon-md-trial-process.md)
  const mdPath = path.join(root, 'examples', 'moon-md-trial-process.md');
  await setFile('#importJsonInput', mdPath);
  for (let i = 0; i < 60; i++) {
    const done = await evaluate('document.querySelector(".studio-toast")?.textContent?.includes("Markdown")');
    if (done) break;
    await delay(150);
  }
  await delay(400);
  await shot('e2e-06-md-imported.png');
  const mdInfo = await evaluate('({ pages: document.querySelector("#pageSelect").options.length, toast: document.querySelector(".studio-toast")?.textContent || "" })');
  checks.push({
    name: `Live Markdown upload parsed (${mdInfo.pages} pages)`,
    pass: mdInfo.pages >= 3 && mdInfo.toast.includes('Markdown')
  });

  // 7. Click Export JSON and verify real file download
  await evaluate('document.querySelector("#exportJsonBtn").click(); true');
  await delay(600);
  const dlFiles = fs.readdirSync(downloads).filter((f) => f.endsWith('.json'));
  let dlValid = false;
  if (dlFiles.length > 0) {
    const parsed = JSON.parse(fs.readFileSync(path.join(downloads, dlFiles[0]), 'utf8'));
    dlValid = Boolean(parsed.id && Array.isArray(parsed.pages) && parsed.pages.length >= 3);
  }
  checks.push({ name: 'Live Export JSON downloads valid Canonical JSON', pass: dlValid });

  console.log('\n=== REAL BROWSER E2E VERIFICATION RESULTS ===');
  for (const c of checks) {
    console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name}`);
  }
  console.log(`RUNTIME ERRORS: ${errors.length}`);
  if (errors.length) console.log(errors);

  const allPass = checks.every((c) => c.pass) && errors.length === 0;
  process.exitCode = allPass ? 0 : 1;
} finally {
  try { ws?.close(); } catch {}
  try { browser.kill(); } catch {}
  try { server.kill(); } catch {}
}
