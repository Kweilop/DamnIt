// Démarrage, barre du haut, fichiers, raccourcis, enregistrement
import { S, edit, undo, redo, replaceProject, newProject, packProject, unpackProject, onChange, changed, projectEnd, addSample, uid } from './state.js';
import { engine, loadAssets, onTransport, renderProject, recorder } from './engine.js';
import { h, select, toast, dialog, confirmBox, fit } from './ui.js';
import { STYLES, NOTE_NAMES, FACTORY } from './presets.js';
import { encodeWav, SR } from './dsp.js';
import { initBande, renderAll, fitZoom, frame, openClip } from './bande.js';
import { initSon, renderSon, openInLab, frameSon, keyEvent, keyboardActive, keyboardSound, allOff, played, initMidi, micError, toggleEd, undoEd, stopEd } from './son.js';
import { newClip, removeClips, duplicate, splitAtHead, copy, paste, selTrack } from './actions.js';

// Sans Electron (tests dans un navigateur), les fichiers passent par des téléchargements
window.damnit ??= {
  save: async o => { const a = h('a', { href: URL.createObjectURL(new Blob([o.data])), download: o.name }); a.click(); return o.name; },
  open: () => new Promise(r => { const i = h('input', { type: 'file', multiple: true, onchange: async () => r(await Promise.all([...i.files].map(async f => ({ name: f.name, file: null, data: new Uint8Array(await f.arrayBuffer()) })))) }); i.click(); }),
  autosave: async () => {}, readAutosave: async () => null, clearAutosave: async () => {}, dirty() {}, title() {}, quit() {}, onSaveAndQuit() {},
};
const io = window.damnit, $ = s => document.querySelector(s), PROJ = [{ name: 'Projet DamnIt', extensions: ['damnit'] }];

// ---------- Barre du haut ----------
const icon = d => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`; return t.content.firstChild; };
const ICO = { start: 'M2 2h2v12H2zM14 2v12L5 8z', play: 'M3 1.5v13L14 8z', stop: 'M3 3h10v10H3z', rec: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2z', loop: 'M4 3h7V1l4 3-4 3V5H4v3H2V5a2 2 0 0 1 2-2zm8 10H5v2l-4-3 4-3v2h7V8h2v3a2 2 0 0 1-2 2z', metro: 'M6 1h4l3 14H3zm1 2L5.5 11h2L12 3.5l1 .6L9 11h1.6L9 3z' };
const logo = () => { const t = document.createElement('template'); t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#FF2E6E" d="M0 0h18l6 6v18H6l-6-6z"/><path stroke="#fff" stroke-width="2.2" d="M4.5 5v14M8.5 3v18M12.500 7v10M16.500 9v6M20 10.500v3"/></svg>'; return t.content.firstChild; };
const spectre = h('canvas', { id: 'spectre', title: 'Spectre de la sortie' }), bars = new Float32Array(40);
/** Spectre de la sortie générale, en 40 barres du grave à l'aigu. */
function paintSpectre() {
  const w = spectre.clientWidth, hh = spectre.clientHeight; if (!w) return; const an = engine.mixer?.an, g = fit(spectre, w, hh), n = Math.min(40, Math.floor(w / 3.6)), bw = w / n, d = an && (paintSpectre.d ??= new Float32Array(an.frequencyBinCount));
  if (an) an.getFloatFrequencyData(d);
  for (let i = 0; i < n; i++) { let v = 0; if (an) { const a = Math.floor(1.2 * 340 ** (i / n)), b = Math.max(a + 1, Math.floor(1.2 * 340 ** ((i + 1) / n))); let m = -120; for (let k = a; k < b; k++) m = Math.max(m, d[k]); v = Math.max(0, Math.min(1, (m + 72 + i * 0.35) / 62)); }
    bars[i] = Math.max(v, bars[i] * 0.88); const y = Math.max(1.5, bars[i] * hh); g.fillStyle = bars[i] > 0.82 ? '#FF2E6E' : bars[i] > 0.02 ? '#2DE2FF' : '#35416A'; g.fillRect(i * bw, hh - y, bw - 1.4, y); }
}
let posB, posS, playB, recB;
function renderTop() {
  const p = S.project, b = (i, t, fn, on, cls) => h('button', { title: t, 'aria-label': t, className: `${cls || ''} ${on ? 'on' : ''}`, 'aria-pressed': on == null ? null : String(!!on), onclick: fn }, icon(ICO[i]));
  const bpm = h('input', { type: 'number', min: 60, max: 300, step: 1, value: p.bpm, onchange: () => { const v = Math.max(60, Math.min(300, +bpm.value || p.bpm)); bpm.value = v; edit(q => { q.bpm = v; }); } });
  posB = document.createTextNode(''); posS = h('small');
  playB = b(engine.playing ? 'stop' : 'play', engine.playing ? 'Arrêter (Espace)' : 'Lire (Espace)', toggle); recB = b('rec', recState ? 'Arrêter l’enregistrement (R)' : 'Enregistrer sur les bandes armées (R)', record, !!recState, 'rec');
  $('#top').replaceChildren(h('h1', {}, logo(), h('span', {}, 'DamnIt'), h('small', {}, 'bêta')), h('nav', { className: 'seg modules', 'aria-label': 'Modules' }, [['bande', 'Bande-son'], ['son', 'Son']].map(([m, n]) => h('button', { 'aria-pressed': String(S.module === m), onclick: () => show(m) }, n))),
    h('div', { className: 'transport' }, b('start', 'Revenir au début (Début)', () => engine.seek(0)), playB, recB, b('loop', 'Boucle : glisse sur la règle pour la choisir (B)', () => edit(q => { q.loop.on = !q.loop.on; }), p.loop.on), b('metro', 'Métronome', () => { engine.metro = !engine.metro; renderTop(); }, engine.metro)),
    h('div', { id: 'lcd', className: 'ecran' }, h('div', { id: 'pos' }, posB, posS), h('label', {}, 'BPM', bpm), h('label', {}, 'Tonalité', select('Tonalité', NOTE_NAMES.map((n, i) => [i, n + ' min']), p.key, v => edit(q => { q.key = +v; }))), spectre),
    h('span', { className: 'pousse' }), h('button', { className: 'fort', onclick: newTrack }, 'Nouvelle track'), h('button', { onclick: openProject, title: 'Ctrl+O' }, 'Ouvrir'), h('button', { onclick: () => save(), title: 'Ctrl+S. Ctrl+Maj+S pour enregistrer sous un autre nom.' }, 'Enregistrer'), h('button', { onclick: exportBox, title: 'Ctrl+E' }, 'Exporter'), h('button', { onclick: help, title: 'Aide et raccourcis (F1)', 'aria-label': 'Aide' }, '?'));
  title(); paintPos();
}
const title = () => { io.title(`${S.dirty ? '● ' : ''}${S.project.name} – DamnIt`); io.dirty(S.dirty); };
const time = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function paintPos() { const b = engine.beat(); posB.data = `${Math.floor(b / 4 + 1e-6) + 1}.${Math.floor(b % 4 + 1e-6) % 4 + 1}`; posS.textContent = `${time(b * 60 / S.project.bpm)} / ${time(projectEnd() * 60 / S.project.bpm)}`; }
function show(m) { if (S.module === m) return; allOff(); stopEd(); S.module = m; $('#bande').hidden = m !== 'bande'; $('#son').hidden = m !== 'son'; m === 'bande' ? renderAll() : renderSon(); renderTop(); }

// ---------- Transport et enregistrement ----------
let recState = null;
async function toggle() { if (recState) return stopRecord(); if (engine.playing) engine.stop(); else await engine.play(); }
async function record() {
  if (recState) return stopRecord();
  if (S.module !== 'bande') show('bande');
  if (!S.armed.size) S.armed.add(selTrack());
  const tr = [...S.armed], mic = tr.filter(i => S.project.tracks[i].source === 'micro'), syn = tr.filter(i => S.project.tracks[i].source === 'synthe');
  recState = { mic, syn }; engine.recording = true;
  try { if (mic.length) { await recorder.open(); recorder.start(); } } catch (e) { recState = null; engine.recording = false; renderTop(); return micError(e); }
  if (engine.playing) engine.stop();
  const from = Math.floor(engine.pos / 4 + 1e-6) * 4; played.rec = syn.length ? [] : null;
  await engine.play(from, 4); changed('sel'); renderTop(); toast(`Une mesure de décompte, puis ça enregistre sur ${tr.map(i => '« ' + S.project.tracks[i].name + ' »').join(', ')}`);
}
function stopRecord() {
  const r = recState, from = engine.startBeat, at = engine.startAt, end = engine.beat(); recState = null; engine.recording = false;
  allOff(); const notes = played.rec; played.rec = null; engine.stop(); engine.pos = from;
  const ch = r.mic.length ? recorder.finish(at) : null; recorder.close(); const ids = new Set();
  if (ch) edit(p => { const n = p.sounds.filter(s => /^Prise /.test(s.name)).length + 1, name = 'Prise ' + n, sampleId = addSample(name, ch), id = uid('u'); p.sounds.push({ id, name, kind: 'sample', sampleId }); for (const i of r.mic) { const c = newClip({ type: 'audio', sound: id, start: from, len: ch[0].length / SR * p.bpm / 60, offset: 0 }); p.tracks[i].clips.push(c); ids.add(c.id); } });
  else if (r.mic.length) toast('Rien n’a été capté : la prise est trop courte ou l’entrée audio est muette.');
  const ns = notes?.filter(n => n.t > from - 0.3).map(n => ({ ...n, t: Math.max(0, n.t - from) }));
  if (ns?.length) {
    const len = Math.max(4, Math.ceil((end - from) / 4) * 4); let snd = r.sound;
    edit(p => { if (snd.id === 'lab') { snd = { ...snd, id: uid('u') }; p.sounds.push(snd); } const c = newClip({ sound: snd.id, start: from, len, loop: len, notes: ns.map(n => ({ ...n, t: Math.min(n.t, len - 0.06) })) }); p.tracks[r.syn[0]].clips.push(c); ids.add(c.id); });
  } else if (r.syn.length) toast('Aucune note jouée. Joue avec les touches Q S D F… ou un clavier MIDI pendant l’enregistrement.');
  if (ids.size) S.selClips = ids; changed('sel'); renderTop();
}
onTransport(() => { if (recState?.syn.length) recState.sound = keyboardSound(); renderTop(); });

// ---------- Nouvelle track ----------
const keepWork = async () => !S.dirty || !projectEnd() || confirmBox('Remplacer le projet ouvert ?', 'Il a des changements non enregistrés, ils seront perdus.', 'Remplacer');
/** Un projet vide : on ne choisit que le style, le tempo et la tonalité. */
function newTrack() {
  let style = S.project.style, key = S.project.key; const sty = h('div', { className: 'styles' }), bpm = h('input', { type: 'number', min: 60, max: 300, value: STYLES[style].bpm });
  const draw = () => sty.replaceChildren(...Object.entries(STYLES).map(([id, s]) => h('button', { 'aria-pressed': String(style === id), onclick: () => { style = id; bpm.value = s.bpm; draw(); } }, s.name, h('small', {}, `${s.min} à ${s.max} BPM`)))); draw();
  const d = dialog(h('h2', {}, 'Nouvelle track'), h('p', {}, '8 bandes vides, à toi de jouer. Le style règle seulement le tempo de départ et les kicks affichés.'), sty,
    h('div', { className: 'champs' }, h('label', {}, 'Tonalité', select('Tonalité', NOTE_NAMES.map((n, i) => [i, n + ' mineur']), key, v => { key = +v; })), h('label', {}, 'Tempo', bpm)),
    h('div', { className: 'fin' }, h('button', { onclick: () => d.close() }, 'Annuler'), h('button', { className: 'fort', onclick: async () => { if (!await keepWork()) return; d.close(); load({ ...newProject(), style, key, bpm: Math.max(60, Math.min(300, +bpm.value || STYLES[style].bpm)) }); } }, 'Commencer')));
}
function load(p, path) { if (recState) stopRecord(); if (engine.playing) engine.stop(); engine.pos = 0; if (S.module !== 'bande') show('bande'); replaceProject(p, path); }

// ---------- Fichiers ----------
async function save(as = false) {
  try { const p = S.project; const f = await io.save({ name: (S.path && as ? S.path : p.name.replace(/[\\/:*?"<>|]/g, '-') + '.damnit'), filters: PROJ, data: packProject(), file: as ? null : S.path }); if (!f) return false; S.path = f; p.name = f.split(/[\\/]/).pop().replace(/\.damnit$/i, ''); S.dirty = false; title(); io.clearAutosave(); toast('Projet enregistré'); return true; }
  catch (e) { toast('Le projet n’a pas pu être enregistré : ' + e.message + '. Choisis un autre dossier.', 8000); return false; }
}
async function openProject() {
  if (!await keepWork()) return; const [f] = await io.open({ filters: PROJ }); if (!f) return;
  try { const p = unpackProject(new Uint8Array(f.data)); p.name = f.name.replace(/\.damnit$/i, ''); load(p, f.file); } catch (e) { toast(e.message, 7000); }
}
function exportBox() {
  const p = S.project; if (!projectEnd()) return toast('La track est vide : pose des sons sur les bandes avant d’exporter.');
  let kind = 'wav24', zone = 'all', stop = false; const bar = h('progress', { max: 1, value: 0, hidden: true });
  const go = h('button', { className: 'fort', onclick: async () => {
    go.disabled = true; bar.hidden = false; if (engine.playing) engine.stop();
    try {
      const ch = await renderProject(p, { ...(zone === 'loop' ? { from: p.loop.a, to: p.loop.b, tail: 0 } : {}), progress: v => { bar.value = v * 0.9; } });
      const data = kind === 'mp3' ? await mp3(ch, v => { bar.value = 0.9 + v * 0.1; }, () => stop) : encodeWav(ch, SR, kind === 'wav24' ? 24 : 16); if (stop) return; bar.value = 1;
      const ext = kind === 'mp3' ? 'mp3' : 'wav', f = await io.save({ name: p.name.replace(/[\\/:*?"<>|]/g, '-') + '.' + ext, filters: [{ name: ext.toUpperCase(), extensions: [ext] }], data }); d.close(); if (f) toast(`Track exportée : ${f.split(/[\\/]/).pop()}`, 7000);
    } catch (e) { d.close(); toast('L’export a échoué : ' + e.message, 8000); }
  } }, 'Exporter');
  const d = dialog(h('h2', {}, 'Exporter la track'), h('p', {}, `« ${p.name} », ${time(projectEnd() * 60 / p.bpm)}`), h('div', { className: 'champs' }, h('label', {}, 'Format', select('Format', [['wav24', 'WAV 24 bits (qualité studio)'], ['wav16', 'WAV 16 bits (CD)'], ['mp3', 'MP3 320 kbit/s (à partager)']], kind, v => { kind = v; })), h('label', {}, 'Partie', select('Partie', [['all', 'Toute la track'], ...(p.loop.b > p.loop.a ? [['loop', `Boucle, mesures ${p.loop.a / 4 + 1} à ${p.loop.b / 4}`]] : [])], zone, v => { zone = v; }))), bar, h('div', { className: 'fin' }, h('button', { onclick: () => d.close() }, 'Annuler'), go));
  d.addEventListener('close', () => { stop = true; });
}
async function mp3(ch, prog, stopped) {
  const enc = new window.lamejs.Mp3Encoder(2, SR, 320), out = [], N = 1152, i16 = x => { const y = new Int16Array(x.length); for (let i = 0; i < x.length; i++) y[i] = Math.max(-1, Math.min(1, x[i])) * 32767; return y; }, l = i16(ch[0]), r = i16(ch[1]);
  for (let i = 0; i < l.length; i += N) { const b = enc.encodeBuffer(l.subarray(i, i + N), r.subarray(i, i + N)); if (b.length) out.push(new Uint8Array(b)); if (i / N % 200 === 0) { prog(i / l.length); await new Promise(k => setTimeout(k)); if (stopped()) return null; } }
  out.push(new Uint8Array(enc.flush())); return new Uint8Array(await new Blob(out).arrayBuffer());
}

function help() {
  const k = [['Espace', 'Lire, arrêter'], ['R', 'Enregistrer sur les bandes armées (●)'], ['B', 'Boucle'], ['Ctrl+clic', 'Sélectionner plusieurs bandes ou clips'], ['Alt+glisser', 'Copier un clip en le déplaçant'], ['C', 'Couper le clip à la tête de lecture'], ['Ctrl+D, Suppr', 'Dupliquer, effacer'], ['Ctrl+C, Ctrl+V', 'Copier, coller'], ['Ctrl+Z, Ctrl+Y', 'Annuler, rétablir'], ['Ctrl+molette', 'Zoomer la track'], ['Q S D F G H J K', 'Jouer le synthé (module Son, ou bande armée en « Synthé »)'], ['W, X', 'Changer d’octave'], ['Double-clic', 'Sur la règle : nommer une partie. Sur une bande : nouveau motif vide. Sur un clip : ses notes. Sur un potard : valeur d’origine'], ['Potards', 'Glisse vers le haut ou le bas. Maj pour régler finement, molette aussi']];
  const d = dialog(h('h2', {}, 'Aide'), h('dl', {}, k.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])), h('div', { className: 'fin' }, h('button', { className: 'fort', onclick: () => d.close() }, 'Fermer')));
}

// ---------- Raccourcis ----------
const typing = e => e.target.matches?.('input:not([type=range]):not([readonly]), select, textarea') || document.querySelector('dialog[open]');
addEventListener('keydown', e => {
  if (typing(e)) return; const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(); let done = true;
  if (c) { if (k === 's') save(e.shiftKey); else if (k === 'o') openProject(); else if (k === 'e') exportBox(); else if (k === 'z' && !e.shiftKey) { if (!(S.module === 'son' && undoEd()) && !recState) undo(); } else if (k === 'y' || (k === 'z' && e.shiftKey)) { if (!recState) redo(); } else if (S.module !== 'bande') done = false; else if (k === 'd') { duplicate(); changed('sel'); } else if (k === 'c') copy(); else if (k === 'v') { paste(); changed('sel'); } else if (k === 'a') { S.selClips = new Set(S.project.tracks.flatMap(t => t.clips.map(x => x.id))); changed('sel'); } else done = false; }
  else if (e.code === 'Space') { if (!e.repeat) { document.activeElement?.blur?.(); S.module === 'son' ? toggleEd() : toggle(); } }
  else if (k === 'f1') help();
  else if (keyboardActive() && keyEvent(e, true)) { /* note jouée */ }
  else if (S.module !== 'bande') done = false;
  else if (k === 'delete' || k === 'backspace') { removeClips(); changed('sel'); } else if (k === 'home') engine.seek(0); else if (k === 'r') record(); else if (k === 'b') edit(p => { p.loop.on = !p.loop.on; }); else if (k === 'c') { splitAtHead(); changed('sel'); } else done = false;
  if (done) e.preventDefault();
});
addEventListener('keyup', e => { if (e.code !== 'KeyZ' && e.code !== 'KeyX') keyEvent(e, false); });
addEventListener('blur', allOff);
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => e.preventDefault());
addEventListener('unhandledrejection', e => { console.error(e.reason); toast('Une action a échoué : ' + (e.reason?.message || e.reason)); });

// ---------- Démarrage ----------
function loop() { const b = engine.beat(); paintSpectre(); if (S.module === 'bande') frame(b); else frameSon(); if (engine.playing) paintPos(); requestAnimationFrame(loop); }
let saveTimer;
onChange((w, tag) => { if (engine.mixer) engine.mixer.update(S.project); if (w === 'load' || (w === 'project' && !tag?.startsWith('s:'))) renderTop(); else title(); if (w === 'project') { clearTimeout(saveTimer); saveTimer = setTimeout(() => { if (S.dirty && !recState) io.autosave(packProject()).catch(() => {}); }, 4000); } });
io.onSaveAndQuit(async () => { if (await save()) io.quit(); });
(async () => {
  try { await loadAssets(); } catch (e) { toast('Les sons fournis n’ont pas pu être chargés : ' + e.message, 9000); }
  await document.fonts.ready; initBande(id => { show('son'); openInLab(id); }); initSon(() => { openClip(); show('bande'); }); renderTop(); renderAll(); loop(); initMidi();
  const old = await io.readAutosave();
  if (old && await confirmBox('Reprendre là où tu en étais ?', 'DamnIt s’est fermé avec un projet non enregistré. Il a été gardé.', 'Reprendre', 'Ignorer')) { try { load(unpackProject(new Uint8Array(old))); S.dirty = true; title(); } catch (e) { toast(e.message); } }
  else { if (old) io.clearAutosave(); }
  document.documentElement.dataset.pret = '1';
})();
window.__damnit = { S, engine, renderProject, recorder, fitZoom, load, SR, sounds: () => [...FACTORY.values()] };
