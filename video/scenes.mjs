// Demo script. Each scene is narrated segments; `act` runs when that line's voice starts.
export const VOICE = 'en-US-AndrewNeural';
export const RATE = '+8%';

export const scenes = [
  { id: 'hook', extra: 1.2, segs: [
    { text: 'You cropped the address out. The file may not have.', act: async (h) => { await h.sleep(200); } },
    { text: 'Phones still tuck a precise location, a camera serial, even a hidden preview, into the photo itself.', act: (h) => h.hover('#drop') },
    { text: 'Safelight develops those traces here, in your browser. The photo never leaves this device.', act: (h) => h.hover('#privacy-pill') },
  ] },
  { id: 'listing', extra: 2.0, segs: [
    { text: 'The four examples here are synthetic, so no real home is shown. Take this sidewalk listing. It looks harmless.', act: async (h) => { await h.click('.sample[data-sample="listing"]'); await h.waitReport('hidden_location'); await h.sleep(400); await h.blur(); await h.scrollTo('#stage', 0, 900); } },
    { text: 'But the file still carries a location pin, accurate enough to identify a building.', act: (h) => h.hover('#headline') },
    { text: 'Safelight places it next to Union Square Park, a public plaza, and it will not turn that pin into a street address.', act: async (h) => { await h.blur(); await h.scrollTo('#map-block', -20, 1100); await h.hover('#rangefinder'); } },
  ] },
  { id: 'crop', extra: 2.2, segs: [
    { text: 'Here is a harder case. The address was cropped out of the frame.', act: async (h) => { await h.blur(); await h.scrollTo('#hero', 0, 800); await h.click('.sample[data-sample="crop"]'); await h.waitReport('hidden_preview'); await h.sleep(300); await h.blur(); await h.scrollTo('#stage', 0, 800); } },
    { text: 'The file kept a hidden preview of the original scene, including a sample sign that never appears in the crop.', act: async (h) => { await h.blur(); await h.scrollTo('#thumb-block', -30, 1100); await h.hover('#thumb-img'); } },
    { text: 'If you had shared only the cropped picture, that tucked-away preview could still have given the rest away.', act: (h) => h.hover('#thumb-main') },
  ] },
  { id: 'export', extra: 1.8, segs: [
    { text: 'Cover anything in the pixels yourself, then download a clean copy.', act: (h) => h.hover('#tool-bar') },
    { text: 'If you have not marked the picture, Safelight keeps the image bits and only cuts out the hidden data.', act: async (h) => { await h.blur(); await h.scrollTo('#export-btn', -80, 900); await h.hover('#export-btn'); } },
    { text: 'The clean copy has no hidden traces.', act: async (h) => { await h.exportClean(); await h.sleep(200); await h.blur(); await h.scrollTo('#clean-check', -40, 700); await h.hover('#clean-title'); } },
  ] },
  { id: 'clean', extra: 1.4, segs: [
    { text: 'And when a file is already clean, Safelight says so, instead of inventing a scare.', act: async (h) => { await h.blur(); await h.scrollTo('#hero', 0, 800); await h.click('.sample[data-sample="clean"]'); await h.waitReport('clean'); await h.sleep(300); await h.blur(); await h.scrollTo('#stage', 0, 800); await h.hover('#headline'); } },
  ] },
  { id: 'trust', extra: 1.6, segs: [
    { text: 'Everything stays in this browser. There is no account, and no upload.', act: async (h) => { await h.blur(); await h.scrollTo('#trust', 0, 1200); } },
    { text: 'Safelight cannot automatically see faces or street signs in the pixels, so you cover those yourself.', act: (h) => h.hover('.trust-grid article:nth-child(2)') },
    { text: 'And if a photo needs to stay intact as evidence, do not strip it until someone who should decide that says so.', act: (h) => h.hover('.trust-grid article:nth-child(2) li:nth-child(4)') },
  ] },
  { id: 'end', extra: 2.4, segs: [
    { text: 'Safelight. See what your photo still remembers. Then send a copy that does not.', act: (h) => h.endCard() },
  ] },
];
