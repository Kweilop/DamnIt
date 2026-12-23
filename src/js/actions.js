// Actions communes aux deux modules : poser, couper, fusionner des sons et des clips.
import { S, edit, getSound, samples, addSample, uid, findClip, clipEnd } from './state.js';
import { engine, renderProject } from './engine.js';
import { toast } from './ui.js';
import { SR } from './dsp.js';

export const seconds = snd => { const s = samples.get(snd.sampleId); return s ? s.ch[0].length / SR : 0; };
export const selTrack = () => [...S.selTracks][0] ?? 0;
export const isKick = s => s && (s.kind === 'kick' || s.cat === 'kick');
export const newClip = o => ({ id: uid('c'), type: 'notes', gain: 1, fadeIn: 0, fadeOut: 0, sweep: null, ...o });

/** Transposition qui accorde un kick à la tonalité du projet. */
export function kickNote(snd) {
  const tail = snd.kind === 'kick' ? snd.p.tail : snd.root; if (tail == null) return 60;
  const d = (((S.project.key - tail) % 12) + 12) % 12; return 60 + (d > 6 ? d - 12 : d);
}
/** Note de départ d'un son à jouer : la tonique du projet, dans le registre du son. */
export function homeNote(snd) {
  if (isKick(snd)) return kickNote(snd);
  if (snd.melodic) { const mid = (snd.notes[0] + snd.notes.at(-1)) / 2, n = Math.floor(mid / 12) * 12 + S.project.key; return [n - 12, n, n + 12].reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a)); }
  if (snd.kind === 'kit') return 3;
  return snd.kind === 'synth' ? S.project.key + ({ basse: 36, nappe: 48 }[snd.cat] ?? 60) : 60;
}
/** Clip pour un son. Un son à jouer donne un motif vide : c'est à la personne d'y écrire ses notes. */
export function clipFor(snd, beat, bpm = S.project.bpm) {
  if (isKick(snd) || snd.kind === 'kit') return newClip({ sound: snd.id, start: beat, len: 4, loop: 4, notes: [] });
  if (snd.kind === 'synth' || snd.melodic) return newClip({ sound: snd.id, start: beat, len: 16, loop: 16, notes: [] });
  return newClip({ type: 'audio', sound: snd.id, start: beat, len: Math.max(0.125, seconds(snd) * bpm / 60), offset: 0 });
}
export function place(id, ti = selTrack(), beat = Math.round(engine.beat())) {
  const snd = getSound(id); if (!snd) return;
  const c = clipFor(snd, beat); if (c.type === 'notes') c.start = Math.floor(beat / 4) * 4; // un motif commence sur une mesure
  edit(p => p.tracks[ti].clips.push(c)); S.selClips = new Set([c.id]); S.selTracks = new Set([ti]);
  return c;
}
/** Retourne l'id d'un nouveau son du projet. */
export function addSound(s) { const id = uid('u'); edit(p => p.sounds.push({ ...s, id })); return id; }

export async function importFiles(files, cat) {
  const ids = [];
  for (const f of files) {
    try {
      const u = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
      const b = await new OfflineAudioContext(2, 1, SR).decodeAudioData(u.slice().buffer);
      const name = f.name.replace(/\.[^.]+$/, '');
      ids.push(addSound({ name, kind: 'sample', cat, sampleId: addSample(name, Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, c) => b.getChannelData(c).slice())) }));
    } catch { toast(`« ${f.name} » ne peut pas être lu. Utilise un WAV, MP3, FLAC, OGG ou M4A.`); }
  }
  if (ids.length) toast(ids.length > 1 ? `${ids.length} sons importés dans « Mes sons »` : 'Son importé dans « Mes sons »');
  return ids;
}
export const AUDIO_FILTER = [{ name: 'Sons', extensions: ['wav', 'mp3', 'flac', 'ogg', 'm4a', 'aac'] }];

export function removeClips(ids = S.selClips) { if (!ids.size) return; edit(p => p.tracks.forEach(t => { t.clips = t.clips.filter(c => !ids.has(c.id)); })); S.selClips.clear(); }
export function duplicate() {
  const src = [...S.selClips].map(findClip).filter(([c]) => c); if (!src.length) return;
  const a = Math.min(...src.map(([c]) => c.start)), b = Math.max(...src.map(([c]) => clipEnd(c))), ids = new Set();
  edit(() => src.forEach(([c, t]) => { const k = { ...structuredClone(c), id: uid('c'), start: c.start + b - a }; t.clips.push(k); ids.add(k.id); }));
  S.selClips = ids;
}
/** Coupe un clip en deux sans changer ce qu'on entend. */
export function splitClip(c, t, at) {
  const cut = at - c.start; if (cut <= 0.01 || cut >= c.len - 0.01) return null;
  const r = { ...structuredClone(c), id: uid('c'), start: at, len: c.len - cut };
  if (c.type === 'audio') r.offset = (c.offset || 0) + cut * 60 / S.project.bpm;
  else shiftNotes(r, cut);
  if (c.sweep) { const m = c.sweep[0] * (c.sweep[1] / c.sweep[0]) ** (cut / c.len); r.sweep = [m, c.sweep[1]]; c.sweep = [c.sweep[0], m]; }
  c.len = cut; r.fadeIn = 0; c.fadeOut = 0; r.fadeOut = Math.min(r.fadeOut, r.len); c.fadeIn = Math.min(c.fadeIn, c.len);
  t.clips.push(r); return r;
}
/** Décale la boucle de notes pour qu'elle garde sa place quand le début du clip bouge. */
export function shiftNotes(c, by) { for (const n of c.notes) n.t = +(((n.t - by) % c.loop + c.loop) % c.loop).toFixed(5); c.notes.sort((a, b) => a.t - b.t); }
export function splitAtHead() {
  const at = engine.beat(); let n = 0;
  edit(p => p.tracks.forEach(t => { for (const c of [...t.clips]) if (S.selClips.has(c.id) && splitClip(c, t, at)) n++; }));
  if (!n) toast('Place la tête de lecture à l’intérieur d’un clip sélectionné pour le couper.');
}
let clipboard = [];
export function copy() { clipboard = S.project.tracks.flatMap((t, ti) => t.clips.filter(c => S.selClips.has(c.id)).map(c => ({ ti, c: structuredClone(c) }))); if (clipboard.length) toast(clipboard.length > 1 ? `${clipboard.length} clips copiés` : 'Clip copié'); }
export function paste() {
  if (!clipboard.length) return; const a = Math.min(...clipboard.map(k => k.c.start)), at = Math.round(engine.beat()), ids = new Set();
  edit(p => clipboard.forEach(({ ti, c }) => { const k = { ...structuredClone(c), id: uid('c'), start: c.start - a + at }; if (getSound(k.sound)) { p.tracks[ti].clips.push(k); ids.add(k.id); } })); S.selClips = ids;
}

/** Assemble les bandes sélectionnées en un seul enregistrement, posé sur la première. */
export async function mergeTracks() {
  const sel = [...S.selTracks].sort((a, b) => a - b), p = S.project, clips = sel.flatMap(i => p.tracks[i].clips);
  if (!clips.length) return toast('Ces bandes sont vides : pose ou enregistre des sons avant de les assembler.');
  const from = Math.min(...clips.map(c => c.start)), to = Math.max(...clips.map(clipEnd));
  toast('Assemblage en cours…');
  const ch = await renderProject(p, { from, to, only: new Set(sel), tail: 1.5, dry: true });
  const name = 'Assemblage ' + sel.map(i => p.tracks[i].name).join(' + ');
  const sampleId = addSample(name, ch), id = uid('u');
  edit(q => {
    q.sounds.push({ id, name, kind: 'sample', sampleId });
    sel.forEach(i => { q.tracks[i].clips = []; });
    const t = q.tracks[sel[0]]; // effets et volume sont déjà dans le son : la bande repart à plat
    Object.assign(t, { vol: 1, pan: 0, mute: false }); Object.assign(t.fx, { low: 0, mid: 0, high: 0, drive: 0, ftype: 'off', mod: 'off', delay: 0, reverb: 0, duck: 0 });
    t.clips = [newClip({ type: 'audio', sound: id, start: from, len: ch[0].length / SR * q.bpm / 60, offset: 0 })];
  });
  S.selTracks = new Set([sel[0]]); S.selClips = new Set(); toast(`${sel.length > 1 ? sel.length + ' bandes assemblées' : 'Bande figée'} sur « ${p.tracks[sel[0]].name} ». Ctrl+Z pour revenir en arrière.`);
}
