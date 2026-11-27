# Safelight

See what your photo still remembers — then send a copy that does not.

A zero-backend static web app for [SafeSpace Hacks](https://safespace-hacks.devpost.com/). It inspects a JPEG, PNG, or WebP **on your device**, shows hidden GPS, camera tags, and embedded previews, and builds a clean copy. Nothing is uploaded.

**Live demo (after GitHub Pages):** `https://mogzz2008.github.io/safelight/`

## What it does

- Drop, paste, or choose a photo. Safelight never sends it anywhere.
- Develop the traces still inside the file: a precise location pin, a hidden original preview, author or serial fields, and routine camera details.
- A rangefinder places a GPS pin next to official **public landmarks only**. It will not turn the coordinate into a street address.
- Burn a bar or diffuse details in the pixels yourself. The app cannot automatically find faces, license plates, or street signs.
- Download a clean copy. If you have not marked the picture, a JPEG is stripped losslessly (image bits kept, metadata removed). If you have marked it, the clean copy is re-encoded so those marks stay put.
- Four synthetic examples are bundled so you can try it without using a personal photo.

## Data (all public, bundled for offline use)

| Source | What we use |
|---|---|
| [NYC Parks Properties](https://data.cityofnewyork.us/Environment/Parks-Properties/enfh-gkve) (`enfh-gkve`), NYC Department of Parks and Recreation | Public park, playground, and plaza centroids, retrieved November 27, 2026, so a GPS pin can be described as near a public landmark — never as a street address |
| A short list of well-known public places (Union Square Park, National Mall, and similar) | Orientation for planted example pins and non-NYC coordinates |

Run `npm run data` to rebuild `public/data/landmarks.json` and the synthetic sample photos from `data-raw/`.

## Run it locally

```bash
npm install
npm run data        # rebuild official landmarks and samples
npm test            # unit + data tests
npm run lint        # ESLint, zero warnings
npm run serve       # http://127.0.0.1:8080
npm run qa:browser  # headless Chrome, desktop + mobile
npm run check       # lint + test + browser QA
```

No build step and no runtime dependencies. The site is plain HTML, CSS, and ES modules, ready for GitHub Pages from `public/` (see `.github/workflows/pages.yml`).

## Quality

- 20 unit and data tests (`node --test`)
- ESLint with 0 warnings
- 29 headless-Chrome end-to-end checks (desktop, tablet, and mobile; unique disclaimer; unclipped compass; live redaction updates the export note; zero application console errors; no requests leave the origin)
- Demo video: `demo.mp4` (1:48.5, 1280×720, 30 fps, H.264 High yuv420p, AAC 48 kHz stereo, opaque end card through the last frame)

## License

MIT. Official Parks data remains the work of the City of New York.
