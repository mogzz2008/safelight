// Client-side image metadata parser and JPEG metadata stripper.
// No network, no libraries. Works in the browser and in Node tests.

const JPEG_SOI = 0xffd8;
const TAG = {
  ImageDescription: 0x010e,
  Make: 0x010f,
  Model: 0x0110,
  Orientation: 0x0112,
  XResolution: 0x011a,
  YResolution: 0x011b,
  Software: 0x0131,
  DateTime: 0x0132,
  Artist: 0x013b,
  Copyright: 0x8298,
  ExifIFD: 0x8769,
  GPSIFD: 0x8825,
  InteropIFD: 0xa005,
  Compression: 0x0103,
  JPEGIFOffset: 0x0201,
  JPEGIFByteCount: 0x0202,
  DateTimeOriginal: 0x9003,
  DateTimeDigitized: 0x9004,
  SubsecTime: 0x9290,
  SubsecTimeOriginal: 0x9291,
  ExposureTime: 0x829a,
  FNumber: 0x829d,
  ISO: 0x8827,
  SensitivityType: 0x8830,
  PhotographicSensitivity: 0x8832,
  ExifVersion: 0x9000,
  MakerNote: 0x927c,
  UserComment: 0x9286,
  LensModel: 0xa434,
  BodySerial: 0xa431,
  LensSerial: 0xa435,
  PixelX: 0xa002,
  PixelY: 0xa003,
  FocalLength: 0x920a,
  FocalLengthIn35: 0xa405,
  LensMake: 0xa433,
  UniqueCameraModel: 0xc614,
  CameraSerial: 0xc62f,
  GPSVersion: 0x0000,
  GPSLatRef: 0x0001,
  GPSLat: 0x0002,
  GPSLonRef: 0x0003,
  GPSLon: 0x0004,
  GPSAltRef: 0x0005,
  GPSAlt: 0x0006,
  GPSTimeStamp: 0x0007,
  GPSSatellites: 0x0008,
  GPSStatus: 0x0009,
  GPSMeasureMode: 0x000a,
  GPSDOP: 0x000b,
  GPSSpeedRef: 0x000c,
  GPSSpeed: 0x000d,
  GPSImgDirRef: 0x0010,
  GPSImgDir: 0x0011,
  GPSDestBearRef: 0x0013,
  GPSDestBear: 0x0014,
  GPSDateStamp: 0x001d,
  GPSHPositioningError: 0x001f,
  GPSProcessingMethod: 0x001b,
};

function asBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  throw new TypeError('expected bytes');
}

function asciiFrom(bytes, start, len) {
  let out = '';
  const end = Math.min(bytes.length, start + len);
  for (let i = start; i < end; i += 1) {
    const c = bytes[i];
    if (c === 0) break;
    if (c >= 32 && c < 127) out += String.fromCharCode(c);
    else if (c >= 128) out += '?';
  }
  return out.trim();
}

function looksLikeExifHeader(bytes, offset = 0) {
  return (
    bytes.length - offset >= 6 &&
    bytes[offset] === 0x45 &&
    bytes[offset + 1] === 0x78 &&
    bytes[offset + 2] === 0x69 &&
    bytes[offset + 3] === 0x66 &&
    bytes[offset + 4] === 0 &&
    bytes[offset + 5] === 0
  );
}

function looksLikeXmp(bytes) {
  const head = asciiFrom(bytes, 0, 32).toLowerCase();
  return head.startsWith('http://ns.adobe.com/xap') || head.includes('<?xpacket') || head.includes('<x:xmpmeta');
}

function readU16(bytes, i, le) {
  return le ? bytes[i] | (bytes[i + 1] << 8) : (bytes[i] << 8) | bytes[i + 1];
}

function readU32(bytes, i, le) {
  if (le) {
    return (bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24)) >>> 0;
  }
  return ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
}

function readI32(bytes, i, le) {
  const u = readU32(bytes, i, le);
  return u > 0x7fffffff ? u - 0x100000000 : u;
}

function rationals(bytes, offset, count, le, signed) {
  const out = [];
  for (let k = 0; k < count; k += 1) {
    const o = offset + k * 8;
    if (o + 8 > bytes.length) break;
    const num = signed ? readI32(bytes, o, le) : readU32(bytes, o, le);
    const den = signed ? readI32(bytes, o + 4, le) : readU32(bytes, o + 4, le);
    out.push(den ? num / den : 0);
  }
  return out;
}

function formatRationalExposure(value) {
  if (!Number.isFinite(value) || value <= 0) return null;
  if (value >= 1) return `${value.toFixed(value >= 10 ? 0 : 1)}s`;
  const denom = Math.round(1 / value);
  return `1/${denom}s`;
}

function dmsToDecimal(dms, ref) {
  if (!dms || dms.length < 1) return null;
  const deg = dms[0] || 0;
  const min = dms[1] || 0;
  const sec = dms[2] || 0;
  let dec = deg + min / 60 + sec / 3600;
  const r = (ref || '').toUpperCase();
  if (r === 'S' || r === 'W') dec = -dec;
  return dec;
}

function readIFD(tiff, offset, le, depth = 0) {
  const tags = {};
  if (depth > 6 || offset < 0 || offset + 2 > tiff.length) return tags;
  const n = readU16(tiff, offset, le);
  if (n > 256) return tags;
  let p = offset + 2;
  for (let i = 0; i < n; i += 1) {
    if (p + 12 > tiff.length) break;
    const tag = readU16(tiff, p, le);
    const type = readU16(tiff, p + 2, le);
    const count = readU32(tiff, p + 4, le);
    const typeSize = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 }[type] || 1;
    const byteLen = typeSize * count;
    let valueOffset = p + 8;
    if (byteLen > 4) {
      const off = readU32(tiff, p + 8, le);
      if (off + byteLen > tiff.length) {
        p += 12;
        continue;
      }
      valueOffset = off;
    }
    let value;
    if (type === 2) {
      value = asciiFrom(tiff, valueOffset, count);
    } else if (type === 1 || type === 7) {
      if (count === 1) value = tiff[valueOffset];
      else value = tiff.slice(valueOffset, valueOffset + Math.min(count, 4096));
    } else if (type === 3) {
      if (count === 1) value = readU16(tiff, valueOffset, le);
      else {
        value = [];
        for (let k = 0; k < Math.min(count, 64); k += 1) value.push(readU16(tiff, valueOffset + k * 2, le));
      }
    } else if (type === 4) {
      if (count === 1) value = readU32(tiff, valueOffset, le);
      else {
        value = [];
        for (let k = 0; k < Math.min(count, 32); k += 1) value.push(readU32(tiff, valueOffset + k * 4, le));
      }
    } else if (type === 5 || type === 10) {
      const vals = rationals(tiff, valueOffset, count, le, type === 10);
      value = count === 1 ? vals[0] : vals;
    } else if (type === 9) {
      value = count === 1 ? readI32(tiff, valueOffset, le) : readI32(tiff, valueOffset, le);
    } else {
      value = null;
    }
    tags[tag] = { tag, type, count, value, valueOffset, byteLen };
    p += 12;
  }
  return tags;
}

function tagValue(tags, id) {
  const t = tags[id];
  return t ? t.value : undefined;
}

function parseTiffExif(exifBody) {
  if (exifBody.length < 8) return null;
  const b0 = exifBody[0];
  const b1 = exifBody[1];
  const le = b0 === 0x49 && b1 === 0x49;
  const be = b0 === 0x4d && b1 === 0x4d;
  if (!le && !be) return null;
  const fortyTwo = readU16(exifBody, 2, le);
  if (fortyTwo !== 42) return null;
  const ifd0off = readU32(exifBody, 4, le);
  const ifd0 = readIFD(exifBody, ifd0off, le);
  let exif = {};
  const exifOff = tagValue(ifd0, TAG.ExifIFD);
  if (typeof exifOff === 'number') exif = readIFD(exifBody, exifOff, le, 1);
  let gps = {};
  const gpsOff = tagValue(ifd0, TAG.GPSIFD);
  if (typeof gpsOff === 'number') gps = readIFD(exifBody, gpsOff, le, 1);

  let nextIFD = 0;
  if (ifd0off + 2 <= exifBody.length) {
    const n0 = readU16(exifBody, ifd0off, le);
    const nextPos = ifd0off + 2 + n0 * 12;
    if (nextPos + 4 <= exifBody.length) nextIFD = readU32(exifBody, nextPos, le);
  }
  let thumbnail = null;
  if (nextIFD) {
    const ifd1 = readIFD(exifBody, nextIFD, le, 1);
    const off = tagValue(ifd1, TAG.JPEGIFOffset);
    const len = tagValue(ifd1, TAG.JPEGIFByteCount);
    if (typeof off === 'number' && typeof len === 'number' && off >= 0 && len > 20 && off + len <= exifBody.length) {
      thumbnail = exifBody.slice(off, off + len);
    }
  }

  const lat = dmsToDecimal(asArray(tagValue(gps, TAG.GPSLat)), tagValue(gps, TAG.GPSLatRef) || 'N');
  const lon = dmsToDecimal(asArray(tagValue(gps, TAG.GPSLon)), tagValue(gps, TAG.GPSLonRef) || 'E');
  const altRef = tagValue(gps, TAG.GPSAltRef);
  let altitude = tagValue(gps, TAG.GPSAlt);
  if (typeof altitude === 'number' && (altRef === 1 || altRef === '1')) altitude = -altitude;
  const imgDir = tagValue(gps, TAG.GPSImgDir);
  const hError = tagValue(gps, TAG.GPSHPositioningError);

  const fields = {};
  const set = (key, val) => {
    if (val !== undefined && val !== null && val !== '') fields[key] = val;
  };
  set('make', tagValue(ifd0, TAG.Make) || tagValue(exif, TAG.LensMake));
  set('model', tagValue(ifd0, TAG.Model));
  set('software', tagValue(ifd0, TAG.Software));
  set('artist', tagValue(ifd0, TAG.Artist));
  set('copyright', tagValue(ifd0, TAG.Copyright));
  set('description', tagValue(ifd0, TAG.ImageDescription));
  set('dateTime', tagValue(exif, TAG.DateTimeOriginal) || tagValue(ifd0, TAG.DateTime) || tagValue(exif, TAG.DateTimeDigitized));
  set('lensModel', tagValue(exif, TAG.LensModel));
  set('lensMake', tagValue(exif, TAG.LensMake));
  set('bodySerial', tagValue(exif, TAG.BodySerial) || tagValue(exif, TAG.CameraSerial));
  set('lensSerial', tagValue(exif, TAG.LensSerial));
  const iso = tagValue(exif, TAG.PhotographicSensitivity) || tagValue(exif, TAG.ISO);
  set('iso', Array.isArray(iso) ? iso[0] : iso);
  set('exposureTime', formatRationalExposure(tagValue(exif, TAG.ExposureTime)));
  const fno = tagValue(exif, TAG.FNumber);
  if (typeof fno === 'number') set('fNumber', `ƒ/${Number(fno).toFixed(fno < 10 ? 1 : 0)}`);
  const focal = tagValue(exif, TAG.FocalLength);
  if (typeof focal === 'number') set('focalLength', `${roundSmart(focal)}mm`);
  const uc = tagValue(exif, TAG.UserComment);
  if (uc) set('userComment', decodeUserComment(uc));
  if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
    fields.gps = {
      lat,
      lon,
      altitude: typeof altitude === 'number' ? altitude : undefined,
      imgDirection: typeof imgDir === 'number' ? imgDir : undefined,
      hError: typeof hError === 'number' ? hError : undefined,
    };
  }
  return { fields, thumbnail, hasGpsIfd: Boolean(gpsOff), rawIfd0: ifd0 };
}

function asArray(value) {
  if (value == null) return null;
  return Array.isArray(value) ? value : [value];
}

function roundSmart(n) {
  if (!Number.isFinite(n)) return n;
  return Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1);
}

function decodeUserComment(value) {
  if (typeof value === 'string') return value;
  if (!(value instanceof Uint8Array)) return undefined;
  const prefix = asciiFrom(value, 0, 8);
  const rest = value.slice(8);
  if (prefix.startsWith('ASCII')) return asciiFrom(rest, 0, rest.length);
  if (prefix.startsWith('UNICODE')) {
    let out = '';
    for (let i = 0; i + 1 < rest.length; i += 2) {
      const c = (rest[i] << 8) | rest[i + 1];
      if (c === 0) break;
      out += String.fromCharCode(c);
    }
    return out.trim() || undefined;
  }
  return asciiFrom(value, 0, Math.min(value.length, 200)) || undefined;
}

function parseXmpText(text) {
  const fields = {};
  const grab = (names, key) => {
    for (const name of names) {
      const re = new RegExp(`${name}="([^"]+)"`, 'i');
      const m1 = text.match(re);
      if (m1) {
        fields[key] = decodeXml(m1[1]);
        return;
      }
      const re2 = new RegExp(`<[^>]*${name}[^>]*>([^<]+)</`, 'i');
      const m2 = text.match(re2);
      if (m2) {
        fields[key] = decodeXml(m2[1]);
        return;
      }
    }
  };
  grab(['tiff:Make', 'aux:Make'], 'make');
  grab(['tiff:Model'], 'model');
  grab(['xmp:CreatorTool', 'photoshop:Source', 'tiff:Software'], 'software');
  grab(['xmp:CreateDate', 'photoshop:DateCreated', 'exif:DateTimeOriginal'], 'dateTime');
  grab(['dc:creator', 'photoshop:AuthorsPosition'], 'artist');
  grab(['dc:rights'], 'copyright');
  const latm = text.match(/exif:GPSLatitude(?:="|>)(-?[\d./]+)/);
  const lonm = text.match(/exif:GPSLongitude(?:="|>)(-?[\d./]+)/);
  // XMP GPS is often like 40,44.2N — handle both
  const latRaw = text.match(/exif:GPSLatitude(?:=["']([^"']+)["']|>)([^<]+)?/i);
  const lonRaw = text.match(/exif:GPSLongitude(?:=["']([^"']+)["']|>)([^<]+)?/i);
  const lat = parseXmpGps((latRaw && (latRaw[1] || latRaw[2])) || (latm && latm[1]));
  const lon = parseXmpGps((lonRaw && (lonRaw[1] || lonRaw[2])) || (lonm && lonm[1]), true);
  if (Number.isFinite(lat) && Number.isFinite(lon)) fields.gps = { lat, lon };
  return fields;
}

function parseXmpGps(raw, isLon = false) {
  if (raw == null) return NaN;
  const s = String(raw).trim();
  const dec = Number(s);
  if (Number.isFinite(dec) && Math.abs(dec) <= 180) return dec;
  const m = s.match(/([0-9.]+)[, ]+([0-9.]+)(?:,([0-9.]+))?([NSEW])?/i);
  if (m) {
    const deg = Number(m[1]);
    const min = Number(m[2]);
    const sec = m[3] ? Number(m[3]) : 0;
    let v = deg + min / 60 + sec / 3600;
    const ref = (m[4] || (isLon ? 'E' : 'N')).toUpperCase();
    if (ref === 'S' || ref === 'W') v = -v;
    return v;
  }
  return NaN;
}

function decodeXml(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function iterateJpegSegments(bytes, visit) {
  const view = asBytes(bytes);
  if (view.length < 4 || readU16(view, 0, false) !== JPEG_SOI) return { valid: false };
  let i = 2;
  while (i + 2 <= view.length) {
    if (view[i] !== 0xff) break;
    while (i < view.length && view[i] === 0xff) i += 1;
    if (i >= view.length) break;
    const marker = view[i];
    i += 1;
    if (marker === 0xda) {
      // SOS: remainder includes compressed data and EOI
      visit({ marker, data: view.subarray(i), start: i - 2, standalone: true, sos: true });
      break;
    }
    if (marker === 0xd9) break;
    if (marker >= 0xd0 && marker <= 0xd7) continue; // RST
    if (marker === 0x01) continue;
    if (i + 2 > view.length) break;
    const len = readU16(view, i, false);
    if (len < 2 || i + len > view.length) break;
    visit({ marker, data: view.subarray(i + 2, i + len), start: i - 2, length: len });
    i += len;
  }
  return { valid: true };
}

function collectJpegMetadata(bytes) {
  const segments = [];
  const comments = [];
  const xmpTexts = [];
  let exif = null;
  const info = iterateJpegSegments(bytes, (seg) => {
    if (seg.sos) return;
    if (seg.marker === 0xe1) {
      if (looksLikeExifHeader(seg.data)) {
        const parsed = parseTiffExif(seg.data.subarray(6));
        if (parsed) exif = parsed;
        segments.push({ kind: 'exif', marker: seg.marker });
      } else if (looksLikeXmp(seg.data) || asciiFrom(seg.data, 0, 29).includes('http://ns.adobe.com/xap')) {
        const text = new TextDecoder('utf-8', { fatal: false }).decode(seg.data);
        xmpTexts.push(text);
        segments.push({ kind: 'xmp', marker: seg.marker });
      }
    } else if (seg.marker === 0xe2) {
      const head = asciiFrom(seg.data, 0, 20);
      if (head.startsWith('ICC_PROFILE')) segments.push({ kind: 'icc', marker: seg.marker });
      else segments.push({ kind: 'app2', marker: seg.marker, head });
    } else if (seg.marker === 0xed) {
      segments.push({ kind: 'iptc-or-photoshop', marker: seg.marker });
    } else if (seg.marker === 0xfe) {
      comments.push(asciiFrom(seg.data, 0, seg.data.length));
      segments.push({ kind: 'comment', marker: seg.marker });
    }
  });
  return { valid: info.valid, exif, comments, xmpTexts, segments };
}

/**
 * Strip personal metadata from a JPEG while keeping the compressed image
 * bytes and color-critical segments (JFIF, ICC, Adobe APP14).
 */
export function stripJpegMetadata(input) {
  const view = asBytes(input);
  if (view.length < 4 || readU16(view, 0, false) !== JPEG_SOI) {
    throw new Error('not a JPEG');
  }
  const out = [0xff, 0xd8];
  iterateJpegSegments(view, (seg) => {
    if (seg.sos) {
      // remainder already starts after SOS marker length? We stored from after marker byte.
      // Reconstruct: FF DA + remainder
      out.push(0xff, 0xda);
      for (let i = 0; i < seg.data.length; i += 1) out.push(seg.data[i]);
      return;
    }
    const keep =
      (seg.marker === 0xe0) || // APP0 JFIF
      (seg.marker === 0xe2 && asciiFrom(seg.data, 0, 11).startsWith('ICC_PROFILE')) ||
      (seg.marker === 0xee) || // APP14 Adobe
      (seg.marker < 0xe0 || seg.marker > 0xef) && seg.marker !== 0xfe;
    // keep all non-APP, non-COM image table markers (DQT, SOF, DHT, DRI, etc.)
    if (!keep) return;
    const len = seg.data.length + 2;
    out.push(0xff, seg.marker, (len >> 8) & 0xff, len & 0xff);
    for (let i = 0; i < seg.data.length; i += 1) out.push(seg.data[i]);
  });
  return Uint8Array.from(out);
}

export function hasPersonalMetadata(parsed) {
  if (!parsed) return false;
  if (parsed.gps || parsed.thumbnail) return true;
  const keys = ['make', 'model', 'software', 'artist', 'copyright', 'description', 'dateTime', 'lensModel', 'bodySerial', 'lensSerial', 'userComment'];
  return keys.some((k) => parsed.fields && parsed.fields[k]) || (parsed.comments && parsed.comments.length > 0);
}

function mergeFields(...list) {
  const fields = {};
  let gps;
  for (const f of list) {
    if (!f) continue;
    Object.assign(fields, f);
    if (f.gps) gps = f.gps;
  }
  if (gps) fields.gps = gps;
  return fields;
}

function parsePng(bytes) {
  const view = asBytes(bytes);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (view.length < 16 || !sig.every((b, i) => view[i] === b)) return null;
  const fields = {};
  const comments = [];
  const xmpTexts = [];
  let exif = null;
  let i = 8;
  while (i + 8 <= view.length) {
    const len = readU32(view, i, false);
    const type = asciiFrom(view, i + 4, 4);
    const dataStart = i + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > view.length) break;
    const data = view.subarray(dataStart, dataEnd);
    if (type === 'tEXt' || type === 'iTXt') {
      const text = new TextDecoder('utf-8', { fatal: false }).decode(data);
      const z = text.indexOf('\u0000');
      const key = z >= 0 ? text.slice(0, z) : 'text';
      let val = z >= 0 ? text.slice(z + 1) : text;
      if (type === 'iTXt') {
        // keyword\0 compress\0 method\0 lang\0 trans\0 text
        val = text.split('\u0000').slice(5).join('\u0000') || val;
      }
      if (key.toLowerCase().includes('xml') || val.includes('x:xmpmeta')) xmpTexts.push(val);
      else comments.push(`${key}: ${val}`.trim());
      if (/author|artist|copyright|software|title|description|comment/i.test(key) && val) {
        const k = key.toLowerCase();
        if (k.includes('author') || k.includes('artist')) fields.artist = val;
        else if (k.includes('software')) fields.software = val;
        else if (k.includes('copyright')) fields.copyright = val;
        else if (k.includes('title') || k.includes('description')) fields.description = val;
      }
    } else if (type === 'eXIf') {
      const body = looksLikeExifHeader(data) ? data.subarray(6) : data;
      const parsed = parseTiffExif(body);
      if (parsed) exif = parsed;
    }
    i = dataEnd + 4;
    if (type === 'IEND') break;
  }
  return { format: 'png', exif, comments, xmpTexts, fields };
}

function parseWebp(bytes) {
  const view = asBytes(bytes);
  if (view.length < 12) return null;
  const riff = asciiFrom(view, 0, 4);
  const webp = asciiFrom(view, 8, 4);
  if (riff !== 'RIFF' || webp !== 'WEBP') return null;
  let i = 12;
  let exif = null;
  const xmpTexts = [];
  const comments = [];
  while (i + 8 <= view.length) {
    const type = asciiFrom(view, i, 4);
    const size = readU32(view, i + 4, true);
    const data = view.subarray(i + 8, Math.min(view.length, i + 8 + size));
    if (type === 'EXIF') {
      const body = looksLikeExifHeader(data) ? data.subarray(6) : data;
      const parsed = parseTiffExif(body);
      if (parsed) exif = parsed;
    } else if (type === 'XMP ') {
      xmpTexts.push(new TextDecoder('utf-8', { fatal: false }).decode(data));
    }
    const padded = size + (size % 2);
    i += 8 + padded;
  }
  return { format: 'webp', exif, comments, xmpTexts, fields: {} };
}

function sniffFormat(bytes) {
  const b = asBytes(bytes);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b.length >= 12 && asciiFrom(b, 0, 4) === 'RIFF' && asciiFrom(b, 8, 4) === 'WEBP') return 'webp';
  if (b.length >= 12 && asciiFrom(b, 4, 4) === 'ftyp') return 'heif';
  if (b.length >= 5 && asciiFrom(b, 0, 5) === '%PDF-') return 'pdf';
  return 'unknown';
}

/**
 * Parse personal metadata from a JPEG, PNG, or WebP file.
 * Returns a plain object safe to show in the UI.
 */
export function parseImage(input) {
  const bytes = asBytes(input);
  const format = sniffFormat(bytes);
  const empty = {
    format,
    ok: false,
    fields: {},
    gps: null,
    thumbnail: null,
    comments: [],
    segments: [],
    warnings: [],
  };
  if (format === 'heif') {
    return { ...empty, warnings: ['This iPhone HEIC file cannot be read here. In Photos, export it as a JPEG and drop that file instead.'] };
  }
  if (format === 'pdf') {
    return { ...empty, warnings: ['PDF files are not scanned in this version. Export a page as a JPEG or PNG to inspect it.'] };
  }
  if (format === 'unknown') {
    return { ...empty, warnings: ['This file type is not a JPEG, PNG, or WebP photo.'] };
  }

  let pack;
  if (format === 'jpeg') pack = collectJpegMetadata(bytes);
  else if (format === 'png') pack = parsePng(bytes);
  else pack = parseWebp(bytes);

  if (format === 'jpeg' && pack && pack.valid === false) {
    return { ...empty, warnings: ['This JPEG looks damaged and could not be scanned.'] };
  }

  const xmpFields = (pack.xmpTexts || []).map(parseXmpText);
  const fields = mergeFields(pack.fields, pack.exif && pack.exif.fields, ...xmpFields);
  const gps = fields.gps || null;
  delete fields.gps;
  const thumbnail = (pack.exif && pack.exif.thumbnail) || null;
  return {
    format,
    ok: true,
    fields,
    gps,
    thumbnail,
    comments: pack.comments || [],
    segments: pack.segments || [],
    warnings: [],
    byteLength: bytes.length,
  };
}

export function formatCoordinates(gps) {
  if (!gps || !Number.isFinite(gps.lat) || !Number.isFinite(gps.lon)) return '';
  const ns = gps.lat >= 0 ? 'N' : 'S';
  const ew = gps.lon >= 0 ? 'E' : 'W';
  return `${Math.abs(gps.lat).toFixed(6)}° ${ns}, ${Math.abs(gps.lon).toFixed(6)}° ${ew}`;
}

export const EXIF_TAGS = TAG;
export { sniffFormat, parseXmpText, dmsToDecimal };
