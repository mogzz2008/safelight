// Build public/data/landmarks.json and public/samples from official NYC Parks
// Properties plus a short list of well-known public landmarks. Run: npm run data
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { injectExif } from './exif-write.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const rawDir = join(root, 'data-raw');
const dataDir = join(root, 'public', 'data');
const sampleDir = join(root, 'public', 'samples');
const PARKS_URL = 'https://data.cityofnewyork.us/resource/enfh-gkve.json';
const SKIP_TYPES = new Set(['Undeveloped', 'Operations', 'Lot', 'Strip', 'Parkway', 'Cemetery']);

const EXTRA_LANDMARKS = [
  { name: 'Union Square Park', kind: 'park', area: 'Manhattan', lat: 40.735863, lon: -73.990308 },
  { name: 'City Hall Park', kind: 'park', area: 'Manhattan', lat: 40.7126, lon: -74.0066 },
  { name: 'Washington Square Park', kind: 'park', area: 'Manhattan', lat: 40.730824, lon: -73.997330 },
  { name: 'Bryant Park', kind: 'park', area: 'Manhattan', lat: 40.753685, lon: -73.983551 },
  { name: 'Central Park — Bethesda Fountain', kind: 'park', area: 'Manhattan', lat: 40.775877, lon: -73.970757 },
  { name: 'The Metropolitan Museum of Art', kind: 'museum', area: 'Manhattan', lat: 40.779437, lon: -73.963244 },
  { name: 'Brooklyn Bridge Park', kind: 'park', area: 'Brooklyn', lat: 40.7023, lon: -73.9963 },
  { name: 'Prospect Park', kind: 'park', area: 'Brooklyn', lat: 40.6602, lon: -73.9690 },
  { name: 'Elmhurst Park', kind: 'park', area: 'Queens', lat: 40.7284, lon: -73.8820 },
  { name: 'Flushing Meadows Corona Park', kind: 'park', area: 'Queens', lat: 40.7498, lon: -73.8405 },
  { name: 'National Mall', kind: 'park', area: 'Washington, D.C.', lat: 38.8895, lon: -77.0353 },
  { name: 'Millennium Park', kind: 'park', area: 'Chicago', lat: 41.8827, lon: -87.6233 },
  { name: 'Boston Common', kind: 'park', area: 'Boston', lat: 42.3551, lon: -71.0656 },
  { name: 'Golden Gate Park', kind: 'park', area: 'San Francisco', lat: 37.7694, lon: -122.4862 },
];

const BORO = { M: 'Manhattan', B: 'Brooklyn', Q: 'Queens', X: 'Bronx', R: 'Staten Island' };

function ringCentroid(ring) {
  if (!ring || ring.length < 1) return null;
  let x = 0;
  let y = 0;
  let n = 0;
  for (const pt of ring) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    x += Number(pt[0]);
    y += Number(pt[1]);
    n += 1;
  }
  if (!n) return null;
  return { lon: x / n, lat: y / n };
}

function geomCentroid(multipolygon) {
  const coords = multipolygon && multipolygon.coordinates;
  if (!coords || !coords[0] || !coords[0][0]) return null;
  return ringCentroid(coords[0][0]);
}

async function exists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

async function fetchParks() {
  const cache = join(rawDir, 'parks-properties.json');
  if (await exists(cache)) {
    const text = await readFile(cache, 'utf8');
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed) && parsed.length > 100) {
      console.log(`Using cached parks (${parsed.length} rows)`);
      return parsed;
    }
  }
  const rows = [];
  const page = 500;
  for (let offset = 0; offset < 5000; offset += page) {
    const url = `${PARKS_URL}?$select=signname,name311,typecategory,acres,borough,retired,multipolygon&$limit=${page}&$offset=${offset}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Parks fetch failed: ${res.status}`);
    const batch = await res.json();
    if (!batch.length) break;
    rows.push(...batch);
    process.stdout.write(`  parks ${rows.length}\n`);
    if (batch.length < page) break;
  }
  await mkdir(rawDir, { recursive: true });
  await writeFile(cache, JSON.stringify(rows));
  return rows;
}

function compactLandmarks(parks) {
  const out = [];
  const seen = new Set();
  const nameKey = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  for (const extra of EXTRA_LANDMARKS) {
    seen.add(nameKey(extra.name));
    out.push({ n: extra.name, k: extra.kind, a: extra.area, lat: extra.lat, lon: extra.lon });
  }
  for (const row of parks) {
    if (row.retired === true || row.retired === 'true') continue;
    const typ = row.typecategory || '';
    if (SKIP_TYPES.has(typ)) continue;
    const name = (row.signname || row.name311 || '').trim();
    if (!name || name.length < 3) continue;
    const c = geomCentroid(row.multipolygon);
    if (!c || !Number.isFinite(c.lat) || !Number.isFinite(c.lon)) continue;
    const key = nameKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    const acres = Number(row.acres);
    // Keep named public places; drop tiny unnamed slivers already filtered by name.
    if (Number.isFinite(acres) && acres < 0.15 && typ === 'Triangle/Plaza') continue;
    out.push({
      n: name,
      k: typ.toLowerCase().includes('plaza') ? 'plaza' : typ.toLowerCase().includes('playground') ? 'playground' : typ.toLowerCase().includes('garden') ? 'garden' : typ.toLowerCase().includes('nature') ? 'nature area' : typ.toLowerCase().includes('museum') ? 'museum' : typ.toLowerCase().includes('waterfront') ? 'waterfront park' : typ.toLowerCase().includes('flagship') ? 'flagship park' : 'park',
      a: BORO[row.borough] || undefined,
      lat: Math.round(c.lat * 1e6) / 1e6,
      lon: Math.round(c.lon * 1e6) / 1e6,
    });
  }
  return out;
}


const SAMPLE_PY = `
import json, os, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageEnhance

out_dir = sys.argv[1]

def font(size, bold=False):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ]
    for p in candidates:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()

def grain(img, amount=12):
    import random
    px = img.load()
    w, h = img.size
    for _ in range(w * h // 8):
        x = random.randrange(w); y = random.randrange(h)
        r, g, b = px[x, y]
        d = random.randint(-amount, amount)
        px[x, y] = (max(0,min(255,r+d)), max(0,min(255,g+d)), max(0,min(255,b+d)))
    return img

def save_plain(img, path, quality=90):
    img = img.convert("RGB")
    img.save(path, "JPEG", quality=quality, optimize=True, subsampling=0)

# 1. Sidewalk listing still life (visible image — no address)
w, h = 1280, 960
img = Image.new("RGB", (w, h), (214, 186, 150))
d = ImageDraw.Draw(img)
# sidewalk
d.rectangle([0, int(h*0.58), w, h], fill=(168, 166, 160))
d.rectangle([0, int(h*0.58), w, int(h*0.61)], fill=(150, 148, 142))
# brick wall
for row in range(0, int(h*0.58), 28):
    offset = 20 if (row // 28) % 2 == 0 else 0
    for col in range(-40, w, 70):
        d.rectangle([col+offset, row, col+offset+66, row+24], fill=(132, 72, 58), outline=(110, 56, 46))
# warm light spill
for i in range(40):
    d.ellipse([w*0.2-i*8, 40-i*3, w*0.75+i*8, h*0.5+i*4], outline=(230, 190, 130, 255))
# chair (simple)
cx, cy = w//2, int(h*0.62)
# seat
d.rounded_rectangle([cx-140, cy-20, cx+140, cy+40], 8, fill=(92, 58, 32), outline=(50, 30, 16), width=3)
# back
d.rounded_rectangle([cx-140, cy-230, cx+140, cy-10], 10, fill=(110, 70, 38), outline=(50, 30, 16), width=3)
d.rectangle([cx-120, cy-200, cx+120, cy-40], fill=(186, 140, 86))
# slats
for sx in range(cx-100, cx+101, 50):
    d.rectangle([sx-8, cy-195, sx+8, cy-45], fill=(120, 76, 40))
# legs
for lx in (cx-120, cx+104):
    d.rectangle([lx, cy+36, lx+20, cy+210], fill=(70, 44, 24))
# price tag on seat
d.polygon([(cx+40, cy-8), (cx+150, cy-8), (cx+150, cy+70), (cx+40, cy+70)], fill=(245, 236, 214))
d.line([(cx+40, cy-8), (cx+40, cy+70)], fill=(180, 40, 40), width=4)
d.text((cx+55, cy+8), "$15", font=font(36, True), fill=(40, 28, 16))
d.text((cx+55, cy+46), "curb alert", font=font(16), fill=(80, 60, 40))
# shadow
shadow = Image.new("RGB", (w, h), (0,0,0))
sd = ImageDraw.Draw(shadow)
sd.ellipse([cx-180, cy+180, cx+200, cy+240], fill=(30, 24, 18))
shadow = shadow.filter(ImageFilter.GaussianBlur(18))
img = Image.blend(img, shadow, 0.18)
img = grain(img, 10)
img = ImageEnhance.Contrast(img).enhance(1.08)
listing_plain = os.path.join(out_dir, "_listing_plain.jpg")
save_plain(img, listing_plain, 91)

# 2. Full "yard sale" scene for hidden thumbnail, plus a tight crop
fw, fh = 1600, 1200
full = Image.new("RGB", (fw, fh), (236, 224, 200))
fd = ImageDraw.Draw(full)
fd.rectangle([0, 0, fw, int(fh*0.7)], fill=(214, 201, 178))
# hallway wall + door
fd.rectangle([80, 80, 620, fh], fill=(120, 86, 62))
fd.rounded_rectangle([140, 160, 560, fh], 4, fill=(62, 40, 28))
fd.ellipse([500, 520, 545, 565], fill=(200, 170, 80))  # knob
# SAMPLE sign on the door — this is what the crop must hide
fd.rectangle([180, 280, 520, 520], fill=(250, 246, 230), outline=(30, 30, 30), width=4)
fd.text((200, 300), "YARD SALE", font=font(48, True), fill=(30, 30, 30))
fd.text((200, 360), "SAT 9–2", font=font(28, True), fill=(80, 40, 30))
fd.text((200, 410), "12 Demo Court, Apt 4B", font=font(24, True), fill=(140, 30, 30))
fd.text((200, 455), "SAMPLE SIGN — not a real address", font=font(16), fill=(90, 90, 90))
# plant / lamp on the right (the crop target)
px, py = 1100, 780
fd.polygon([(px, py-420), (px+18, py), (px-18, py)], fill=(40, 40, 36))  # lamp post
fd.ellipse([px-90, py-560, px+90, py-400], fill=(240, 214, 140))
fd.ellipse([px-70, py-540, px+70, py-420], fill=(255, 236, 180))
# floor plant
fd.ellipse([980, 820, 1280, 980], fill=(46, 90, 52))
fd.ellipse([1040, 860, 1220, 1000], fill=(36, 72, 40))
fd.rectangle([1080, 980, 1180, 1140], fill=(90, 60, 40))
# tape label on the pot, harmless
fd.rectangle([1088, 1020, 1172, 1070], fill=(250, 240, 220))
fd.text((1094, 1030), "FERN", font=font(18, True), fill=(40, 30, 20))
full = grain(full, 8)
full_path = os.path.join(out_dir, "_full_yardsale.jpg")
save_plain(full, full_path, 90)
# tight crop around the plant/lamp — no door, no sign
crop = full.crop((820, 300, 1480, 1140)).resize((960, 1200), Image.Resampling.LANCZOS)
crop_path = os.path.join(out_dir, "_crop_plain.jpg")
save_plain(crop, crop_path, 90)
# small JPEG thumbnail of the FULL scene (this is the leak)
thumb = full.resize((320, 240), Image.Resampling.LANCZOS)
thumb_path = os.path.join(out_dir, "_thumb_full.jpg")
save_plain(thumb, thumb_path, 70)

# 3. Already-clean still life
c = Image.new("RGB", (1200, 900), (28, 26, 24))
cd = ImageDraw.Draw(c)
for i in range(60):
    cd.rectangle([0, 15*i, 1200, 15*i+8], fill=(32+i//4, 28, 24))
cd.rounded_rectangle([340, 260, 860, 720], 20, fill=(210, 196, 170))
cd.ellipse([500, 200, 700, 400], fill=(196, 86, 62))
cd.ellipse([530, 230, 670, 370], fill=(220, 120, 90))
cd.polygon([(580, 420), (620, 420), (600, 520)], fill=(60, 80, 50))
c = grain(c, 14)
clean_path = os.path.join(out_dir, "already-clean.jpg")
save_plain(c, clean_path, 92)

# 4. Device-traces still life (no GPS)
dev = Image.new("RGB", (1200, 900), (40, 44, 52))
dd = ImageDraw.Draw(dev)
dd.rounded_rectangle([280, 180, 920, 760], 24, fill=(20, 22, 28), outline=(180, 180, 190), width=6)
dd.rounded_rectangle([310, 210, 890, 680], 8, fill=(70, 90, 120))
dd.ellipse([540, 700, 660, 740], fill=(60, 62, 70))
dd.text((360, 320), "18:41", font=font(96, True), fill=(230, 235, 245))
dd.text((370, 430), "Friday", font=font(32), fill=(200, 210, 220))
dev = grain(dev, 8)
device_plain = os.path.join(out_dir, "_device_plain.jpg")
save_plain(dev, device_plain, 90)

manifest = {
    "listing_plain": listing_plain,
    "crop_plain": crop_path,
    "thumb_full": thumb_path,
    "clean": clean_path,
    "device_plain": device_plain,
}
print(json.dumps(manifest))
`;

async function generatePlains() {
  await mkdir(sampleDir, { recursive: true });
  const scriptPath = join(rawDir, 'render_samples.py');
  await mkdir(rawDir, { recursive: true });
  await writeFile(scriptPath, SAMPLE_PY.trimStart());
  await new Promise((resolve, reject) => {
    const child = spawn('python3', [scriptPath, sampleDir], { cwd: root, stdio: 'inherit' });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`render exited ${code}`))));
  });
}

async function loadJpeg(path) {
  const buf = await readFile(path);
  return new Uint8Array(buf);
}

async function wrapSamples() {
  const listing = await loadJpeg(join(sampleDir, '_listing_plain.jpg'));
  const crop = await loadJpeg(join(sampleDir, '_crop_plain.jpg'));
  const thumb = await loadJpeg(join(sampleDir, '_thumb_full.jpg'));
  const device = await loadJpeg(join(sampleDir, '_device_plain.jpg'));

  const listingOut = injectExif(listing, {
    make: 'Apple',
    model: 'iPhone 14 Pro',
    software: '17.4.1',
    dateTime: '2026:04:12 18:41:07',
    lensModel: 'iPhone 14 Pro back triple camera 6.86mm f/1.78',
    iso: 125,
    fNumber: 1.8,
    gps: { lat: 40.735863, lon: -73.990308, altitude: 11.2, hError: 8.4 },
  });
  await writeFile(join(sampleDir, 'sidewalk-listing.jpg'), listingOut);

  const cropOut = injectExif(crop, {
    make: 'Canon',
    model: 'Canon EOS R6',
    software: 'crop-export 1.2 (synthetic)',
    dateTime: '2026:06:07 11:18:02',
    artist: 'A. Example',
    description: 'yard sale preview',
    iso: 400,
    fNumber: 2.8,
    thumbnail: thumb,
  });
  await writeFile(join(sampleDir, 'the-crop.jpg'), cropOut);

  const deviceOut = injectExif(device, {
    make: 'Google',
    model: 'Pixel 8',
    software: 'Google Camera 9.1',
    dateTime: '2026:03:21 18:41:11',
    iso: 200,
    fNumber: 1.7,
    lensModel: 'Pixel 8 back camera 6.9mm',
  });
  await writeFile(join(sampleDir, 'device-traces.jpg'), deviceOut);

  const catalog = {
    generated: new Date().toISOString().slice(0, 10),
    notice: 'All sample photos are synthetic illustrations. GPS pins are planted on public plazas or omitted. The yard-sale sign uses a fake address clearly marked SAMPLE.',
    items: [
      {
        id: 'listing',
        file: 'samples/sidewalk-listing.jpg',
        title: 'The sidewalk listing',
        tease: 'A chair on the curb. The photo looks harmless.',
        planted: 'GPS planted at Union Square Park, a public plaza in Manhattan. No real home is shown.',
      },
      {
        id: 'crop',
        file: 'samples/the-crop.jpg',
        title: 'The crop that was not enough',
        tease: 'The address was cropped out of the frame. The file kept a preview.',
        planted: 'Synthetic yard-sale sign uses the fake address “12 Demo Court,” marked SAMPLE. The hidden thumbnail is the uncropped illustration.',
      },
      {
        id: 'device',
        file: 'samples/device-traces.jpg',
        title: 'Only the camera details',
        tease: 'No pin, no preview — just a phone model and a time.',
        planted: 'No GPS and no thumbnail. Device tags are synthetic.',
      },
      {
        id: 'clean',
        file: 'samples/already-clean.jpg',
        title: 'Already clean',
        tease: 'A still life with nothing tucked in the file.',
        planted: 'Saved as a plain JPEG with no Exif segment.',
      },
    ],
  };
  await writeFile(join(sampleDir, 'catalog.json'), JSON.stringify(catalog, null, 2));
  return catalog;
}

export async function buildAll() {
  await mkdir(dataDir, { recursive: true });
  await mkdir(sampleDir, { recursive: true });
  const parks = await fetchParks();
  const landmarks = compactLandmarks(parks);
  const meta = {
    asOf: '2026-11-27',
    sources: [
      {
        name: 'NYC Parks Properties',
        id: 'enfh-gkve',
        url: 'https://data.cityofnewyork.us/Environment/Parks-Properties/enfh-gkve',
        publisher: 'NYC Department of Parks and Recreation',
        usedFor: 'Public park, playground, and plaza centroids so a GPS pin can be described as near a public landmark — never as a street address.',
      },
    ],
    landmarkCount: landmarks.length,
    policy: 'Safelight never reverse-geocodes a coordinate to a street address. Only public landmarks are used for orientation.',
  };
  await writeFile(join(dataDir, 'landmarks.json'), JSON.stringify({ meta, landmarks }));
  await generatePlains();
  const catalog = await wrapSamples();
  await writeFile(join(dataDir, 'meta.json'), JSON.stringify({ ...meta, samples: catalog }, null, 2));
  console.log(`Wrote ${landmarks.length} landmarks and ${catalog.items.length} samples`);
  return { landmarks, catalog };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildAll();
}
