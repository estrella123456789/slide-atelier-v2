#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = path.resolve('e:/slide-atelier');
const realIdxPath = path.join(root, 'templates', 'real-index.json');
const indexData = JSON.parse(fs.readFileSync(realIdxPath, 'utf8'));

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run',
  '--remote-debugging-port=9370',
  `--user-data-dir=${path.join(root, '.verification', 'edge-thumbs')}`
], { windowsHide: true, stdio: 'ignore' });

let ws;
try {
  let targets;
  for (let i = 0; i < 60; i++) {
    try {
      targets = await (await fetch('http://127.0.0.1:9370/json/list')).json();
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
  const send = (m, params = {}) => new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id, method: m, params }));
  });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:8765/index.html' });

  for (let i = 0; i < 150; i++) {
    const ok = await ev('document.readyState === "complete" && !!window.TemplateLibrary && !!window.SlideRenderer && window.TemplateLibrary.list().length >= 50');
    if (ok) break;
    await delay(150);
  }
  await delay(300);

  // Clean up any stale overlay host
  await ev(`(() => {
    let ov = document.getElementById('__thumbHost');
    if (ov) ov.remove();
    ov = document.createElement('div');
    ov.id = '__thumbHost';
    ov.style.cssText = 'position:fixed;left:0;top:0;width:1280px;height:720px;z-index:999999;background:#fff;overflow:hidden;';
    document.body.appendChild(ov);
    return true;
  })()`);

  let generated = 0;
  let failed = 0;
  for (const item of indexData) {
    const res = await ev(`(async () => {
      const TplLib = window.TemplateLibrary;
      const SR = window.SlideRenderer;
      const tpl = await TplLib.get(${JSON.stringify(item.id)}, '');
      if (!tpl || !Array.isArray(tpl.slides) || tpl.slides.length === 0) return { ok: false };
      const plan = SR.getDeckPlan({ templateId: 'editorial-magazine', colorId: 'cafe-terracotta', fontId: 'serif-classic' }, {}, 'bio-art', './assets/');
      const coverSl = tpl.slides.find(s => s.kind === 'cover');
      const cardsSl = tpl.slides.find(s => (s.kind === 'cards' || s.kind === 'timeline' || s.kind === 'list') && (s.maxPoints || 0) >= 2);
      const chosen = coverSl || cardsSl || tpl.slides[0];
      const page = chosen.kind === 'cover' ? plan[0] : (plan[4] || plan[1]);
      const uid = tpl.id + '::' + chosen.slideIndex;
      const ov = document.getElementById('__thumbHost');
      ov.innerHTML = TplLib.render(tpl, uid, page, './assets/', '') || '';
      const stage = ov.firstElementChild;
      if (!stage) return { ok: false };
      TplLib.fit(stage);
      // Wait for local images to decode
      const imgs = Array.from(stage.querySelectorAll('img'));
      await Promise.all(imgs.map(im => im.complete ? Promise.resolve() : new Promise(r => { im.addEventListener('load', r, { once: true }); im.addEventListener('error', r, { once: true }); setTimeout(r, 1500); })));
      return { ok: true, uid };
    })()`);

    if (!res || !res.ok) {
      failed++;
      continue;
    }
    await delay(40);
    const shot = await send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 82,
      clip: { x: 0, y: 0, width: 1280, height: 720, scale: 0.35 }
    });
    const outFile = path.join(root, 'templates', item.id, 'preview.jpg');
    fs.writeFileSync(outFile, Buffer.from(shot.data, 'base64'));
    item.cover = `templates/${item.id}/preview.jpg`;
    generated++;
  }

  await ev(`document.getElementById('__thumbHost')?.remove(); true`);
  fs.writeFileSync(realIdxPath, JSON.stringify(indexData, null, 2), 'utf8');
  console.log(JSON.stringify({ total: indexData.length, generated, failed }, null, 2));
  if (failed > 0 || generated < indexData.length) process.exitCode = 1;
} finally {
  if (ws) ws.close();
  browser.kill();
}
