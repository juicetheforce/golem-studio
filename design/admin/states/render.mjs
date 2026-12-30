// Render each artboard in states.html to states/<id>.png at 2x, with headless Chromium over the
// DevTools protocol (Node's built-in WebSocket; no npm packages). Development only; needs network for
// the Inter and Phosphor fonts.
//   node design/admin/states/render.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = path.dirname(new URL(import.meta.url).pathname);
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'lig-render-'));
const port = 9334;
const ch = spawn('/usr/bin/chromium-browser', ['--headless=new', `--remote-debugging-port=${port}`,
  `--user-data-dir=${prof}`, '--no-first-run', '--hide-scrollbars', '--window-size=1000,1200',
  'about:blank'], { stdio: 'ignore' });
try {
  let page;
  for (let i = 0; i < 40 && !page; i++) {
    await new Promise(r => setTimeout(r, 250));
    try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch {}
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let n = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
  const send = (method, params = {}) => new Promise(r => { const i = ++n; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async expr => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.result?.value;

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 1200, deviceScaleFactor: 2, mobile: false });
  await send('Page.navigate', { url: 'file://' + path.join(dir, 'states.html') });
  await new Promise(r => setTimeout(r, 4000));
  await ev('document.fonts.ready.then(() => new Promise(r => setTimeout(r, 800)))');

  const ids = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.opt')].map(o => o.id))`));
  for (const id of ids) {
    const b = JSON.parse(await ev(`(() => { const r = document.querySelector('#${id} .dv-card').getBoundingClientRect();
      return JSON.stringify({ x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }); })()`));
    const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
      clip: { x: b.x, y: b.y, width: b.w, height: b.h, scale: 1 } });
    fs.writeFileSync(path.join(dir, `${id}.png`), Buffer.from(s.result.data, 'base64'));
    console.log(id);
  }
  ws.close();
} finally {
  ch.kill();
  fs.rmSync(prof, { recursive: true, force: true });
}
