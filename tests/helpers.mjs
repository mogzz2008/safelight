import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));

export async function loadSample(name) {
  return new Uint8Array(await readFile(join(root, 'public', 'samples', name)));
}

export async function loadLandmarks() {
  const raw = JSON.parse(await readFile(join(root, 'public', 'data', 'landmarks.json'), 'utf8'));
  return raw;
}
