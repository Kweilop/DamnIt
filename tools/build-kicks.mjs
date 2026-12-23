// Convertit les dossiers « Kicks_originaux » et « Kicks_signature » (un sous-dossier par kick, une note par fichier) en sons de l'application.
// Pour remplacer les kicks : relancer avec d'autres dossiers de même forme.
// Usage : node tools/build-kicks.mjs <dossier Kicks_originaux> <dossier Kicks_signature>
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const [orig, sign] = process.argv.slice(2), out = new URL('../src/assets/kicks/', import.meta.url).pathname;
const MIDI = { E: 28, F: 29, 'F-diese': 30, G: 31, 'G-diese': 32, A: 33, 'A-diese': 34, B: 35 };
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const index = [];
const packs = [[orig, 'Rawstyle', 'raw'], [orig, 'Hardcore', 'hardcore'], [orig, 'Uptempo', 'uptempo'], ...['Scie', 'Cogneur', 'Massif', 'Hache'].map(f => [sign, f, 'signature'])];
for (const [src, dir, style] of packs)
  for (const k of readdirSync(join(src, dir)).sort()) {
    const id = k.toLowerCase(), notes = [];
    for (const [n, m] of Object.entries(MIDI)) {
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(src, dir, k, `${k}_${n}.wav`), '-ac', '1', '-ar', '44100', '-c:a', 'pcm_s16le', '-map_metadata', '-1', '-fflags', '+bitexact', `${out}${id}_${m}.wav`]);
      notes.push(m);
    }
    index.push({ id, name: style === 'signature' ? `${dir} ${k.split('_').slice(2).join(' ').toLowerCase().replace('metal', 'métal')}` : k.split('_').slice(2).join(' '), style, notes, root: 29 });
  }
writeFileSync(out + 'index.json', JSON.stringify(index, null, 1)); console.log(index.length, 'kicks');
