// Full E2E + 1280x720 Geometry/Image/Typography + Replace-Image + Offline PPTX Export Verification
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

const root = process.cwd();
const outDir = path.join(root, '.verification', 'full');
const dlDir = path.join(outDir, 'downloads');
fs.rmSync(dlDir, { recursive: true, force: true });
fs.mkdirSync(dlDir, { recursive: true });

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 8772;
const CDP_PORT = 9339;
const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], {
  cwd: root, windowsHide: true, stdio: 'ignore'
});
const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${path.join(root, '.verification', 'edge-full')}`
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
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir });

  // === PART 1: 1280x720 Geometry + Typography + Image Load Audit on all 12 Bio-Art pages ===
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/tools/render-fixture.html?style=botanical-line` });
  for (let i = 0; i < 100; i++) {
    if (await evalJs('!!window.SlideRenderer && !!document.getElementById("slide")')) break;
    await delay(100);
  }

  await evalJs(`(async () => {
    const bio = await (await fetch('../examples/bio-art.json')).json();
    bio.pages = bio.pages.map(p => p.image && !p.image.startsWith('../') && !p.image.startsWith('http') ? { ...p, image: '../' + p.image } : p);
    window.SlideRenderer.registerCustomTopic(bio);
  })()`);

  const auditSummary = [];
  for (let p = 0; p < 12; p++) {
    const res = await evalJs(`(async () => {
      const SR = window.SlideRenderer;
      const plan = SR.getDeckPlan('botanical-line', {}, 'bio-art', '../');
      const page = plan[${p}];
      const host = document.getElementById('slide');
      host.innerHTML = SR.renderSlideInner('botanical-line', page);
      await new Promise(r => setTimeout(r, 150));
      const imgs = Array.from(host.querySelectorAll('img'));
      await Promise.all(imgs.map(im => (im.complete && im.naturalWidth > 0) ? Promise.resolve() : new Promise(r => {
        im.addEventListener('load', r, { once: true });
        im.addEventListener('error', r, { once: true });
        setTimeout(r, 4000);
      })));
      const brokenImgs = imgs.filter(im => !im.complete || im.naturalWidth === 0).map(im => im.getAttribute('src'));
      const stage = host.firstElementChild;
      const bounds = stage.getBoundingClientRect();
      const issues = [];
      let minFont = 999;
      for (const el of stage.querySelectorAll('*')) {
        if (!el.childNodes.length || !Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim())) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        const cs = getComputedStyle(el);
        const fsPx = parseFloat(cs.fontSize);
        if (!Number.isNaN(fsPx) && fsPx < minFont) minFont = fsPx;
        if (r.left < bounds.left - 2 || r.top < bounds.top - 2 || r.right > bounds.right + 2 || r.bottom > bounds.bottom + 2) {
          issues.push({ text: el.textContent.trim().slice(0, 40), reason: 'outside-stage' });
        }
        if (el.clientHeight && el.scrollHeight > el.clientHeight + 3 && cs.overflowY === 'hidden') {
          issues.push({ text: el.textContent.trim().slice(0, 40), reason: 'clipped' });
        }
      }
      return { page: ${p + 1}, mode: page.mode, imgCount: imgs.length, brokenImgs, minFont: Math.round(minFont * 10) / 10, issues };
    })()`);
    auditSummary.push(res);
    if (p === 6) {
      await screenshot('full-01-bioart-p7-ai-visual-1280x720.png');
    }
  }
  const geoFails = auditSummary.filter((r) => r.brokenImgs.length > 0 || r.issues.length > 0 || r.minFont < 10);
  const p7Res = auditSummary[6];
  checks.push({
    name: `1280x720 Bio-Art 12-page audit (Page 7 AI visual loaded=${p7Res.imgCount > 0 && p7Res.brokenImgs.length === 0}, minFont=${Math.min(...auditSummary.map(x => x.minFont))}px)`,
    pass: geoFails.length === 0 && p7Res.imgCount > 0 && p7Res.brokenImgs.length === 0,
    detail: geoFails.length ? JSON.stringify(geoFails) : '0 geometry/clip/image issues'
  });

  // === PART 2: Studio UI Live Replace-Main-Image + Layout Switch + Offline PPTX Export ===
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html` });
  for (let i = 0; i < 100; i++) {
    if (await evalJs('document.readyState === "complete" && !!document.querySelector("#stageFrame > div")')) break;
    await delay(100);
  }
  await delay(300);

  // Switch to bio-art page 4 (index 3, GFP photo-story-split)
  await evalJs(`(() => {
    const btn = Array.from(document.querySelectorAll('#topicBar button')).find(b => b.dataset.topic === 'bio-art');
    if (btn) btn.click();
  })()`);
  await delay(300);
  await evalJs(`(() => {
    const sel = document.getElementById('pageSelect');
    sel.value = '3';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await delay(300);

  // Upload replacement image into #elReplaceImageInput via real CDP DOM.setFileInputFiles
  const doc = await send('DOM.getDocument', { depth: -1 });
  const repNode = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#elReplaceImageInput' });
  await send('DOM.setFileInputFiles', {
    nodeId: repNode.nodeId,
    files: [path.join(root, 'assets', 'bio-art', 'ai-biochip-cl1.jpg')]
  });
  await delay(500);

  // Switch page 4 layout to cover-split-photo and verify replaced data:image persists!
  await evalJs(`(() => {
    const btn = document.querySelector('#layoutSwitcher [data-layout="cover-split-photo"]');
    if (!btn) throw new Error('cover-split-photo layout button not found');
    btn.click();
  })()`);
  await delay(400);

  const repCheck = await evalJs(`(() => {
    const img = document.querySelector('#stageFrame img:not([data-atelier-extra])');
    return { exists: !!img, isDataUrl: !!img && img.src.startsWith('data:image/'), loaded: !!img && img.complete && img.naturalWidth > 0 };
  })()`);
  await screenshot('full-02-replaced-image-after-layout-switch.png');
  checks.push({
    name: 'Live Replace Main Image persists across layout switch',
    pass: repCheck.exists && repCheck.isDataUrl && repCheck.loaded,
    detail: JSON.stringify(repCheck)
  });

  // === PART 3: Live Click Offline PPTX Export ===
  await evalJs(`document.getElementById('downloadPptBtn').click()`);
  let pptxFile = null;
  for (let i = 0; i < 120; i++) {
    const files = fs.readdirSync(dlDir).filter((f) => f.endsWith('.pptx'));
    if (files.length > 0) { pptxFile = path.join(dlDir, files[0]); break; }
    await delay(250);
  }
  let pptxStats = null;
  if (pptxFile) {
    const pyOut = execFileSync('python', ['-c', `
import zipfile, json, sys
z = zipfile.ZipFile(sys.argv[1])
names = z.namelist()
slides = [n for n in names if n.startswith('ppt/slides/slide') and n.endswith('.xml')]
media = [n for n in names if n.startswith('ppt/media/')]
text_len = sum(len(z.read(s).decode('utf-8', 'ignore')) for s in slides)
print(json.dumps({'slides': len(slides), 'media': len(media), 'xmlBytes': text_len}))
`, pptxFile], { encoding: 'utf8' });
    pptxStats = JSON.parse(pyOut.trim());
  }
  checks.push({
    name: `Live Offline PPTX Export (${pptxFile ? path.basename(pptxFile) : 'missing'})`,
    pass: !!pptxStats && pptxStats.slides === 12 && pptxStats.media >= 5 && pptxStats.xmlBytes > 10000,
    detail: JSON.stringify(pptxStats)
  });

  console.log('\n=== FULL VERIFICATION REPORT ===');
  for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name} :: ${c.detail}`);
  console.log(`Runtime errors: ${errors.length}`);
  if (errors.length) console.log(errors.join('\n'));
  if (errors.length > 0 || checks.some((c) => !c.pass)) process.exitCode = 1;
} finally {
  if (ws) ws.close();
  browser.kill();
  server.kill();
}
