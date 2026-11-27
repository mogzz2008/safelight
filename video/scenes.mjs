// Demo script. Each scene is narrated segments; `act` runs when that line's voice starts.
export const VOICE = 'en-US-AndrewNeural';
export const RATE = '+8%';

export const scenes = [
  { id: 'hook', extra: 1.2, segs: [
    { text: 'You cropped the address out. The file may not have.', act: async (h) => { await h.sleep(200); } },
    { text: 'Phones still tuck a precise location, a camera serial, even a hidden preview, into the photo itself.', act: (h) => h.hover('#drop') },
    { text: 'Safelight develops those traces here, in your browser. The photo never leaves this device.', act: (h) => h.hover('#privacy-pill') },
  ] },
  { id: 'listing', extra: 2.2, segs: [
    { text: 'The four examples here are synthetic, so no real home is shown. Take this sidewalk listing. It looks harmless.', act: async (h) => { await h.click('.sample[data-sample="listing"]'); await h.waitReport('hidden_location'); await h.sleep(400); await h.blur(); await h.scrollTo('#stage', 0, 1600); } },
    { text: 'But the file still carries a location pin, accurate enough to identify a building.', act: (h) => h.hover('#headline') },
    { text: 'Safelight places it next to Union Square Park, a public plaza, and it will not turn that pin into a street address.', act: async (h) => { await h.blur(); await h.scrollTo('#map-block', -20, 2000); await h.hover('#rangefinder'); } },
  ] },
  { id: 'crop', extra: 1.8, segs: [
    { text: 'Here is a harder case. The address was cropped out of the frame, so the picture itself looks careful and complete.', act: async (h) => { await h.blur(); await h.scrollTo('.sample[data-sample="crop"]', -40, 2200); await h.click('.sample[data-sample="crop"]'); await h.waitReport('hidden_preview'); await h.sleep(280); await h.blur(); await h.scrollTo('#stage', 0, 1800); } },
    { text: 'The file kept a hidden preview of the original scene, including a sample sign that never appears in the crop.', act: async (h) => { await h.blur(); await h.scrollTo('#thumb-block', -30, 2000); await h.hover('#thumb-img'); } },
    { text: 'If you had shared only the cropped picture, that tucked-away preview could still have given the rest away.', act: (h) => h.hover('#thumb-main') },
  ] },
  { id: 'redact', extra: 2.2, segs: [
    { text: 'Cover anything still in the pixels yourself. Choose burn a bar, then drag it across a name or a sign.', act: async (h) => { await h.blur(); await h.scrollTo('#tool-bar', -80, 1800); await h.click('#tool-bar'); await h.scrollTo('#frame', 40, 900); } },
    { text: 'Watch the mask draw live, right over the word on that plant.', act: async (h) => { await h.dragRedact(0.34, 0.82, 0.66, 0.89, 1700); } },
    { text: 'Because you added marks, the clean copy will be re-encoded, so those marks stay in the picture.', act: async (h) => { await h.blur(); await h.scrollTo('#export-note', -90, 2000); await h.hover('#export-note'); } },
    { text: 'Download a clean copy, and the check confirms the hidden data is gone.', act: async (h) => { await h.click('#export-btn'); await h.sleep(400); await h.blur(); await h.scrollTo('#clean-check', -40, 1600); await h.hover('#clean-title'); } },
  ] },
  { id: 'trust', extra: 1.6, segs: [
    { text: 'Everything stays in this browser. There is no account, and no upload.', act: async (h) => { await h.blur(); await h.scrollTo('#trust', 0, 2200); } },
    { text: 'Safelight cannot automatically see faces or street signs in the pixels, so you cover those yourself.', act: (h) => h.hover('.trust-grid article:nth-child(2)') },
    { text: 'And if a photo needs to stay intact as evidence, do not strip it until someone who should decide that says so.', act: (h) => h.hover('.trust-grid article:nth-child(2) li:nth-child(4)') },
  ] },
  { id: 'end', extra: 2.4, segs: [
    { text: 'Safelight. See what your photo still remembers. Then send a copy that does not.', act: (h) => h.endCard() },
  ] },
];
