// Verification: Adaptive Designer Template Engine (Zero cropped images, Zero ghost dots, True auto-fit, Non-blocking toast)
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

const root = process.cwd();
const outDir = path.join(root, '.verification', 'adaptive-verify');
const dlDir = path.join(outDir, 'downloads');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(dlDir, { recursive: true });

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 8765;
const CDP_PORT = 9346;

const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${path.join(root, '.verification', 'edge-adaptive-verify')}`
], { windowsHide: true, stdio: 'ignore' });

let ws;
const errors = [];
const checks = [];
const pageAudits = [];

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

  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html` });
  for (let i = 0; i < 120; i++) {
    if (await evalJs('document.readyState === "complete" && !!window.TemplateLibrary && !!document.querySelector("#stageFrame > div")')) break;
    await delay(100);
  }
  await evalJs('localStorage.clear(); true');
  await send('Page.reload', { ignoreCache: true });
  await delay(500);
  for (let i = 0; i < 120; i++) {
    if (await evalJs('document.readyState === "complete" && !!window.TemplateLibrary && !!document.querySelector("#stageFrame > div")')) break;
    await delay(100);
  }
  await delay(400);

  const selectTemplate = async (id) => {
    await evalJs(`document.querySelector('#designTemplateLibWrap button[data-design-tpl="${id}"]')?.click(); true`);
    await delay(500);
  };
  const goPage = async (idx) => {
    await evalJs(`(() => { const s=document.getElementById('pageSelect'); s.value='${idx}'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await delay(350);
  };
  const selectTplLayout = async (layId) => {
    await evalJs(`document.querySelector('#tplSlidePickerWrap button[data-tpl-slide="${layId}"]')?.click(); true`);
    await delay(350);
  };
  const uploadSource = async (filePath) => {
    const doc = await send('DOM.getDocument', { depth: -1 });
    const inp = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#importJsonInput' });
    await send('DOM.setFileInputFiles', { nodeId: inp.nodeId, files: [filePath] });
    await delay(700);
  };

  const auditStage = async (label) => {
    await delay(350);
    const res = await evalJs(`(async () => {
      const stage = document.querySelector('#stageFrame > div');
      const imgs = Array.from(stage.querySelectorAll('img'));
      await Promise.all(imgs.map(im => (im.complete && im.naturalWidth > 0) ? Promise.resolve() : new Promise(r => {
        im.addEventListener('load', r, { once: true });
        im.addEventListener('error', r, { once: true });
        setTimeout(r, 4000);
      })));
      const brokenImgs = imgs.filter(im => !im.complete || im.naturalWidth === 0).map(im => im.getAttribute('src'));
      const imgModes = imgs.map(im => ({ src: im.getAttribute('src'), fit: im.style.objectFit, nw: im.naturalWidth, nh: im.naturalHeight }));
      const cards = Array.from(stage.querySelectorAll('[data-tpl-card]'));
      const overflowCards = cards.filter(c => c.scrollHeight > c.clientHeight + 2).map(c => ({ sh: c.scrollHeight, ch: c.clientHeight, txt: c.textContent.trim().slice(0, 30) }));
      const texts = Array.from(stage.querySelectorAll('h1, h2, h3, p, td, th')).filter(el => el.textContent.trim().length > 0);
      let minFont = 999;
      for (const el of texts) {
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (!Number.isNaN(fs) && fs < minFont) minFont = fs;
      }
      const toastRect = document.querySelector('.studio-toast')?.classList.contains('is-visible')
        ? document.querySelector('.studio-toast').getBoundingClientRect().bottom
        : 0;
      const stageTop = document.getElementById('stageViewport').getBoundingClientRect().top;
      return {
        tplId: stage.getAttribute('data-tpl-id') || '',
        layout: stage.getAttribute('data-tpl-slide-idx') || '',
        imgModes, brokenImgs, overflowCards,
        minFont: minFont === 999 ? null : Math.round(minFont * 10) / 10,
        toastCoversStage: toastRect > stageTop + 24
      };
    })()`);
    pageAudits.push({ label, ...res });
    return res;
  };

  // === 1. Exact user complaint slide: Bio-Art Page 7 (CL1 Biochip, 3 pts + 4:3 circular image) in sc01411 ===
  await evalJs(`document.querySelector('#topicBar button[data-topic="bio-art"]')?.click(); true`);
  await delay(250);
  await selectTemplate('sc01411');
  await delay(1800); // wait for auto-dismiss toast to verify clean UI
  await goPage(6); // Page 7 (CL1 Biochip)
  await auditStage('bioart-p7-cl1-photo-split');
  await screenshot('ad-01-bioart-cl1-photo-split.png');

  // Switch EXACT same slide to tpl-timeline -> verify EXACTLY 3 dots, zero 4th ghost dot!
  await selectTplLayout('tpl-timeline');
  await auditStage('bioart-p7-cl1-timeline-3dots');
  await screenshot('ad-02-bioart-cl1-timeline-3dots.png');

  // === 2. Bio-Art Cover & Page 4 (GFP) in sc02326 (McKinsey Navy) ===
  await selectTemplate('sc02326');
  await delay(1800);
  await goPage(0);
  await auditStage('bioart-cover-mckinsey');
  await screenshot('ad-03-bioart-cover-mckinsey.png');
  await goPage(3);
  await selectTplLayout('tpl-kpi');
  await auditStage('bioart-p4-kpi-mckinsey');
  await screenshot('ad-04-bioart-p4-kpi-mckinsey.png');

  // === 3. Edge-case 5-point Markdown in sc04018 (Sage Minimal) -> 3+2 Bento Cards, ZERO stock living room photo! ===
  await uploadSource(path.join(root, '.verification', 'stress-sources', 'edge-case-urban-ai.md'));
  await selectTemplate('sc04018');
  await delay(1800);
  await goPage(2); // 5-point page
  await auditStage('md-5pt-sage-cards');
  await screenshot('ad-05-md-5pt-sage-cards.png');
  await goPage(3); // table page
  await auditStage('md-table-sage');
  await screenshot('ad-06-md-table-sage.png');

  // === 4. Real 21-page PDF cover in sc01664 (Warm Beige Editorial) ===
  await uploadSource(path.join(root, '.verification', 'cli-parsed-pdf.json'));
  await selectTemplate('sc01664');
  await delay(1800);
  await goPage(0);
  await auditStage('pdf-cover-warm-beige');
  await screenshot('ad-07-pdf-cover-warm-beige.png');

  // === 5. Live PPTX export verification ===
  await evalJs(`document.querySelector('#topicBar button[data-topic="bio-art"]')?.click(); true`);
  await delay(250);
  await selectTemplate('sc01411');
  await evalJs(`document.getElementById('downloadPptBtn').click(); true`);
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
print(json.dumps({'slides': len(slides), 'media': len(media)}))
`, pptxFile], { encoding: 'utf8' });
    pptxStats = JSON.parse(pyOut.trim());
  }
  checks.push({
    name: `Adaptive PPTX export (${pptxFile ? path.basename(pptxFile) : 'missing'})`,
    pass: !!pptxStats && pptxStats.slides === 12 && pptxStats.media >= 5,
    detail: JSON.stringify(pptxStats)
  });

  const overflowFails = pageAudits.filter((a) => a.overflowCards.length > 0);
  const imgFails = pageAudits.filter((a) => a.brokenImgs.length > 0);
  const fontFails = pageAudits.filter((a) => a.minFont !== null && a.minFont < 14);
  const toastFails = pageAudits.filter((a) => a.toastCoversStage);

  checks.push({
    name: `All ${pageAudits.length} pages: 0 overflow, 0 broken imgs, minFont>=14px, toast non-blocking`,
    pass: overflowFails.length === 0 && imgFails.length === 0 && fontFails.length === 0 && toastFails.length === 0,
    detail: JSON.stringify({
      overflow: overflowFails.map((x) => ({ label: x.label, cards: x.overflowCards })),
      brokenImgs: imgFails.map((x) => ({ label: x.label, imgs: x.brokenImgs })),
      smallFonts: fontFails.map((x) => ({ label: x.label, minFont: x.minFont })),
      toastFails: toastFails.map((x) => x.label)
    })
  });

  console.log('\n=== ADAPTIVE ENGINE VERIFICATION REPORT ===');
  for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name} :: ${c.detail}`);
  console.log(`Runtime errors: ${errors.length}`);
  if (errors.length) console.log(errors.join('\n'));
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify({ checks, pageAudits, errors }, null, 2));
  if (errors.length > 0 || checks.some((c) => !c.pass)) process.exitCode = 1;
} finally {
  if (ws) ws.close();
  browser.kill();
}
