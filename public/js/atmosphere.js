// 60fps darkroom atmosphere: safelight bloom, dust, and grain.

let canvas;
let ctx;
let raf = 0;
let width = 0;
let height = 0;
let grain;
let gctx;
let running = false;
let reduce = false;
let mood = 'idle'; // idle | hidden_location | hidden_preview | identity_trace | device_trace | clean
const motes = [];

export function setMood(next) {
  mood = next || 'idle';
}

function palette() {
  if (mood === 'hidden_location') return { lamp: [255, 140, 70], wash: [40, 8, 4], pulse: 1 };
  if (mood === 'hidden_preview') return { lamp: [255, 176, 80], wash: [28, 10, 4], pulse: 0.7 };
  if (mood === 'identity_trace') return { lamp: [232, 176, 96], wash: [20, 10, 6], pulse: 0.5 };
  if (mood === 'clean') return { lamp: [200, 214, 220], wash: [6, 8, 12], pulse: 0.25 };
  if (mood === 'device_trace') return { lamp: [220, 190, 140], wash: [12, 8, 6], pulse: 0.35 };
  return { lamp: [232, 161, 74], wash: [10, 6, 3], pulse: 0.45 };
}

function resize() {
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = Math.max(1, Math.floor(width * dpr));
  canvas.height = Math.max(1, Math.floor(height * dpr));
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function seedMotes() {
  motes.length = 0;
  const n = reduce ? 12 : 48;
  for (let i = 0; i < n; i += 1) {
    motes.push({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.4 + Math.random() * 1.4,
      s: 0.08 + Math.random() * 0.25,
      a: 0.08 + Math.random() * 0.18,
      p: Math.random() * Math.PI * 2,
    });
  }
}

function makeGrain() {
  grain = document.createElement('canvas');
  grain.width = 128;
  grain.height = 128;
  gctx = grain.getContext('2d');
  const img = gctx.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 80 + Math.random() * 80;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 28;
  }
  gctx.putImageData(img, 0, 0);
}

function frame(t) {
  if (!ctx) return;
  const pal = palette();
  const breath = 0.85 + Math.sin(t * 0.0012) * 0.15 * pal.pulse;
  ctx.clearRect(0, 0, width, height);
  const g = ctx.createRadialGradient(width * 0.5, -height * 0.08, 40, width * 0.5, height * 0.15, Math.max(width, height) * 0.7);
  g.addColorStop(0, `rgba(${pal.lamp[0]},${pal.lamp[1]},${pal.lamp[2]},${0.16 * breath})`);
  g.addColorStop(0.4, `rgba(${pal.lamp[0]},${pal.lamp[1]},${pal.lamp[2]},${0.05 * breath})`);
  g.addColorStop(1, `rgba(${pal.wash[0]},${pal.wash[1]},${pal.wash[2]},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);

  if (!reduce) {
    for (const m of motes) {
      m.y -= m.s;
      m.x += Math.sin(t * 0.0006 + m.p) * 0.15;
      if (m.y < -4) {
        m.y = height + 4;
        m.x = Math.random() * width;
      }
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 230, 190, ${m.a})`;
      ctx.fill();
    }
    if (grain) {
      ctx.globalCompositeOperation = 'overlay';
      const ox = (t * 0.02) % 128;
      const oy = (t * 0.013) % 128;
      ctx.drawImage(grain, -ox, -oy, width + 128, height + 128);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // vignette
  const v = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.3, width / 2, height / 2, Math.max(width, height) * 0.72);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, width, height);

  raf = requestAnimationFrame(frame);
}

export function startAtmosphere(target) {
  canvas = target;
  ctx = canvas.getContext('2d', { alpha: true });
  reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  makeGrain();
  resize();
  seedMotes();
  window.addEventListener('resize', () => {
    resize();
    seedMotes();
  }, { passive: true });
  if (running) return;
  running = true;
  if (reduce) {
    frame(0);
    return;
  }
  raf = requestAnimationFrame(frame);
}

export function stopAtmosphere() {
  running = false;
  if (raf) cancelAnimationFrame(raf);
}
