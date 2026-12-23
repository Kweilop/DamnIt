// Prépare les sons fournis avec l'application à partir des banques CC0.
// Usage : node tools/build-assets.mjs <dossier MckSamplePacks> <dossier AKWF>
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [mck, akwf] = process.argv.slice(2);
const out = new URL('../src/assets/', import.meta.url).pathname;
mkdirSync(out + 'samples', { recursive: true });

const SAMPLES = {
  hatc909: ['TR8/HATS/008_909_Closed_HiHat', 0.25], hato909: ['TR8/HATS/007_909_Open_HiHat', 0.6],
  hatc606: ['TR8/HATS/014_606_Closed_HiHat', 0.2], hato606: ['TR8/HATS/013_606_Open_HiHat', 0.5],
  ride909: ['TR8/HATS/026_909_Ride_Cymbal', 1.2], crash909: ['TR8/HATS/020_909_Crash_Cymbal', 1.7],
  clap909: ['TR8/PERC/019_909_Hand_Clap', 0.6], clap808: ['TR8/PERC/017_808_Hand_Clap', 0.6],
  snare909: ['TR8/SD/006_909_Snare_Drum_2', 0.5], snareatk: ['TR8/SD/011_909_AttackSD_1', 0.5],
  snare707: ['TR8/SD/009_707_Snare_Dum_2', 0.4], rim909: ['TR8/PERC/009_909_Rim_Shot', 0.2],
  tomlow: ['TR8/TOMS/010_909_Low_Tom', 0.7], tomhigh: ['TR8/TOMS/012_909_High_Tom', 0.6],
  cowbell: ['TR8/PERC/033_808_Cowbell', 0.4], whistle: ['TR8/PERC/030_727_Long_Whistle', 0.7],
  kick909a: ['TR8/BD/004_909_Bass_Drum_1', 0.6], kick909b: ['TR8/BD/012_909_AttackBD_1', 0.6],
  kick808: ['TR8/BD/007_808_Bass_Drum_Long_1', 1.4], revcym: ['DR5/FX/017_Reverse_Cymbal', 1.7],
  storm: ['DR5/FX/009_Storm', 1.7], gong: ['DR5/FX/003_Gong', 1.7],
};
for (const [id, [file, dur]] of Object.entries(SAMPLES)) {
  const af = 'silenceremove=start_periods=1:start_threshold=-60dB,' +
    `atrim=0:${dur},afade=t=out:st=${dur - 0.03}:d=0.03`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(mck, file + '.wav'), '-af', af,
    '-ac', '1', '-ar', '44100', '-c:a', 'pcm_s16le', '-map_metadata', '-1', '-fflags', '+bitexact',
    `${out}samples/${id}.wav`]);
}

const WAVES = { distorted: ['Distordue', 7], fmsynth: ['FM', 6], hvoice: ['Voix', 6], bitreduced: ['8 bits', 4],
  vgame: ['Console', 4], overtone: ['Harmonique', 4], eguitar: ['Guitare', 3], eorgan: ['Orgue', 3], raw: ['Brute', 4] };
const waves = [];
for (const [dir, [label, count]] of Object.entries(WAVES)) {
  const folder = join(akwf, 'AKWF_' + dir);
  const files = readdirSync(folder).filter(f => f.endsWith('.wav')).sort();
  for (let k = 0; k < count; k++) {
    const buf = readFileSync(join(folder, files[Math.floor(k * files.length / count)]));
    const at = buf.indexOf('data') + 8;
    const n = Math.min(600, (buf.length - at) >> 1);
    const x = Array.from({ length: n }, (_, i) => buf.readInt16LE(at + i * 2) / 32768);
    const re = [0], im = [0];
    for (let h = 1; h <= 160; h++) {
      let a = 0, b = 0;
      for (let i = 0; i < n; i++) { const w = 2 * Math.PI * h * i / n; a += x[i] * Math.cos(w); b += x[i] * Math.sin(w); }
      re.push(+(a * 2 / n).toFixed(4)); im.push(+(b * 2 / n).toFixed(4));
    }
    waves.push({ id: `akwf_${dir}_${k + 1}`, name: `${label} ${k + 1}`, re, im });
  }
}
writeFileSync(out + 'waves.json', JSON.stringify(waves));
console.log(Object.keys(SAMPLES).length, 'samples,', waves.length, 'ondes');
