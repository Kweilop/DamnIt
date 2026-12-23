// Module son : à gauche on fabrique un son numérique, à droite on transforme un enregistrement
import { S, edit, getSound, samples, addSample, onChange } from './state.js';
import { engine, recorder, kickBuffer, playSound, waveList, toBuffer } from './engine.js';
import { h, slider, knob, select, toast, fit, drawWave, drag } from './ui.js';
import { KICKS, SYNTHS, SYNTH_DEFAULT, LFO_TARGETS, noteName, FACTORY } from './presets.js';
import { KICK_PARAMS, KICK_DEFAULT, EDIT_FX, SR, rng } from './dsp.js';
import { addSound, importFiles, AUDIO_FILTER, place, selTrack, kickNote } from './actions.js';

const root = document.getElementById('son'), P = '%01';
const lab = { mode: 'synth', base: 'syn:screech', name: '', p: null, own: null };
const ed = { ch: null, name: '', own: null, sel: null, undo: [], fx: 'distort', args: {}, src: null, t0: 0 };
const crea = h('section', { 'aria-label': 'Créer un son numérique' }), modif = h('section', { 'aria-label': 'Modifier un enregistrement' });
root.append(crea, modif);
let goBande = () => {};

// ---------- Créer ----------
function loadLab(s) { lab.mode = s.kind; lab.base = s.id; lab.own = s.id[0] === 'u' ? s.id : null; lab.name = lab.own ? s.name : s.name + ' à moi'; lab.cat = s.cat; lab.style = s.style; lab.p = structuredClone(s.kind === 'kick' ? { ...KICK_DEFAULT, ...s.p } : { ...SYNTH_DEFAULT, ...s.p }); }
export const labSound = () => ({ id: 'lab', name: lab.name, kind: lab.mode, p: lab.p, cat: lab.cat });
let scopeCv, kickTimer;
const put = (o, k, v) => { o[k] = v; if (lab.mode === 'kick') { clearTimeout(kickTimer); kickTimer = setTimeout(drawKick, 60); } };
function drawKick() { if (lab.mode !== 'kick' || !scopeCv?.clientWidth) return; const x = kickBuffer(lab.p).getChannelData(0), w = scopeCv.clientWidth; drawWave(fit(scopeCv, w, 104), x, 0, x.length, w, 104, '#FF2E6E'); }

function renderCrea() {
  const p = lab.p, sl = (o, k, l, a, b, st, u, x) => knob(l, a, b, st, o[k], u, v => put(o, k, v), x), sec = (n, ...k) => { const c = k.filter(e => e.tagName === 'SELECT'); return h('section', {}, h('h3', {}, n), c.length > 0 && h('div', { className: 'choix' }, c), h('div', { className: 'potards' }, k.filter(e => e.tagName !== 'SELECT'))); }, ch = (o, k, l, opt) => select(l, opt, o[k], v => put(o, k, v));
  const own = S.project.sounds.filter(s => s.kind === lab.mode), fac = lab.mode === 'kick' ? KICKS : SYNTHS, groups = [];
  if (lab.mode === 'synth') {
    const osc = (o, n) => sec(n, ch(o, 'wave', 'Forme d’onde', waveList), sl(o, 'lvl', 'Niveau', 0, 1, 0.01, P), sl(o, 'oct', 'Octave', -3, 3, 1, ''), sl(o, 'semi', 'Demi-tons', -12, 12, 1, ''), sl(o, 'uni', 'Voix', 1, 9, 1, ''), sl(o, 'det', 'Désaccord', 0, 80, 1, 'cents'));
    groups.push(osc(p.o1, 'Oscillateur 1'), osc(p.o2, 'Oscillateur 2'),
      sec('Matière', sl(p, 'fm', 'FM', 0, 10, 0.05, '', { title: 'L’oscillateur 2 module le 1 : l’ingrédient des screeches' }), sl(p, 'noise', 'Bruit', 0, 1, 0.01, P), sl(p, 'drive', 'Distorsion avant filtre', 0, 1, 0.01, P), sl(p, 'post', 'Distorsion après filtre', 0, 1, 0.01, P), sl(p, 'width', 'Largeur stéréo', 0, 1, 0.01, P), sl(p, 'vol', 'Volume', 0, 1, 0.01, P)),
      sec('Filtre', ch(p, 'ftype', 'Type de filtre', [['lowpass', 'Passe-bas'], ['bandpass', 'Passe-bande'], ['highpass', 'Passe-haut'], ['notch', 'Coupe-bande']]), sl(p, 'cut', 'Coupure', 40, 18000, 1, 'Hz', { log: true }), sl(p, 'q', 'Résonance', 0.3, 24, 0.1, ''), sl(p, 'fenv', 'Enveloppe', -5, 5, 0.1, 'oct'), sl(p, 'fa', 'Montée', 0.001, 2, 0.001, 's', { log: true }), sl(p, 'fd', 'Descente', 0.01, 3, 0.01, 's', { log: true })),
      sec('Volume dans le temps', sl(p, 'a', 'Attaque', 0.001, 3, 0.001, 's', { log: true }), sl(p, 'd', 'Chute', 0.01, 3, 0.01, 's', { log: true }), sl(p, 's', 'Maintien', 0, 1, 0.01, P), sl(p, 'r', 'Relâche', 0.01, 4, 0.01, 's', { log: true }), sl(p, 'penv', 'Saut de hauteur', -24, 24, 1, 'dt'), sl(p, 'pd', 'Durée du saut', 0.005, 1, 0.001, 's', { log: true })),
      sec('Modulation', ch(p, 'lfoTo', 'Cible de la modulation', LFO_TARGETS), ch(p, 'lfoWave', 'Forme de la modulation', [['sine', 'Ronde'], ['triangle', 'Triangle'], ['sawtooth', 'Rampe'], ['square', 'Carrée']]), sl(p, 'lfoRate', 'Vitesse', 0.05, 40, 0.01, 'Hz', { log: true }), sl(p, 'lfoAmt', 'Profondeur', 0, 1, 0.01, P)));
  } else {
    const by = Object.fromEntries(KICK_PARAMS.map(([k, l, a, b, st, u]) => [k, () => sl(p, k, l, a, b, st, u === 'note' ? noteName : u === '%' ? P : u, { def: KICK_DEFAULT[k], log: ['punch', 'pdecay', 'tone', 'screamf'].includes(k) })])), g = (...k) => k.map(x => by[x]());
    groups.push(sec('Attaque', ...g('punch', 'pdecay', 'click', 'gap')), sec('Queue', ...g('tail', 'len', 'slide', 'sub')),
      sec('Distorsion', ch(p, 'mode', 'Type de distorsion', [['tanh', 'Saturée'], ['hard', 'Écrêtée'], ['fold', 'Repliée'], ['tube', 'Lampe']]), ...g('drive', 'stages', 'crunch')), sec('Timbre', ...g('tone', 'res', 'scream', 'screamf', 'bright')));
  }
  scopeCv = h('canvas', { className: 'scope' });
  const name = h('input', { type: 'text', value: lab.name, 'aria-label': 'Nom du son', oninput: () => { lab.name = name.value; } });
  const save = replace => { const d = { name: name.value.trim() || 'Sans nom', kind: lab.mode, p: structuredClone(lab.p), cat: lab.mode === 'kick' ? 'kick' : lab.cat, style: lab.style }; if (replace && getSound(lab.own)) edit(q => Object.assign(q.sounds.find(s => s.id === lab.own), d)); else lab.own = addSound(d); lab.base = lab.own; if (d.kind === 'kick') S.kick = lab.own; toast(`« ${d.name} » est dans tes sons`); renderCrea(); return lab.own; };
  const sc = crea.querySelector('.groupes')?.scrollTop || 0;
  crea.className = lab.mode === 'kick' ? 'modkick' : '';
  crea.replaceChildren(h('div', { className: 'ligne' }, h('h2', {}, 'Créer un son numérique'), h('span', { className: 'pousse' }), h('div', { className: 'seg' }, [['synth', 'Synthé'], ['kick', 'Kick']].map(([m, n]) => h('button', { 'aria-pressed': String(lab.mode === m), onclick: () => { loadLab(getSound(m === 'kick' ? (getSound(S.kick)?.kind === 'kick' ? S.kick : 'kick:rempart') : 'syn:screech')); renderCrea(); } }, n)))),
    h('div', { className: 'ligne' }, select('Partir de', [...own.map(s => [s.id, s.name]), ...fac.map(s => [s.id, s.name])], lab.base, v => { loadLab(getSound(v)); renderCrea(); hear(); }), h('button', { title: 'Tire des réglages au hasard autour du son actuel', onclick: () => { mutate(); renderCrea(); hear(); } }, 'Varier'), h('button', { className: 'fort', onclick: hear }, 'Écouter')),
    scopeCv, h('div', { className: 'groupes' }, groups), h('div', { className: 'ligne' }, name, lab.own && h('button', { onclick: () => save(true) }, 'Mettre à jour'), h('button', { className: lab.own ? '' : 'fort', onclick: () => save(false) }, lab.own ? 'Garder une copie' : 'Garder ce son'), h('button', { title: `Garde le son et le pose sur « ${S.project.tracks[selTrack()].name} »`, onclick: () => { place(save(!!lab.own)); goBande(); } }, 'Poser sur la bande'), h('button', { title: 'Calcule le son et l’ouvre à droite pour le transformer', onclick: toEditor }, 'Transformer')), keys());
  crea.querySelector('.groupes').scrollTop = sc; requestAnimationFrame(drawKick);
}
function hear() { return lab.mode === 'kick' ? engine.preview(labSound(), kickNote(labSound())) : engine.preview(labSound(), S.project.key + (lab.cat === 'basse' ? 36 : lab.cat === 'nappe' ? 48 : 60), 0.7); }
function mutate() {
  const r = rng(Date.now()), v = (o, k, a, b, amt = 0.22, int) => { let x = o[k] + (r() * 2 - 1) * (b - a) * amt; x = Math.max(a, Math.min(b, x)); o[k] = int ? Math.round(x) : x; }, lg = (o, k, a, b) => { o[k] = Math.max(a, Math.min(b, o[k] * 2 ** ((r() * 2 - 1) * 1.1))); }, p = lab.p;
  if (lab.mode === 'kick') { lg(p, 'punch', 120, 1400); lg(p, 'pdecay', 0.008, 0.09); lg(p, 'tone', 120, 4000); lg(p, 'screamf', 300, 4000); lg(p, 'drive', 3, 30); for (const k of ['click', 'gap', 'scream', 'crunch', 'sub']) v(p, k, 0, 1); v(p, 'res', 0, 24); v(p, 'stages', 2, 5, 0.3, true); p.mode = ['tanh', 'hard', 'fold', 'tube'][Math.floor(r() * 4)]; }
  else { lg(p, 'cut', 200, 14000); lg(p, 'lfoRate', 0.2, 25); lg(p, 'q', 0.5, 16); v(p, 'fm', 0, 8, 0.2); v(p, 'fenv', -3, 4); v(p, 'drive', 0, 1); v(p, 'post', 0, 1); v(p, 'lfoAmt', 0, 0.7); if (r() < 0.4) p.o1.wave = waveList[Math.floor(r() * waveList.length)][0]; }
}
async function toEditor() {
  if (lab.mode === 'kick') return setEd([kickBuffer(lab.p).getChannelData(0).slice()], lab.name);
  await engine.init(); const p = lab.p, dur = 60 / S.project.bpm * 2, ctx = new OfflineAudioContext(2, Math.ceil((dur + p.r * 1.6 + 0.1) * SR), SR);
  playSound(ctx, ctx.destination, labSound(), S.project.key + (lab.cat === 'basse' ? 36 : 60), 0.85, 0, dur); const b = await ctx.startRendering(); setEd([b.getChannelData(0).slice(), b.getChannelData(1).slice()], lab.name);
}

// ---------- Clavier ----------
const CODES = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon'];
const AZERTY = ['Q', 'Z', 'S', 'E', 'D', 'F', 'T', 'G', 'Y', 'H', 'U', 'J', 'K', 'O', 'L', 'P', 'M']; // mêmes touches physiques
let oct = 60; const held = new Map(); export const played = { rec: null };
/** Son et bande joués au clavier : ceux de la bande armée, sinon le son en cours de création. */
function target() { if (S.module === 'son') return [labSound(), null]; const i = [...S.armed].find(k => S.project.tracks[k].source === 'synthe'); if (i == null) return [null]; const t = S.project.tracks[i]; return [getSound(t.clips.findLast(c => c.type === 'notes')?.sound) || getSound(i === 0 ? S.kick : i === 1 ? 'kit:909' : lab.own || 'syn:supersaw'), i]; }
export const keyboardActive = () => !!target()[0];
export const keyboardSound = () => target()[0];
export async function noteOn(n, vel = 0.9) {
  if (held.has(n)) return; const [s, ti] = target(); if (!s) return; const m = s.kind === 'kit' ? n - 60 : n; if (s.kind === 'kit' && !s.slots[m]) return;
  const k = { beat: engine.beat(), vel, m, off: false }; held.set(n, k); document.querySelector(`#clavier [data-n="${n}"]`)?.classList.add('joue');
  await engine.init(); k.v = playSound(engine.ctx, ti == null ? engine.mixer.sum : engine.mixer.tr[ti].in, s, m, vel, engine.ctx.currentTime, null, S.project.bpm); if (k.off) k.v?.stop(engine.ctx.currentTime + 0.02);
}
export function noteOff(n) {
  const k = held.get(n); if (!k) return; held.delete(n); k.off = true; document.querySelector(`#clavier [data-n="${n}"]`)?.classList.remove('joue'); k.v?.stop(engine.ctx.currentTime);
  if (played.rec) played.rec.push({ t: k.beat, d: Math.max(0.06, engine.beat() - k.beat), n: k.m, v: k.vel });
}
export function allOff() { for (const n of [...held.keys()]) noteOff(n); }
export function keyEvent(e, down) { if (e.code === 'KeyZ' || e.code === 'KeyX') { if (down && !e.repeat) { allOff(); oct = Math.max(24, Math.min(96, oct + (e.code === 'KeyZ' ? -12 : 12))); if (S.module === 'son') crea.querySelector('#clavier')?.replaceWith(keys()); } return true; } const i = CODES.indexOf(e.code); if (i < 0) return false; if (!e.repeat) down ? noteOn(oct + i) : noteOff(oct + i); return true; }
function keys() {
  const el = h('div', { id: 'clavier', title: 'Joue avec la souris ou les touches du clavier. W et X changent d’octave.' }), whites = [], n0 = oct; let cur = null;
  const total = 24; for (let i = 0; i <= total; i++) if (![1, 3, 6, 8, 10].includes(i % 12)) whites.push(i);
  whites.forEach(i => el.append(h('button', { className: 'bl', 'data-n': n0 + i, tabIndex: -1, 'aria-label': noteName(n0 + i) }, i % 12 === 0 ? noteName(n0 + i) : AZERTY[i] || '')));
  for (let i = 0; i < total; i++) if ([1, 3, 6, 8, 10].includes(i % 12)) { const w = whites.filter(k => k < i).length; el.append(h('button', { className: 'no', 'data-n': n0 + i, tabIndex: -1, 'aria-label': noteName(n0 + i), style: { left: `calc(${w / whites.length * 100}% - 1.6%)`, width: '3.2%' } }, AZERTY[i] || '')); }
  const at = e => +document.elementFromPoint(e.clientX, e.clientY)?.closest('#clavier button')?.dataset.n || null;
  el.addEventListener('pointerdown', e => { e.preventDefault(); cur = at(e); if (cur) noteOn(cur); drag(e, ev => { const n = at(ev); if (n !== cur) { if (cur) noteOff(cur); cur = n; if (n) noteOn(n); } }, () => { if (cur) noteOff(cur); cur = null; }); });
  return el;
}
export async function initMidi() {
  try { const m = await navigator.requestMIDIAccess(); const wire = () => { for (const i of m.inputs.values()) i.onmidimessage = e => { const [s, n, v] = e.data, c = s & 0xf0; if (c === 0x90 && v) noteOn(n, v / 127); else if (c === 0x80 || c === 0x90) noteOff(n); }; }; wire(); m.onstatechange = e => { wire(); if (e.port.type === 'input' && e.port.state === 'connected' && e.port.connection === 'closed') toast(`Clavier MIDI « ${e.port.name} » prêt`); }; } catch { /* pas de MIDI sur ce poste */ }
}

// ---------- Modifier ----------
let wave, meter, view = [0, 1];
export function setEd(ch, name, own = null) { stopEd(); Object.assign(ed, { ch, name, own, sel: null, undo: [] }); view = [0, ch[0].length]; renderModif(); }
const len = () => ed.ch?.[0].length || 0, sTxt = i => (i / SR).toFixed(2).replace('.', ',') + ' s';
function change(ch, sel = null) { stopEd(); ed.undo.push([ed.ch, ed.sel]); if (ed.undo.length > 20) ed.undo.shift(); ed.ch = ch; ed.sel = sel; view = [0, ch[0].length]; renderModif(); }
function range() { return ed.sel && ed.sel[1] - ed.sel[0] > 32 ? ed.sel : [0, len()]; }
const splice = (a, b, mid) => ed.ch.map((x, i) => { const m = mid?.[i] || new Float32Array(0), y = new Float32Array(a + m.length + x.length - b); y.set(x.subarray(0, a)); y.set(m, a); y.set(x.subarray(b), a + m.length); return y; });
function apply() {
  const fx = EDIT_FX[ed.fx], [a, b] = range(), args = Object.fromEntries(fx.args.map(k => [k[0], ed.args[ed.fx + k[0]] ?? k[5]]));
  modif.style.cursor = 'progress';
  setTimeout(() => { const part = ed.ch.map(x => x.slice(a, b)), out = fx.run(part, args, S.project.bpm); change(splice(a, b, out), ed.sel && [a, a + out[0].length]); modif.style.cursor = ''; playEd(); }, 20);
}
async function playEd() { stopEd(); if (!ed.ch) return; await engine.init(); const [a, b] = range(), src = new AudioBufferSourceNode(engine.ctx, { buffer: toBuffer(ed.ch) }); src.connect(engine.mixer.sum); src.start(0, a / SR, (b - a) / SR); ed.src = src; ed.t0 = engine.ctx.currentTime - a / SR; src.onended = () => { if (ed.src === src) { ed.src = null; paintWave(); renderPlay(); } }; renderPlay(); }
export function stopEd() { try { ed.src?.stop(); } catch { /* déjà arrêté */ } ed.src = null; renderPlay(); }
export const toggleEd = () => (ed.src ? stopEd() : ed.ch ? playEd() : hear());
let playBtn; const renderPlay = () => { if (playBtn) playBtn.textContent = ed.src ? 'Arrêter' : ed.sel ? 'Écouter la sélection' : 'Écouter'; };
async function recordEd() {
  if (ed.rec) { ed.rec = false; const ch = recorder.finish(); recorder.close(); if (ch) { const n = S.project.sounds.filter(s => /^Prise /.test(s.name)).length + 1; setEd(ch, 'Prise ' + n); } else { toast('Rien n’a été capté. Vérifie l’entrée audio choisie.'); renderModif(); } return; }
  try { stopEd(); await recorder.open(); recorder.start(); ed.rec = true; ed.recAt = performance.now(); renderModif(); } catch (e) { micError(e); }
}
export function micError(e) { toast(e.name === 'NotAllowedError' ? 'Windows bloque le micro. Ouvre Paramètres, Confidentialité, Microphone, et autorise les applications de bureau.' : e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? 'Aucune entrée audio trouvée. Branche un micro ou une interface, puis réessaie.' : 'L’entrée audio ne s’ouvre pas : ' + e.message, 7000); }
function paintWave() {
  if (!wave?.clientWidth || !ed.ch) return; const w = wave.clientWidth, hh = wave.clientHeight, g = fit(wave, w, hh), n = ed.ch.length, [v0, v1] = view, X = i => (i - v0) / (v1 - v0) * w;
  if (ed.sel) { g.fillStyle = '#17465E'; g.fillRect(X(ed.sel[0]), 0, Math.max(1, X(ed.sel[1]) - X(ed.sel[0])), hh); }
  ed.ch.forEach((x, c) => { g.save(); g.translate(0, c * hh / n); drawWave(g, x, v0, v1, w, hh / n, '#2DE2FF'); g.restore(); });
  const beat = SR * 60 / S.project.bpm; if (beat / (v1 - v0) * w > 5) { g.fillStyle = 'rgba(110,135,210,.3)'; for (let b = Math.ceil(v0 / beat); b * beat < v1; b++) g.fillRect(X(b * beat), 0, 1, hh); }
  if (ed.src) { g.fillStyle = '#FFFFFF'; g.fillRect(X((engine.ctx.currentTime - ed.t0) * SR), 0, 2, hh); }
}
async function renderModif() {
  const own = S.project.sounds.filter(s => s.kind === 'sample'), smp = [...FACTORY.values()].filter(s => s.kind === 'sample'), has = !!ed.ch, fx = EDIT_FX[ed.fx], b = (n, fn, off, title, cls) => h('button', { onclick: fn, disabled: !!off, title: title || null, className: cls || '' }, n);
  const name = h('input', { type: 'text', value: ed.name, 'aria-label': 'Nom de l’enregistrement', disabled: !has, oninput: () => { ed.name = name.value; } });
  const save = rep => { const n = name.value.trim() || 'Sans nom', sampleId = addSample(n, ed.ch); if (rep && getSound(ed.own)) edit(p => Object.assign(p.sounds.find(s => s.id === ed.own), { name: n, sampleId })); else ed.own = addSound({ name: n, kind: 'sample', sampleId }); toast(rep ? `« ${n} » est à jour partout dans la track` : `« ${n} » est dans tes sons`); renderModif(); return ed.own; };
  const asKick = () => { const n = name.value.trim() || 'Mon kick'; S.kick = addSound({ name: n, kind: 'sample', cat: 'kick', sampleId: addSample(n, ed.ch) }); toast(`« ${n} » est dans tes kicks, onglet « Miens »`); };
  wave = h('canvas'); playBtn = b('', () => (ed.src ? stopEd() : playEd()), !has); meter = h('i');
  const box = h('div', { className: 'onde' }, wave, !has && !ed.rec && h('p', {}, 'Enregistre ta voix ou une machine, importe un fichier,', h('br'), 'ou choisis un son dans la liste.'), ed.rec && h('p', { id: 'chrono' }, 'Enregistrement…'));
  if (has) {
    box.addEventListener('pointerdown', e => { const at = ev => { const r = wave.getBoundingClientRect(); return Math.round(Math.max(0, Math.min(len(), view[0] + (ev.clientX - r.left) / r.width * (view[1] - view[0])))); }, a = at(e); ed.sel = null; drag(e, ev => { const c = at(ev); ed.sel = [Math.min(a, c), Math.max(a, c)]; paintWave(); }, () => { if (ed.sel && ed.sel[1] - ed.sel[0] < 64) ed.sel = null; renderModif(); }); });
    box.addEventListener('wheel', e => { e.preventDefault(); const r = wave.getBoundingClientRect(), k = (e.clientX - r.left) / r.width, at = view[0] + k * (view[1] - view[0]), s = Math.max(400, Math.min(len(), (view[1] - view[0]) * (e.deltaY > 0 ? 1.25 : 0.8))); let v0 = Math.max(0, Math.min(len() - s, at - k * s)); if (e.shiftKey) { const d = (view[1] - view[0]) * 0.1 * Math.sign(e.deltaY || e.deltaX); v0 = Math.max(0, Math.min(len() - (view[1] - view[0]), view[0] + d)); view = [v0, v0 + view[1] - view[0]]; } else view = [v0, v0 + s]; paintWave(); }, { passive: false });
  }
  const [a, z] = range();
  modif.replaceChildren(h('div', { className: 'ligne' }, h('h2', {}, 'Modifier un enregistrement'), h('span', { className: 'pousse' }), ed.rec && h('div', { className: 'jauge' }, meter), b(ed.rec ? 'Terminer la prise' : 'Enregistrer une prise', recordEd, false, '', 'prise')),
    h('div', { className: 'ligne' }, select('Ouvrir un son', [['', has ? 'Ouvrir un autre son' : 'Ouvrir un son'], ...own.map(s => [s.id, s.name]), ...smp.map(s => [s.id, s.name])], '', v => v && openSound(v)), b('Importer', async () => { const ids = await importFiles(await window.damnit.open({ filters: AUDIO_FILTER, multi: true })); if (ids[0]) openSound(ids[0]); }), inputPick()),
    box, h('div', { className: 'ligne' }, playBtn, b('Garder la sélection', () => change(ed.ch.map(x => x.slice(a, z))), !ed.sel, 'Supprime tout le reste'), b('Couper la sélection', () => (z - a < len() ? change(splice(a, z)) : toast('Garde au moins un morceau du son.')), !ed.sel), b('Annuler', undoEd, !ed.undo.length, 'Annule le dernier effet'), h('span', {}, has ? (ed.sel ? `Sélection : ${sTxt(z - a)}` : `Durée : ${sTxt(len())}`) : '')),
    h('div', { className: 'effets' }, Object.entries(EDIT_FX).map(([id, f]) => h('button', { disabled: !has, 'aria-pressed': String(has && ed.fx === id), onclick: () => { ed.fx = id; f.args.length ? renderModif() : apply(); } }, f.name))),
    h('div', { className: 'appli' }, ...(fx.args.length ? fx.args.map(([k, l, lo, hi, st, d, u]) => slider(l, lo, hi, st, ed.args[ed.fx + k] ?? d, u, v => { ed.args[ed.fx + k] = v; }, { def: d, log: u === 'Hz' })) : [h('span', {})]), fx.args.length < 2 ? (ed.fx === 'stretch' && has ? b('Caler sur les temps', () => { const beat = SR * 60 / S.project.bpm, n = Math.max(1, Math.round((z - a) / beat)); ed.args.stretchpct = n * beat / (z - a) * 100; apply(); }, false, 'Ajuste la durée au nombre de temps le plus proche') : h('span', {})) : '', h('button', { className: 'fort', disabled: !has || !fx.args.length, onclick: apply }, 'Appliquer')),
    h('div', { className: 'ligne' }, name, ed.own && b('Mettre à jour', () => save(true), !has), b(ed.own ? 'Garder une copie' : 'Garder ce son', () => save(false), !has, '', ed.own ? '' : 'fort'), b('En faire un kick', asKick, !has, 'L’ajoute au panel de kicks'), b('Poser sur la bande', () => { place(save(!!ed.own)); goBande(); }, !has)));
  renderPlay(); requestAnimationFrame(paintWave);
}
export function undoEd() { const u = ed.undo.pop(); if (!u) return false; stopEd(); [ed.ch, ed.sel] = u; view = [0, len()]; renderModif(); return true; }
function inputPick() { const s = select('Entrée audio', [['', 'Entrée par défaut']], '', v => { recorder.deviceId = v; }); s.style.maxWidth = '190px'; recorder.inputs().then(l => { for (const d of l) if (d.deviceId && !['default', 'communications'].includes(d.deviceId)) s.append(h('option', { value: d.deviceId }, d.label || 'Entrée audio')); s.value = recorder.deviceId; }).catch(() => {}); return s; }
function openSound(id) { const s = getSound(id); if (!s) return; if (s.kind === 'sample') { const x = samples.get(s.sampleId); if (x) setEd(x.ch, s.name, id[0] === 'u' ? id : null); } else if (s.kind === 'synth' || s.kind === 'kick') { loadLab(s); renderCrea(); } else toast('Ouvre plutôt un son de cette batterie, par exemple « Clap 909 ».'); }

export function initSon(back) {
  goBande = back; loadLab(getSound('syn:screech'));
  let key = ''; onChange(w => { if (w === 'load') { setTimeout(() => { if (ed.own && !getSound(ed.own)) ed.own = null; if (lab.own && !getSound(lab.own)) { lab.own = null; lab.base = lab.mode === 'kick' ? 'kick:rempart' : 'syn:screech'; } key = ''; if (S.module === 'son') renderSon(); }); return; } const k = JSON.stringify(S.project.sounds.map(s => s.name)); if (S.module === 'son' && k !== key) { key = k; if (!document.activeElement?.matches('#son input[type=text]')) { renderModif(); renderCrea(); } } });
  addEventListener('resize', () => { if (S.module === 'son') { paintWave(); drawKick(); } });
}
export function renderSon() { renderCrea(); renderModif(); }
export function openInLab(id) { openSound(id); }
export function frameSon() {
  if (ed.src) paintWave();
  if (ed.rec) { meter.style.transform = `scaleX(${Math.min(1, recorder.peak ** 0.6)})`; const c = document.getElementById('chrono'); if (c) c.textContent = 'Enregistrement… ' + ((performance.now() - ed.recAt) / 1000).toFixed(1).replace('.', ',') + ' s'; }
  if (lab.mode === 'synth' && scopeCv?.clientWidth && engine.mixer) { const an = engine.mixer.an, b = new Float32Array(an.fftSize); an.getFloatTimeDomainData(b); const w = scopeCv.clientWidth, g = fit(scopeCv, w, 104); let s = 1; while (s < 400 && !(b[s - 1] < 0 && b[s] >= 0)) s++; g.strokeStyle = '#2DE2FF'; g.lineWidth = 1.8; g.shadowColor = '#2DE2FF'; g.shadowBlur = 9; g.beginPath(); for (let i = 0; i < 600; i++) g.lineTo(i / 599 * w, 52 - b[Math.min(1023, s + i)] * 48); g.stroke(); }
}
