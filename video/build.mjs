// Records the real Safelight app in headless Chrome (1280x720) with narration,
// then writes demo.mp4: 1280x720, 30 fps, yuv420p, AAC 48 kHz stereo, full re-encode.
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { startServer } from '../scripts/serve.mjs';
import { scenes, VOICE, RATE } from './scenes.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const W = `${ROOT}video/work`;
const FR = `${W}/frames`;
const OUT = process.argv[2] || `${ROOT}demo.mp4`;
const TTS = '/workspace/tts-venv/bin/edge-tts';
const LEAD = 0.35;
const GAP = 0.22;
const TAIL = 0.6;
const sh = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).toString().trim();
const dur = (f) => parseFloat(sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]));

mkdirSync(`${W}/a`, { recursive: true });
mkdirSync(`${W}/c`, { recursive: true });
mkdirSync(`${W}/dl`, { recursive: true });
rmSync(FR, { recursive: true, force: true });
mkdirSync(FR, { recursive: true });

for (const s of scenes) {
  let t = LEAD;
  const parts = [];
  for (const [i, seg] of s.segs.entries()) {
    const hash = createHash('sha1').update(`${VOICE}${RATE}${seg.text}`).digest('hex').slice(0, 10);
    const mp3 = `${W}/a/${s.id}-${i}-${hash}.mp3`;
    if (!existsSync(mp3)) sh(TTS, ['--voice', VOICE, `--rate=${RATE}`, '--text', seg.text, '--write-media', mp3]);
    seg.mp3 = mp3;
    seg.d = dur(mp3);
    seg.at = t;
    parts.push(seg);
    t += seg.d + GAP;
  }
  s.total = +(t - GAP + TAIL).toFixed(3);
  if (s.id === 'end') s.total += 1.6;
  if (s.extra) s.total = +(s.total + s.extra).toFixed(3);
  const inputs = parts.flatMap((p) => ['-i', p.mp3]);
  const filt = parts.map((p, i) => `[${i}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(p.at * 1000)}|${Math.round(p.at * 1000)}[a${i}]`).join(';')
    + `;${parts.map((_, i) => `[a${i}]`).join('')}amix=inputs=${parts.length}:normalize=0,apad,atrim=0:${s.total}[out]`;
  s.wav = `${W}/a/${s.id}.wav`;
  sh('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', filt, '-map', '[out]', '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', s.wav]);
}
const total = scenes.reduce((a, s) => a + s.total, 0);
console.log(scenes.map((s) => `${s.id}:${s.total.toFixed(1)}s`).join('  '), `TOTAL ${total.toFixed(1)}s`);
if (process.env.ONLY_AUDIO) process.exit(0);

const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--force-color-profile=srgb', '--hide-scrollbars', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 20000 });
await page.waitForFunction(() => window.__safelight && window.__safelight.ready, { timeout: 15000 });
await page.evaluate(() => {
  window.__safelight.setAutoScroll(false);
  window.__safelight.setMuted(true);
  document.fonts && document.fonts.ready;
});
await page.evaluate(() => document.fonts.ready);
const dl = await page.createCDPSession();
await dl.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: `${W}/dl` });

await page.addStyleTag({ content: `#vc{position:fixed;left:0;top:0;width:26px;height:26px;z-index:9999;pointer-events:none;transform:translate(-100px,-100px);transition:none}
#vc svg{filter:drop-shadow(0 3px 6px rgba(0,0,0,.65))} #vc.down svg{transform:scale(.82);transform-origin:4px 4px;transition:transform .08s}
.vc-ring{position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid #f3ead8;z-index:9998;pointer-events:none;animation:vcr .5s ease-out forwards}
@keyframes vcr{from{transform:scale(.3);opacity:.9}to{transform:scale(1.4);opacity:0}}
#endcard{position:fixed;inset:0;z-index:9000;display:grid;place-items:center;background-color:#0a0908;background-image:radial-gradient(900px 560px at 50% 32%, rgba(232,161,74,.22), #0a0908 62%);animation:ecIn .7s cubic-bezier(.16,1,.3,1) both;text-align:center;color:#f3ead8}
#endcard h1{font:600 96px/1 Newsreader,serif;letter-spacing:-.03em;margin:0;color:#f3ead8}
#endcard h1 span{color:#e8a14a}
#endcard p{font:400 26px/1.35 Newsreader,serif;color:#cfc3aa;margin:16px auto 0;max-width:22ch}
#endcard small{display:block;margin-top:28px;font:600 13px Figtree,sans-serif;color:#9db7a8;letter-spacing:.14em;text-transform:uppercase}
@keyframes ecIn{from{opacity:0;transform:scale(1.04)}to{opacity:1;transform:none}}` });
await page.evaluate(() => {
  const c = document.createElement('div');
  c.id = 'vc';
  c.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M3 2l7 19 2.6-7.6L20 11z" fill="#f3ead8" stroke="#0a0908" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  document.body.appendChild(c);
  addEventListener('mousemove', (e) => { c.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)`; }, { capture: true });
  addEventListener('mousedown', (e) => {
    c.classList.add('down');
    const r = document.createElement('div');
    r.className = 'vc-ring';
    r.style.left = `${e.clientX}px`;
    r.style.top = `${e.clientY}px`;
    document.body.appendChild(r);
    setTimeout(() => r.remove(), 600);
  }, { capture: true });
  addEventListener('mouseup', () => c.classList.remove('down'), { capture: true });
});

let mouse = { x: 980, y: 520 };
await page.mouse.move(mouse.x, mouse.y);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const center = async (sel) => page.$eval(sel, (n) => {
  const r = n.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
const glide = async (x, y, ms = 650) => {
  const steps = Math.max(8, Math.round(ms / 16));
  const from = { ...mouse };
  for (let i = 1; i <= steps; i += 1) {
    const k = i / steps;
    const e = k < 0.5 ? 4 * k * k * k : 1 - ((-2 * k + 2) ** 3) / 2;
    await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e);
    await sleep(ms / steps);
  }
  mouse = { x, y };
};

const h = {
  sleep,
  eval: (fn) => page.evaluate(fn),
  blur: () => page.evaluate(() => {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    window.getSelection()?.removeAllRanges();
  }),
  hover: async (sel) => {
    const c = await center(sel);
    await glide(c.x + 8, c.y + 3);
  },
  click: async (sel) => {
    await page.waitForSelector(sel, { visible: true, timeout: 6000 });
    let c = await center(sel);
    await glide(c.x, c.y);
    c = await center(sel);
    if (Math.hypot(c.x - mouse.x, c.y - mouse.y) > 4) await glide(c.x, c.y, 160);
    await page.mouse.down();
    await sleep(70);
    await page.mouse.up();
  },
  scrollTo: (sel, offset = 0, ms = 1000) => page.evaluate((s, off, d) => new Promise((res) => {
    document.documentElement.style.scrollBehavior = 'auto';
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    window.getSelection()?.removeAllRanges();
    const y0 = window.scrollY;
    const el = document.querySelector(s);
    const y1 = Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, y0 + el.getBoundingClientRect().top - 20 + off));
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / d);
      const e = k < 0.5 ? 4 * k * k * k : 1 - ((-2 * k + 2) ** 3) / 2;
      window.scrollTo(0, y0 + (y1 - y0) * e);
      if (k < 1) requestAnimationFrame(step);
      else res();
    };
    requestAnimationFrame(step);
  }), sel, offset, ms),
  waitReport: (verdict) => page.waitForFunction((v) => {
    const r = window.__safelight && window.__safelight.getReport();
    return r && r.verdict === v && document.getElementById('headline') && document.getElementById('headline').textContent !== 'Looking…';
  }, { timeout: 10000 }, verdict),
  exportClean: () => page.evaluate(() => window.__safelight.exportClean({ download: false })),
  dragRedact: async (fx0, fy0, fx1, fy1, ms = 1600) => {
    await page.waitForSelector('#redact', { visible: true, timeout: 6000 });
    const box = await page.$eval('#photo', (n) => {
      const r = n.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    });
    const x0 = box.x + box.w * fx0;
    const y0 = box.y + box.h * fy0;
    const x1 = box.x + box.w * fx1;
    const y1 = box.y + box.h * fy1;
    await glide(x0, y0, 520);
    await page.mouse.down();
    await sleep(90);
    const steps = Math.max(12, Math.round(ms / 16));
    for (let i = 1; i <= steps; i += 1) {
      const k = i / steps;
      const e = k < 0.5 ? 4 * k * k * k : 1 - ((-2 * k + 2) ** 3) / 2;
      await page.mouse.move(x0 + (x1 - x0) * e, y0 + (y1 - y0) * e);
      await sleep(ms / steps);
    }
    await sleep(80);
    await page.mouse.up();
    await sleep(200);
  },
  endCard: () => page.evaluate(() => {
    const vc = document.getElementById('vc');
    if (vc) vc.style.display = 'none';
    const d = document.createElement('div');
    d.id = 'endcard';
    d.innerHTML = '<div><h1>Safe<span>light</span></h1><p>See what your photo still remembers. Then send a copy that does not.</p><small>On this device only · SafeSpace Hacks 2026</small></div>';
    document.body.appendChild(d);
  }),
};

const cdp = await page.createCDPSession();
const frames = [];
let pending = Promise.resolve();
cdp.on('Page.screencastFrame', (f) => {
  const n = frames.length;
  const file = `${FR}/${String(n).padStart(6, '0')}.jpg`;
  frames.push({ ts: f.metadata.timestamp, file });
  writeFileSync(file, Buffer.from(f.data, 'base64'));
  pending = cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
await sleep(400);

for (const s of scenes) {
  await page.evaluate(() => { window.getSelection()?.removeAllRanges(); document.activeElement?.blur(); });
  s.start = Date.now() / 1000;
  let chain = Promise.resolve();
  const timers = s.segs.map((seg) => {
    chain = Promise.all([sleep(seg.at * 1000), chain]).then(() => seg.act(h)).catch((e) => errors.push(`${s.id}: ${e.message}`));
    return chain;
  });
  await sleep(s.total * 1000);
  await Promise.all(timers);
  console.log(`recorded ${s.id} (${s.total.toFixed(1)}s), frames so far ${frames.length}`);
}
const endTs = Date.now() / 1000;
await sleep(300);
await cdp.send('Page.stopScreencast');
await pending;
await browser.close();
server.close();
if (errors.length) {
  console.error('ERRORS during recording:', errors);
  process.exit(1);
}
console.log(`captured ${frames.length} frames over ${(endTs - scenes[0].start).toFixed(1)}s`);

const clips = [];
for (const s of scenes) {
  const a = s.start;
  const b = s.start + s.total;
  let idx = frames.findIndex((f) => f.ts > a);
  if (idx < 0) idx = frames.length - 1;
  const first = Math.max(0, idx - 1);
  const list = [];
  let t = a;
  for (let i = first; i < frames.length && t < b; i += 1) {
    const nextTs = i + 1 < frames.length ? Math.min(frames[i + 1].ts, b) : b;
    const d = nextTs - t;
    if (d <= 0) continue;
    list.push(`file '${frames[i].file}'\nduration ${d.toFixed(5)}`);
    t = nextTs;
  }
  const lastFile = frames[Math.min(frames.length - 1, first + Math.max(list.length, 1) - (list.length ? 0 : 0))];
  // Hold the last visible frame of this scene (end card must fill the remainder).
  const hold = list.length ? list[list.length - 1].split('\n')[0].replace("file ", "").replace(/'/g, '') : frames[Math.max(0, frames.length - 1)].file;
  list.push(`file '${hold}'`);
  void lastFile;
  const lf = `${W}/c/${s.id}.txt`;
  writeFileSync(lf, list.join('\n'));
  const clip = `${W}/c/${s.id}.mp4`;
  const vf = `fps=30,scale=1280:720:flags=lanczos:in_range=pc:out_range=tv,setsar=1,tpad=stop_mode=clone:stop_duration=2,format=yuv420p${s.id === 'hook' ? ',fade=t=in:st=0:d=0.35' : ''}`;
  sh('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lf, '-i', s.wav, '-vf', vf, '-t', s.total.toFixed(3),
    '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-r', '30', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-g', '60',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', clip]);
  clips.push(clip);
  console.log(`clip ${s.id}: ${dur(clip).toFixed(2)}s`);
}

const inputs = clips.flatMap((c) => ['-i', c]);
const fc = `${clips.map((_, i) => `[${i}:v:0][${i}:a:0]`).join('')}concat=n=${clips.length}:v=1:a=1[v0][a0];[v0]format=yuv420p[v];[a0]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[a]`;
sh('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', fc, '-map', '[v]', '-map', '[a]',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-r', '30', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-g', '60', '-profile:v', 'high',
  '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', OUT]);
writeFileSync(`${W}/timeline.json`, JSON.stringify(scenes.map((s, i) => ({
  id: s.id,
  start: +scenes.slice(0, i).reduce((x, y) => x + y.total, 0).toFixed(2),
  dur: s.total,
  segs: s.segs.map((g) => ({ at: +g.at.toFixed(2), text: g.text })),
})), null, 1));
console.log(`done ${OUT} ${dur(OUT).toFixed(2)}s`);
