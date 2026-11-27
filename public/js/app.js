import { parseImage, stripJpegMetadata } from './exif.js';
import { describeNearest, nearestLandmark } from './geo.js';
import { assess, tracesLabel } from './risk.js';
import { startAtmosphere, setMood } from './atmosphere.js';
import { arm, initMuteFromStorage, isMuted, playClean, playDevelop, playShutter, playSoft, playTick, playWarn, setMuted } from './audio.js';
import { getCompassMetrics, mountMap, setMapState } from './mapvis.js';
import { createRedaction } from './redact.js';

const $ = (id) => document.getElementById(id);

const state = {
  landmarks: [],
  catalog: null,
  report: null,
  parsed: null,
  bytes: null,
  fileName: 'photo.jpg',
  objectUrls: [],
  cleanBlob: null,
  busy: false,
  autoScroll: true,
};

let redact;

const NOTE_CLEAN = 'Without redaction marks, the picture itself is kept bit-for-bit and only the metadata is cut out.';
const NOTE_MARKED = 'Because you added marks, the clean copy will be re-encoded so those marks stay in the picture.';

function updateExportNote() {
  const note = $('export-note');
  if (!note) return;
  const marked = redact && redact.hasMarks();
  note.textContent = marked ? NOTE_MARKED : NOTE_CLEAN;
  note.dataset.mode = marked ? 're-encode' : 'lossless';
}


function rememberUrl(url) {
  state.objectUrls.push(url);
  return url;
}

function revokeAll() {
  for (const url of state.objectUrls) URL.revokeObjectURL(url);
  state.objectUrls = [];
}

function mapLandmarks() {
  return state.landmarks.map((l) => ({ name: l.n, kind: l.k, area: l.a, lat: l.lat, lon: l.lon }));
}

async function loadData() {
  const [marks, catalog] = await Promise.all([
    fetch('data/landmarks.json').then((r) => r.json()),
    fetch('samples/catalog.json').then((r) => r.json()),
  ]);
  state.landmarks = marks.landmarks || [];
  state.catalog = catalog;
}

function renderSamples() {
  const root = $('samples');
  root.innerHTML = '';
  for (const item of state.catalog.items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sample no-select';
    btn.setAttribute('role', 'listitem');
    btn.dataset.sample = item.id;
    btn.innerHTML = `<img src="${item.file}" alt=""><span class="copy"><strong>${item.title}</strong><span>${item.tease}</span></span>`;
    btn.addEventListener('click', () => {
      arm();
      playSoft();
      loadUrl(item.file, item.title, item);
    });
    root.appendChild(btn);
  }
}

function updateMuteButton() {
  const btn = $('mute-btn');
  const muted = isMuted();
  btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  btn.textContent = muted ? 'Sound off' : 'Sound on';
}

function syncPhotoLayer() {
  const photo = $('photo');
  const frame = $('frame');
  if (!photo.naturalWidth) return;
  const rect = photo.getBoundingClientRect();
  const frameRect = frame.getBoundingClientRect();
  const left = rect.left - frameRect.left;
  const top = rect.top - frameRect.top;
  const canvas = $('redact');
  canvas.style.left = `${left}px`;
  canvas.style.top = `${top}px`;
  canvas.style.width = `${rect.width}px`;
  canvas.style.height = `${rect.height}px`;
  canvas.style.right = 'auto';
  canvas.style.bottom = 'auto';
  redact.sizeTo(rect.width, rect.height);
}

async function bytesFrom(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (input instanceof Blob) return new Uint8Array(await input.arrayBuffer());
  const res = await fetch(input);
  if (!res.ok) throw new Error('Could not read that file.');
  return new Uint8Array(await res.arrayBuffer());
}

export async function inspectBytes(bytes, fileName = 'photo.jpg', sampleMeta = null) {
  state.busy = true;
  state.bytes = bytes;
  state.fileName = fileName;
  state.cleanBlob = null;
  $('clean-check').hidden = true;
  const parsed = parseImage(bytes);
  state.parsed = parsed;
  const report = assess(parsed, { landmarks: mapLandmarks() });
  if (sampleMeta) report.sample = sampleMeta;
  state.report = report;
  await present(bytes, fileName, report, parsed);
  state.busy = false;
  return report;
}

async function loadUrl(url, name, sampleMeta) {
  const bytes = await bytesFrom(url);
  const fileName = url.split('/').pop() || name || 'sample.jpg';
  return inspectBytes(bytes, fileName, sampleMeta);
}

async function loadFile(file) {
  const bytes = await bytesFrom(file);
  return inspectBytes(bytes, file.name || 'photo.jpg', null);
}

function showStage() {
  $('stage').hidden = false;
  $('hero').classList.add('has-result');
}

async function present(bytes, fileName, report, parsed) {
  showStage();
  $('file-chip').textContent = fileName;
  const frame = $('frame');
  frame.classList.remove('is-ready');
  frame.classList.add('is-developing');
  revokeAll();
  if (redact) redact.clear();
  updateExportNote();

  const blob = new Blob([bytes], { type: mimeFor(parsed.format) });
  const url = rememberUrl(URL.createObjectURL(blob));
  const photo = $('photo');
  await new Promise((resolve, reject) => {
    photo.onload = () => resolve();
    photo.onerror = () => reject(new Error('The image could not be drawn.'));
    photo.src = url;
  });
  syncPhotoLayer();
  playShutter();
  playDevelop();

  document.body.className = `verdict-${report.verdict}`;
  setMood(report.verdict);
  $('verdict-kicker').textContent = report.verdict === 'clean' ? 'Nothing hidden in the file' : 'Traces in this file';
  $('headline').textContent = report.headline;
  $('summary').textContent = report.summary;
  const note = $('sample-note');
  if (note) {
    if (report.sample && report.sample.planted) {
      note.hidden = false;
      note.textContent = `Example note: ${report.sample.planted}`;
    } else {
      note.hidden = true;
      note.textContent = '';
    }
  }
  const count = $('trace-count');
  count.textContent = tracesLabel(report.traces);
  count.className = `trace-count ${report.verdict === 'clean' ? 'is-ok' : 'is-hot'}`;

  const list = $('findings');
  list.innerHTML = '';
  report.findings.forEach((finding, i) => {
    const li = document.createElement('li');
    li.className = 'finding no-select';
    li.dataset.severity = finding.severity;
    li.style.animationDelay = `${0.12 + i * 0.08}s`;
    li.innerHTML = `<h3>${escapeHtml(finding.title)}</h3><p>${escapeHtml(finding.body)}</p>`;
    list.appendChild(li);
    window.setTimeout(() => playTick(), 140 + i * 90);
  });
  if (report.warnings.length && !report.findings.length) {
    const li = document.createElement('li');
    li.className = 'finding no-select';
    li.innerHTML = `<h3>Could not finish the scan</h3><p>${escapeHtml(report.warnings.join(' '))}</p>`;
    list.appendChild(li);
  }

  const mapBlock = $('map-block');
  if (parsed.gps) {
    mapBlock.hidden = false;
    const near = parsed.gps
      ? nearestLandmark(parsed.gps.lat, parsed.gps.lon, mapLandmarks(), 5)
      : [];
    const gpsFinding = report.findings.find((f) => f.id === 'gps');
    const nearText = gpsFinding && gpsFinding.nearest ? describeNearest(gpsFinding.nearest) : '';
    $('map-copy').textContent = nearText
      ? `${nearText} Nearby public landmarks are shown for orientation only — this pin is not turned into a street address.`
      : 'Nearby public landmarks are shown for orientation only — this pin is not turned into a street address.';
    $('coord').textContent = gpsFinding?.coordinateText
      ? `Stored coordinate: ${gpsFinding.coordinateText}`
      : '';
    setMapState({ gps: parsed.gps, landmarks: near });
    playWarn();
  } else {
    mapBlock.hidden = true;
    setMapState(null);
  }

  const thumbBlock = $('thumb-block');
  if (parsed.thumbnail) {
    thumbBlock.hidden = false;
    const thumbUrl = rememberUrl(URL.createObjectURL(new Blob([parsed.thumbnail], { type: 'image/jpeg' })));
    $('thumb-img').src = thumbUrl;
    $('thumb-main').src = url;
  } else {
    thumbBlock.hidden = true;
    $('thumb-img').removeAttribute('src');
    $('thumb-main').removeAttribute('src');
  }

  window.setTimeout(() => {
    frame.classList.remove('is-developing');
    frame.classList.add('is-ready');
    syncPhotoLayer();
    if (report.verdict === 'clean') playClean();
  }, 700);

  if (state.autoScroll) {
    $('stage').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
}

function mimeFor(format) {
  if (format === 'png') return 'image/png';
  if (format === 'webp') return 'image/webp';
  return 'image/jpeg';
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function exportClean(options = {}) {
  if (!state.bytes && !redact) return;
  const marked = redact.hasMarks();
  let blob;
  let method;
  if (marked) {
    blob = await redact.bake($('photo'), 'image/jpeg', 0.92);
    method = 're-encoded so your marks stay in the picture';
  } else if (state.parsed && state.parsed.format === 'jpeg') {
    const stripped = stripJpegMetadata(state.bytes);
    blob = new Blob([stripped], { type: 'image/jpeg' });
    method = 'lossless: the picture bits were kept, and only metadata segments were removed';
  } else {
    blob = await canvasCopy($('photo'));
    method = 're-encoded without metadata (this format cannot be stripped losslessly here)';
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const check = assess(parseImage(bytes), { landmarks: mapLandmarks() });
  state.cleanBlob = blob;
  const box = $('clean-check');
  box.hidden = false;
  box.className = `clean-check ${check.verdict === 'clean' ? '' : 'is-hot'}`;
  $('clean-title').textContent = check.verdict === 'clean' ? 'The clean copy has no hidden traces' : 'The clean copy still has traces';
  $('clean-body').textContent = check.verdict === 'clean'
    ? `Ready to download. This copy was ${method}. Safelight found no GPS, hidden preview, or identifying metadata in the new file. Visual clues in the pixels can still remain.`
    : `Something is still attached (${tracesLabel(check.traces)}). ${check.summary}`;
  if (check.verdict === 'clean') playClean();
  else playWarn();
  if (options.download !== false) downloadBlob(blob, cleanName(state.fileName));
  return check;
}

async function canvasCopy(image) {
  const c = document.createElement('canvas');
  c.width = image.naturalWidth || image.width;
  c.height = image.naturalHeight || image.height;
  c.getContext('2d').drawImage(image, 0, 0);
  return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/jpeg', 0.92));
}

function cleanName(name) {
  const base = String(name || 'photo').replace(/\.[^.]+$/, '');
  return `${base}-safelight-clean.jpg`;
}

function downloadBlob(blob, name) {
  const url = rememberUrl(URL.createObjectURL(blob));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function bindDrop() {
  const drop = $('drop');
  const file = $('file');
  const open = () => file.click();
  drop.addEventListener('click', open);
  drop.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      open();
    }
  });
  file.addEventListener('change', () => {
    const picked = file.files && file.files[0];
    if (picked) loadFile(picked);
    file.value = '';
  });
  ['dragenter', 'dragover'].forEach((type) => {
    drop.addEventListener(type, (e) => {
      e.preventDefault();
      drop.classList.add('is-over');
    });
  });
  ['dragleave', 'drop'].forEach((type) => {
    drop.addEventListener(type, (e) => {
      e.preventDefault();
      drop.classList.remove('is-over');
    });
  });
  drop.addEventListener('drop', (e) => {
    const picked = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (picked) loadFile(picked);
  });
  window.addEventListener('paste', (e) => {
    const items = e.clipboardData && e.clipboardData.files;
    if (items && items[0] && items[0].type.startsWith('image/')) {
      e.preventDefault();
      loadFile(items[0]);
    }
  });
}

function bindTools() {
  const setTool = (name) => {
    redact.setTool(name);
    $('tool-bar').classList.toggle('is-on', name === 'bar');
    $('tool-pixel').classList.toggle('is-on', name === 'pixel');
    $('tool-bar').setAttribute('aria-pressed', name === 'bar' ? 'true' : 'false');
    $('tool-pixel').setAttribute('aria-pressed', name === 'pixel' ? 'true' : 'false');
    playSoft();
  };
  $('tool-bar').addEventListener('click', () => setTool('bar'));
  $('tool-pixel').addEventListener('click', () => setTool('pixel'));
  $('undo-btn').addEventListener('click', () => { redact.undo(); playSoft(); });
  $('clear-redact').addEventListener('click', () => { redact.clear(); playSoft(); });
  $('export-btn').addEventListener('click', () => exportClean());
  $('mute-btn').addEventListener('click', () => {
    setMuted(!isMuted());
    if (!isMuted()) arm();
    updateMuteButton();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'm' || e.key === 'M') {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      setMuted(!isMuted());
      if (!isMuted()) arm();
      updateMuteButton();
    }
  });
  window.addEventListener('resize', syncPhotoLayer);
}

async function init() {
  startAtmosphere($('atmosphere'));
  initMuteFromStorage();
  updateMuteButton();
  mountMap($('rangefinder'));
  redact = createRedaction($('redact'), { onChange: updateExportNote });
  await loadData();
  renderSamples();
  bindDrop();
  bindTools();

  window.__safelight = {
    inspectBytes,
    loadUrl,
    loadSample: (id) => {
      const item = state.catalog.items.find((s) => s.id === id);
      if (!item) throw new Error(`unknown sample ${id}`);
      return loadUrl(item.file, item.title, item);
    },
    getReport: () => state.report,
    getParsed: () => state.parsed,
    exportClean,
    setMuted: (v) => { const m = setMuted(v); updateMuteButton(); return m; },
    isMuted,
    setTool: (name) => redact.setTool(name),
    hasMarks: () => redact.hasMarks(),
    syncPhotoLayer,
    setAutoScroll: (v) => { state.autoScroll = Boolean(v); },
    getCompassMetrics,
    updateExportNote,
    ready: true,
  };
}

init().catch((err) => {
  console.error(err);
  $('privacy-pill').textContent = 'Could not load local data';
});
