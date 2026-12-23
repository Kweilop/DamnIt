// État du projet, historique d'annulation, sons et fichier .damnit
import { FACTORY, TRACK_COLORS } from './presets.js';
import { SR } from './dsp.js';

let counter = 0;
export const uid = p => p + Date.now().toString(36) + (counter++).toString(36);

/** id -> { name, ch: [Float32Array] }. Un enregistrement n'est jamais modifié sur place. */
export const samples = new Map();

const TRACK_NAMES = ['Kick', 'Batterie', 'Basse', 'Screech', 'Lead', 'Nappes', 'Effets', 'Voix'];
export const FX_DEFAULT = { low: 0, mid: 0, midf: 1200, high: 0, drive: 0, ftype: 'off', cut: 8000, res: 1,
  mod: 'off', modRate: 1, modDepth: 0.5, modWave: 'sine', delay: 0, reverb: 0, duck: 0 };

export const newTrack = i => ({ id: 't' + i, name: TRACK_NAMES[i], color: TRACK_COLORS[i], vol: 0.8, pan: 0,
  mute: false, solo: false, source: 'micro', fx: { ...FX_DEFAULT, duck: i > 1 ? 0.6 : 0 }, clips: [] });

export function newProject() {
  return { v: 1, name: 'Sans titre', bpm: 155, key: 5, style: 'raw', master: 1.15,
    loop: { on: false, a: 0, b: 16 }, markers: [], tracks: Array.from({ length: 8 }, (_, i) => newTrack(i)), sounds: [] };
}

export const S = {
  project: newProject(), path: null, dirty: false,
  selTracks: new Set([0]), selClips: new Set(), armed: new Set(),
  module: 'bande', kick: 'smp:rawstyle_1_classic',
};

export const getSound = id => FACTORY.get(id) || S.project.sounds.find(s => s.id === id);
export const clipEnd = c => c.start + c.len;
export const findClip = id => { for (const t of S.project.tracks) { const c = t.clips.find(k => k.id === id); if (c) return [c, t]; } return [null, null]; };
export const projectEnd = (p = S.project) => Math.max(0, ...p.tracks.flatMap(t => t.clips.map(clipEnd)));

const listeners = new Set();
export const onChange = fn => listeners.add(fn);
export const changed = (what, tag) => { for (const f of listeners) f(what, tag); };

const undoStack = [], redoStack = [];
/** Toute modification du projet passe par ici pour pouvoir être annulée. */
export function edit(fn, tag) {
  const before = JSON.stringify(S.project), last = undoStack.at(-1);
  const r = fn(S.project);
  if (!(tag && last && last.tag === tag && Date.now() - last.at < 900)) undoStack.push({ json: before, tag, at: Date.now() });
  else last.at = Date.now();
  if (undoStack.length > 80) undoStack.shift();
  redoStack.length = 0; S.dirty = true; changed('project', tag);
  return r;
}
function swap(from, to) {
  const e = from.pop(); if (!e) return false;
  to.push({ json: JSON.stringify(S.project) }); S.project = JSON.parse(e.json); S.selClips.clear(); S.dirty = true; changed('project');
  return true;
}
export const undo = () => swap(undoStack, redoStack);
export const redo = () => swap(redoStack, undoStack);
export function replaceProject(p, path = null) {
  undoStack.length = redoStack.length = 0;
  Object.assign(S, { project: p, path, dirty: false, selTracks: new Set([0]), selClips: new Set(), armed: new Set() });
  changed('load');
}

export function addSample(name, ch) { const id = uid('s'); samples.set(id, { name, ch }); return id; }

// ---------- Fichier .damnit : « DMNT », taille de l'en-tête, en-tête JSON, audio flottant ----------
export function packProject(p = S.project) {
  const used = new Set();
  for (const s of p.sounds) if (s.sampleId) used.add(s.sampleId);
  const list = [...used].filter(id => samples.has(id) && !id.startsWith('f:')).map(id => { const s = samples.get(id); return { id, name: s.name, n: s.ch[0].length, c: s.ch.length }; });
  let head = new TextEncoder().encode(JSON.stringify({ sr: SR, project: p, samples: list }));
  const pad = (4 - head.length % 4) % 4; // en-tête alignée sur 4 octets, complétée par des espaces
  if (pad) { const h = new Uint8Array(head.length + pad).fill(32); h.set(head); head = h; }
  const out = new Uint8Array(8 + head.length + list.reduce((a, s) => a + s.n * s.c * 4, 0));
  out.set([68, 77, 78, 84]); new DataView(out.buffer).setUint32(4, head.length, true); out.set(head, 8);
  let o = 8 + head.length;
  for (const s of list) for (const ch of samples.get(s.id).ch) { out.set(new Uint8Array(ch.buffer, ch.byteOffset, ch.byteLength), o); o += ch.byteLength; }
  return out;
}

export function unpackProject(bytes) {
  if (bytes.length < 8 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'DMNT') throw new Error('Ce fichier n’est pas un projet DamnIt.');
  const n = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true);
  let head;
  try { head = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + n))); } catch { throw new Error('Ce projet DamnIt est abîmé et ne peut pas être lu.'); }
  if (!Array.isArray(head.project?.tracks) || head.project.tracks.length !== 8) throw new Error('Ce projet DamnIt est abîmé et ne peut pas être lu.');
  let o = 8 + n;
  if (bytes.length < o + head.samples.reduce((a, s) => a + s.n * s.c * 4, 0)) throw new Error('Il manque de l’audio dans ce projet : le fichier est incomplet.');
  for (const s of head.samples) {
    const ch = [];
    for (let c = 0; c < s.c; c++) { ch.push(new Float32Array(bytes.slice(o, o + s.n * 4).buffer)); o += s.n * 4; }
    samples.set(s.id, { name: s.name, ch });
  }
  head.project.tracks.forEach((t, i) => { t.fx = { ...FX_DEFAULT, ...t.fx }; t.color = TRACK_COLORS[i]; });
  return head.project;
}
