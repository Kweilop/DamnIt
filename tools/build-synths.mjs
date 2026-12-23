// Convertit le dossier « Synths_originaux » (un sous-dossier par son, une note par fichier) en sons de l'application.
// Le son n'est pas retouché : seul un volume de lecture (gain) est calculé, pour que tous paraissent aussi forts.
// Usage : node tools/build-synths.mjs <dossier Synths_originaux>
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { filter } from '../src/js/dsp.js';
const src = process.argv[2], out = new URL('../src/assets/synths/', import.meta.url).pathname;
const NOTES = ['E', 'F', 'F-diese', 'G', 'G-diese', 'A', 'A-diese', 'B'];
// Note MIDI réelle du fichier « E » de chaque son
const LOW = { Lead_2_Hoover: 52, Lead_3_Stab_Gabber: 52, Basse_4_Roulante: 40 }, FAMILY = { Screeches: ['screech', 64], Leads: ['lead', 64], Basses: ['basse', 28] };
const loudness = file => {
  const b = readFileSync(file), at = b.indexOf('data') + 8, nc = b.readUInt16LE(22), n = (b.length - at) / 2 / nc; let e = 0;
  for (let c = 0; c < nc; c++) { const x = Float32Array.from({ length: n }, (_, i) => b.readInt16LE(at + (i * nc + c) * 2) / 32768); filter(filter(x, 'hs', 1500, 0.7, 4), 'hp', 60, 0.6); for (const v of x) e += v * v / n / nc; }
  return Math.sqrt(e);
};
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const index = [];
for (const [dir, [cat, base]] of Object.entries(FAMILY)) for (const k of readdirSync(join(src, dir)).sort()) {
  const id = k.toLowerCase(), low = LOW[k] ?? base, notes = NOTES.map((_, i) => low + i); let loud = 0;
  NOTES.forEach((n, i) => {
    const f = `${out}${id}_${low + i}.wav`;
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(src, dir, k, `${k}_${n}.wav`), '-ar', '44100', '-c:a', 'pcm_s16le', '-map_metadata', '-1', '-fflags', '+bitexact', f]);
    loud += loudness(f) / NOTES.length;
  });
  // Terror est très aigu : un peu plus bas que les autres
  const gain = +(Math.min(0.9, 0.26 / loud) * (k === 'Screech_4_Terror' ? 0.75 : 1)).toFixed(2);
  index.push({ id, name: k.replace(/_\d_/, ' ').replaceAll('_', ' '), cat, notes, gain }); console.log(id, low, gain);
}
writeFileSync(out + 'index.json', JSON.stringify(index, null, 1));
