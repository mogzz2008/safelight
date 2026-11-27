// Explainable findings. No opaque score: every verdict is a named trace with a reason.

import { describeNearest, formatDistance, nearestLandmark, pinpointLanguage } from './geo.js';
import { formatCoordinates } from './exif.js';

export const SEVERITY = {
  hidden_location: 4,
  hidden_preview: 3,
  identity_trace: 2,
  device_trace: 1,
  clean: 0,
};

export function assess(parsed, options = {}) {
  const landmarks = options.landmarks || [];
  const findings = [];
  const fields = (parsed && parsed.fields) || {};
  const warnings = [...((parsed && parsed.warnings) || [])];

  if (!parsed || !parsed.ok) {
    return {
      verdict: 'unknown',
      headline: warnings[0] || 'This file could not be scanned.',
      summary: 'Safelight only reads JPEG, PNG, and WebP photos, and it never uploads them.',
      findings,
      warnings,
      traces: 0,
    };
  }

  if (parsed.gps && Number.isFinite(parsed.gps.lat) && Number.isFinite(parsed.gps.lon)) {
    const near = nearestLandmark(parsed.gps.lat, parsed.gps.lon, landmarks, 1)[0];
    const pin = pinpointLanguage(parsed.gps.hError);
    const coord = formatCoordinates(parsed.gps);
    const bits = [`This file still carries a GPS coordinate: ${coord}.`, pin.detail];
    if (near) bits.push(describeNearest(near));
    if (typeof parsed.gps.altitude === 'number') {
      bits.push(`Altitude is also stored (${Math.round(parsed.gps.altitude)} meters).`);
    }
    findings.push({
      id: 'gps',
      severity: 'hidden_location',
      title: pin.label,
      body: bits.join(' '),
      coords: parsed.gps,
      nearest: near || null,
      coordinateText: coord,
    });
  }

  if (parsed.thumbnail && parsed.thumbnail.length > 40) {
    findings.push({
      id: 'thumbnail',
      severity: 'hidden_preview',
      title: 'A hidden preview is still inside the file',
      body: 'Many cameras tuck a smaller JPEG into the metadata. If you cropped or redacted the photo later, that preview can still show the original scene — including things you thought you had cut away.',
      thumbnailBytes: parsed.thumbnail,
      thumbnailBytesLength: parsed.thumbnail.length,
    });
  }

  const identityBits = [];
  if (fields.artist) identityBits.push(`author “${fields.artist}”`);
  if (fields.copyright) identityBits.push(`copyright “${fields.copyright}”`);
  if (fields.bodySerial) identityBits.push(`camera serial ${fields.bodySerial}`);
  if (fields.lensSerial) identityBits.push(`lens serial ${fields.lensSerial}`);
  if (fields.userComment) identityBits.push(`a stored comment: “${fields.userComment}”`);
  if (fields.description) identityBits.push(`a description: “${fields.description}”`);
  const extraComments = (parsed.comments || []).filter(Boolean);
  if (identityBits.length || extraComments.length) {
    const bodyParts = [];
    if (identityBits.length) bodyParts.push(`The file names ${identityBits.join('; ')}.`);
    if (extraComments.length) bodyParts.push(`It also has ${extraComments.length === 1 ? 'a text comment' : `${extraComments.length} text comments`} written into the file.`);
    bodyParts.push('That can identify a person or a specific camera, even after the image looks anonymous.');
    findings.push({
      id: 'identity',
      severity: 'identity_trace',
      title: 'The file names a person or a specific camera',
      body: bodyParts.join(' '),
    });
  }

  const deviceBits = [];
  if (fields.make || fields.model) {
    const model = String(fields.model || '');
    const make = String(fields.make || '');
    const combined = model && make && model.toLowerCase().startsWith(make.toLowerCase())
      ? model
      : [make, model].filter(Boolean).join(' ');
    if (combined) deviceBits.push(combined);
  }
  if (fields.software) deviceBits.push(`software “${fields.software}”`);
  if (fields.lensModel) deviceBits.push(`lens ${fields.lensModel}`);
  if (fields.dateTime) deviceBits.push(`a timestamp of ${humanizeExifDate(fields.dateTime)}`);
  if (fields.exposureTime || fields.fNumber || fields.iso || fields.focalLength) {
    const shot = [fields.exposureTime, fields.fNumber, fields.iso ? `ISO ${fields.iso}` : null, fields.focalLength].filter(Boolean);
    deviceBits.push(`shot settings (${shot.join(', ')})`);
  }
  if (deviceBits.length) {
    findings.push({
      id: 'device',
      severity: 'device_trace',
      title: 'Device and time details are still attached',
      body: `The file records ${deviceBits.join('; ')}. Alone this is often harmless, but together with a location or a serial number it can help someone reconstruct when and how a photo was made.`,
    });
  }

  findings.sort((a, b) => SEVERITY[b.severity] - SEVERITY[a.severity]);
  const traces = findings.length;
  let verdict = 'clean';
  let headline = 'No hidden traces found';
  let summary = 'Safelight did not find GPS, an embedded preview, or camera-identifying metadata in this file. Visual clues in the pixels themselves — faces, street signs, reflections — can still give a location away, and those are not detected automatically.';
  if (findings.some((f) => f.severity === 'hidden_location')) {
    verdict = 'hidden_location';
    headline = 'This file can reveal a precise location';
    const n = findings.find((f) => f.id === 'gps')?.nearest;
    summary = n
      ? `GPS coordinates are still stored in the file. ${describeNearest(n)} Safelight does not turn the pin into a street address.`
      : 'GPS coordinates are still stored in the file. Safelight does not turn the pin into a street address.';
  } else if (findings.some((f) => f.severity === 'hidden_preview')) {
    verdict = 'hidden_preview';
    headline = 'A hidden preview may show more than the photo does';
    summary = 'The visible image may be cropped, but an embedded thumbnail can still hold the original scene. Open the preview before you share.';
  } else if (findings.some((f) => f.severity === 'identity_trace')) {
    verdict = 'identity_trace';
    headline = 'The file still names a person or a camera';
    summary = 'No GPS pin was found, but author, serial, or comment fields could still identify someone.';
  } else if (findings.some((f) => f.severity === 'device_trace')) {
    verdict = 'device_trace';
    headline = 'Only routine camera details were found';
    summary = 'There is no GPS pin and no hidden preview, but the file still records things like a camera model or a timestamp. You can strip those too.';
  }

  return { verdict, headline, summary, findings, warnings, traces, fields, format: parsed.format };
}

export function humanizeExifDate(raw) {
  if (!raw) return '';
  // EXIF dates look like 2026:04:12 18:41:07
  const m = String(raw).match(/(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return String(raw);
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const month = months[Number(m[2]) - 1] || m[2];
  const day = Number(m[3]);
  let hours = Number(m[4]);
  const mins = m[5];
  const ampm = hours >= 12 ? 'p.m.' : 'a.m.';
  hours = hours % 12 || 12;
  return `${month} ${day}, ${m[1]} at ${hours}:${mins} ${ampm}`;
}

export function tracesLabel(n) {
  if (n <= 0) return 'No traces';
  if (n === 1) return '1 trace';
  return `${n} traces`;
}

export { formatDistance };
