// Compose une track entière, modifiable ensuite clip par clip sur les 8 bandes.
import { newProject, uid } from './state.js';
import { STYLES, NOTE_NAMES, FACTORY } from './presets.js';
import { rng } from './dsp.js';

const MINOR = [0, 2, 3, 5, 7, 8, 10];
const PROGS = [[0, 5, 2, 6], [0, 5, 3, 4], [0, 2, 6, 5], [0, 3, 5, 6], [0, 6, 5, 4]]; // degrés d'accords, un par mesure
// Rythmes de mélodie en doubles croches [position, durée] sur une mesure
const RHYTHMS = [
  [[0, 3], [3, 3], [6, 2], [8, 3], [11, 3], [14, 2]], [[0, 2], [2, 2], [4, 3], [8, 2], [10, 2], [12, 4]],
  [[0, 3], [4, 2], [6, 3], [10, 2], [12, 2], [14, 2]], [[0, 4], [4, 2], [6, 2], [8, 4], [12, 2], [14, 2]],
  [[0, 3], [3, 3], [6, 3], [9, 3], [12, 4]],
];
const SECTIONS = {
  complete: {
    raw: [['Intro', 16, 'intro'], ['Entrée', 16, 'groove'], ['Break', 16, 'break'], ['Montée', 8, 'build'], ['Climax', 32, 'drop'], ['Pont', 8, 'mid'], ['Second break', 8, 'break'], ['Montée', 8, 'build'], ['Climax final', 32, 'drop2'], ['Sortie', 16, 'outro']],
    hardcore: [['Intro', 16, 'intro'], ['Entrée', 16, 'groove'], ['Break', 16, 'break'], ['Montée', 8, 'build'], ['Drop', 32, 'drop'], ['Pont', 16, 'mid'], ['Second break', 16, 'break'], ['Montée', 8, 'build'], ['Drop final', 32, 'drop2'], ['Sortie', 16, 'outro']],
    uptempo: [['Intro', 16, 'intro'], ['Entrée', 16, 'groove'], ['Break', 16, 'break'], ['Montée', 8, 'build'], ['Drop', 32, 'drop'], ['Pont', 16, 'mid'], ['Second break', 16, 'break'], ['Montée', 8, 'build'], ['Drop final', 48, 'drop2'], ['Sortie', 16, 'outro']],
  },

};
const SHORT = [['Intro', 8, 'intro'], ['Break', 8, 'break'], ['Montée', 4, 'build'], ['Drop', 16, 'drop'], ['Pont', 4, 'mid'], ['Montée', 4, 'build'], ['Drop final', 16, 'drop2'], ['Sortie', 8, 'outro']];

export function generateTrack({ style = 'raw', key = 5, bpm, size = 'complete', seed = 1 } = {}) {
  const st = STYLES[style], r = rng(seed * 7919 + key * 31 + style.length), pick = a => a[Math.floor(r() * a.length)];
  const p = newProject();
  Object.assign(p, { style, key, bpm: bpm || st.bpm, name: `${st.name} en ${NOTE_NAMES[key]} mineur n°${seed}` });
  const T = p.tracks, sections = size === 'courte' ? SHORT : SECTIONS.complete[style];
  const prog = pick(PROGS);
  const deg = (d, base) => base + key + MINOR[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
  // Transposition de kick au plus près, entre -5 et +6 demi-tons
  const kickPool = [...FACTORY.values()].filter(s => s.kind === 'kick' && s.style === style && s.p.len > 0.2);
  const kA = pick(kickPool), kB = pick(kickPool.filter(k => k !== kA));
  const short = { raw: 'kick:tok', hardcore: 'kick:double', uptempo: 'kick:rafale' }[style];
  const semi = (k, d) => { let s = (key + MINOR[((d % 7) + 7) % 7] - k.p.tail) % 12; if (s < -5) s += 12; if (s > 6) s -= 12; return s < -5 ? s + 12 : s; };

  const clip = (track, bar, bars, sound, notes, loop, extra = {}) => {
    T[track].clips.push({ id: uid('c'), type: 'notes', sound, start: bar * 4, len: bars * 4, loop, notes, gain: 1, fadeIn: 0, fadeOut: 0, sweep: null, ...extra });
  };

  // Mélodie principale : 4 mesures, question puis réponse
  const rh = [pick(RHYTHMS), pick(RHYTHMS)], lead = [];
  let cur = 7 + prog[0];
  for (let bar = 0; bar < 4; bar++) {
    const root = prog[bar], tones = [root, root + 2, root + 4, root + 7, root + 9];
    for (const [i, [pos, dur]] of rh[bar % 2].entries()) {
      if (pos % 8 === 0) cur = tones.reduce((a, b) => (Math.abs(b - cur + (r() - 0.5)) < Math.abs(a - cur) ? b : a));
      else cur += pick([-1, 1, 1, -2, 2, i % 2 ? 0 : 1]);
      cur = Math.max(3, Math.min(13, cur));
      lead.push({ t: bar * 4 + pos / 4, d: dur / 4 * 0.92, n: deg(cur, 60), v: pos % 8 === 0 ? 1 : 0.85 });
    }
  }
  if (r() < 0.7) lead.at(-1).n = deg(prog[3] + 4 > 9 ? prog[3] : prog[3] + 4, 60);
  const chords = prog.flatMap((d, bar) => [0, 2, 4].map(k => ({ t: bar * 4, d: 3.95, n: deg(d + k, d > 3 ? 36 : 48), v: 0.8 })));
  const pluck = prog.flatMap((d, bar) => Array.from({ length: 8 }, (_, i) => ({ t: bar * 4 + i / 2, d: 0.4, n: deg(d + [0, 2, 4, 7, 4, 2, 4, 9][i], 48), v: i % 2 ? 0.7 : 0.9 })));

  // Kicks : quatre temps, puis variantes mélodiques et roulements
  const four = (k, bars, melodic) => Array.from({ length: bars * 4 }, (_, i) => ({ t: i, d: 1, n: 60 + (melodic ? semi(k, prog[(i >> 2) % 4]) : semi(k, 0)), v: 1 }));
  const kickMain = k => {
    const n = four(k, 4, true), d = semi(k, prog[3]);
    if (style === 'raw') n.push({ t: 7.5, d: 0.5, n: 60 + semi(k, prog[1]), v: 0.9 }, { t: 14.5, d: 0.5, n: 60 + d, v: 0.9 }, { t: 15.5, d: 0.5, n: 60 + d + 2, v: 0.9 });
    else if (style === 'hardcore') n.push({ t: 7.5, d: 0.5, n: 60 + semi(k, prog[1]), v: 0.9 }, { t: 15.25, d: 0.25, n: 60 + d, v: 0.85 }, { t: 15.5, d: 0.25, n: 60 + d, v: 0.9 }, { t: 15.75, d: 0.25, n: 60 + d, v: 0.95 });
    else n.push({ t: 3.5, d: 0.5, n: 60 + semi(k, prog[0]), v: 0.95 }, { t: 7.5, d: 0.5, n: 60 + semi(k, prog[1]), v: 0.95 }, { t: 11.5, d: 0.5, n: 60 + semi(k, prog[2]), v: 0.95 },
      { t: 14.5, d: 0.5, n: 60 + d, v: 0.95 }, { t: 15.25, d: 0.25, n: 60 + d + 1, v: 0.9 }, { t: 15.5, d: 0.25, n: 60 + d + 2, v: 0.95 }, { t: 15.75, d: 0.25, n: 60 + d + 3, v: 1 });
    return n.sort((a, b) => a.t - b.t);
  };
  const roll = (bars, slot) => { // roulement qui accélère : noires, croches, doubles
    const out = [], total = bars * 4;
    for (let t = 0; t < total;) { const k = t / total, d = k < 0.5 ? 1 : k < 0.75 ? 0.5 : 0.25; out.push({ t, d, n: slot, v: 0.45 + 0.55 * k }); t += d; }
    return out;
  };
  const hats = (dense, clap) => {
    const n = [];
    for (let b = 0; b < 4; b++) {
      n.push({ t: b + 0.5, d: 0.5, n: 1, v: 0.9 });
      if (dense) for (const q of [0, 0.25, 0.75]) n.push({ t: b + q, d: 0.25, n: 0, v: q ? 0.55 : 0.4 });
      if (clap && b % 2) n.push({ t: b, d: 0.5, n: 3, v: 0.9 });
      if (dense) n.push({ t: b, d: 1, n: 2, v: 0.45 });
    }
    return n;
  };
  const bass = prog.flatMap((d, bar) => [0, 1, 2, 3].map(b => ({ t: bar * 4 + b + 0.5, d: 0.44, n: deg(d, d > 3 ? 24 : 36), v: 0.9 })));
  const scr = seedShift => { // appels de screech en fin de phrase
    const n = [], pats = [[[0, 1.4], [1.5, 0.4], [2, 0.9], [3, 0.9]], [[0.5, 0.4], [1, 0.9], [2.5, 1.3]], [[0, 0.7], [0.75, 0.7], [1.5, 0.4], [2, 1.8]], [[0, 0.4], [0.5, 0.4], [1.5, 1.2], [3, 0.45], [3.5, 0.45]]];
    for (let b = 0; b < 4; b++) for (const [i, [t, d]] of pats[(seedShift + b) % pats.length].entries()) n.push({ t: b * 4 + t, d, n: deg(prog[b] + [0, 7, 4, 2, 7][i], prog[b] > 3 ? 48 : 60), v: 0.9 });
    return n;
  };
  const sh = Math.floor(r() * 4), leadSnd = { raw: pick(['syn:supersaw', 'syn:hymne']), hardcore: pick(['syn:hoover', 'syn:supersaw']), uptempo: pick(['syn:supersaw', 'syn:hoover']) }[style];
  const scrSnd = { raw: ['syn:screech', 'syn:hurlement'], hardcore: ['syn:acide', 'syn:scie'], uptempo: ['syn:scie', 'syn:hurlement'] }[style];
  const one = (n, t = 0, d = 1) => [{ t, d, n, v: 1 }];

  let bar = 0;
  for (const [name, bars, kind] of sections) {
    p.markers.push({ beat: bar * 4, name });
    const crash = () => clip(6, bar, 1, 'smp:crash909', one(60, 0, 4), 4, { gain: 0.7 });
    const boom = () => clip(6, bar, 2, 'smp:impact', one(60, 0, 8), 8, { gain: 0.8 });
    const fill = Math.min(bars, 8);
    if (kind === 'intro' || kind === 'outro') {
      const k = kind === 'intro' ? kA : kB;
      clip(0, bar, bars, k.id, four(k, 1), 4);
      if (kind === 'intro') { clip(1, bar + bars / 2, bars / 2, 'kit:909', hats(false, true), 4); clip(2, bar + bars / 2, bars / 2, 'syn:reverse', bass, 16, { gain: 0.8 }); }
      else { clip(1, bar, bars / 2, 'kit:909', hats(true, true), 4); clip(5, bar, bars, 'syn:nappe', chords, 16, { gain: 0.6, fadeOut: bars * 3 }); }
      crash();
    } else if (kind === 'groove') {
      clip(0, bar, bars, kA.id, kickMain(kA), 16); clip(1, bar, bars, 'kit:909', hats(true, true), 4); clip(2, bar, bars, 'syn:reverse', bass, 16);
      clip(3, bar + bars / 2, bars / 2, scrSnd[0], scr(sh), 16, { gain: 0.7 }); crash();
    } else if (kind === 'break') {
      boom(); clip(5, bar, bars, r() < 0.5 ? 'syn:nappe' : 'syn:choeur', chords, 16, { fadeIn: 2 });
      clip(5, bar, bars / 2, 'syn:piano', pluck, 16, { gain: 0.75 });
      clip(4, bar + bars / 2, bars / 2, leadSnd, lead, 16, { gain: 0.8, sweep: [900, 9000] });
    } else if (kind === 'build') {
      clip(1, bar, bars, 'kit:909', roll(bars, 5), bars * 4, { gain: 0.8 });
      clip(6, bar, bars, 'syn:bruit', one(60, 0, bars * 4), bars * 4, { fadeIn: bars * 3, sweep: [300, 14000], gain: 0.55 });
      clip(4, bar, bars, leadSnd, lead, 16, { gain: 0.75, sweep: [9000, 700] });
      clip(6, bar + bars - 1, 1, 'smp:revcym', one(60, 0.5, 3.5), 4, { gain: 0.8 });
    } else if (kind === 'drop' || kind === 'drop2') {
      const k = kind === 'drop' ? kA : kB, half = bars / 2;
      crash(); boom();
      clip(0, bar, bars, k.id, kickMain(k), 16);
      clip(1, bar, bars, 'kit:909', hats(true, true), 4);
      if (kind === 'drop') {
        clip(3, bar, half, scrSnd[0], scr(sh), 16); clip(4, bar + half, half, leadSnd, lead, 16); clip(5, bar + half, half, 'syn:nappe', chords, 16, { gain: 0.55 });
      } else {
        clip(4, bar, half, leadSnd, lead, 16); clip(5, bar, half, 'syn:nappe', chords, 16, { gain: 0.55 });
        clip(3, bar + half, bars - half, scrSnd[1], scr(sh + 1), 16); clip(4, bar + half + (bars - half) / 2, (bars - half) / 2, leadSnd, lead, 16, { gain: 0.85 });
      }
      clip(6, bar + bars - fill / 4, fill / 4, 'syn:bruit', one(60, 0, fill), fill, { fadeIn: fill * 0.8, sweep: [500, 12000], gain: 0.4 });
    } else if (kind === 'mid') {
      boom(); clip(0, bar, bars, short, four(FACTORY.get(short), 1), 4); clip(1, bar, bars, 'kit:909', hats(false, true), 4);
      clip(3, bar, bars, scrSnd[1], scr(sh + 2), 16, { gain: 0.85 }); clip(2, bar, bars, 'syn:gronde', bass, 16, { gain: 0.8 });
    }
    bar += bars;
  }
  p.loop = { on: false, a: 0, b: 16 };
  const mix = [0.95, 0.74, 0.55, 0.66, 0.62, 0.76, 0.66, 0.8];
  T.forEach((t, i) => { t.vol = mix[i]; });
  Object.assign(T[2].fx, { duck: 0.85 });
  Object.assign(T[3].fx, { low: -14, reverb: 0.18, delay: 0.12, duck: 0.6 });
  Object.assign(T[4].fx, { low: -12, high: 2, reverb: 0.28, delay: 0.22, duck: 0.65 });
  Object.assign(T[5].fx, { low: -10, reverb: 0.35, duck: 0.75 });
  Object.assign(T[6].fx, { reverb: 0.25, duck: 0.4 });
  Object.assign(T[7].fx, { low: -10, reverb: 0.2, delay: 0.15, duck: 0.3 });
  return p;
}
