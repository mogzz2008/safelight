// Subtle darkroom-inspired cues. Starts silent until the first user gesture.

let ctx = null;
let master = null;
let humNodes = null;
let muted = false;
let unlocked = false;

const STORAGE_KEY = 'safelight-muted';

export function isMuted() {
  return muted;
}

export function readStoredMute() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setMuted(next) {
  muted = Boolean(next);
  try {
    localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  } catch {
    /* ignore quota / private mode */
  }
  if (humNodes && master) {
    master.gain.setTargetAtTime(muted ? 0 : 0.9, now(), 0.08);
  }
  if (!muted) arm();
  return muted;
}

function now() {
  return ctx ? ctx.currentTime : 0;
}

export function arm() {
  if (muted) return;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  unlocked = true;
  startHum();
}

function startHum() {
  if (!ctx || !master || humNodes || muted) return;
  const make = (freq, type, gain) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const filt = ctx.createBiquadFilter();
    osc.type = type;
    osc.frequency.value = freq;
    filt.type = 'lowpass';
    filt.frequency.value = 280;
    g.gain.value = gain;
    osc.connect(filt);
    filt.connect(g);
    g.connect(master);
    osc.start();
    return { osc, g };
  };
  humNodes = [make(55, 'sine', 0.012), make(110.4, 'triangle', 0.006)];
}

function envGain(duration, peak, attack = 0.01, release) {
  if (!ctx || !master || muted) return null;
  const g = ctx.createGain();
  const t = now();
  const rel = release ?? Math.max(0.04, duration - attack);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + rel);
  g.connect(master);
  return { g, t };
}

export function playShutter() {
  arm();
  if (!ctx || muted) return;
  const noise = ctx.createBuffer(1, ctx.sampleRate * 0.12, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.03));
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const filt = ctx.createBiquadFilter();
  filt.type = 'highpass';
  filt.frequency.value = 1200;
  const eg = envGain(0.12, 0.22, 0.001, 0.08);
  if (!eg) return;
  src.connect(filt);
  filt.connect(eg.g);
  src.start();
  const click = ctx.createOscillator();
  click.type = 'square';
  click.frequency.value = 180;
  const cg = envGain(0.04, 0.05, 0.001, 0.03);
  if (cg) {
    click.connect(cg.g);
    click.start();
    click.stop(now() + 0.05);
  }
}

export function playDevelop() {
  arm();
  if (!ctx || muted) return;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(180, now());
  osc.frequency.exponentialRampToValueAtTime(90, now() + 0.5);
  const eg = envGain(0.6, 0.05, 0.05, 0.5);
  if (!eg) return;
  osc.connect(eg.g);
  osc.start();
  osc.stop(now() + 0.65);
}

export function playTick() {
  arm();
  if (!ctx || muted) return;
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = 880;
  const eg = envGain(0.08, 0.04, 0.005, 0.07);
  if (!eg) return;
  osc.connect(eg.g);
  osc.start();
  osc.stop(now() + 0.1);
}

export function playWarn() {
  arm();
  if (!ctx || muted) return;
  for (const freq of [220, 329.6]) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const eg = envGain(0.45, 0.07, 0.02, 0.4);
    if (!eg) continue;
    osc.connect(eg.g);
    osc.start();
    osc.stop(now() + 0.5);
  }
}

export function playClean() {
  arm();
  if (!ctx || muted) return;
  for (const [i, freq] of [523.25, 659.25, 783.99].entries()) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const eg = envGain(0.5, 0.05, 0.01, 0.4);
    if (!eg) continue;
    osc.connect(eg.g);
    osc.start(now() + i * 0.06);
    osc.stop(now() + 0.55 + i * 0.06);
  }
}

export function playSoft() {
  arm();
  if (!ctx || muted) return;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = 392;
  const eg = envGain(0.15, 0.03, 0.01, 0.12);
  if (!eg) return;
  osc.connect(eg.g);
  osc.start();
  osc.stop(now() + 0.18);
}

export function initMuteFromStorage() {
  muted = readStoredMute();
  return muted;
}

export function isUnlocked() {
  return unlocked;
}
