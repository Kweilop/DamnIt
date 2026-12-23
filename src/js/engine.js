// Moteur audio : le même graphe et le même séquenceur servent à l'écoute et à l'export.
import { S, samples, getSound, clipEnd, projectEnd } from './state.js';
import { renderKick, renderImpact, reverbIR, SR } from './dsp.js';
import { FACTORY, SYNTH_DEFAULT } from './presets.js';

// ---------- Ressources partagées ----------
const waves = new Map();
export const waveList = [['sine', 'Sinus'], ['triangle', 'Triangle'], ['sawtooth', 'Dent de scie'], ['square', 'Carré']];

export async function loadAssets(base = 'assets/') {
  for (const w of await (await fetch(base + 'waves.json')).json()) { waves.set(w.id, w); waveList.push([w.id, w.name]); }
  const dec = new OfflineAudioContext(1, 1, SR);
  await Promise.all([...FACTORY.values()].filter(s => s.kind === 'sample' && s.id !== 'smp:impact' && !s.notes).map(async s => {
    const b = await dec.decodeAudioData(await (await fetch(`${base}samples/${s.id.slice(4)}.wav`)).arrayBuffer());
    samples.set(s.sampleId, { name: s.name, ch: [b.getChannelData(0).slice()] });
  }));
  // Kicks et synthés originaux : un fichier par note
  const pack = async (dir, define) => {
    for (const k of await (await fetch(`${base}${dir}/index.json`)).json()) {
      await Promise.all(k.notes.map(async m => {
        const b = await dec.decodeAudioData(await (await fetch(`${base}${dir}/${k.id}_${m}.wav`)).arrayBuffer());
        samples.set(`f:${k.id}_${m}`, { name: k.name, ch: Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c).slice()) });
      }));
      const s = { id: 'smp:' + k.id, name: k.name, kind: 'sample', notes: k.notes, ...define(k) }; s.sampleId = `f:${k.id}_${s.root ?? k.notes[0]}`; FACTORY.set(s.id, s);
    }
  };
  await pack('kicks', k => ({ cat: 'kick', style: k.style, root: k.root }));
  await pack('synths', k => ({ cat: k.cat, melodic: true, gain: k.gain }));
  samples.set('f:impact', { name: 'Impact', ch: renderImpact() });
}

const bufCache = new Map();
export function toBuffer(ch) { const b = new AudioBuffer({ length: Math.max(1, ch[0].length), numberOfChannels: ch.length, sampleRate: SR }); ch.forEach((c, i) => b.copyToChannel(c, i)); return b; }
export function sampleBuffer(id) {
  if (!bufCache.has(id)) { const s = samples.get(id); if (!s) return null; bufCache.set(id, toBuffer(s.ch)); }
  return bufCache.get(id);
}
export function kickBuffer(p, semi = 0) {
  const k = JSON.stringify(p) + semi;
  if (!bufCache.has(k)) {
    const kicks = [...bufCache.keys()].filter(x => x[0] === '{');
    if (kicks.length > 200) for (const x of kicks.slice(0, 80)) bufCache.delete(x);
    bufCache.set(k, toBuffer([renderKick(p, semi)]));
  }
  return bufCache.get(k);
}
const curves = new Map();
function curve(amount) { // 0..1, volume perçu à peu près constant
  const k = Math.round(amount * 50);
  if (!curves.has(k)) {
    const g = 1 + (k / 50) ** 2 * 40, n = 2049, c = new Float32Array(n), norm = Math.tanh(g) * (1 + k / 50 * 0.5);
    for (let i = 0; i < n; i++) c[i] = Math.tanh((i / 1024 - 1) * g) / norm;
    curves.set(k, c);
  }
  return curves.get(k);
}
const clipCurve = (() => { // écrêteur doux de la sortie : droit jusqu'à 0,7 puis arrondi, plafond 0,97
  const n = 8193, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / 4096 - 1) * 4, a = Math.abs(x); c[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27)); }
  return c;
})();
const noiseCh = [0, 1].map(() => Float32Array.from({ length: SR * 2 }, () => Math.random() * 2 - 1));
const noiseBuf = () => { if (!bufCache.has('noise')) bufCache.set('noise', toBuffer(noiseCh)); return bufCache.get('noise'); };
const irBuf = () => { if (!bufCache.has('ir')) bufCache.set('ir', toBuffer(reverbIR())); return bufCache.get('ir'); };

// ---------- Table de mixage ----------
export class Mixer {
  constructor(ctx, project, only = null, dry = false) {
    this.ctx = ctx; this.only = only;
    const g = (v = 1) => new GainNode(ctx, { gain: v });
    this.sum = g(); this.master = g(project.master); this.an = new AnalyserNode(ctx, { fftSize: 1024 });
    if (dry) this.sum.connect(ctx.destination); // assemblage : sans volume général ni écrêteur
    else {
      const pre = g(0.25), post = g(0.93), sat = new WaveShaperNode(ctx, { curve: clipCurve, oversample: '4x' });
      this.sum.connect(this.master).connect(pre).connect(sat).connect(post).connect(this.an).connect(ctx.destination);
    }
    this.rev = new ConvolverNode(ctx, { buffer: irBuf() }); this.rev.connect(this.sum);
    this.del = new DelayNode(ctx, { maxDelayTime: 2 }); const fb = g(0.42), lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 5200 });
    const hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 300 });
    this.del.connect(lp).connect(hp).connect(fb).connect(this.del); hp.connect(this.sum);
    this.tr = project.tracks.map(() => {
      const t = { in: g(), low: new BiquadFilterNode(ctx, { type: 'lowshelf', frequency: 160 }), mid: new BiquadFilterNode(ctx, { type: 'peaking', Q: 0.9 }),
        high: new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 5000 }), drv: new WaveShaperNode(ctx), fil: new BiquadFilterNode(ctx, { type: 'allpass' }),
        trem: g(), duck: g(), vol: g(), pan: new StereoPannerNode(ctx), an: new AnalyserNode(ctx, { fftSize: 512 }), sd: g(0), sr: g(0) };
      t.in.connect(t.low).connect(t.mid).connect(t.high).connect(t.drv).connect(t.fil).connect(t.trem).connect(t.duck).connect(t.vol).connect(t.pan).connect(t.an).connect(this.sum);
      t.pan.connect(t.sd).connect(this.del); t.pan.connect(t.sr).connect(this.rev);
      return t;
    });
    this.update(project, true);
  }
  audible(p, i) {
    if (this.only) return this.only.has(i);
    return p.tracks.some(t => t.solo) ? p.tracks[i].solo : !p.tracks[i].mute;
  }
  update(p, now = false) {
    const at = this.ctx.currentTime, set = (a, v) => (now ? (a.value = v) : a.setTargetAtTime(v, at, 0.012));
    set(this.master.gain, p.master); set(this.del.delayTime, Math.min(2, 60 / p.bpm * 0.75));
    p.tracks.forEach((t, i) => {
      const n = this.tr[i], f = t.fx;
      set(n.vol.gain, this.audible(p, i) ? t.vol ** 1.5 : 0); set(n.pan.pan, t.pan);
      set(n.low.gain, f.low); set(n.mid.gain, f.mid); set(n.mid.frequency, f.midf); set(n.high.gain, f.high);
      n.drv.curve = f.drive > 0.01 ? curve(f.drive) : null;
      const type = f.ftype !== 'off' ? f.ftype : f.mod === 'filtre' ? 'lowpass' : 'allpass';
      if (n.fil.type !== type) n.fil.type = type;
      set(n.fil.frequency, f.cut); set(n.fil.Q, f.res); set(n.sd.gain, f.delay); set(n.sr.gain, f.reverb);
      const key = [f.mod, f.modRate, f.modDepth, f.modWave, p.bpm].join();
      if (n.lfoKey !== key) { n.lfoKey = key; if (this.running) this.startLfo(p, i, at + 0.01, this.running(at + 0.01)); }
    });
  }
  /** Modulation de bande, calée sur le tempo : modRate = cycles par temps. */
  startLfo(p, i, time, beat) {
    const n = this.tr[i], f = p.tracks[i].fx, ctx = this.ctx;
    if (n.lfo) { try { n.lfo.stop(time); } catch { /* déjà arrêté */ } n.lfo.onended = null; n.lfoG.disconnect(); n.lfo = null; }
    n.trem.gain.cancelScheduledValues(0); n.trem.gain.value = 1;
    if (f.mod === 'off') return;
    const o = new OscillatorNode(ctx, { type: f.modWave, frequency: f.modRate * p.bpm / 60 }), depth = f.modDepth;
    n.lfoG = new GainNode(ctx, { gain: { volume: -depth / 2, filtre: 3600 * depth, panoramique: depth }[f.mod] });
    if (f.mod === 'volume') n.trem.gain.value = 1 - depth / 2;
    o.connect(n.lfoG).connect({ volume: n.trem.gain, filtre: n.fil.detune, panoramique: n.pan.pan }[f.mod]);
    const cycle = (Math.ceil(beat * f.modRate - 1e-6) - beat * f.modRate) / f.modRate; // départ au prochain début de cycle
    o.start(time + cycle * 60 / p.bpm); n.lfo = o;
  }
  startLfos(p, time, beatAt) { this.running = beatAt; p.tracks.forEach((_, i) => this.startLfo(p, i, time, beatAt(time))); }
  stopLfos(p) { this.running = null; for (const n of this.tr) { if (n.lfo) { try { n.lfo.stop(); } catch { /* déjà arrêté */ } n.lfoG.disconnect(); n.lfo = null; } n.trem.gain.cancelScheduledValues(0); n.trem.gain.value = 1; n.lfoKey = null; } this.update(p); }
}

// ---------- Voix ----------
/** Joue un son. Rend { stop(t), choke(t) }. `dur` en secondes, null tant qu'une touche est tenue. */
export function playSound(ctx, dest, sound, note, vel, t, dur, bpm = 150) {
  if (!sound) return null;
  if (sound.kind === 'kit') { const s = getSound(sound.slots[note]); return s && playSound(ctx, dest, s, 60, vel, t, null, bpm); }
  if (sound.kind === 'synth') return playSynth(ctx, dest, { ...SYNTH_DEFAULT, ...sound.p }, note, vel, t, dur, bpm);
  vel *= sound.gain ?? 1;
  const isKick = sound.kind === 'kick';
  let id = sound.sampleId, semi = note - 60;
  if (sound.notes) { // échantillonné note par note : on prend la plus proche
    const want = sound.melodic ? note : sound.root + semi, near = sound.notes.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
    id = `${sound.sampleId.replace(/_\d+$/, '')}_${near}`; semi = want - near;
  }
  const buffer = isKick ? kickBuffer(sound.p, semi) : sampleBuffer(id);
  if (!buffer) return null;
  const src = new AudioBufferSourceNode(ctx, { buffer, playbackRate: isKick ? 1 : 2 ** (semi / 12) }), g = new GainNode(ctx, { gain: vel });
  src.connect(g).connect(dest); src.start(t);
  const choke = at => { g.gain.setValueAtTime(vel, Math.max(ctx.currentTime, at - 0.004)); g.gain.linearRampToValueAtTime(0, Math.max(ctx.currentTime, at) + 0.0005); src.stop(Math.max(ctx.currentTime, at) + 0.01); };
  if (dur && !isKick) { const e = t + dur; g.gain.setValueAtTime(vel, e); g.gain.linearRampToValueAtTime(0, e + 0.03); src.stop(e + 0.04); }
  return { stop: at => { if (!isKick) choke(at + 0.03); }, choke };
}

function playSynth(ctx, dest, p, note, vel, t, dur, bpm) {
  const srcs = [], amp = new GainNode(ctx, { gain: 0 }), fil = new BiquadFilterNode(ctx, { type: p.ftype, Q: p.q });
  const mix = new GainNode(ctx, { gain: 1 }), freq = m => 440 * 2 ** ((m - 69) / 12);
  const oscs = [];
  for (const o of [p.o1, p.o2]) {
    if (o.lvl <= 0.001) continue;
    const n = Math.max(1, Math.round(o.uni)), lv = o.lvl / Math.sqrt(n), w = waves.get(o.wave);
    const sides = n > 1 && p.width > 0 ? [-p.width, p.width].map(pan => { const x = new StereoPannerNode(ctx, { pan }); x.connect(mix); return x; }) : [mix];
    for (let i = 0; i < n; i++) {
      const spread = n > 1 ? (i / (n - 1) * 2 - 1) * o.det : o.det;
      const osc = new OscillatorNode(ctx, { frequency: freq(note + o.oct * 12 + o.semi), detune: spread });
      if (w) { w.pw ??= new WeakMap(); if (!w.pw.has(ctx)) w.pw.set(ctx, new PeriodicWave(ctx, { real: w.re, imag: w.im })); osc.setPeriodicWave(w.pw.get(ctx)); } else osc.type = o.wave;
      const g = new GainNode(ctx, { gain: lv }); osc.connect(g).connect(sides[i % sides.length]);
      osc.start(t + (n > 1 ? Math.random() * 0.003 : 0)); srcs.push(osc); oscs.push(osc);
    }
  }
  if (p.noise > 0.001) { const b = new AudioBufferSourceNode(ctx, { buffer: noiseBuf(), loop: true }), g = new GainNode(ctx, { gain: p.noise * 0.7 }); b.connect(g).connect(mix); b.start(t, Math.random()); srcs.push(b); }
  let fmG = null;
  if (p.fm > 0.001) {
    const m = new OscillatorNode(ctx, { frequency: freq(note + p.o2.oct * 12 + p.o2.semi) }); fmG = new GainNode(ctx, { gain: p.fm * freq(note) });
    m.connect(fmG); for (const o of oscs) fmG.connect(o.frequency); m.start(t); srcs.push(m);
  }
  if (p.penv) for (const o of oscs) { const d = o.detune.value; o.detune.setValueAtTime(d + p.penv * 100, t); o.detune.setTargetAtTime(d, t, Math.max(0.002, p.pd / 2)); }
  let node = mix;
  if (p.drive > 0.01) node = node.connect(new WaveShaperNode(ctx, { curve: curve(p.drive) }));
  node = node.connect(fil);
  if (p.post > 0.01) node = node.connect(new WaveShaperNode(ctx, { curve: curve(p.post), oversample: '2x' }));
  node.connect(amp).connect(dest);
  const base = Math.min(20000, p.cut), top = Math.max(30, Math.min(20000, base * 2 ** p.fenv));
  fil.frequency.setValueAtTime(base, t);
  if (p.fenv) { fil.frequency.exponentialRampToValueAtTime(top, t + Math.max(0.001, p.fa)); fil.frequency.setTargetAtTime(base, t + Math.max(0.001, p.fa), Math.max(0.005, p.fd / 3)); }
  if (p.lfoTo !== 'off') {
    const l = new OscillatorNode(ctx, { type: p.lfoWave, frequency: p.lfoRate }), hit = (v, a) => { const g = new GainNode(ctx, { gain: v }); l.connect(g).connect(a); };
    if (p.lfoTo === 'pitch') for (const o of oscs) hit(p.lfoAmt * 1200, o.detune);
    else if (p.lfoTo === 'cut') hit(p.lfoAmt * 3000, fil.detune);
    else if (p.lfoTo === 'fm' && fmG) hit(p.lfoAmt * p.fm * freq(note), fmG.gain);
    else if (p.lfoTo === 'amp') { const tr = new GainNode(ctx, { gain: 1 - p.lfoAmt / 2 }); amp.disconnect(); amp.connect(tr).connect(dest); hit(p.lfoAmt / 2, tr.gain); }
    l.start(t); srcs.push(l);
  }
  const peak = p.vol * vel, a = Math.max(0.001, p.a), d = Math.max(0.005, p.d);
  const levelAt = x => (x <= a ? peak * x / a : peak * (p.s + (1 - p.s) * Math.exp(-(x - a) / (d / 3))));
  amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(peak, t + a); amp.gain.setTargetAtTime(peak * p.s, t + a, d / 3);
  const release = (at, r) => {
    const v = levelAt(Math.max(0, at - t));
    amp.gain.cancelScheduledValues(at); amp.gain.setValueAtTime(v, at); amp.gain.setTargetAtTime(0, at, Math.max(0.002, r / 4));
    for (const s of srcs) s.stop(at + r * 1.6 + 0.02);
  };
  if (srcs.length) srcs[0].onended = () => { amp.disconnect(); mix.disconnect(); };
  if (dur != null) {
    if (dur < a) { amp.gain.cancelScheduledValues(t + a); amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(levelAt(dur), t + dur); }
    release(t + Math.max(0.005, dur), p.r);
  }
  return { stop: at => release(Math.max(at, ctx.currentTime), p.r), choke: at => release(Math.max(at, ctx.currentTime), 0.01) };
}

// ---------- Séquenceur ----------
const isKickSound = s => s && (s.kind === 'kick' || (s.kind === 'sample' && s.cat === 'kick'));

export class Sequencer {
  constructor(ctx, mixer) { this.ctx = ctx; this.mixer = mixer; this.buses = new Map(); this.live = new Set(); this.lastKick = []; }
  /** Bus d'un clip : volume, fondus et balayage de filtre. */
  bus(clip, ti, origin, from, spb) {
    let b = this.buses.get(clip.id); if (b) return b;
    const ctx = this.ctx, time = x => origin + x * spb, s = Math.max(clip.start, from), e = clipEnd(clip);
    b = new GainNode(ctx, { gain: clip.gain }); let out = b;
    const env = x => Math.min(clip.fadeIn > 0 ? (x - clip.start) / clip.fadeIn : 1, clip.fadeOut > 0 ? (e - x) / clip.fadeOut : 1, 1) * clip.gain;
    if (clip.fadeIn > 0 || clip.fadeOut > 0) {
      b.gain.setValueAtTime(Math.max(0, env(s)), time(s));
      if (clip.fadeIn > 0 && s < clip.start + clip.fadeIn) b.gain.linearRampToValueAtTime(env(Math.min(e, clip.start + clip.fadeIn)), time(Math.min(e, clip.start + clip.fadeIn)));
      if (clip.fadeOut > 0) { const f = Math.max(s, e - clip.fadeOut); b.gain.setValueAtTime(Math.max(0, env(f)), time(f)); b.gain.linearRampToValueAtTime(0, time(e)); }
    }
    if (clip.sweep) {
      const [f0, f1] = clip.sweep, at = x => f0 * (f1 / f0) ** ((x - clip.start) / clip.len);
      const f = new BiquadFilterNode(ctx, { type: 'lowpass', Q: 1.5, frequency: at(s) });
      f.frequency.setValueAtTime(at(s), time(s)); f.frequency.exponentialRampToValueAtTime(f1, time(e)); out = b.connect(f);
    }
    out.connect(this.mixer.tr[ti].in); this.buses.set(clip.id, b);
    b.tail = out; return b;
  }
  /** Programme [b0, b1[. `origin` : instant du temps 0 ; `from` : position de départ ; `limit` : fin de boucle. */
  schedule(p, b0, b1, origin, from, limit = Infinity) {
    const spb = 60 / p.bpm, ev = [];
    p.tracks.forEach((t, ti) => {
      if (!this.mixer.audible(p, ti)) return;
      for (const c of t.clips) {
        const e = Math.min(clipEnd(c), limit);
        if (e <= b0 || c.start >= b1) continue;
        const first = b0 <= from + 1e-9;
        if (c.type === 'audio') {
          const s = Math.max(c.start, from);
          if (s >= b0 - 1e-9 && s < b1) ev.push({ b: s, ti, c, audio: true, off: s - c.start, d: e - s });
          continue;
        }
        const snd = getSound(c.sound); if (!snd) continue;
        const l0 = Math.max(0, Math.floor((b0 - c.start) / c.loop) - 1), l1 = Math.ceil((Math.min(b1, e) - c.start) / c.loop);
        for (let l = l0; l < l1; l++) for (const n of c.notes) {
          if (n.t >= c.loop) continue;
          const b = c.start + l * c.loop + n.t; let d = Math.min(n.d, e - b), at = b;
          if (d <= 0 || b < c.start - 1e-9) continue;
          if (at < b0 - 1e-9) { if (!(first && snd.kind === 'synth' && b + d > from + 0.05)) continue; d -= from - at; at = from; }
          if (at >= b1 - 1e-9) continue;
          ev.push({ b: at, ti, c, n, d, snd });
        }
      }
    });
    ev.sort((x, y) => x.b - y.b);
    const now = this.ctx.currentTime;
    for (const e of ev) {
      const at = Math.max(now, origin + e.b * spb), dest = this.bus(e.c, e.ti, origin, from, spb);
      let v = null;
      if (e.audio) {
        const s = getSound(e.c.sound), buffer = s && sampleBuffer(s.sampleId); if (!buffer) continue;
        const off = (e.c.offset || 0) + e.off * spb; if (off >= buffer.duration) continue;
        const src = new AudioBufferSourceNode(this.ctx, { buffer }), g = new GainNode(this.ctx, { gain: 0 }), end = at + e.d * spb;
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + 0.002);
        g.gain.setValueAtTime(1, Math.max(at + 0.002, end - 0.003)); g.gain.linearRampToValueAtTime(0, Math.max(at + 0.003, end));
        src.connect(g).connect(dest); src.start(at, off); src.stop(Math.max(at + 0.003, end));
        v = { choke: () => { try { src.stop(); } catch { /* déjà arrêté */ } } }; src.onended = () => this.live.delete(v);
      } else {
        const kick = isKickSound(e.snd);
        if (kick) {
          const last = this.lastKick[e.ti];
          if (last && at - last.at > 0.002) { for (const k of last.v) k.choke(at); this.lastKick[e.ti] = null; }
          this.duck(p, at, spb);
        }
        v = playSound(this.ctx, dest, e.snd, e.n.n, e.n.v, at, kick ? null : e.d * spb, p.bpm);
        if (v && kick) { const l = (this.lastKick[e.ti] ??= { at, v: [] }); l.v.push(v); }
      }
      if (v) { v.until = at + (e.d + 4) * spb + 3; this.live.add(v); }
    }
    for (const v of this.live) if (v.until < now) this.live.delete(v);
  }
  duck(p, at, spb) {
    p.tracks.forEach((t, i) => {
      const g = this.mixer.tr[i].duck.gain;
      if (t.fx.duck <= 0.01) return;
      g.setTargetAtTime(1 - t.fx.duck, Math.max(0, at - 0.003), 0.0015); g.setTargetAtTime(1, at + 0.12 * spb, 0.16 * spb);
    });
  }
  /** Repart à neuf (nouveau tour de boucle) sans couper ce qui sonne encore. */
  newPass() { const old = [...this.buses.values()]; this.buses.clear(); setTimeout(() => old.forEach(b => b.tail.disconnect()), 4000); }
  stop() {
    const now = this.ctx.currentTime;
    for (const b of this.buses.values()) b.tail.disconnect();
    for (const v of this.live) { try { v.choke(now); } catch { /* déjà arrêté */ } }
    this.live.clear(); this.buses.clear(); this.lastKick = [];
    for (const t of this.mixer.tr) { t.duck.gain.cancelScheduledValues(0); t.duck.gain.setTargetAtTime(1, now, 0.005); }
  }
}

/** Calcule d'avance les kicks du projet pour éviter un à-coup à la lecture. */
export async function warm(p) {
  let n = 0;
  for (const c of p.tracks.flatMap(t => t.clips)) if (c.type === 'notes') { const s = getSound(c.sound); if (s?.kind === 'kick') for (const m of new Set(c.notes.map(k => k.n))) { kickBuffer(s.p, m - 60); if (++n % 4 === 0) await new Promise(r => setTimeout(r)); } }
}

/** Rend le projet (ou certaines bandes) hors temps réel. Rend deux canaux Float32Array. */
export async function renderProject(p, { from = 0, to = projectEnd(p), only = null, tail = 2, dry = false, progress } = {}) {
  await warm(p);
  const spb = 60 / p.bpm, secs = (to - from) * spb + tail, ctx = new OfflineAudioContext(2, Math.ceil(secs * SR), SR);
  const mixer = new Mixer(ctx, p, only, dry), seq = new Sequencer(ctx, mixer), origin = 0.02 - from * spb, step = 1; // 1 s par tranche
  mixer.startLfos(p, 0.02, t => (t - origin) / spb);
  const beat = t => Math.min(to, (t - origin) / spb);
  const slice = t => seq.schedule(p, t === 0 ? from : beat(t + 0.1), beat(t + step + 0.1), origin, from, to);
  for (let t = step; t < secs; t += step) ctx.suspend(t).then(() => { slice(t); progress?.(t / secs); ctx.resume(); });
  slice(0);
  const out = await ctx.startRendering(), skip = Math.round(0.02 * SR);
  return [0, 1].map(c => out.getChannelData(c).slice(skip));
}

// ---------- Transport ----------
export const engine = {
  ctx: null, mixer: null, seq: null, playing: false, pos: 0, metro: false, origin: 0, segs: [],
  async init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') await this.ctx.resume(); return; }
    this.ctx = new AudioContext({ sampleRate: SR, latencyHint: 'interactive' });
    this.mixer = new Mixer(this.ctx, S.project); this.seq = new Sequencer(this.ctx, this.mixer);
  },
  /** Position entendue, en temps musicaux. */
  beat() {
    if (!this.playing) return this.pos;
    const t = this.ctx.currentTime - (this.ctx.outputLatency || 0); let s = this.segs[0];
    for (const k of this.segs) if (k.at <= t) s = k;
    return Math.max(s.from, s.from + (t - s.at) * S.project.bpm / 60);
  },
  async play(from = this.pos, countIn = 0) {
    await this.init(); if (this.playing) this.stop();
    await warm(S.project);
    const p = S.project, spb = 60 / p.bpm; this.bpm = p.bpm;
    if (p.loop.on && (from >= p.loop.b || from < p.loop.a) && !countIn) from = p.loop.a;
    const at = this.ctx.currentTime + 0.08 + countIn * spb;
    for (let i = 0; i < countIn; i++) this.click(at - (countIn - i) * spb, i % 4 === 0);
    Object.assign(this, { playing: true, startAt: at, startBeat: from, origin: at - from * spb, next: from, from, noLoop: countIn > 0, segs: [{ at, from }] });
    this.mixer.startLfos(p, at, t => (t - this.origin) * this.bpm / 60);
    this.tick(); this.timer = setInterval(() => this.tick(), 40); changedTransport();
  },
  tick() {
    const p = S.project, now = this.ctx.currentTime;
    if (p.bpm !== this.bpm) { const b = this.beat(); this.play(b); return; }
    const spb = 60 / p.bpm, loop = p.loop.on && !this.noLoop && p.loop.b > p.loop.a && this.from < p.loop.b ? p.loop : null;
    // Avance de 250 ms : absorbe les à-coups de l'interface
    for (let guard = 0; guard < 50; guard++) {
      const ahead = (now + 0.25 - this.origin) / spb; if (this.next >= ahead - 1e-6) break;
      const end = loop ? Math.min(ahead, loop.b) : ahead;
      if (end > this.next) { this.seq.schedule(p, this.next, end, this.origin, this.from, loop ? loop.b : Infinity); if (this.metro) for (let b = Math.ceil(this.next - 1e-6); b < end - 1e-6; b++) this.click(this.origin + b * spb, b % 4 === 0); this.next = end; }
      if (loop && this.next >= loop.b - 1e-6) { this.origin += (loop.b - loop.a) * spb; this.next = this.from = loop.a; this.segs.push({ at: this.origin + loop.a * spb, from: loop.a }); if (this.segs.length > 6) this.segs.shift(); this.seq.newPass(); }
    }
    if (!loop && !this.recording && this.beat() > projectEnd(p) + 4) { this.stop(); this.pos = 0; changedTransport(); }
  },
  stop() {
    if (!this.playing) return;
    this.pos = this.beat(); this.playing = false; clearInterval(this.timer); this.seq.stop(); this.mixer.stopLfos(S.project); changedTransport();
  },
  seek(b) { const was = this.playing; if (was) this.stop(); this.pos = Math.max(0, b); if (was) this.play(this.pos); else changedTransport(); },
  click(t, strong) {
    const o = new OscillatorNode(this.ctx, { frequency: strong ? 1800 : 1200 }), g = new GainNode(this.ctx, { gain: 0 });
    g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04); o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + 0.05);
  },
  /** Écoute directe d'un son, par la bande `ti` si elle est donnée. */
  async preview(sound, note = 60, dur = 0.5, ti = null) {
    await this.init(); return playSound(this.ctx, ti == null ? this.mixer.sum : this.mixer.tr[ti].in, sound, note, 0.85, this.ctx.currentTime + 0.005, dur, S.project.bpm);
  },
  level(an) {
    if (!an) return 0; const b = (this._b ??= new Float32Array(1024)), v = b.subarray(0, an.fftSize); an.getFloatTimeDomainData(v);
    let p = 0; for (const x of v) if (Math.abs(x) > p) p = Math.abs(x); return p;
  },
};
const tl = new Set();
export const onTransport = f => tl.add(f);
const changedTransport = () => { for (const f of tl) f(); };

// ---------- Enregistrement ----------
const WORKLET = `registerProcessor('prise', class extends AudioWorkletProcessor {
  process(i) { const c = i[0]; if (c.length) this.port.postMessage({ f: currentFrame, ch: c.map(x => x.slice()) }); return true; } });`;
let workletReady;

export const recorder = {
  stream: null, deviceId: '', peak: 0,
  async inputs() { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput'); },
  async open(deviceId = this.deviceId) {
    await engine.init(); this.close(); this.deviceId = deviceId;
    // Pas de traitement « téléphone » : il abîme la musique
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const ctx = engine.ctx;
    await (workletReady ??= ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))));
    this.src = ctx.createMediaStreamSource(this.stream); this.node = new AudioWorkletNode(ctx, 'prise', { numberOfOutputs: 0 });
    this.node.port.onmessage = e => { let p = 0; for (const x of e.data.ch[0]) p = Math.max(p, Math.abs(x)); this.peak = Math.max(p, this.peak * 0.97); if (this.chunks) this.chunks.push(e.data); };
    this.src.connect(this.node);
  },
  start() { this.chunks = []; },
  /** Rend l'audio capté à partir de l'instant `at` (en compensant la latence), ou null. */
  finish(at = null) {
    const ch = this.chunks; this.chunks = null; if (!ch?.length) return null;
    const lat = at == null ? 0 : (engine.ctx.outputLatency || engine.ctx.baseLatency || 0) + (this.stream?.getAudioTracks()[0]?.getSettings().latency || 0);
    const f0 = at == null ? ch[0].f : Math.round((at + lat) * SR), last = ch.at(-1), n = last.f + last.ch[0].length - f0;
    if (n < SR * 0.05) return null;
    const nc = Math.max(...ch.map(k => k.ch.length)), out = Array.from({ length: nc }, () => new Float32Array(n));
    for (const k of ch) for (let c = 0; c < nc; c++) { const x = k.ch[c] || k.ch[0], o = k.f - f0; if (o >= 0) out[c].set(x.subarray(0, Math.max(0, n - o)), o); else if (o + x.length > 0) out[c].set(x.subarray(-o), 0); }
    // Un micro mono annoncé en stéréo donne deux canaux identiques : on n'en garde qu'un
    if (nc === 2 && out[0].every((v, i) => i % 97 || Math.abs(v - out[1][i]) < 1e-6)) out.pop();
    return out;
  },
  close() { this.stream?.getTracks().forEach(t => t.stop()); this.src?.disconnect(); this.node?.disconnect(); this.stream = null; this.peak = 0; },
};
