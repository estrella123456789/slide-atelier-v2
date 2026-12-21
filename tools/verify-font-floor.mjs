import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const outDir = path.join(root, '.verification', 'font-floor');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run',
  '--remote-debugging-port=9347',
  `--user-data-dir=${path.join(root, '.verification', 'edge-font-floor')}`
], { windowsHide: true, stdio: 'ignore' });

let ws;
try {
  let targets;
  for (let i = 0; i < 60; i++) {
    try { targets = await (await fetch('http://127.0.0.1:9347/json/list')).json(); if (targets.some((t) => t.type === 'page')) break; } catch {}
    await delay(200);
  }
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  let seq = 0; const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
  });
  const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id, method, params })); });
  const evalJs = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const shot = async (name) => { const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(outDir, name), Buffer.from(s.data, 'base64')); };

  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:8765/index.html' });
  for (let i = 0; i < 120; i++) {
    if (await evalJs('document.readyState === "complete" && !!window.SlideAdaptive && !!document.querySelector("#stageFrame > div")')) break;
    await delay(100);
  }
  await evalJs('localStorage.clear(); true');
  await send('Page.reload', { ignoreCache: true });
  await delay(500);
  for (let i = 0; i < 120; i++) {
    if (await evalJs('document.readyState === "complete" && !!window.SlideAdaptive && !!document.querySelector("#stageFrame > div")')) break;
    await delay(100);
  }
  await delay(300);

  // 1. EXACT user screenshot: editorial-magazine + bio-art page 7 (CL1 photo-story-split)
  await evalJs(`document.querySelector('#topicBar button[data-topic="bio-art"]')?.click(); true`);
  await delay(250);
  await evalJs(`(() => { const s=document.getElementById('pageSelect'); s.value='6'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await delay(450);
  const edStats = await evalJs(`(() => {
    const stage = document.querySelector('#stageFrame > div');
    const sr = stage.getBoundingClientRect();
    const scale = sr.height / 720 || 1;
    const bodies = Array.from(stage.querySelectorAll('p, div, span')).filter(el => !el.querySelector('p, div') && el.textContent.trim().length >= 16);
    const sizes = bodies.map(el => ({ t: el.textContent.trim().slice(0,18), fs: Math.round(parseFloat(getComputedStyle(el).fontSize)*10)/10 }));
    const overflow = stage.scrollHeight > stage.clientHeight + 2;
    return { minBody: Math.min(...sizes.map(x=>x.fs)), sizes: sizes.slice(0,6), overflow, adaptive: stage.getAttribute('data-adaptive-fitted') };
  })()`);
  await shot('ff-01-editorial-bioart-p7.png');
  console.log('EDITORIAL P7:', JSON.stringify(edStats));

  // 2. Template library sc01411 + bio-art page 7 (CL1 tpl-photo-split)
  await evalJs(`document.querySelector('#designTemplateLibWrap button[data-design-tpl="sc01411"]')?.click(); true`);
  await delay(1800);
  await evalJs(`(() => { const s=document.getElementById('pageSelect'); s.value='6'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await delay(450);
  const tplStats = await evalJs(`(() => {
    const stage = document.querySelector('#stageFrame > div');
    const bodies = Array.from(stage.querySelectorAll('p, h3')).filter(el => el.textContent.trim().length >= 10);
    const sizes = bodies.map(el => ({ tag: el.tagName, t: el.textContent.trim().slice(0,14), fs: Math.round(parseFloat(getComputedStyle(el).fontSize)*10)/10 }));
    const cards = Array.from(stage.querySelectorAll('[data-tpl-card]'));
    const cardOverflow = cards.filter(c => c.scrollHeight > c.clientHeight + 2).length;
    return { minBody: Math.min(...sizes.filter(x=>x.tag==='P').map(x=>x.fs)), minHead: Math.min(...sizes.filter(x=>x.tag==='H3').map(x=>x.fs)), cardOverflow };
  })()`);
  await shot('ff-02-sc01411-bioart-p7.png');
  console.log('SC01411 P7:', JSON.stringify(tplStats));

  if (edStats.overflow || edStats.minBody < 16.5 || tplStats.cardOverflow > 0 || tplStats.minBody < 16.5) {
    process.exitCode = 1;
  }
} finally {
  if (ws) ws.close();
  browser.kill();
}
