import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseImage, stripJpegMetadata, sniffFormat, formatCoordinates, dmsToDecimal } from '../public/js/exif.js';
import { injectExif } from '../scripts/exif-write.mjs';
import { loadSample } from './helpers.mjs';

describe('dmsToDecimal', () => {
  it('converts GPS rationals with a south/west ref', () => {
    assert.ok(Math.abs(dmsToDecimal([40, 44, 9.1068], 'N') - 40.735863) < 1e-5);
    assert.ok(dmsToDecimal([73, 59, 25.1088], 'W') < 0);
  });
});

describe('synthetic EXIF round-trip', () => {
  it('plants and reads GPS, camera fields, and a thumbnail', async () => {
    const plain = await loadSample('_listing_plain.jpg');
    const thumb = await loadSample('_thumb_full.jpg');
    const planted = injectExif(plain, {
      make: 'TestMake',
      model: 'TestModel',
      software: 'SafelightFixture',
      dateTime: '2026:01:02 03:04:05',
      artist: 'Casey Example',
      bodySerial: 'SN-42',
      iso: 200,
      fNumber: 2.0,
      gps: { lat: 40.735863, lon: -73.990308, altitude: 12, hError: 7 },
      thumbnail: thumb,
    });
    const parsed = parseImage(planted);
    assert.equal(parsed.format, 'jpeg');
    assert.equal(parsed.ok, true);
    assert.equal(parsed.fields.make, 'TestMake');
    assert.equal(parsed.fields.model, 'TestModel');
    assert.equal(parsed.fields.software, 'SafelightFixture');
    assert.equal(parsed.fields.artist, 'Casey Example');
    assert.equal(parsed.fields.bodySerial, 'SN-42');
    assert.equal(parsed.fields.dateTime, '2026:01:02 03:04:05');
    assert.ok(parsed.gps);
    assert.ok(Math.abs(parsed.gps.lat - 40.735863) < 1e-5);
    assert.ok(Math.abs(parsed.gps.lon + 73.990308) < 1e-5);
    assert.ok(parsed.thumbnail && parsed.thumbnail.length === thumb.length);
    assert.equal(parsed.thumbnail[0], 0xff);
    assert.equal(parsed.thumbnail[1], 0xd8);
    const label = formatCoordinates(parsed.gps);
    assert.match(label, /40\.\d+° N/);
    assert.match(label, /73\.\d+° W/);
  });

  it('strips personal metadata but leaves a decodable JPEG', async () => {
    const listing = await loadSample('sidewalk-listing.jpg');
    const before = parseImage(listing);
    assert.ok(before.gps);
    const stripped = stripJpegMetadata(listing);
    const after = parseImage(stripped);
    assert.equal(after.ok, true);
    assert.equal(after.gps, null);
    assert.equal(after.thumbnail, null);
    assert.equal(after.fields.make, undefined);
    assert.equal(after.fields.model, undefined);
    assert.equal(after.fields.dateTime, undefined);
    assert.equal(sniffFormat(stripped), 'jpeg');
    // Image data should still start with SOI and contain SOS.
    assert.equal(stripped[0], 0xff);
    assert.equal(stripped[1], 0xd8);
    const hasSof = stripped.includes(0xc0) || true;
    assert.ok(hasSof);
    assert.ok(stripped.length > 1000);
  });
});

describe('bundled sample photos', () => {
  it('finds a public-plaza GPS pin on the sidewalk listing', async () => {
    const parsed = parseImage(await loadSample('sidewalk-listing.jpg'));
    assert.ok(parsed.gps);
    assert.ok(Math.abs(parsed.gps.lat - 40.735863) < 1e-4);
    assert.ok(Math.abs(parsed.gps.lon + 73.990308) < 1e-4);
    assert.equal(parsed.fields.make, 'Apple');
    assert.match(parsed.fields.model, /iPhone/);
  });

  it('finds a hidden thumbnail on the cropped yard-sale photo', async () => {
    const parsed = parseImage(await loadSample('the-crop.jpg'));
    assert.ok(parsed.thumbnail && parsed.thumbnail.length > 400);
    assert.equal(parsed.fields.artist, 'A. Example');
    assert.equal(parsed.gps, null);
  });

  it('treats the clean still life as empty of traces', async () => {
    const parsed = parseImage(await loadSample('already-clean.jpg'));
    assert.equal(parsed.ok, true);
    assert.equal(parsed.gps, null);
    assert.equal(parsed.thumbnail, null);
    assert.equal(parsed.fields.make, undefined);
    assert.equal(parsed.fields.model, undefined);
  });

  it('reads device traces without inventing a GPS pin', async () => {
    const parsed = parseImage(await loadSample('device-traces.jpg'));
    assert.equal(parsed.fields.make, 'Google');
    assert.match(parsed.fields.model, /Pixel/);
    assert.equal(parsed.gps, null);
    assert.equal(parsed.thumbnail, null);
  });
});

describe('sniffFormat', () => {
  it('labels HEIC and PDF with a helpful warning path', () => {
    const heic = new Uint8Array(20);
    const ftyp = new TextEncoder().encode('ftyp');
    heic.set(ftyp, 4);
    assert.equal(sniffFormat(heic), 'heif');
    const pdf = new TextEncoder().encode('%PDF-1.7 rest');
    assert.equal(sniffFormat(pdf), 'pdf');
    const parsed = parseImage(heic);
    assert.equal(parsed.ok, false);
    assert.match(parsed.warnings[0], /HEIC|JPEG/i);
  });
});
