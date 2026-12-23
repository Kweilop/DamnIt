// Sons d'usine : kicks, synthés, batterie. Chaque son : { id, name, kind, ... }
import { KICK_DEFAULT } from './dsp.js';

const K = (id, name, style, p) => ({ id: 'kick:' + id, name, kind: 'kick', style, p: { ...KICK_DEFAULT, ...p } });

export const KICKS = [
  K('rempart', 'Rempart', 'raw', { tail: 30, len: 0.38, punch: 420, pdecay: 0.024, gap: 0.55, drive: 22, stages: 4, tone: 1300, res: 14, scream: 0.25, screamf: 1100, crunch: 0.15, sub: 0.45, bright: 6 }),
  K('griffe', 'Griffe', 'raw', { tail: 30, len: 0.38, punch: 520, pdecay: 0.022, gap: 0.6, drive: 13, stages: 4, tone: 1100, res: 13, scream: 0.6, screamf: 1700, crunch: 0.25, sub: 0.75, slide: -1 }),
  K('beton', 'Béton', 'raw', { tail: 29, len: 0.4, punch: 360, pdecay: 0.03, gap: 0.4, drive: 20, stages: 4, mode: 'tube', tone: 800, res: 12, scream: 0.1, crunch: 0.1, sub: 0.6, bright: 6 }),
  K('hangar', 'Hangar', 'raw', { tail: 30, len: 0.39, punch: 460, pdecay: 0.026, gap: 0.7, drive: 11, stages: 4, mode: 'hard', tone: 900, res: 10, scream: 0.35, screamf: 800, crunch: 0.45, sub: 0.75 }),
  K('morsure', 'Morsure', 'raw', { tail: 32, len: 0.3, punch: 640, pdecay: 0.018, gap: 0.35, drive: 16, stages: 4, mode: 'fold', tone: 1400, res: 8, scream: 0.4, screamf: 2200, crunch: 0.1, sub: 0.4, bright: 3 }),
  K('tok', 'Tok sec', 'raw', { tail: 30, len: 0.18, punch: 700, pdecay: 0.02, click: 0.7, gap: 0.1, drive: 18, stages: 4, tone: 1000, res: 9, scream: 0, crunch: 0, sub: 0.2, bright: 7 }),
  K('bomber', 'Bomber', 'hardcore', { tail: 31, len: 0.34, punch: 400, pdecay: 0.034, gap: 0, drive: 26, stages: 3, mode: 'hard', tone: 900, res: 8, scream: 0, crunch: 0.15, sub: 0.3, bright: 8 }),
  K('rotterdam', 'Rotterdam', 'hardcore', { tail: 32, len: 0.33, punch: 330, pdecay: 0.042, gap: 0, drive: 30, stages: 3, mode: 'tanh', tone: 700, res: 9, scream: 0, crunch: 0.3, sub: 0.25, bright: 9 }),
  K('usine', 'Usine', 'hardcore', { tail: 31, len: 0.34, punch: 520, pdecay: 0.03, gap: 0.15, drive: 15, stages: 4, mode: 'hard', tone: 800, res: 12, scream: 0.3, screamf: 1400, crunch: 0.6, sub: 0.75 }),
  K('acier', 'Acier', 'hardcore', { tail: 33, len: 0.32, punch: 600, pdecay: 0.028, gap: 0.1, drive: 12, stages: 3, mode: 'fold', tone: 1200, res: 12, scream: 0.35, screamf: 1900, crunch: 0.2, sub: 0.35 }),
  K('cave', 'Cave', 'hardcore', { tail: 28, len: 0.42, punch: 300, pdecay: 0.045, gap: 0, drive: 20, stages: 3, mode: 'tube', tone: 300, res: 14, scream: 0, crunch: 0.35, sub: 0.55, bright: 5 }),
  K('double', 'Coup court', 'hardcore', { tail: 33, len: 0.17, punch: 500, pdecay: 0.026, click: 0.6, gap: 0, drive: 22, stages: 3, tone: 900, res: 8, scream: 0, crunch: 0.2, sub: 0.2, bright: 6 }),
  K('sirene', 'Sirène', 'uptempo', { tail: 36, len: 0.28, punch: 800, pdecay: 0.022, gap: 0, drive: 22, stages: 5, mode: 'hard', tone: 1500, res: 15, scream: 0.8, screamf: 2400, crunch: 0.2, sub: 0.75, bright: 3 }),
  K('perceuse', 'Perceuse', 'uptempo', { tail: 35, len: 0.27, punch: 950, pdecay: 0.017, gap: 0, drive: 26, stages: 5, mode: 'fold', tone: 1900, res: 12, scream: 0.6, screamf: 2900, crunch: 0.35, sub: 0.3, bright: 2 }),
  K('terreur', 'Terreur', 'uptempo', { tail: 34, len: 0.28, punch: 700, pdecay: 0.026, gap: 0, drive: 24, stages: 4, mode: 'hard', tone: 1000, res: 14, scream: 0.4, screamf: 1500, crunch: 0.7, sub: 0.75, bright: 4 }),
  K('marteau', 'Marteau', 'uptempo', { tail: 33, len: 0.26, punch: 560, pdecay: 0.03, gap: 0, drive: 18, stages: 3, mode: 'tanh', tone: 650, res: 14, scream: 0.15, crunch: 0.4, sub: 0.45 }),
  K('piep', 'Piep', 'uptempo', { tail: 40, len: 0.27, punch: 1200, pdecay: 0.02, gap: 0, drive: 18, stages: 5, mode: 'tanh', tone: 2300, res: 19, scream: 1, screamf: 3300, crunch: 0, sub: 0.75, slide: 2, bright: 1 }),
  K('rafale', 'Rafale', 'uptempo', { tail: 36, len: 0.13, punch: 900, pdecay: 0.018, click: 0.7, gap: 0, drive: 22, stages: 4, mode: 'hard', tone: 1400, res: 10, scream: 0.3, crunch: 0.3, sub: 0.15 }),
];

const SM = (id, name, cat) => ({ id: 'smp:' + id, name, kind: 'sample', sampleId: 'f:' + id, cat });
export const SAMPLES = [
  SM('kick909a', '909 propre', 'kick'), SM('kick909b', '909 attaque', 'kick'), SM('kick808', '808 long', 'kick'),
  SM('hatc909', 'Charley fermé 909', 'batterie'), SM('hato909', 'Charley ouvert 909', 'batterie'),
  SM('hatc606', 'Charley fermé 606', 'batterie'), SM('hato606', 'Charley ouvert 606', 'batterie'),
  SM('ride909', 'Ride 909', 'batterie'), SM('crash909', 'Crash 909', 'batterie'),
  SM('clap909', 'Clap 909', 'batterie'), SM('clap808', 'Clap 808', 'batterie'),
  SM('snare909', 'Caisse claire 909', 'batterie'), SM('snareatk', 'Caisse claire dure', 'batterie'),
  SM('snare707', 'Caisse claire 707', 'batterie'), SM('rim909', 'Rimshot 909', 'batterie'),
  SM('tomlow', 'Tom grave', 'batterie'), SM('tomhigh', 'Tom aigu', 'batterie'), SM('cowbell', 'Cloche 808', 'batterie'),
  SM('whistle', 'Sifflet', 'effets'), SM('revcym', 'Cymbale inversée', 'effets'), SM('storm', 'Orage', 'effets'),
  SM('gong', 'Gong', 'effets'), SM('impact', 'Impact', 'effets'),
];

export const KIT_SLOTS = ['hatc909', 'hato909', 'ride909', 'clap909', 'snare909', 'snareatk', 'rim909', 'tomlow', 'tomhigh', 'crash909'];
export const KIT = { id: 'kit:909', name: 'Batterie 909', kind: 'kit', slots: KIT_SLOTS.map(s => 'smp:' + s) };

/** Synthé : deux oscillateurs, FM, bruit, filtre, deux distorsions, LFO. Bornes pour l'interface. */
export const SYNTH_DEFAULT = {
  o1: { wave: 'sawtooth', oct: 0, semi: 0, det: 18, uni: 5, lvl: 0.8 }, o2: { wave: 'square', oct: -1, semi: 0, det: 6, uni: 1, lvl: 0.3 },
  fm: 0, noise: 0, width: 0.6,
  a: 0.004, d: 0.25, s: 0.7, r: 0.12,
  ftype: 'lowpass', cut: 6000, q: 1, fenv: 0, fa: 0.002, fd: 0.2,
  penv: 0, pd: 0.05, drive: 0, post: 0,
  lfoTo: 'off', lfoWave: 'sine', lfoRate: 4, lfoAmt: 0.5, vol: 0.6,
};
export const LFO_TARGETS = [['off', 'Aucune'], ['pitch', 'Hauteur'], ['cut', 'Filtre'], ['amp', 'Volume'], ['fm', 'FM']];

const Y = (id, name, cat, p) => ({ id: 'syn:' + id, name, kind: 'synth', cat,
  p: { ...SYNTH_DEFAULT, ...p, o1: { ...SYNTH_DEFAULT.o1, ...p.o1 }, o2: { ...SYNTH_DEFAULT.o2, ...p.o2 } } });

export const SYNTHS = [
  Y('supersaw', 'Lead supersaw', 'lead', { o1: { uni: 7, det: 24 }, o2: { wave: 'sawtooth', oct: 1, uni: 5, det: 20, lvl: 0.35 }, cut: 9500, drive: 0.15, s: 0.8, r: 0.18, width: 0.8, penv: 5, pd: 0.018, vol: 0.85 }),
  Y('hymne', 'Lead hymne', 'lead', { o1: { uni: 7, det: 30 }, o2: { wave: 'square', oct: -1, uni: 1, lvl: 0.35 }, cut: 7000, fenv: 1.2, fd: 0.35, drive: 0.25, width: 0.9, r: 0.25, vol: 0.75 }),
  Y('hoover', 'Hoover', 'lead', { o1: { wave: 'sawtooth', uni: 5, det: 38 }, o2: { wave: 'square', oct: -1, uni: 3, det: 30, lvl: 0.6 }, cut: 4200, q: 2, drive: 0.35, penv: -7, pd: 0.07, lfoTo: 'pitch', lfoRate: 6, lfoAmt: 0.12, r: 0.2 }),
  Y('acide', 'Acide', 'lead', { o1: { uni: 1, det: 0 }, o2: { lvl: 0 }, cut: 420, q: 14, fenv: 3.4, fd: 0.16, drive: 0.1, post: 0.55, s: 0.6, width: 0 }),
  Y('screech', 'Screech raw', 'screech', { o1: { uni: 1, det: 0, wave: 'sawtooth' }, o2: { wave: 'sine', oct: 0, semi: 7, lvl: 0, uni: 1 }, fm: 2.6, ftype: 'bandpass', cut: 1700, q: 3.5, fenv: 1.2, fd: 0.22, drive: 0.5, post: 0.75, penv: 4, pd: 0.05, lfoTo: 'pitch', lfoRate: 7, lfoAmt: 0.1, s: 0.85, r: 0.06, width: 0 }),
  Y('hurlement', 'Hurlement', 'screech', { o1: { uni: 1, wave: 'akwf_hvoice_2', det: 0 }, o2: { wave: 'sawtooth', semi: 0, oct: 1, lvl: 0.2, uni: 1 }, fm: 1.4, ftype: 'bandpass', cut: 2300, q: 5, fenv: -1.3, fd: 0.3, drive: 0.7, post: 0.8, penv: 7, pd: 0.09, lfoTo: 'cut', lfoRate: 9, lfoAmt: 0.35, r: 0.05, width: 0 }),
  Y('scie', 'Scie circulaire', 'screech', { o1: { uni: 3, wave: 'square', det: 12 }, o2: { wave: 'sawtooth', oct: 1, semi: 5, lvl: 0.4, uni: 1 }, fm: 4.5, ftype: 'bandpass', cut: 3000, q: 2.2, fenv: 0.8, fd: 0.12, drive: 0.8, post: 0.7, lfoTo: 'fm', lfoRate: 12, lfoAmt: 0.6, r: 0.04, width: 0.2 }),
  Y('reverse', 'Basse inversée', 'basse', { o1: { wave: 'sawtooth', uni: 1, det: 0 }, o2: { wave: 'square', oct: 0, lvl: 0.4 }, a: 0.03, d: 0.3, s: 0.9, r: 0.03, cut: 700, q: 1.5, fenv: 0.8, fa: 0.08, fd: 0.2, drive: 0.6, post: 0.3, width: 0 }),
  Y('sub', 'Sub', 'basse', { o1: { wave: 'sine', uni: 1, det: 0, lvl: 1 }, o2: { lvl: 0 }, cut: 400, drive: 0.15, width: 0, r: 0.05 }),
  Y('gronde', 'Basse grondante', 'basse', { o1: { wave: 'akwf_distorted_3', uni: 1, det: 0 }, o2: { wave: 'sawtooth', oct: 0, lvl: 0.4, det: 14, uni: 2 }, cut: 900, q: 4, lfoTo: 'cut', lfoRate: 6, lfoAmt: 0.5, drive: 0.5, post: 0.4, width: 0.1 }),
  Y('nappe', 'Nappe sombre', 'nappe', { o1: { uni: 5, det: 26 }, o2: { wave: 'triangle', oct: -1, lvl: 0.5 }, a: 0.5, d: 1, s: 0.8, r: 0.9, cut: 1500, q: 0.8, lfoTo: 'cut', lfoRate: 0.15, lfoAmt: 0.4, width: 1 }),
  Y('choeur', 'Chœur', 'nappe', { o1: { wave: 'akwf_hvoice_4', uni: 5, det: 22 }, o2: { wave: 'akwf_hvoice_1', oct: 1, uni: 3, det: 18, lvl: 0.3 }, a: 0.35, s: 0.85, r: 0.8, cut: 3200, width: 1 }),
  Y('piano', 'Pluck', 'nappe', { o1: { wave: 'sawtooth', uni: 3, det: 12 }, o2: { wave: 'triangle', oct: 1, lvl: 0.4 }, d: 0.35, s: 0.05, r: 0.3, cut: 900, q: 1.5, fenv: 2.4, fd: 0.22, width: 0.6 }),
  Y('bruit', 'Bruit montant', 'effets', { o1: { lvl: 0 }, o2: { lvl: 0 }, noise: 0.8, a: 0.05, s: 1, r: 0.1, cut: 16000, width: 1, vol: 0.9 }),
  Y('alarme', 'Alarme', 'effets', { o1: { wave: 'square', uni: 3, det: 14 }, o2: { lvl: 0 }, cut: 5000, drive: 0.4, lfoTo: 'pitch', lfoWave: 'triangle', lfoRate: 1.3, lfoAmt: 1, a: 0.05, r: 0.3, width: 0.5 }),
];

export const FACTORY = new Map([...KICKS, ...SAMPLES, ...SYNTHS, KIT].map(s => [s.id, s]));

export const STYLES = {
  raw: { name: 'Rawstyle', bpm: 155, min: 145, max: 165 },
  hardcore: { name: 'Hardcore', bpm: 175, min: 160, max: 190 },
  uptempo: { name: 'Uptempo', bpm: 210, min: 190, max: 250 },
};
export const NOTE_NAMES = ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
export const noteName = m => NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
export const TRACK_COLORS = ['#FF2E6E', '#FFB020', '#A4F23A', '#FF63E4', '#2DE2FF', '#5E8BFF', '#A574FF', '#DCE6FF'];
