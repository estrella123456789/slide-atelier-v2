#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = path.resolve('e:/slide-atelier');
const outDir = path.join(root, '.verification', 'qa-all');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run',
  '--remote-debugging-port=9366',
  `--user-data-dir=${path.join(root, '.verification', 'edge-qa-all')}`
], { windowsHide: true, stdio: 'ignore' });

let ws;
try {
  let targets;
  for (let i = 0; i < 60; i++) {
    try {
      targets = await (await fetch('http://127.0.0.1:9366/json/list')).json();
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
  const jsErrors = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') {
      jsErrors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || 'exception');
    }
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:8765/index.html' });

  for (let i = 0; i < 150; i++) {
    const ok = await ev('document.readyState === "complete" && !!window.TemplateLibrary && !!window.SlideRenderer && window.TemplateLibrary.list().length >= 50');
    if (ok) break;
    await delay(150);
  }
  await ev('localStorage.clear(); true');
  await send('Page.reload', { ignoreCache: true });
  await delay(500);
  for (let i = 0; i < 150; i++) {
    const ok = await ev('document.readyState === "complete" && !!window.TemplateLibrary && !!window.SlideRenderer && window.TemplateLibrary.list().length >= 50');
    if (ok) break;
    await delay(150);
  }
  await delay(300);

  const report = await ev(`(async () => {
    const TplLib = window.TemplateLibrary;
    const SR = window.SlideRenderer;
    const list = TplLib.list();
    const realSlides = TplLib.listRealSlides();
    const plan = SR.getDeckPlan({ templateId: 'editorial-magazine', colorId: 'cafe-terracotta', fontId: 'serif-classic' }, {}, 'bio-art', './assets/');
    const testPages = [0, 1, 2, 9].filter((idx) => idx < plan.length);

    const parseRgb = (s) => {
      const m = String(s || '').match(/rgba?\\((\\d+(?:\\.\\d+)?),\\s*(\\d+(?:\\.\\d+)?),\\s*(\\d+(?:\\.\\d+)?)(?:,\\s*(\\d+(?:\\.\\d+)?))?/);
      if (!m) return null;
      return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
    };
    const lum = (c) => {
      const f = (v) => { const n = v / 255; return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const contrast = (a, b) => {
      const l1 = lum(a), l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    const inspectRendered = (stage, page, pIdx, isCross) => {
      const reasons = [];
      const isReal = stage.getAttribute('data-real-pptx') === 'true';
      const imgs = Array.from(stage.querySelectorAll('img'));
      const broken = imgs.filter((im) => im.getAttribute('src') && im.complete && im.naturalWidth === 0);
      if (broken.length > 0) reasons.push('broken_img:' + broken.length);

      if (isReal) {
        if (isCross) {
          const deco = stage.querySelectorAll('img[data-real-deco]').length;
          const bgIm = stage.querySelectorAll('img[data-real-bg]').length;
          if (deco > 0) reasons.push('foreign_deco:' + deco);
          if (bgIm > 0) reasons.push('foreign_bg:' + bgIm);
        }

        const slots = Array.from(stage.querySelectorAll('[data-real-slot]')).map((el) => {
          const inner = el.querySelector('[data-real-text]');
          const x = parseFloat(el.style.left) || 0;
          const y = parseFloat(el.style.top) || 0;
          const w = parseFloat(el.style.width) || el.clientWidth;
          const h = parseFloat(el.style.height) || el.clientHeight;
          const fs = parseFloat(getComputedStyle(el).fontSize) || 0;
          const color = parseRgb(getComputedStyle(el).color);
          const ovH = inner ? (inner.offsetHeight > el.clientHeight + 4 || inner.scrollHeight > el.clientHeight + 4) : (el.scrollHeight > el.clientHeight + 4);
          const txt = (el.innerText || '').trim();
          return { role: el.getAttribute('data-real-slot'), kind: el.getAttribute('data-real-kind'), x, y, w, h, fs, color, ovH, txt, el };
        });

        const outOfBounds = slots.filter((s) => s.x < -2 || s.y < -2 || s.x + s.w > 1284 || s.y + s.h > 724).length;
        if (outOfBounds > 0) reasons.push('slot_out_of_bounds:' + outOfBounds);

        const photos = Array.from(stage.querySelectorAll('[data-real-photo-frame]')).map((el) => ({
          x: parseFloat(el.style.left) || 0,
          y: parseFloat(el.style.top) || 0,
          w: parseFloat(el.style.width) || el.clientWidth,
          h: parseFloat(el.style.height) || el.clientHeight,
          isBanner: el.getAttribute('data-real-banner') === 'true'
        }));

        const bgShapes = Array.from(stage.querySelectorAll('[data-real-shape]')).map((el) => {
          const geom = el.getAttribute('data-real-shape');
          const bg = parseRgb(getComputedStyle(el).backgroundColor);
          const x = parseFloat(el.style.left) || 0;
          const y = parseFloat(el.style.top) || 0;
          const w = parseFloat(el.style.width) || el.clientWidth;
          const h = parseFloat(el.style.height) || el.clientHeight;
          return { geom, bg, x, y, w, h };
        }).filter((sh) => sh.geom !== 'line' && sh.geom !== 'svgPath' && sh.bg && sh.bg.a > 0.25);

        const stageBg = parseRgb(getComputedStyle(stage).backgroundColor);
        const stageBgImage = getComputedStyle(stage).backgroundImage || '';
        const hasSolidStageBg = stageBg && stageBg.a > 0.9 && !stageBgImage.includes('gradient') && !stage.querySelector('img[data-real-bg]');

        let sOv = 0;
        for (let i = 0; i < slots.length; i++) {
          for (let j = i + 1; j < slots.length; j++) {
            const a = slots[i], b = slots[j];
            const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
            const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
            if (ox > 10 && oy > 8) sOv++;
          }
        }
        if (sOv > 0) reasons.push('slot_overlap:' + sOv);

        let pOv = 0;
        for (const a of slots) {
          for (const ph of photos) {
            if (ph.isBanner || ph.w >= 900) continue;
            const ox = Math.min(a.x + a.w, ph.x + ph.w) - Math.max(a.x, ph.x);
            const oy = Math.min(a.y + a.h, ph.y + ph.h) - Math.max(a.y, ph.y);
            if (ox > 14 && oy > 14) pOv++;
          }
        }
        if (pOv > 0) reasons.push('photo_overlap:' + pOv);

        const ovSlots = slots.filter((s) => s.ovH);
        if (ovSlots.length > 0) reasons.push('text_overflow:' + ovSlots.length);
        const minFs = slots.length ? Math.min(...slots.map((s) => s.fs)) : null;
        if (minFs !== null && minFs < 11.9) reasons.push('font_lt_12:' + minFs);

        const seen = new Set();
        let dups = 0;
        for (const s of slots) {
          if (!s.txt || s.txt.length < 4) continue;
          if (seen.has(s.txt)) dups++;
          seen.add(s.txt);
        }
        if (dups > 0) reasons.push('dup_text:' + dups);

        if (hasSolidStageBg) {
          let lowCr = 0;
          for (const s of slots) {
            if (!s.color) continue;
            const cx = s.x + s.w * 0.5, cy = s.y + s.h * 0.5;
            const hasShapeBehind = bgShapes.some((sh) => cx >= sh.x && cx <= sh.x + sh.w && cy >= sh.y && cy <= sh.y + sh.h);
            const hasBannerBehind = photos.some((ph) => ph.isBanner && cx >= ph.x && cx <= ph.x + ph.w && cy >= ph.y && cy <= ph.y + ph.h);
            if (!hasShapeBehind && !hasBannerBehind && contrast(s.color, stageBg) < 3.5) lowCr++;
          }
          if (lowCr > 0) reasons.push('low_contrast:' + lowCr);
        }

        if (pIdx > 0 && Array.isArray(page.points) && page.points.length >= 2) {
          const hasBody = slots.some((s) => s.kind !== 'title' && s.kind !== 'kicker');
          if (!hasBody) reasons.push('title_only_drop');
        }
      }
      return reasons;
    };

    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-5000px;top:0;width:1280px;height:720px;overflow:hidden;pointer-events:none;z-index:-1;';
    document.body.appendChild(host);

    // Phase A: Same-template sweep across ALL templates x 4 pages
    const phaseA = { checks: 0, pass: 0, fail: 0, byReason: {}, failures: [] };
    for (const meta of list) {
      const tpl = await TplLib.get(meta.id, '');
      if (!tpl) {
        phaseA.checks++; phaseA.fail++;
        phaseA.failures.push({ tplId: meta.id, tplName: meta.name, page: -1, uid: '', reasons: ['load_failed'] });
        phaseA.byReason.load_failed = (phaseA.byReason.load_failed || 0) + 1;
        continue;
      }
      const assigned = TplLib.autoAssign(plan, tpl);
      for (const pIdx of testPages) {
        phaseA.checks++;
        const page = plan[pIdx];
        const uid = assigned[pIdx];
        host.innerHTML = TplLib.render(tpl, uid, page, './assets/', '') || '';
        const stage = host.firstElementChild;
        if (!stage) {
          phaseA.fail++;
          phaseA.failures.push({ tplId: meta.id, tplName: meta.name, page: pIdx, uid, reasons: ['empty_render'] });
          continue;
        }
        TplLib.fit(stage);
        const reasons = inspectRendered(stage, page, pIdx, false);
        if (reasons.length > 0) {
          phaseA.fail++;
          phaseA.failures.push({ tplId: meta.id, tplName: meta.name, page: pIdx, uid, reasons });
          for (const r of reasons) { const k = r.split(':')[0]; phaseA.byReason[k] = (phaseA.byReason[k] || 0) + 1; }
        } else {
          phaseA.pass++;
        }
      }
    }

    // Phase B: Cross-template style matrix (10 diverse host templates x 5 diverse foreign layouts)
    const phaseB = { checks: 0, pass: 0, fail: 0, byReason: {}, failures: [] };
    const preferredHosts = ['sc00293', 'sc00227', 'sc00455', 'sc00333', 'sc00240', 'sc00226', 'sc00347', 'sc00217', 'sc00224', 'sc00228'];
    const hostIds = preferredHosts.filter((id) => list.some((t) => t.id === id));
    while (hostIds.length < Math.min(10, list.length)) {
      const next = list[hostIds.length].id;
      if (!hostIds.includes(next)) hostIds.push(next);
    }
    // Pre-fetch foreign layouts matching Bio-Art page 4 (3 pts) / page 2 (4 pts) / page 3 (2-3 pts)
    const pCard3 = 4; // 3 pts
    const pCard4 = 2; // 4 pts
    const pCard2 = 1; // 2 pts
    const pImg = 9;   // image + 3 pts
    const pickForeign = (kind, minPts, excludeSet) => {
      const hit = realSlides.find((s) => s.kind === kind && (s.maxPoints || 0) >= minPts && !excludeSet.has(s.tplId));
      return hit || realSlides.find((s) => (s.maxPoints || 0) >= minPts && !excludeSet.has(s.tplId));
    };
    const crossSlots = [
      { pIdx: pCard3, pick: (ex) => pickForeign('cards', Math.max(2, (plan[pCard3].points || []).length), ex) },
      { pIdx: pCard4, pick: (ex) => pickForeign('timeline', Math.max(2, (plan[pCard4].points || []).length), ex) },
      { pIdx: pCard2, pick: (ex) => pickForeign('list', Math.max(2, (plan[pCard2].points || []).length), ex) },
      { pIdx: pCard3, pick: (ex) => pickForeign('list', Math.max(2, (plan[pCard3].points || []).length), ex) },
      { pIdx: pImg,   pick: (ex) => pickForeign('image', Math.max(1, (plan[pImg].points || []).length), ex) }
    ];
    for (const hid of hostIds) {
      const hostTpl = await TplLib.get(hid, '');
      if (!hostTpl) continue;
      for (const spec of crossSlots) {
        const chosen = spec.pick(new Set([hid]));
        if (!chosen) continue;
        await TplLib.get(chosen.tplId, '');
        phaseB.checks++;
        const page = plan[spec.pIdx];
        host.innerHTML = TplLib.render(hostTpl, chosen.uid, page, './assets/', '') || '';
        const stage = host.firstElementChild;
        if (!stage) {
          phaseB.fail++;
          phaseB.failures.push({ hostId: hid, uid: chosen.uid, page: spec.pIdx, reasons: ['empty_render'] });
          continue;
        }
        TplLib.fit(stage);
        const reasons = inspectRendered(stage, page, spec.pIdx, true);
        if (reasons.length > 0) {
          phaseB.fail++;
          phaseB.failures.push({ hostId: hid, uid: chosen.uid, page: spec.pIdx, reasons });
          for (const r of reasons) { const k = r.split(':')[0]; phaseB.byReason[k] = (phaseB.byReason[k] || 0) + 1; }
        } else {
          phaseB.pass++;
        }
      }
    }

    host.remove();
    return { tplCount: list.length, realSlideCount: realSlides.length, phaseA, phaseB };
  })()`);

  // Phase C: UI Interaction Checks
  const phaseC = { checks: 3, pass: 0, fail: 0, failures: [] };
  await ev(`document.querySelector('#topicBar button[data-topic="bio-art"]')?.click(); true`);
  await delay(400);
  // C1: Scroll preservation when clicking template card far down in .tpl-lib-grid
  const c1 = await ev(`(async () => {
    const g0 = document.querySelector('.tpl-lib-grid');
    if (!g0) return { ok: false, reason: 'no_grid' };
    g0.scrollTop = Math.min(2000, g0.scrollHeight - g0.clientHeight);
    const before = g0.scrollTop;
    const cards = Array.from(g0.querySelectorAll('button[data-design-tpl]'));
    const target = cards[Math.min(cards.length - 1, 35)];
    target.click();
    await new Promise(r => setTimeout(r, 800));
    const g1 = document.querySelector('.tpl-lib-grid');
    const after = g1 ? g1.scrollTop : -1;
    return { ok: Math.abs(after - before) <= 5, before, after, clickedId: target.dataset.designTpl };
  })()`);
  if (c1.ok) phaseC.pass++; else { phaseC.fail++; phaseC.failures.push({ check: 'C1_scroll_preserve', ...c1 }); }

  // C2: Default scope tab is ALL after selecting a template
  const c2 = await ev(`(() => {
    const allTab = document.querySelector('#tplSlidePickerWrap button[data-real-scope="ALL"]');
    return { ok: !!allTab && allTab.classList.contains('is-active') };
  })()`);
  if (c2.ok) phaseC.pass++; else { phaseC.fail++; phaseC.failures.push({ check: 'C2_default_all_scope', ...c2 }); }

  // C3: Bio-Art page 7 (4 pts) first 10 buttons ALL have maxPoints >= 4
  await ev(`(() => { const s=document.getElementById('pageSelect'); s.value='7'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await delay(500);
  const c3 = await ev(`(() => {
    const real = window.TemplateLibrary.listRealSlides();
    const byUid = Object.fromEntries(real.map(s => [s.uid, s]));
    const btns = Array.from(document.querySelectorAll('#tplSlidePickerWrap .tpl-real-grid button[data-tpl-slide]')).slice(0, 10);
    const bad = btns.map(b => byUid[b.getAttribute('data-tpl-slide')]).filter(s => !s || (s.maxPoints || 0) < 4);
    return { ok: btns.length >= 10 && bad.length === 0, checked: btns.length, badCount: bad.length };
  })()`);
  if (c3.ok) phaseC.pass++; else { phaseC.fail++; phaseC.failures.push({ check: 'C3_no_content_eating_p7', ...c3 }); }

  const fullReport = { ...report, phaseC, jsErrors };
  fs.writeFileSync(path.join(outDir, 'qa-report.json'), JSON.stringify(fullReport, null, 2), 'utf8');

  const totalChecks = report.phaseA.checks + report.phaseB.checks + phaseC.checks;
  const totalPass = report.phaseA.pass + report.phaseB.pass + phaseC.pass;
  const totalFail = report.phaseA.fail + report.phaseB.fail + phaseC.fail;

  console.log(JSON.stringify({
    tplCount: report.tplCount,
    realSlideCount: report.realSlideCount,
    totalChecks,
    totalPass,
    totalFail,
    phaseA: { checks: report.phaseA.checks, pass: report.phaseA.pass, fail: report.phaseA.fail, byReason: report.phaseA.byReason },
    phaseB: { checks: report.phaseB.checks, pass: report.phaseB.pass, fail: report.phaseB.fail, byReason: report.phaseB.byReason },
    phaseC: { checks: phaseC.checks, pass: phaseC.pass, fail: phaseC.fail },
    jsErrorCount: jsErrors.length
  }, null, 2));

  if (report.phaseA.failures.length) {
    console.log('\nPHASE A FAILURES:');
    for (const f of report.phaseA.failures.slice(0, 20)) console.log(` - ${f.tplId} (${f.tplName}) p${f.page} [${f.uid}]: ${f.reasons.join(', ')}`);
  }
  if (report.phaseB.failures.length) {
    console.log('\nPHASE B FAILURES:');
    for (const f of report.phaseB.failures.slice(0, 20)) console.log(` - host=${f.hostId} [${f.uid}] p${f.page}: ${f.reasons.join(', ')}`);
  }
  if (phaseC.failures.length) {
    console.log('\nPHASE C FAILURES:', JSON.stringify(phaseC.failures));
  }
  if (totalFail > 0 || jsErrors.length > 0) process.exitCode = 1;
} finally {
  if (ws) ws.close();
  browser.kill();
}
