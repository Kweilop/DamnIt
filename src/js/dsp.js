// Traitement du signal en JavaScript pur : rendu des kicks, effets de l'éditeur, WAV.
export const SR = 44100;
const TAU = Math.PI * 2;

export const midiHz = m => 440 * 2 ** ((m - 69) / 12);

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Coefficients RBJ. type : lp, hp, bp, peak, ls, hs */
export function biquad(type, f, q, gainDb, sr) {
  const w = TAU * Math.min(f, sr * 0.49) / sr, c = Math.cos(w), s = Math.sin(w);
  const al = s / (2 * q), A = 10 ** ((gainDb || 0) / 40), r = 2 * Math.sqrt(A) * al;
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = (1 + c) / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'peak') { b0 = 1 + al * A; b1 = a1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; }
  else if (type === 'ls') {
    b0 = A * (A + 1 - (A - 1) * c + r); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - r);
    a0 = A + 1 + (A - 1) * c + r; a1 = -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - r;
  } else {
    b0 = A * (A + 1 + (A - 1) * c + r); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - r);
    a0 = A + 1 - (A - 1) * c + r; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - r;
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

export function filter(x, type, f, q = 0.707, gainDb = 0, sr = SR) {
  const [b0, b1, b2, a1, a2] = biquad(type, f, q, gainDb, sr);
  let z1 = 0, z2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], y = b0 * v + z1;
    z1 = b1 * v - a1 * y + z2; z2 = b2 * v - a2 * y;
    x[i] = y;
  }
  return x;
}

export function shape(x, mode) {
  if (mode === 'hard') return x > 1 ? 1 : x < -1 ? -1 : x;
  if (mode === 'fold') return Math.sin(x * 1.5);
  if (mode === 'tube') return x > 0 ? Math.tanh(x) : Math.tanh(x * 0.55) * 1.25;
  return Math.tanh(x);
}

export const peakOf = chs => {
  let p = 0;
  for (const x of chs) for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a; }
  return p;
};
function scaleTo(x, target) {
  const p = peakOf([x]);
  if (p > 1e-9) for (let i = 0; i < x.length; i++) x[i] *= target / p;
  return x;
}

let firCache;
function decimate4(x) {
  if (!firCache) {
    const N = 95; firCache = new Float32Array(N); let sum = 0;
    for (let i = 0; i < N; i++) {
      const k = i - (N - 1) / 2, fc = 0.112;
      const s = k === 0 ? 2 * fc : Math.sin(TAU * fc * k) / (Math.PI * k);
      firCache[i] = s * (0.42 - 0.5 * Math.cos(TAU * i / (N - 1)) + 0.08 * Math.cos(2 * TAU * i / (N - 1)));
      sum += firCache[i];
    }
    for (let i = 0; i < N; i++) firCache[i] /= sum;
  }
  const h = firCache, N = h.length, c = (N - 1) / 2, y = new Float32Array(Math.floor(x.length / 4));
  for (let i = 0; i < y.length; i++) {
    let s = 0; const at = i * 4 - c;
    for (let k = 0; k < N; k++) { const j = at + k; if (j >= 0 && j < x.length) s += h[k] * x[j]; }
    y[i] = s;
  }
  return y;
}

/** Réglages d'un kick, avec leurs bornes (servent aussi à construire l'interface). */
export const KICK_PARAMS = [
  ['tail', 'Note de la queue', 24, 48, 1, 'note'], ['len', 'Longueur', 0.12, 0.7, 0.01, 's'],
  ['punch', 'Attaque', 120, 1400, 10, 'Hz'], ['pdecay', 'Chute', 0.008, 0.09, 0.001, 's'],
  ['click', 'Clic', 0, 1, 0.01, '%'], ['gap', 'Creux', 0, 1, 0.01, '%'],
  ['drive', 'Distorsion', 1, 30, 0.1, 'x'], ['stages', 'Étages', 1, 5, 1, ''],
  ['tone', 'Timbre', 120, 4000, 10, 'Hz'], ['res', 'Résonance', 0, 24, 0.5, 'dB'],
  ['scream', 'Cri', 0, 1, 0.01, '%'], ['screamf', 'Hauteur du cri', 300, 4000, 10, 'Hz'],
  ['crunch', 'Grain', 0, 1, 0.01, '%'], ['slide', 'Glisse', -12, 12, 0.5, 'dt'],
  ['sub', 'Sub propre', 0, 1, 0.01, '%'], ['bright', 'Brillance', -12, 12, 0.5, 'dB'],
];
export const KICK_DEFAULT = { tail: 30, len: 0.36, punch: 480, pdecay: 0.026, click: 0.4, gap: 0.2, drive: 9, stages: 3,
  mode: 'tanh', tone: 900, res: 10, scream: 0.2, screamf: 1200, crunch: 0.2, slide: 0, sub: 0.35, bright: 2 };

/** Rend un kick distordu. `semi` transpose la queue, l'attaque reste stable. */
export function renderKick(params, semi = 0) {
  const p = { ...KICK_DEFAULT, ...params }, sr = SR * 4;
  const n = Math.round(p.len * sr), tail = midiHz(p.tail + semi);
  const x = new Float32Array(n), clean = new Float32Array(n), rand = rng(7);
  let ph = 0;
  // 1. Sinus dont la hauteur chute, avec creux facultatif entre attaque et queue
  for (let i = 0; i < n; i++) {
    const t = i / sr, k = t / p.len;
    const f = tail * 2 ** (p.slide / 12 * k) + (p.punch - tail) * Math.exp(-t / p.pdecay) + p.punch * 2.5 * p.click * Math.exp(-t / 0.0022);
    ph += TAU * f / sr;
    const dip = 1 - p.gap * 0.85 * Math.exp(-(((t - p.pdecay * 3.2) / (p.pdecay * 0.9)) ** 2));
    const env = Math.min(1, t / 0.0006) * dip * (1 - 0.35 * k);
    x[i] = Math.sin(ph) * env + (rand() * 2 - 1) * p.click * 0.5 * Math.exp(-t / 0.0016);
    clean[i] = Math.sin(ph) * env;
  }
  // 2. Étages distorsion + égalisation : c'est l'alternance qui fabrique le timbre
  const stages = Math.round(p.stages);
  for (let s = 0; s < stages; s++) {
    if (p.crunch > 0 && s === Math.max(0, stages - 2)) {
      const wet = new Float32Array(n), taps = [0.0043, 0.0071, 0.0113, 0.0167, 0.0231];
      for (const [j, d] of taps.entries()) {
        const di = Math.round(d * sr), g = (j % 2 ? -0.75 : 0.85) * 0.8 ** j;
        for (let i = di; i < n; i++) wet[i] += x[i - di] * g;
      }
      for (let i = 0; i < n; i++) x[i] += p.crunch * (wet[i] * 0.55 + x[i] * (rand() * 2 - 1) * 0.35);
    }
    const g = s === 0 ? p.drive : 1 + p.drive * 0.32;
    const bias = s === 1 ? 0.12 : 0;
    for (let i = 0; i < n; i++) x[i] = shape(x[i] * g + bias, p.mode);
    filter(x, 'hp', 28, 0.7, 0, sr);
    if (s < stages - 1 || stages === 1) {
      const centre = p.tone * (s % 2 ? 1.9 : 1);
      filter(x, 'peak', centre, 1.3, p.res * (s % 2 ? 0.6 : 1), sr);
      if (p.scream > 0) sweepPeak(x, sr, p.screamf, p.screamf * 0.45, p.len * 0.5, p.scream * 22);
      filter(x, 'lp', 11000, 0.7, 0, sr);
      scaleTo(x, 1);
    }
  }
  // 3. Le grave est remplacé en partie par un sub propre pour garder de l'impact
  if (p.sub > 0) {
    const low = filter(Float32Array.from(x), 'lp', 95, 0.6, 0, sr);
    const sub = filter(clean, 'lp', 120, 0.6, 0, sr);
    for (let i = 0; i < n; i++) x[i] += p.sub * (sub[i] * 1.1 - low[i] * 0.7);
  }
  filter(x, 'hs', 4500, 0.7, p.bright, sr);
  filter(x, 'lp', 16000, 0.7, 0, sr);
  scaleTo(x, 1.35);
  for (let i = 0; i < n; i++) x[i] = shape(x[i], 'tanh');
  const y = scaleTo(decimate4(x), 0.98), fade = Math.min(y.length, Math.round(0.012 * SR));
  for (let i = 0; i < fade; i++) y[y.length - 1 - i] *= i / fade;
  // Les kicks riches en médiums paraissent bien plus forts : on rapproche les volumes perçus
  const k = filter(filter(Float32Array.from(y), 'hs', 1500, 0.7, 4), 'hp', 60, 0.6); let e = 0;
  for (let i = 0; i < k.length; i++) e += k[i] * k[i];
  const g = Math.min(1, (0.36 / Math.sqrt(e / k.length)) ** 0.75);
  for (let i = 0; i < y.length; i++) y[i] *= g;
  return y;
}

function sweepPeak(x, sr, f0, f1, tau, gain) {
  let z1 = 0, z2 = 0, c;
  for (let i = 0; i < x.length; i++) {
    if (i % 64 === 0) c = biquad('peak', f1 + (f0 - f1) * Math.exp(-i / sr / tau), 3, gain, sr);
    const v = x[i], y = c[0] * v + z1;
    z1 = c[1] * v - c[3] * y + z2; z2 = c[2] * v - c[4] * y;
    x[i] = y;
  }
}

/** Impact : boum grave et bruit filtré, pour marquer les débuts de partie. */
export function renderImpact() {
  const n = SR * 3, out = [new Float32Array(n), new Float32Array(n)], r = rng(3);
  let ph = 0, l = 0, rr = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, cut = 0.02 + 0.5 * Math.exp(-t / 0.35);
    ph += TAU * (34 + 130 * Math.exp(-t / 0.09)) / SR;
    l += cut * (r() * 2 - 1 - l); rr += cut * (r() * 2 - 1 - rr);
    const b = Math.tanh(Math.sin(ph) * 3) * Math.exp(-t / 0.7) * 0.7, a = Math.min(1, t / 0.001) * Math.exp(-t / 0.8);
    out[0][i] = b + l * a * 0.8; out[1][i] = b + rr * a * 0.8;
  }
  const g = 0.95 / peakOf(out);
  for (const c of out) for (let i = 0; i < n; i++) c[i] *= g * Math.min(1, (n - i) / 4000);
  return out;
}

export function reverbIR(seconds = 2.2, sr = SR) {
  const n = Math.round(seconds * sr), r = rng(11);
  return [0, 1].map(() => {
    const x = new Float32Array(n); let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, k = 0.75 * Math.exp(-t * 1.6) + 0.12;
      lp += k * (r() * 2 - 1 - lp);
      x[i] = lp * Math.exp(-t * 6.2 / seconds) * Math.min(1, t / 0.012);
    }
    return filter(x, 'hp', 220, 0.7, 0, sr);
  });
}

// ---------- Effets de l'éditeur : chacun prend des canaux et en rend de nouveaux ----------
const mapAll = (chs, fn) => chs.map(x => { const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = fn(x[i], i, x.length); return y; });

export function resample(x, ratio) { // ratio > 1 : plus court et plus aigu
  const n = Math.max(1, Math.floor(x.length / ratio)), y = new Float32Array(n);
  const src = ratio > 1.02 ? filter(Float32Array.from(x), 'lp', SR * 0.46 / ratio, 0.7) : x;
  const at = i => src[i < 0 ? 0 : i >= src.length ? src.length - 1 : i];
  for (let i = 0; i < n; i++) {
    const p = i * ratio, k = Math.floor(p), f = p - k, a = at(k - 1), b = at(k), c = at(k + 1), d = at(k + 2);
    y[i] = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }
  return y;
}

/** Étirement temporel WSOLA, même alignement sur tous les canaux pour garder la stéréo. */
export function stretch(chs, factor) {
  const len = chs[0].length, outLen = Math.max(1, Math.round(len * factor));
  if (Math.abs(factor - 1) < 1e-4) return chs.map(c => c.slice());
  const W = 2048, H = W / 2, S = 512, win = new Float32Array(W);
  for (let i = 0; i < W; i++) win[i] = 0.5 - 0.5 * Math.cos(TAU * i / W);
  const mono = new Float32Array(len);
  for (const c of chs) for (let i = 0; i < len; i++) mono[i] += c[i] / chs.length;
  const g = i => (i >= 0 && i < len ? mono[i] : 0);
  const out = chs.map(() => new Float32Array(outLen + W)), norm = new Float32Array(outLen + W);
  let prev = 0;
  for (let o = 0; o < outLen; o += H) {
    const ideal = Math.round(o / factor); let best = ideal;
    if (o > 0) {
      let bs = -Infinity; const want = prev + H;
      const score = (p, step) => { let s = 0, e = 1e-6; for (let i = 0; i < H; i += step) { const v = g(p + i); s += v * g(want + i); e += v * v; } return s / Math.sqrt(e); };
      for (let d = -S; d <= S; d += 8) { const s = score(ideal + d, 8); if (s > bs) { bs = s; best = ideal + d; } }
      const c = best; bs = -Infinity;
      for (let d = -8; d <= 8; d++) { const s = score(c + d, 3); if (s > bs) { bs = s; best = c + d; } }
    }
    for (let i = 0; i < W; i++) {
      const j = best + i, w = win[i]; norm[o + i] += w;
      if (j >= 0 && j < len) for (let c = 0; c < chs.length; c++) out[c][o + i] += chs[c][j] * w;
    }
    prev = best;
  }
  return out.map(c => { for (let i = 0; i < outLen; i++) c[i] /= Math.max(norm[i], 0.05); return c.slice(0, outLen); });
}

/** Effets proposés dans « Modifier un enregistrement ». args : [clé, libellé, min, max, pas, défaut, unité] */
export const EDIT_FX = {
  gain: { name: 'Volume', args: [['db', 'Gain', -24, 24, 0.5, 3, 'dB']], run: (c, a) => mapAll(c, v => v * 10 ** (a.db / 20)) },
  normalise: { name: 'Normaliser', args: [], run: c => { const p = peakOf(c); return p > 1e-6 ? mapAll(c, v => v * 0.98 / p) : c; } },
  fadein: { name: 'Fondu d’entrée', args: [], run: c => mapAll(c, (v, i, n) => v * i / n) },
  fadeout: { name: 'Fondu de sortie', args: [], run: c => mapAll(c, (v, i, n) => v * (1 - i / n)) },
  reverse: { name: 'Inverser', args: [], run: c => c.map(x => x.slice().reverse()) },
  silence: { name: 'Silence', args: [], run: c => mapAll(c, () => 0) },
  pitch: { name: 'Hauteur', args: [['st', 'Demi-tons', -24, 24, 1, -3, 'dt']], run: (c, a) => {
    const r = 2 ** (a.st / 12), n = c[0].length;
    return stretch(c, r).map(x => { const y = resample(x, r), z = new Float32Array(n); z.set(y.subarray(0, n)); return z; });
  } },
  stretch: { name: 'Durée', args: [['pct', 'Durée', 25, 400, 1, 100, '%']], run: (c, a) => stretch(c, a.pct / 100) },
  speed: { name: 'Vitesse', args: [['pct', 'Vitesse', 25, 400, 1, 120, '%']], run: (c, a) => c.map(x => resample(x, a.pct / 100)) },
  distort: { name: 'Distorsion', args: [['drive', 'Force', 1, 60, 0.5, 12, 'x'], ['tone', 'Timbre', 200, 6000, 50, 1500, 'Hz']], run: (c, a) => {
    const p = peakOf(c) || 1;
    return c.map(x => {
      const y = Float32Array.from(x, v => Math.tanh(v / p * a.drive));
      filter(y, 'peak', a.tone, 1, 8); for (let i = 0; i < y.length; i++) y[i] = Math.tanh(y[i] * 1.6) * 0.9;
      return y;
    });
  } },
  crush: { name: 'Écrasement', args: [['bits', 'Bits', 2, 12, 1, 5, ''], ['down', 'Réduction', 1, 40, 1, 6, 'x']], run: (c, a) => c.map(x => {
    const y = new Float32Array(x.length), q = 2 ** (a.bits - 1);
    for (let i = 0; i < x.length; i++) y[i] = Math.round(x[i - i % a.down] * q) / q; return y;
  }) },
  lowpass: { name: 'Passe-bas', args: [['f', 'Coupure', 80, 16000, 10, 2000, 'Hz']], run: (c, a) => c.map(x => filter(filter(Float32Array.from(x), 'lp', a.f, 0.54), 'lp', a.f, 1.3)) },
  highpass: { name: 'Passe-haut', args: [['f', 'Coupure', 30, 8000, 10, 150, 'Hz']], run: (c, a) => c.map(x => filter(filter(Float32Array.from(x), 'hp', a.f, 0.54), 'hp', a.f, 1.3)) },
  gate: { name: 'Anti-bruit', args: [['db', 'Seuil', -70, -10, 1, -40, 'dB']], run: (c, a) => {
    const th = 10 ** (a.db / 20); let env = 0, g = 0;
    const n = c[0].length, gain = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let v = 0; for (const x of c) v = Math.max(v, Math.abs(x[i]));
      env = Math.max(v, env * 0.9996); g += ((env > th ? 1 : 0) - g) * (env > th ? 0.02 : 0.0008); gain[i] = g;
    }
    return mapAll(c, (v, i) => v * gain[i]);
  } },
  chop: { name: 'Hachage rythmé', args: [['div', 'Coups par temps', 1, 8, 1, 4, ''], ['hold', 'Ouverture', 10, 95, 1, 55, '%']], run: (c, a, bpm) => {
    const step = SR * 60 / bpm / a.div;
    return mapAll(c, (v, i) => { const k = (i % step) / step * 100, e = 100 * 88 / step; return v * Math.max(0, Math.min(1, k / e, (a.hold - k) / e)); });
  } },
  echo: { name: 'Écho', args: [['beats', 'Retard', 0.25, 2, 0.25, 0.75, 'temps'], ['fb', 'Répétitions', 0, 90, 1, 45, '%']], run: (c, a, bpm) => {
    const d = Math.round(SR * 60 / bpm * a.beats), f = a.fb / 100, reps = f > 0.02 ? Math.min(12, Math.ceil(Math.log(0.02) / Math.log(f))) : 1;
    return c.map(x => { const y = new Float32Array(x.length + d * reps); y.set(x); for (let i = d; i < y.length; i++) y[i] += y[i - d] * f * (f > 0 ? 1 : 0); return y; });
  } },
};

export const secondsToBeats = (s, bpm) => s * bpm / 60;

// ---------- WAV ----------
export function encodeWav(chs, sr = SR, bits = 16) {
  const n = chs[0].length, nc = chs.length, by = bits / 8, buf = new ArrayBuffer(44 + n * nc * by), v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * nc * by, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, nc, true); v.setUint32(24, sr, true); v.setUint32(28, sr * nc * by, true);
  v.setUint16(32, nc * by, true); v.setUint16(34, bits, true); str(36, 'data'); v.setUint32(40, n * nc * by, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) {
    const s = Math.max(-1, Math.min(1, chs[c][i]));
    if (bits === 16) { v.setInt16(o, Math.round(s * 32767), true); o += 2; }
    else { const k = Math.round(s * 8388607); v.setUint8(o, k & 255); v.setUint8(o + 1, (k >> 8) & 255); v.setInt8(o + 2, k >> 16); o += 3; }
  }
  return new Uint8Array(buf);
}
