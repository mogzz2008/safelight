# SafeSpace Hacks: Devpost submission pack for **Safelight**

> Status: **built and QA'd locally. NOT pushed, uploaded, or submitted.** Mohammad needs to approve first, after video review.
> Deadline: **Wed Dec 9, 2026, 5:00 PM EST** · https://safespace-hacks.devpost.com/

## Eligibility summary (verified Nov 27, 2026 from the official overview, rules, and schedule pages)

- **Who:** Entrants must be **students at a recognized educational institution** and **above the legal age of majority** in their country of residence (**18 in New York**). This is any enrolled student 18+, **not** high-school-only and **not** team-only. Companies and professional organizations are excluded. Organizers and judges may not enter competing projects. All countries except the standard exceptions, so the **US is eligible**. Solo and team entries are welcome; each member must be eligible.
- **Mohammad:** enrolled student (confirmed) and 18+ / age of majority in NY (confirmed). Solo entry is allowed.
- **Entry:** free. Online. **Cash prize:** **$280** to one 1st-place winner (SafeSpace Grand Prize). 2nd, 3rd, and three runners-up are honorary recognition only — no cash or merchandise.
- **Deadline (Devpost schedule governs, as the rules state):** submissions close **Wed Dec 9, 2026, 5:00 PM EST**. Judging: Thu Dec 10, 9:00 AM EST through Mon Dec 14, 5:00 PM EST. Winners announced Tue Dec 15, 9:00 AM EST. *(The overview and rules body still mention a stale November 22 submit date and November 23–25 judging/results. The official [schedule](https://safespace-hacks.devpost.com/details/dates) is December 9 / 10–14 / 15, and the rules say the Devpost schedule governs deadlines.)*
- **Theme / tracks:** no separate tracks. Build a working prototype that helps people, communities, or systems stay safer (cybersecurity, privacy, scam awareness, safer communities, emergency readiness, trustworthy information, and similar). Name the intended user, the situation or risk, and the practical improvement.
- **Judging (four equally weighted criteria, scored 1–5):** Safety Benefit · Practical Functionality · Trust & Responsible Design · Clarity & User Experience. Ties: Safety Benefit, then Practical Functionality, then comparative review.
- **Required:** completed Devpost project page (name, short pitch, all team members); explanation of the problem, solution, technologies, challenges, and what you learned; a working demo link, downloadable build, or recorded walkthrough with simple setup instructions; screenshots; a source-code or project-file link plus credits for libraries, datasets, assets, AI assistance, and pre-existing work. Include **one example of the safer outcome** and **one limitation**. Use synthetic examples. Do not expose private data, credentials, or live vulnerabilities. A short demo video of **about 2–3 minutes is encouraged but optional**.
- **Video:** `demo.mp4` runs **1:48.5** (within the requested ~1:30–2:00 punchy cut; the 2–3 minute length is encouraged, not required). TTS narration is not restricted.

## Links (to fill in after approval)

- Live demo: `https://mogzz2008.github.io/safelight/` *(after GitHub Pages deploy of `public/`)*
- Repo: `https://github.com/mogzz2008/safelight`
- Video: YouTube link *(after upload of `demo.mp4`)*

---
## Paste-ready Devpost copy

**Project name:** Safelight

**Tagline (elevator pitch):** See what your photo still remembers. Then send a copy that does not.

**Built with:** javascript, html5, css3, canvas, web-audio-api, exif, jpeg, github-pages

### Inspiration

The message you hesitate to click gets most of the attention. The photo you are about to share is just as easy to get wrong. You crop an address out of a listing, or a sign out of the edge of a frame, and the file can still remember exactly where the camera was standing, which phone took it, or what used to sit just outside the crop — tucked into metadata, or into a hidden preview. Most tools that “clean” a photo want you to upload it. We wanted a last look that happens on the device, explains itself, and stays honest about what it cannot see.

### What it does

- **Inspect:** drop, paste, or choose a JPEG, PNG, or WebP. In a moment the file is “developed” in a darkroom view: a verdict, named traces, and a 60 fps safelight atmosphere. Nothing is uploaded. There is no account and no server.
- **Location, without a street address:** if the file still carries GPS, Safelight shows a precise coordinate on a rangefinder and names nearby **public landmarks** from official NYC Parks data (plus a short list of well-known public places). It will not reverse-geocode the pin into a street address, because that would make a leak more explicit.
- **Hidden preview:** many cameras tuck a smaller JPEG into the metadata. If you cropped later, that preview can still show the original scene. Safelight puts the preview and the visible crop side by side.
- **Device and identity traces:** camera make and model, software, timestamps, author, copyright, comments, and serial numbers, each explained in plain language.
- **Redact and export:** burn a bar or diffuse details in the pixels yourself, then download a clean copy. Without marks, a JPEG is stripped losslessly (the picture bits are kept). With marks, the copy is re-encoded so they stay put. A clean-copy check re-scans the new file and reports whether any traces remain.
- **Four synthetic examples** are included so a judge can try the full workflow without using a personal photo. GPS pins, if any, are planted on public plazas. The yard-sale sign uses the fake address “12 Demo Court,” marked SAMPLE.

**Safer outcome (one example):** a sidewalk-listing photo still had a GPS pin at Union Square Park, accurate enough to identify a building. After Safelight, the clean copy has no GPS, no hidden preview, and no identifying metadata.

**Limitation (one example):** Safelight cannot automatically find faces, license plates, documents, or street signs in the pixels. Visual clues can still give a location away. Use the burn or diffuse tools for those, and do not treat a clean copy as a guarantee of anonymity. If a photo needs to stay intact as legal evidence, do not strip it until someone who should decide that says so.

### How we built it

A zero-backend static web app in vanilla JS ES modules, with no frameworks and no runtime dependencies.

- A from-scratch **EXIF / JPEG / PNG / WebP parser** and a **lossless JPEG metadata stripper** that keeps color-critical segments (JFIF, ICC, Adobe APP14) and drops personal APPn and comment segments.
- An **explainable findings engine** (no opaque score): hidden location, hidden preview, identity traces, or routine device details, each with a reason.
- A **rangefinder** visualization and a bundled gazetteer of official NYC Parks Properties centroids (dataset `enfh-gkve`, retrieved November 27, 2026) plus well-known public landmarks. Nearest-landmark language is distance and place name only — never a street address.
- **On-image redaction**, 60 fps darkroom atmosphere (canvas bloom, dust, grain), and Web Audio cues with a mute toggle (M) remembered locally.
- GitHub Pages deploys `public/` via `.github/workflows/pages.yml`.

### Challenges we ran into

- **Being useful without making a leak worse.** Showing a precise pin is the point; printing a street address would be a new risk. We only orient against public landmarks and say so in the UI.
- **Lossless versus redacted exports.** A metadata-only strip should not re-encode the picture. A burn mark has to be baked in. The app picks the path and explains which one it used.
- **Thumbnails that outlive the crop.** The “crop that was not enough” example is a real EXIF thumbnail of the uncropped synthetic scene, not a mock overlay.

### Accomplishments that we're proud of

- A complete inspect-and-clean workflow that runs offline after load, with zero network requests after the page is served.
- Responsible defaults: no uploads, no reverse geocoding to an address, honest limits, and a warning not to strip evidence.
- QA: 19 unit and data tests, ESLint with 0 warnings, and 23 headless-Chrome end-to-end checks (desktop, tablet, mobile, reduced motion, privacy policy copy, zero console errors).

### What we learned

Privacy tools earn trust when they are specific about what they found, what they left alone, and what they cannot see. A confident “all clear” on metadata is not the same as a photo that reveals nothing in its pixels.

### What's next for Safelight

HEIC support (or a clearer in-app export path), optional manual map confirmation without an address lookup, and a share-sheet shortcut so a photo can be checked before it leaves the phone.

### Credits and limitations

English UI. JPEG, PNG, and WebP only; iPhone HEIC and PDF are not scanned (export a JPEG first). Landmark coverage is densest in New York City; other regions have fewer public points. Hours and temporary closures are not included. Canvas re-encoding (when you redact) is slightly lossy. Safelight is a prototype, not a guarantee of anonymity and not a substitute for advice about legal evidence. Official Parks data remains the work of the City of New York. Sample photos are synthetic illustrations. Code: MIT. AI assistance was used while building and documenting the project; all source, tests, and the demo were reviewed and run locally.

---
## Video narration script (as recorded in demo.mp4, en-US-AndrewNeural +8%)

See `video/scenes.mjs`. Scenes: hook → sidewalk listing and rangefinder → hidden preview on the cropped photo → live burn-a-bar redaction and re-encoded clean copy → trust and limits → end card. Runtime **1:48.5**.

## Screenshots (`docs/screenshots/`)

01-hero · 02-listing-verdict · 03-listing-rangefinder · 04-listing-clean-copy · 05-crop-hidden-preview · 06-device-traces · 07-already-clean · 08-trust · 09-mobile-hero · 10-mobile-listing · 11-tablet-crop · 12-crop-redaction

## Pre-submit checklist

- [x] Rules verified (overview, rules, and official schedule): student, 18+, solo OK, US OK, cash prize, deadline Dec 9
- [x] Mohammad is an enrolled student and 18+ (age of majority in NY)
- [x] `npm run check`: lint 0 warnings · 20/20 unit · 29/29 browser checks
- [x] demo.mp4: 1280×720, 30 fps, H.264 High yuv420p, AAC 48 kHz stereo, 1:48.5, 0 decode errors, end card held through the last frame
- [ ] (approval) Create GitHub repo `safelight`, push, and enable Pages from `public/` (workflow included)
- [ ] (approval) Upload demo.mp4 to YouTube (public or unlisted)
- [ ] (approval) Register on safespace-hacks.devpost.com and submit with the copy above, screenshots, repo, demo and video links; team = Mohammad (solo). Keep judging links working through December 14, 2026.
