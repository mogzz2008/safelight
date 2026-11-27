import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { haversineMeters, formatDistance, nearestLandmark, describeNearest, pinpointLanguage, isInNewYorkCity } from '../public/js/geo.js';
import { assess, humanizeExifDate, tracesLabel } from '../public/js/risk.js';
import { parseImage } from '../public/js/exif.js';
import { loadLandmarks, loadSample } from './helpers.mjs';

describe('geo', () => {
  it('measures Union Square to City Hall as a few kilometers', () => {
    const m = haversineMeters(40.735863, -73.990308, 40.7126, -74.0066);
    assert.ok(m > 2000 && m < 4000, m);
  });

  it('formats human distances', () => {
    assert.equal(formatDistance(0.2), 'less than a meter');
    assert.equal(formatDistance(8), '8 meters');
    assert.equal(formatDistance(120), '120 meters');
    assert.match(formatDistance(2000), /mile/);
  });

  it('describes a nearby public landmark and never invents a street address', async () => {
    const { landmarks } = await loadLandmarks();
    const mapped = landmarks.map((l) => ({ name: l.n, kind: l.k, area: l.a, lat: l.lat, lon: l.lon }));
    const near = nearestLandmark(40.735863, -73.990308, mapped, 3);
    assert.ok(near.length >= 1);
    assert.ok(near[0].meters < 250, near[0]);
    assert.match(near[0].name, /Union Square/i);
    const text = describeNearest(near[0]);
    assert.match(text, /Union Square/);
    assert.doesNotMatch(text, /\d{1,5} \w+ (Street|St|Avenue|Ave|Road|Rd|Court|Ct)\b/);
    assert.equal(isInNewYorkCity(40.735863, -73.990308), true);
    assert.equal(isInNewYorkCity(41.88, -87.62), false);
  });

  it('uses stronger language for a tight phone pin than a coarse one', () => {
    assert.equal(pinpointLanguage(8).level, 'building');
    assert.equal(pinpointLanguage(80).level, 'block');
    assert.equal(pinpointLanguage(500).level, 'neighborhood');
  });
});

describe('assess', () => {
  it('flags the listing as a hidden location and mentions a public landmark', async () => {
    const { landmarks } = await loadLandmarks();
    const mapped = landmarks.map((l) => ({ name: l.n, kind: l.k, area: l.a, lat: l.lat, lon: l.lon }));
    const report = assess(parseImage(await loadSample('sidewalk-listing.jpg')), { landmarks: mapped });
    assert.equal(report.verdict, 'hidden_location');
    assert.match(report.headline, /location/i);
    assert.ok(report.findings.some((f) => f.id === 'gps'));
    assert.match(report.summary, /does not turn the pin into a street address/i);
    const gps = report.findings.find((f) => f.id === 'gps');
    assert.ok(gps.nearest);
    assert.match(gps.nearest.name, /Union Square/i);
  });

  it('flags the cropped photo for a hidden preview', async () => {
    const report = assess(parseImage(await loadSample('the-crop.jpg')));
    assert.equal(report.verdict, 'hidden_preview');
    assert.ok(report.findings.some((f) => f.id === 'thumbnail'));
    assert.ok(report.findings.some((f) => f.id === 'identity'));
  });

  it('calls a metadata-free still life clean', async () => {
    const report = assess(parseImage(await loadSample('already-clean.jpg')));
    assert.equal(report.verdict, 'clean');
    assert.equal(report.traces, 0);
    assert.match(report.summary, /pixels/i);
    assert.equal(tracesLabel(0), 'No traces');
  });

  it('humanizes EXIF timestamps for a narrator-friendly sentence', () => {
    assert.equal(humanizeExifDate('2026:04:12 18:41:07'), 'April 12, 2026 at 6:41 p.m.');
  });
});
