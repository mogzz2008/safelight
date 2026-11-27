import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { root, loadLandmarks, loadSample } from './helpers.mjs';
import { parseImage, stripJpegMetadata } from '../public/js/exif.js';
import { assess } from '../public/js/risk.js';

describe('bundled official landmark data', () => {
  it('includes hundreds of NYC Parks points and the planted Union Square pin', async () => {
    const pack = await loadLandmarks();
    assert.ok(pack.meta && pack.meta.asOf);
    assert.match(pack.meta.policy, /never reverse-geocodes/i);
    assert.ok(pack.landmarks.length >= 1000, pack.landmarks.length);
    const union = pack.landmarks.find((l) => /union square/i.test(l.n));
    assert.ok(union);
    assert.equal(union.k, 'park');
    assert.ok(Math.abs(union.lat - 40.735863) < 0.02);
    assert.equal(typeof union.lon, 'number');
    const elmhurst = pack.landmarks.find((l) => /elmhurst park/i.test(l.n));
    assert.ok(elmhurst);
  });

  it('keeps the catalog honest about synthetic samples', async () => {
    const catalog = JSON.parse(await readFile(join(root, 'public/samples/catalog.json'), 'utf8'));
    assert.match(catalog.notice, /synthetic/i);
    assert.equal(catalog.items.length, 4);
    assert.ok(catalog.items.every((item) => item.planted));
  });
});

describe('clean copy path', () => {
  it('makes the sidewalk listing come back with a clean verdict after a lossless strip', async () => {
    const src = await loadSample('sidewalk-listing.jpg');
    const before = assess(parseImage(src));
    assert.equal(before.verdict, 'hidden_location');
    const after = assess(parseImage(stripJpegMetadata(src)));
    assert.equal(after.verdict, 'clean');
    assert.equal(after.traces, 0);
  });
});
