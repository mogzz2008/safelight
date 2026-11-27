// Ground-glass rangefinder for a GPS pin. Public landmarks only — no street map.
import { formatDistance, haversineMeters } from './geo.js';

let canvas;
let ctx;
let state = null;
let raf = 0;
let reduce = false;
let lastLayout = null;

/** Layout that keeps the plate, ticks, and N/E/S/W labels inside the canvas. */
export function compassLayout(w, h) {
  const size = Math.min(w, h);
  const pad = Math.max(36, size * 0.12);
  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.max(0, size / 2 - pad);
  return {
    width: w,
    height: h,
    cx,
    cy,
    radius,
    pad,
    plate: radius + 18,
    north: cy - radius - 14,
    south: cy + radius + 16,
    east: cx + radius + 14,
    west: cx - radius - 14,
  };
}

export function getCompassMetrics() {
  return lastLayout;
}

export function mountMap(target) {
  canvas = target;
  ctx = canvas.getContext('2d');
  reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function setMapState(next) {
  state = next;
  draw(performance.now());
  if (!reduce && next && !raf) raf = requestAnimationFrame(loop);
}

function loop(t) {
  draw(t);
  if (state && !reduce) raf = requestAnimationFrame(loop);
  else raf = 0;
}

function resize() {
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.floor(rect.width * dpr));
  const h = Math.max(1, Math.floor(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w: rect.width, h: rect.height };
}

function draw(t) {
  if (!canvas || !ctx) return;
  const { w, h } = resize();
  ctx.clearRect(0, 0, w, h);
  if (!w || !h || w < 40 || h < 40) {
    lastLayout = null;
    return;
  }
  const layout = compassLayout(w, h);
  lastLayout = layout;
  const { cx, cy, radius } = layout;
  if (radius < 8) return;

  // glass plate
  ctx.fillStyle = '#14110e';
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 18, 0, Math.PI * 2);
  ctx.fill();
  const glass = ctx.createRadialGradient(cx, cy, 10, cx, cy, radius + 18);
  glass.addColorStop(0, 'rgba(255, 196, 110, 0.08)');
  glass.addColorStop(1, 'rgba(8, 6, 4, 0.0)');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 18, 0, Math.PI * 2);
  ctx.fill();

  if (!state || !state.gps) {
    ctx.fillStyle = 'rgba(243,234,216,0.45)';
    ctx.font = '13px Figtree, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No location stored in this file', cx, cy);
    return;
  }

  const { gps, landmarks = [] } = state;
  const near = landmarks[0];
  const span = Math.max(220, near ? near.meters * 2.4 : 250);
  const scale = radius / span; // pixels per meter
  const pulse = reduce ? 1 : 0.65 + 0.35 * Math.sin(t / 280);

  const rings = [50, 100, 250, 500, 1000].filter((m) => m <= span * 1.05);
  ctx.strokeStyle = 'rgba(232, 161, 74, 0.22)';
  ctx.lineWidth = 1;
  ctx.fillStyle = 'rgba(243,234,216,0.4)';
  ctx.font = '11px Figtree, sans-serif';
  ctx.textAlign = 'center';
  for (const meters of rings) {
    const r = meters * scale;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillText(formatDistance(meters), cx, cy - r - 4);
  }

  // cardinal ticks
  ctx.strokeStyle = 'rgba(232, 161, 74, 0.4)';
  for (const ang of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * (radius - 6), cy + Math.sin(ang) * (radius - 6));
    ctx.lineTo(cx + Math.cos(ang) * (radius + 10), cy + Math.sin(ang) * (radius + 10));
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(243,234,216,0.55)';
  ctx.font = '10px Figtree, sans-serif';
  ctx.fillText('N', cx, cy - radius - 8);
  ctx.fillText('E', cx + radius + 12, cy + 3);
  ctx.fillText('S', cx, cy + radius + 16);
  ctx.fillText('W', cx - radius - 12, cy + 3);

  // landmarks
  for (const place of landmarks.slice(0, 6)) {
    const dx = (place.lon - gps.lon) * 111320 * Math.cos((gps.lat * Math.PI) / 180);
    const dy = (place.lat - gps.lat) * 110540;
    // x east, y south on screen is positive down so north is -dy
    const x = cx + dx * scale;
    const y = cy - dy * scale;
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(200, 220, 220, 0.9)';
    ctx.fill();
    ctx.fillStyle = 'rgba(243,234,216,0.8)';
    ctx.font = '11px Figtree, sans-serif';
    ctx.textAlign = x >= cx ? 'left' : 'right';
    ctx.fillText(place.name, x + (x >= cx ? 7 : -7), y - 6);
  }

  // accuracy ring
  const acc = (Number.isFinite(gps.hError) ? gps.hError : 10) * scale;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(6, acc), 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(224, 90, 70, ${0.35 * pulse})`;
  ctx.lineWidth = 2;
  ctx.stroke();

  // pin
  ctx.beginPath();
  ctx.arc(cx, cy, 6 + pulse * 2, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(224, 90, 70, ${0.25 * pulse})`;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#e07a6a';
  ctx.fill();
  ctx.strokeStyle = '#f3ead8';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // crosshair
  ctx.strokeStyle = 'rgba(243,234,216,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 16, cy);
  ctx.lineTo(cx + 16, cy);
  ctx.moveTo(cx, cy - 16);
  ctx.lineTo(cx, cy + 16);
  ctx.stroke();
}

// Exported for tests: convert a landmark offset in meters without drawing.
export function projectOffsetMeters(from, to) {
  const east = (to.lon - from.lon) * 111320 * Math.cos((from.lat * Math.PI) / 180);
  const north = (to.lat - from.lat) * 110540;
  const meters = haversineMeters(from.lat, from.lon, to.lat, to.lon);
  return { east, north, meters };
}
