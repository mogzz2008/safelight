import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { startServer } from './serve.mjs';

const PORT = Number(process.env.QA_PORT) || 8096;
const URL0 = `http://127.0.0.1:${PORT}/`;
const shots = fileURLToPath(new URL('../docs/screenshots/', import.meta.url));
const results = [];
const check = (name, ok, info = '') => {
  results.push({ name, ok: !!ok, info });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  — ${info}` : ''}`);
};

await mkdir(shots, { recursive: true });
const srv = await startServer(PORT);
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'],
});

const errors = [];
const requests = [];
const ignored = /favicon\.ico$/;

async function attach(page) {
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('request', (req) => {
    const u = req.url();
    if (!u.startsWith(URL0) && !u.startsWith('data:') && !u.startsWith('blob:') && !ignored.test(u)) {
      requests.push(u);
    }
  });
  page.on('requestfailed', (req) => {
    const u = req.url();
    if (u.startsWith(URL0) && !ignored.test(u)) errors.push(`requestfailed: ${u} ${req.failure()?.errorText || ''}`);
  });
}

async function ready(page) {
  await page.waitForFunction(() => window.__safelight && window.__safelight.ready, { timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
}

async function loadSample(page, id) {
  await page.evaluate((sampleId) => window.__safelight.loadSample(sampleId), id);
  await page.waitForFunction((sampleId) => {
    const report = window.__safelight.getReport();
    return report && (report.sample ? report.sample.id === sampleId : true) && document.getElementById('headline')?.textContent && document.getElementById('headline').textContent !== 'Looking…';
  }, { timeout: 10000 }, id);
  await new Promise((r) => setTimeout(r, 850));
}

async function shot(page, name) {
  await page.evaluate(() => {
    const el = document.activeElement;
    if (el && el.blur) el.blur();
    window.getSelection()?.removeAllRanges();
  });
  await new Promise((r) => setTimeout(r, 120));
  await page.screenshot({ path: `${shots}${name}.png`, type: 'png' });
}

try {
  const page = await browser.newPage();
  await attach(page);
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 2 });
  await page.goto(URL0, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await ready(page);

  check('hero headline is on screen', await page.$eval('h1', (e) => /cropped the address/i.test(e.textContent)));
  check('privacy pill promises the file stays on device', await page.$eval('#privacy-pill', (e) => /stays on this device/i.test(e.textContent)));
  const sampleCount = await page.$$eval('.sample', (els) => els.length);
  check('four synthetic sample cards render', sampleCount === 4, String(sampleCount));

  const selectNone = await page.evaluate(() => {
    const pick = (sel) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el).userSelect : 'missing';
    };
    return {
      drop: pick('#drop'),
      samples: pick('#samples'),
      atmosphere: pick('#atmosphere'),
    };
  });
  check('drop zone, samples, and canvas use user-select: none', Object.values(selectNone).every((v) => v === 'none'), JSON.stringify(selectNone));

  const a11y = await page.evaluate(() => ({
    dropTab: document.getElementById('drop').tabIndex >= 0,
    skip: !!document.querySelector('.skip'),
    mute: document.getElementById('mute-btn').getAttribute('aria-pressed') === 'false' || document.getElementById('mute-btn').getAttribute('aria-pressed') === 'true',
  }));
  check('drop zone is keyboard-activatable and a skip link exists', a11y.dropTab && a11y.skip && a11y.mute);

  await shot(page, '01-hero');

  await loadSample(page, 'listing');
  const listing = await page.evaluate(() => {
    const report = window.__safelight.getReport();
    return {
      verdict: report.verdict,
      headline: document.getElementById('headline').textContent,
      summary: document.getElementById('summary').textContent,
      map: !document.getElementById('map-block').hidden,
      coord: document.getElementById('coord').textContent,
      findings: [...document.querySelectorAll('.finding h3')].map((e) => e.textContent),
      selectFinding: getComputedStyle(document.querySelector('.finding')).userSelect,
      selectMap: getComputedStyle(document.getElementById('rangefinder')).userSelect,
    };
  });
  check('listing sample verdict is a hidden location', listing.verdict === 'hidden_location', listing.verdict);
  check('listing copy names a precise location and Union Square', /location/i.test(listing.headline) && /Union Square/i.test(listing.summary), listing.headline);
  check('listing shows the rangefinder and a stored coordinate', listing.map && /40\./.test(listing.coord) && /73\./.test(listing.coord), listing.coord);
  check('findings cards are not text-selectable', listing.selectFinding === 'none' && listing.selectMap === 'none', `${listing.selectFinding},${listing.selectMap}`);
  check('address policy is stated on the listing result', /does not turn the pin into a street address/i.test(listing.summary));

  const compass = await page.evaluate(() => {
    const canvas = document.getElementById('rangefinder');
    const wrap = canvas.closest('.rangefinder-wrap');
    const coord = document.getElementById('coord');
    const cs = getComputedStyle(canvas);
    const ws = wrap ? getComputedStyle(wrap) : null;
    const cr = canvas.getBoundingClientRect();
    const cor = coord.getBoundingClientRect();
    const m = window.__safelight.getCompassMetrics();
    const body = document.body.innerText;
    const disclaimer = 'Without redaction marks, the picture itself is kept bit-for-bit';
    let count = 0;
    let from = 0;
    while (from <= body.length) {
      const i = body.indexOf(disclaimer, from);
      if (i < 0) break;
      count += 1;
      from = i + disclaimer.length;
    }
    return {
      overflowCanvas: cs.overflow,
      overflowWrap: ws ? ws.overflow : 'missing',
      radius: cs.borderRadius,
      gap: +(cor.top - cr.bottom).toFixed(1),
      square: Math.abs(cr.width - cr.height) < 2,
      metrics: m,
      fit: m && m.south < m.height - 8 && m.north > 8 && (m.cy + m.plate) < m.height - 8 && (m.cy - m.plate) > 8,
      disclaimerCount: count,
      noteCount: document.querySelectorAll('.export-note').length,
    };
  });
  check('rangefinder wrap is visible and not circle-clipped',
    compass.overflowWrap === 'visible' && (compass.radius === '0px' || compass.radius === '0') && compass.square,
    JSON.stringify({ overflowWrap: compass.overflowWrap, radius: compass.radius, square: compass.square, gap: compass.gap }));
  check('compass plate and labels fit fully inside the canvas',
    Boolean(compass.fit) && compass.metrics && compass.metrics.south < compass.metrics.height - 8,
    JSON.stringify(compass.metrics));
  check('disclaimer paragraph appears only once',
    compass.disclaimerCount === 1 && compass.noteCount === 1,
    `text=${compass.disclaimerCount} nodes=${compass.noteCount}`);
  await shot(page, '02-listing-verdict');

  await page.evaluate(() => {
    document.activeElement?.blur();
    document.getElementById('map-block').scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await shot(page, '03-listing-rangefinder');

  const cleanCheck = await page.evaluate(async () => window.__safelight.exportClean({ download: false }));
  check('lossless clean copy of the listing has a clean verdict', cleanCheck && cleanCheck.verdict === 'clean' && cleanCheck.traces === 0, JSON.stringify(cleanCheck && { verdict: cleanCheck.verdict, traces: cleanCheck.traces }));
  const checkVisible = await page.$eval('#clean-check', (e) => !e.hidden && /no hidden traces/i.test(e.querySelector('h3').textContent));
  check('clean-copy panel reports no hidden traces', checkVisible);
  await page.evaluate(() => {
    document.activeElement?.blur();
    document.getElementById('clean-check').scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await shot(page, '04-listing-clean-copy');

  await loadSample(page, 'crop');
  const crop = await page.evaluate(() => {
    const report = window.__safelight.getReport();
    return {
      verdict: report.verdict,
      thumb: !document.getElementById('thumb-block').hidden,
      thumbSrc: !!document.getElementById('thumb-img').getAttribute('src'),
      artist: /A\. Example/.test(document.getElementById('report').innerText),
    };
  });
  check('cropped sample flags a hidden preview', crop.verdict === 'hidden_preview' && crop.thumb && crop.thumbSrc, JSON.stringify(crop));
  await page.evaluate(() => {
    document.activeElement?.blur();
    document.getElementById('thumb-block').scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await shot(page, '05-crop-hidden-preview');

  const cropDisc = await page.evaluate(() => {
    const body = document.body.innerText;
    const phrase = 'Without redaction marks, the picture itself is kept bit-for-bit';
    let count = 0;
    let from = 0;
    while (from <= body.length) {
      const i = body.indexOf(phrase, from);
      if (i < 0) break;
      count += 1;
      from = i + phrase.length;
    }
    const notes = [...document.querySelectorAll('.export-note')];
    const btn = document.getElementById('export-btn').getBoundingClientRect();
    const above = notes.some((n) => n.getBoundingClientRect().bottom <= btn.top + 1);
    return { count, noteCount: notes.length, above, text: notes[0] ? notes[0].textContent : '' };
  });
  check('crop view has one disclaimer and none above the download button',
    cropDisc.count === 1 && cropDisc.noteCount === 1 && cropDisc.above === false,
    JSON.stringify(cropDisc));

  await page.evaluate(() => {
    document.activeElement?.blur();
    document.getElementById('frame').scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await page.click('#tool-bar');
  const photoBox = await page.$eval('#photo', (n) => {
    const r = n.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  const ax = photoBox.x + photoBox.w * 0.34;
  const ay = photoBox.y + photoBox.h * 0.82;
  const bx = photoBox.x + photoBox.w * 0.66;
  const by = photoBox.y + photoBox.h * 0.89;
  await page.mouse.move(ax, ay);
  await page.mouse.down();
  for (let i = 1; i <= 10; i += 1) {
    const k = i / 10;
    await page.mouse.move(ax + (bx - ax) * k, ay + (by - ay) * k);
  }
  await page.mouse.up();
  await new Promise((r) => setTimeout(r, 250));
  const marked = await page.evaluate(() => {
    const note = document.getElementById('export-note');
    const phrase = 'Without redaction marks, the picture itself is kept bit-for-bit';
    return {
      has: window.__safelight.hasMarks(),
      mode: note.dataset.mode,
      text: note.textContent,
      bitForBitStillPresent: document.body.innerText.includes(phrase),
      noteCount: document.querySelectorAll('.export-note').length,
    };
  });
  check('burning a bar updates the export note to re-encode and drops the bit-for-bit sentence',
    marked.has && marked.mode === 're-encode' && /re-encoded/i.test(marked.text) && marked.bitForBitStillPresent === false && marked.noteCount === 1,
    JSON.stringify(marked));
  const redacted = await page.evaluate(async () => window.__safelight.exportClean({ download: false }));
  check('redacted clean copy of the crop is clean', redacted && redacted.verdict === 'clean', JSON.stringify(redacted && { verdict: redacted.verdict }));
  await page.evaluate(() => {
    document.activeElement?.blur();
    document.getElementById('thumb-block').scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await shot(page, '12-crop-redaction');

  await loadSample(page, 'device');
  const device = await page.evaluate(() => {
    const report = window.__safelight.getReport();
    return { verdict: report.verdict, map: !document.getElementById('map-block').hidden, headline: document.getElementById('headline').textContent };
  });
  check('device sample has routine traces and no map', device.verdict === 'device_trace' && device.map === false, device.verdict);
  await shot(page, '06-device-traces');

  await loadSample(page, 'clean');
  const clean = await page.evaluate(() => window.__safelight.getReport().verdict);
  check('already-clean sample comes back clean', clean === 'clean', clean);
  await shot(page, '07-already-clean');

  await page.evaluate(() => {
    document.activeElement?.blur();
    window.getSelection()?.removeAllRanges();
    document.getElementById('trust').scrollIntoView({ block: 'start', behavior: 'instant' });
  });
  const trust = await page.evaluate(() => document.getElementById('trust').innerText);
  check('trust section states no-upload, no street address, and evidence limits', /never uploads/i.test(trust) && /street address/i.test(trust) && /legal evidence/i.test(trust) && /enfh-gkve/i.test(trust));
  await shot(page, '08-trust');

  // Mute toggle
  const muteBefore = await page.evaluate(() => window.__safelight.isMuted());
  await page.click('#mute-btn');
  const muteAfter = await page.evaluate(() => window.__safelight.isMuted());
  check('mute button toggles sound', muteAfter !== muteBefore, `${muteBefore} -> ${muteAfter}`);
  await page.evaluate(() => window.__safelight.setMuted(false));

  // Reduced motion restart
  const page2 = await browser.newPage();
  await attach(page2);
  await page2.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page2.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  await page2.goto(URL0, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await ready(page2);
  await loadSample(page2, 'listing');
  const reducedHead = await page2.$eval('#headline', (e) => e.textContent);
  check('prefers-reduced-motion still renders a listing verdict', /location/i.test(reducedHead), reducedHead);
  await page2.close();

  // Mobile
  const mobile = await browser.newPage();
  await attach(mobile);
  await mobile.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await mobile.goto(URL0, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await ready(mobile);
  const mobileHero = await mobile.evaluate(() => ({
    h1: document.querySelector('h1').getBoundingClientRect().bottom > 0,
    overflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2,
  }));
  check('mobile hero fits without horizontal overflow', mobileHero.h1 && mobileHero.overflow, JSON.stringify(mobileHero));
  await shot(mobile, '09-mobile-hero');
  await loadSample(mobile, 'listing');
  const mobileStage = await mobile.evaluate(() => {
    const photo = document.getElementById('photo').getBoundingClientRect();
    const headline = document.getElementById('headline').getBoundingClientRect();
    return {
      photoW: photo.width,
      vp: window.innerWidth,
      headlineVisible: headline.width > 0,
      overflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2,
    };
  });
  check('mobile listing stage shows the photo and verdict without overflow', mobileStage.photoW > 200 && mobileStage.photoW <= mobileStage.vp && mobileStage.headlineVisible && mobileStage.overflow, JSON.stringify(mobileStage));
  await mobile.evaluate(() => {
    document.activeElement?.blur();
    document.getElementById('headline').scrollIntoView({ block: 'start', behavior: 'instant' });
  });
  await shot(mobile, '10-mobile-listing');
  await mobile.close();

  // Tablet
  const tablet = await browser.newPage();
  await attach(tablet);
  await tablet.setViewport({ width: 768, height: 1024, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await tablet.goto(URL0, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await ready(tablet);
  await loadSample(tablet, 'crop');
  const tabletOk = await tablet.evaluate(() => !document.getElementById('thumb-block').hidden && document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2);
  check('tablet crop view shows the hidden preview without overflow', tabletOk);
  await tablet.evaluate(() => {
    document.activeElement?.blur();
    document.getElementById('thumb-block').scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await shot(tablet, '11-tablet-crop');
  await tablet.close();

  check('zero application console or page errors', errors.length === 0, errors.join(' | '));
  check('zero requests left this origin', requests.length === 0, requests.join(' | '));
} finally {
  await browser.close();
  srv.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed`);
if (failed.length) {
  process.exitCode = 1;
}
