// Minimal little-endian EXIF APP1 writer used to plant synthetic metadata in sample JPEGs.
// Not shipped to the browser.

const enc = new TextEncoder();

function u16(n) {
  return [n & 0xff, (n >> 8) & 0xff];
}
function u32(n) {
  return [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
}
function ascii(str) {
  const b = [...enc.encode(String(str)), 0];
  return b;
}

function degToDmsRational(deg) {
  const sign = deg < 0 ? -1 : 1;
  let r = Math.abs(deg);
  const d = Math.floor(r);
  r = (r - d) * 60;
  const m = Math.floor(r);
  const s = (r - m) * 60;
  return { sign, dms: [d, 1, m, 1, Math.round(s * 10000), 10000] };
}

/**
 * Build a TIFF EXIF body (without the "Exif\0\0" prefix).
 * options: make, model, software, dateTime, artist, description, userComment,
 * gps: {lat, lon, altitude?}, thumbnail: Uint8Array (JPEG)
 */
export function buildExifTiff(options = {}) {
  const entries0 = [];
  const entriesExif = [];
  const entriesGps = [];
  const extras = []; // {offsetRef, bytes} filled after layout

  const pushAscii = (list, tag, str) => {
    if (!str) return;
    list.push({ tag, type: 2, count: 0, data: ascii(str) });
  };
  const pushU16 = (list, tag, value) => {
    list.push({ tag, type: 3, count: 1, inline: u16(value).concat([0, 0]) });
  };

  pushAscii(entries0, 0x010f, options.make);
  pushAscii(entries0, 0x0110, options.model);
  pushU16(entries0, 0x0112, options.orientation || 1);
  pushAscii(entries0, 0x0131, options.software);
  pushAscii(entries0, 0x0132, options.dateTime);
  pushAscii(entries0, 0x013b, options.artist);
  pushAscii(entries0, 0x010e, options.description);

  if (options.dateTime) pushAscii(entriesExif, 0x9003, options.dateTime);
  if (options.dateTime) pushAscii(entriesExif, 0x9004, options.dateTime);
  if (options.iso) entriesExif.push({ tag: 0x8827, type: 3, count: 1, inline: u16(options.iso).concat([0, 0]) });
  if (options.lensModel) pushAscii(entriesExif, 0xa434, options.lensModel);
  if (options.bodySerial) pushAscii(entriesExif, 0xa431, options.bodySerial);
  if (options.userComment) {
    const body = enc.encode(String(options.userComment));
    const data = [...enc.encode('ASCII\0\0\0'), ...body, 0];
    entriesExif.push({ tag: 0x9286, type: 7, count: data.length, data });
  }
  if (options.fNumber) {
    const num = Math.round(Number(options.fNumber) * 10);
    entriesExif.push({ tag: 0x829d, type: 5, count: 1, data: u32(num).concat(u32(10)) });
  }

  if (options.gps) {
    const lat = degToDmsRational(options.gps.lat);
    const lon = degToDmsRational(options.gps.lon);
    entriesGps.push({ tag: 0x0000, type: 1, count: 4, inline: [2, 3, 0, 0] });
    pushAscii(entriesGps, 0x0001, lat.sign < 0 ? 'S' : 'N');
    entriesGps.push({ tag: 0x0002, type: 5, count: 3, data: lat.dms.flatMap((n, i) => (i % 2 === 0 ? u32(n) : u32(n))) });
    // fix: lat.dms is already [d,1,m,1,s,10000] — need pairs of u32
    pushAscii(entriesGps, 0x0003, lon.sign < 0 ? 'W' : 'E');
    entriesGps.push({ tag: 0x0004, type: 5, count: 3, data: packRats(lon.dms) });
    // overwrite lat data correctly
    const latEntry = entriesGps.find((e) => e.tag === 0x0002);
    latEntry.data = packRats(lat.dms);
    if (typeof options.gps.altitude === 'number') {
      entriesGps.push({ tag: 0x0005, type: 1, count: 1, inline: [0, 0, 0, 0] });
      const a = Math.abs(Math.round(options.gps.altitude * 100));
      entriesGps.push({ tag: 0x0006, type: 5, count: 1, data: u32(a).concat(u32(100)) });
    }
    if (typeof options.gps.hError === 'number') {
      const e = Math.round(options.gps.hError * 100);
      entriesGps.push({ tag: 0x001f, type: 5, count: 1, data: u32(e).concat(u32(100)) });
    }
  }

  // Layout:
  // 0: II 2A 00000000 (IFD0 offset will be 8)
  // 8: IFD0
  // after IFD0: next IFD (thumbnail IFD1 or 0)
  // then Exif IFD, GPS IFD, overflow data, thumbnail bytes
  const header = [0x49, 0x49, 0x2a, 0x00, ...u32(8)];

  const exifPtr = { tag: 0x8769, type: 4, count: 1, inline: [0, 0, 0, 0], pointer: 'exif' };
  const gpsPtr = { tag: 0x8825, type: 4, count: 1, inline: [0, 0, 0, 0], pointer: 'gps' };
  if (entriesExif.length) entries0.push(exifPtr);
  if (entriesGps.length) entries0.push(gpsPtr);
  entries0.sort((a, b) => a.tag - b.tag);
  entriesExif.sort((a, b) => a.tag - b.tag);
  entriesGps.sort((a, b) => a.tag - b.tag);

  // We'll assemble by writing IFDs with placeholder, then fill overflow sequentially.
  // Compute sizes first.
  const ifdSize = (entries) => 2 + entries.length * 12 + 4;

  const prepare = (entries) => {
    for (const e of entries) {
      if (e.inline) {
        e.count = e.count || 1;
        e.valueBytes = e.inline.slice(0, 4);
        while (e.valueBytes.length < 4) e.valueBytes.push(0);
      } else {
        e.count = e.data.length / ({ 2: 1, 7: 1, 5: 8, 1: 1 }[e.type] || 1);
        if (e.type === 2 || e.type === 7) e.count = e.data.length;
        if (e.type === 5) e.count = e.data.length / 8;
        if (e.data.length <= 4) {
          e.valueBytes = e.data.slice();
          while (e.valueBytes.length < 4) e.valueBytes.push(0);
          e.data = null;
        } else {
          e.valueBytes = [0, 0, 0, 0]; // filled with offset later
        }
      }
    }
  };
  prepare(entries0);
  prepare(entriesExif);
  prepare(entriesGps);

  let cursor = 8 + ifdSize(entries0);
  const _ifd1Offset = options.thumbnail ? cursor : 0;
  void _ifd1Offset;
  if (options.thumbnail) cursor += ifdSize(entriesThumb(options.thumbnail)); // reserved, adjusted below

  // Actually do a cleaner second pass: collect all overflow and IFDs in order.
  const chunks = [];
  const overflow = [];
  const ptrFixups = [];

  function writeIfd(entries, next) {
    const start = 8 + chunks.reduce((s, c) => s + c.length, 0) + overflow.reduce((s, c) => s + c.length, 0);
    // We'll just build the full buffer at the end. Use a simpler linear allocator.

    return { start, entries, next };
  }
  void writeIfd;

  // Linear allocator from offset 8
  let off = 8;
  const ifd0Start = off;
  off += ifdSize(entries0);
  let ifd1Start = 0;
  let thumbEntries = [];
  if (options.thumbnail) {
    thumbEntries = entriesThumb();
    ifd1Start = off;
    off += ifdSize(thumbEntries);
  }
  let exifStart = 0;
  if (entriesExif.length) {
    exifStart = off;
    off += ifdSize(entriesExif);
  }
  let gpsStart = 0;
  if (entriesGps.length) {
    gpsStart = off;
    off += ifdSize(entriesGps);
  }

  const overflowBytes = [];
  const placeOverflow = (bytes) => {
    const at = off + overflowBytes.length;
    overflowBytes.push(...bytes);
    return at;
  };

  const finalize = (entries) => {
    for (const e of entries) {
      if (e.pointer === 'exif') e.valueBytes = u32(exifStart);
      else if (e.pointer === 'gps') e.valueBytes = u32(gpsStart);
      else if (e.pointer === 'thumbOff') e.thumbOffSlot = true;
      else if (e.data && e.data.length > 4) e.valueBytes = u32(placeOverflow(e.data));
    }
  };

  // Thumbnail entries need JPEG offset/length filled after we know overflow end.
  function entriesThumb() {
    return [
      { tag: 0x0103, type: 3, count: 1, inline: u16(6).concat([0, 0]) }, // JPEG compression
      { tag: 0x011a, type: 5, count: 1, data: u32(72).concat(u32(1)) },
      { tag: 0x011b, type: 5, count: 1, data: u32(72).concat(u32(1)) },
      { tag: 0x0128, type: 3, count: 1, inline: u16(2).concat([0, 0]) },
      { tag: 0x0201, type: 4, count: 1, inline: [0, 0, 0, 0], pointer: 'thumbOff' },
      { tag: 0x0202, type: 4, count: 1, inline: u32(options.thumbnail.length) },
    ];
  }

  finalize(entries0);
  if (thumbEntries.length) prepare(thumbEntries);
  finalize(thumbEntries);
  finalize(entriesExif);
  finalize(entriesGps);

  let thumbOffset = 0;
  if (options.thumbnail) {
    thumbOffset = off + overflowBytes.length;
    overflowBytes.push(...options.thumbnail);
    const offEntry = thumbEntries.find((e) => e.pointer === 'thumbOff');
    offEntry.valueBytes = u32(thumbOffset);
  }

  function emitIfd(entries, next) {
    const out = [...u16(entries.length)];
    for (const e of entries) {
      out.push(...u16(e.tag), ...u16(e.type), ...u32(e.count), ...e.valueBytes);
    }
    out.push(...u32(next || 0));
    return out;
  }

  const body = [
    ...header,
    ...emitIfd(entries0, ifd1Start),
    ...(ifd1Start ? emitIfd(thumbEntries, 0) : []),
    ...(exifStart ? emitIfd(entriesExif, 0) : []),
    ...(gpsStart ? emitIfd(entriesGps, 0) : []),
    ...overflowBytes,
  ];
  void ifd0Start;
  void extras;
  void ptrFixups;
  return Uint8Array.from(body);
}

function packRats(dms) {
  // dms is [d, denD, m, denM, s, denS]
  const out = [];
  for (let i = 0; i < dms.length; i += 2) {
    out.push(...u32(dms[i]), ...u32(dms[i + 1]));
  }
  return out;
}

export function injectExif(jpeg, options) {
  const jpg = jpeg instanceof Uint8Array ? jpeg : new Uint8Array(jpeg);
  if (jpg[0] !== 0xff || jpg[1] !== 0xd8) throw new Error('not a jpeg');
  const tiff = buildExifTiff(options);
  const app1Payload = [...enc.encode('Exif\0'), 0, ...tiff];
  const app1 = [0xff, 0xe1, ...u16be(app1Payload.length + 2), ...app1Payload];
  // Insert APP1 immediately after SOI (and after any existing APP0 we keep).
  let insertAt = 2;
  if (jpg[2] === 0xff && jpg[3] === 0xe0) {
    const len = (jpg[4] << 8) | jpg[5];
    insertAt = 4 + len;
  }
  const out = new Uint8Array(jpg.length + app1.length);
  out.set(jpg.subarray(0, insertAt), 0);
  out.set(Uint8Array.from(app1), insertAt);
  out.set(jpg.subarray(insertAt), insertAt + app1.length);
  return out;
}

function u16be(n) {
  return [(n >> 8) & 0xff, n & 0xff];
}
