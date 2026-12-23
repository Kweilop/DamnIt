// Module bande-son : 8 bandes, doublure à kicks, mixage, éditeur de clip, bibliothèque
import { S, edit, changed, getSound, samples, findClip, clipEnd, projectEnd, onChange } from './state.js';
import { engine, recorder, kickBuffer } from './engine.js';
import { h, slider, knob, dB, select, toast, fit, drawWave, drag, confirmBox, dialog } from './ui.js';
import { SAMPLES, SYNTHS, KIT, STYLES, FACTORY, noteName } from './presets.js';
import { place, clipFor, kickNote, homeNote, importFiles, AUDIO_FILTER, isKick, removeClips, duplicate, splitAtHead, mergeTracks, selTrack, newClip } from './actions.js';
import { SR, biquad } from './dsp.js';

const root = document.getElementById('bande'), HEAD = 226;
let ppb = 20, snap = 1, tab = 'mix', kickTab = 'raw', search = '', openLab = () => {};
const tl = h('div', { id: 'tl' }), biblio = h('aside', { id: 'biblio', 'aria-label': 'Sons' }), bas = h('div', { id: 'bas' });
const kicksEl = h('section', { id: 'kicks', 'aria-label': 'Kicks' }), regl = h('section', { id: 'reglages' });
const tete = h('div', { id: 'tete' });
bas.append(kicksEl, regl); root.append(tl, biblio, bas);

// ---------- Timeline ----------
const vus = [], mvus = []; let ruler, lanes = [];
const snapTo = b => (snap ? Math.round(b / snap) * snap : b);
const width = () => Math.max(projectEnd() + 64, (tl.clientWidth - HEAD) / ppb);

function headFor(t, i) {
  const armed = S.armed.has(i);
  const nom = h('input', { className: 'nom', value: t.name, 'aria-label': `Nom de la bande ${i + 1}`, spellcheck: false, readOnly: true,
    onblur: () => { nom.readOnly = true; const v = nom.value.trim(); if (v && v !== t.name) edit(p => { p.tracks[i].name = v; }); }, onkeydown: e => { if (e.key === 'Enter') { if (nom.readOnly) { nom.readOnly = false; nom.select(); } else nom.blur(); } } });
  const b = (txt, on, title, fn, cls) => h('button', { className: `${cls || ''} ${on ? 'on' : ''}`, title, 'aria-label': `${title}, bande ${i + 1}`, 'aria-pressed': String(!!on), onclick: e => { e.stopPropagation(); fn(); } }, txt);
  const vu = h('div', { className: 'vu' }); vus[i] = vu;
  return h('div', { className: `head ${S.selTracks.has(i) ? 'sel' : ''}`, style: { '--c': t.color }, title: 'Clic : sélectionner. Ctrl+clic : sélectionner plusieurs bandes.', onclick: e => { pickTrack(i, e.ctrlKey || e.shiftKey); } },
    nom, h('div', { className: 'btns' },
      b('●', armed, 'Armer pour l’enregistrement', () => { armed ? S.armed.delete(i) : S.armed.add(i); changed('sel'); }, 'arm'),
      b('M', t.mute, 'Muet', () => edit(p => { p.tracks[i].mute = !t.mute; })), b('S', t.solo, 'Solo', () => edit(p => { p.tracks[i].solo = !t.solo; }))),
    armed && Object.assign(select('Source à enregistrer', [['micro', 'Entrée audio (micro, ligne)'], ['synthe', 'Synthé au clavier ou MIDI']], t.source, v => edit(p => { p.tracks[i].source = v; })), { className: 'src', onclick: e => e.stopPropagation() }), vu);
}
function pickTrack(i, multi) {
  if (multi) { S.selTracks.has(i) && S.selTracks.size > 1 ? S.selTracks.delete(i) : S.selTracks.add(i); } else S.selTracks = new Set([i]);
  changed('sel');
}

function drawClip(c, cv, w, hh, t) {
  const vw = Math.min(w, 2600), g = fit(cv, vw, hh), snd = getSound(c.sound); if (!snd) return;
  if (c.type === 'audio') {
    const s = samples.get(snd.sampleId); if (!s) return; const o = (c.offset || 0) * SR;
    return drawWave(g, s.ch[0], o, o + c.len * 60 / S.project.bpm * SR, vw, hh, t.color);
  }
  g.fillStyle = t.color; const ns = c.notes.map(n => n.n), lo = Math.min(...ns) - 1, hi = Math.max(...ns) + 1, k = vw / c.len, nh = Math.max(2, Math.min(5, hh / (hi - lo + 1)));
  for (let l = 0; l * c.loop < c.len; l++) for (const n of c.notes) { const x = l * c.loop + n.t; if (x < c.len && n.t < c.loop) g.fillRect(x * k, (hi - n.n) / (hi - lo) * (hh - nh), Math.max(1, Math.min(n.d, c.len - x) * k - 1), nh); }
}
/** Les clips qui se superposent se partagent la hauteur de la bande. */
function layers(clips) {
  const s = [...clips].sort((a, b) => a.start - b.start), out = new Map(); let group = [], end = -1;
  const flush = () => { const n = Math.max(0, ...group.map(g => g.l)) + 1; for (const g of group) out.set(g.c.id, [g.l, n]); group = []; };
  for (const c of s) { if (c.start >= end - 1e-6) flush(); const used = new Set(group.filter(g => clipEnd(g.c) > c.start + 1e-6).map(g => g.l)); let l = 0; while (used.has(l)) l++; group.push({ c, l }); end = Math.max(end, clipEnd(c)); }
  flush(); return out;
}
let cache = new Map();
function clipEl(c, t, ti, [l, n], laneH) {
  const snd = getSound(c.sound), sel = S.selClips.has(c.id), hh = (laneH - 3) / n;
  const key = JSON.stringify([c, t.color, ti, l, n, laneH, ppb, sel, snd?.name, snd?.sampleId, S.project.bpm]), old = cache.get(c.id);
  if (old?.key === key) return old;
  const w = Math.max(5, c.len * ppb), cv = h('canvas');
  const el = h('div', { className: `clip ${sel ? 'sel' : ''}`, title: snd?.name || 'Son absent', style: { '--c': t.color, left: c.start * ppb + 'px', width: w + 'px', top: 1 + l * hh + 'px', height: hh + 'px' }, onpointerdown: e => grab(e, c, ti, el) }, cv, h('b', {}, snd?.name || 'Son absent'), h('i'));
  if (hh > 22) drawClip(c, cv, w, hh - 19, t); else cv.remove();
  return { key, el };
}
function grab(e, c, ti, el) {
  if (e.button) return; e.stopPropagation();
  const multi = e.ctrlKey || e.shiftKey;
  if (multi) S.selClips.has(c.id) ? S.selClips.delete(c.id) : S.selClips.add(c.id); else if (!S.selClips.has(c.id)) S.selClips = new Set([c.id]);
  if (!multi) S.selTracks = new Set([ti]);
  const x0 = e.clientX, resize = e.target.tagName === 'I', items = [...S.selClips].map(findClip).filter(([k]) => k).map(([k, t]) => ({ id: k.id, start: k.start, len: k.len, ti: S.project.tracks.indexOf(t) }));
  let db = 0, dt = 0, moved = false; const minStart = Math.min(...items.map(i => i.start));
  const y0 = ti, laneAt = y => lanes.findIndex(l => { const r = l.getBoundingClientRect(); return y >= r.top && y < r.bottom; });
  drag(e, ev => {
    if (!moved && Math.abs(ev.clientX - x0) < 4 && [y0, -1].includes(laneAt(ev.clientY))) return;
    moved = true; el.classList.add('drag');
    if (resize) { db = snapTo(c.start + c.len + (ev.clientX - x0) / ppb) - c.start - c.len; el.style.width = Math.max(5, Math.max(snap || 0.1, c.len + db) * ppb) + 'px'; return; }
    db = Math.max(-minStart, snapTo(c.start + (ev.clientX - x0) / ppb) - c.start); const l = laneAt(ev.clientY); if (l >= 0) dt = l - y0;
    dt = Math.max(-Math.min(...items.map(i => i.ti)), Math.min(7 - Math.max(...items.map(i => i.ti)), dt));
    for (const it of items) { const k = cache.get(it.id)?.el; if (k) k.style.transform = `translate(${db * ppb}px, ${lanes[it.ti + dt].offsetParent ? lanes[it.ti + dt].getBoundingClientRect().top - lanes[it.ti].getBoundingClientRect().top : 0}px)`; }
  }, ev => {
    el.classList.remove('drag'); for (const it of items) { const k = cache.get(it.id)?.el; if (k) k.style.transform = ''; }
    if (!moved || (!db && !dt)) { cache.delete(c.id); return changed('sel'); }
    edit(p => {
      for (const it of items) {
        const from = p.tracks[it.ti], k = from.clips.find(q => q.id === it.id);
        if (resize) { k.len = Math.max(snap || 0.1, it.len + db); if (k.type === 'audio') { const s = samples.get(getSound(k.sound)?.sampleId); if (s) k.len = Math.min(k.len, (s.ch[0].length / SR - (k.offset || 0)) * p.bpm / 60); } }
        else if (ev.altKey) p.tracks[it.ti + dt].clips.push({ ...structuredClone(k), id: k.id + Math.random().toString(36).slice(2, 6), start: it.start + db });
        else { k.start = it.start + db; if (dt) { from.clips = from.clips.filter(q => q !== k); p.tracks[it.ti + dt].clips.push(k); } }
      }
    });
    if (dt) S.selTracks = new Set([ti + dt]); changed('sel');
  });
}

function renderTimeline() {
  const p = S.project, W = width() * ppb, sx = tl.scrollLeft, sy = tl.scrollTop, laneH = Math.max(46, Math.floor((tl.clientHeight - 40 - 12) / 8));
  const active = document.activeElement?.closest?.('.head') && document.activeElement.getAttribute('aria-label');
  ruler = h('div', { id: 'ruler', style: { width: W + 'px' }, title: 'Clic : déplacer la lecture. Glisser : choisir la boucle. Double-clic : ajouter un repère.', onpointerdown: rulerDown });
  const step = [1, 2, 4, 8, 16, 32].find(b => b * 4 * ppb > 44) || 32;
  for (let b = 0; b * 4 < width(); b += step) ruler.append(h('span', { className: 'm', style: { left: b * 4 * ppb + 'px' } }, b + 1));
  p.markers.forEach((m, i) => { const w = p.markers[i + 1] ? (p.markers[i + 1].beat - m.beat) * ppb : 200; ruler.append(h('span', { className: 's', title: m.name, style: { left: m.beat * ppb + 'px', 'max-width': w + 'px' } }, m.name)); });
  if (p.loop.b > p.loop.a) ruler.append(h('div', { className: 'loop ' + (p.loop.on ? '' : 'off'), style: { left: p.loop.a * ppb + 'px', width: (p.loop.b - p.loop.a) * ppb + 'px' } }));
  const coin = h('div', { className: 'coin' }, h('button', { title: 'Dézoomer', 'aria-label': 'Dézoomer', onclick: () => zoom(1 / 1.5) }, '−'), h('button', { title: 'Zoomer (Ctrl+molette)', 'aria-label': 'Zoomer', onclick: () => zoom(1.5) }, '+'),
    h('button', { title: 'Nommer la partie qui commence à la tête de lecture (ou double-clic sur la règle)', onclick: () => markerBox(Math.round(engine.beat() / 4) * 4) }, 'Repère'), h('span', { className: 'pousse' }), select('Grille', [[4, 'Mesure'], [1, 'Temps'], [0.5, '1/2'], [0.25, '1/4'], [0, 'Libre']], snap, v => { snap = +v; }));
  const next = new Map(); lanes = [];
  const rows = p.tracks.map((t, i) => {
    const lane = h('div', { className: `lane ${S.selTracks.has(i) ? 'sel' : ''}`, 'data-i': i, style: { width: W + 'px', height: laneH + 'px', 'background-size': `${ppb * 16}px 100%, ${ppb * (ppb > 14 ? 1 : 4)}px 100%` },
      onpointerdown: e => { if (e.button) return; S.selClips.clear(); S.selTracks = new Set([i]); changed('sel'); if (!engine.playing) engine.seek(Math.max(0, snapTo(e.offsetX / ppb))); },
      ondragover: e => { e.preventDefault(); lane.classList.add('drop'); }, ondragleave: () => lane.classList.remove('drop'), ondrop: e => drop(e, i) });
    const ls = layers(t.clips);
    for (const c of t.clips) { const k = clipEl(c, t, i, ls.get(c.id), laneH); next.set(c.id, k); lane.append(k.el); }
    lanes.push(lane); const head = headFor(t, i); head.style.height = laneH + 'px'; return h('div', { className: 'rang' }, head, lane);
  });
  cache = next;
  tl.replaceChildren(h('div', { className: 'rang regle' }, coin, ruler), ...rows, tete);
  tete.style.height = 40 + laneH * 8 + 'px';
  if (!projectEnd()) tl.append(h('p', { className: 'vide' }, 'Tes 8 bandes sont vides. Glisse un kick ou un son sur une bande, puis écris tes notes dans le clip. Allonge le clip par son bord droit pour répéter le motif. Pour t’enregistrer, arme une bande avec ● et appuie sur R.'));
  tl.scrollLeft = sx; tl.scrollTop = sy; if (active) [...tl.querySelectorAll('.head [aria-label]')].find(x => x.getAttribute('aria-label') === active)?.focus({ preventScroll: true });
}
// Le premier clic redessine la bande, donc le navigateur ne voit pas de double-clic : on le repère ici.
let lastDown = { t: 0, x: 0, y: 0 };
tl.addEventListener('pointerdown', e => {
  const twice = !e.button && e.timeStamp - lastDown.t < 400 && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) < 5;
  lastDown = { t: twice ? 0 : e.timeStamp, x: e.clientX, y: e.clientY };
  if (twice) addEventListener('pointerup', () => setTimeout(() => doubleClick(e.clientX, e.clientY)), { once: true, capture: true });
}, true);
function doubleClick(x, y) {
  const el = document.elementFromPoint(x, y); if (!el) return;
  if (el.matches('.nom')) { el.readOnly = false; el.focus(); el.select(); return; }
  if (el.closest('#ruler')) return markerBox(Math.round((x - ruler.getBoundingClientRect().left) / ppb / 4) * 4);
  if (el.closest('.clip')) { tab = 'clip'; renderBottom(); return; }
  if (el.matches('.lane')) newPattern(+el.dataset.i, (x - el.getBoundingClientRect().left) / ppb);
}
export function openClip() { tab = 'clip'; }
function put(id, ti, beat) { const c = place(id, ti, beat); if (c?.type === 'notes') tab = 'clip'; changed('sel'); }
/** Repères de structure au-dessus des bandes : ajouter, renommer, retirer. */
function markerBox(beat) {
  const old = S.project.markers.find(m => m.beat === beat), name = h('input', { type: 'text', value: old?.name || '', maxLength: 40, autofocus: true });
  const save = n => { d.close(); if (n) edit(p => { p.markers = [...p.markers.filter(m => m.beat !== beat), { beat, name: n }].sort((a, b) => a.beat - b.beat); }); };
  name.addEventListener('keydown', e => { if (e.key === 'Enter') save(name.value.trim()); });
  const d = dialog(h('h2', {}, `Repère, mesure ${beat / 4 + 1}`), h('p', {}, 'Nomme les parties de ta track pour t’y retrouver.'), h('div', { className: 'reperes' }, ['Intro', 'Break', 'Montée', 'Drop', 'Pont', 'Sortie'].map(n => h('button', { onclick: () => save(n) }, n))),
    h('label', {}, 'Autre nom', name), h('div', { className: 'fin' }, old && h('button', { onclick: () => { d.close(); edit(p => { p.markers = p.markers.filter(m => m.beat !== beat); }); } }, 'Retirer'), h('button', { onclick: () => d.close() }, 'Annuler'), h('button', { className: 'fort', onclick: () => save(name.value.trim()) }, old ? 'Renommer' : 'Ajouter')));
}
function newPattern(i, beat) {
  const last = S.project.tracks[i].clips.findLast(c => c.type === 'notes')?.sound, s = getSound(last) || getSound(i === 0 ? S.kick : i === 1 ? 'kit:909' : 'syn:supersaw'), start = Math.floor(beat / 4) * 4;
  const c = s.kind === 'sample' && !isKick(s) && !s.melodic ? newClip({ sound: s.id, start, len: 4, loop: 4, notes: [] }) : clipFor(s, start);
  edit(p => p.tracks[i].clips.push(c)); S.selClips = new Set([c.id]); tab = 'clip'; changed('sel');
}
function zoom(f, cx = 300) { const at = (tl.scrollLeft + cx) / ppb; ppb = Math.max(1.2, Math.min(120, ppb * f)); renderTimeline(); tl.scrollLeft = at * ppb - cx; }
export function fitZoom() { const e = projectEnd(); if (e) { ppb = Math.max(1.2, Math.min(24, (tl.clientWidth - HEAD - 30) / e)); renderTimeline(); tl.scrollLeft = 0; } }
tl.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, Math.max(0, e.clientX - tl.getBoundingClientRect().left - HEAD)); }, { passive: false });
function rulerDown(e) {
  const at = ev => Math.max(0, (ev.clientX - ruler.getBoundingClientRect().left) / ppb), a = at(e); let b = a, moved = false;
  drag(e, ev => { b = at(ev); if (Math.abs(b - a) * ppb > 6) { moved = true; const s = [a, b].map(x => Math.round(x / 4) * 4).sort((x, y) => x - y); let l = ruler.querySelector('.loop'); if (!l) ruler.append(l = h('div', { className: 'loop' })); l.style.left = s[0] * ppb + 'px'; l.style.width = (s[1] - s[0]) * ppb + 'px'; } },
    () => { if (!moved) return engine.seek(snapTo(a)); const s = [a, b].map(x => Math.round(x / 4) * 4).sort((x, y) => x - y); if (s[1] > s[0]) edit(p => { p.loop = { on: true, a: s[0], b: s[1] }; }); else renderTimeline(); });
}
async function drop(e, i) {
  e.preventDefault(); lanes[i]?.classList.remove('drop'); const beat = Math.max(0, snapTo(e.offsetX / ppb)), id = e.dataTransfer.getData('text/damnit');
  if (id) { put(id, i, e.target.classList.contains('lane') ? beat : Math.max(0, snapTo((e.clientX - lanes[i].getBoundingClientRect().left) / ppb))); return; }
  let at = beat; const files = await Promise.all([...e.dataTransfer.files].map(async f => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })));
  for (const s of await importFiles(files)) { const c = place(s, i, at); at += Math.ceil(c.len); }
}

// ---------- Doublure : les kicks ----------
const kickWave = snd => (snd.kind === 'kick' ? kickBuffer(snd.p).getChannelData(0) : samples.get(snd.sampleId)?.ch[0]);
const dragSrc = id => ({ draggable: true, ondragstart: e => { e.dataTransfer.setData('text/damnit', id); e.dataTransfer.effectAllowed = 'copy'; } });
function renderKicks() {
  const own = S.project.sounds.filter(isKick), all = [...FACTORY.values()].filter(isKick).sort((a, b) => !!b.notes - !!a.notes); // les kicks originaux, validés à l’oreille, d’abord
  const list = kickTab === 'miens' ? own : kickTab === 'autres' ? all.filter(k => !k.style) : all.filter(k => k.style === kickTab);
  const top = kicksEl.querySelector('.pads')?.scrollTop || 0;
  const pads = list.map(k => {
    const cv = h('canvas'), b = h('button', { className: 'pad ' + (S.kick === k.id ? 'on' : ''), title: 'Clic : écouter et choisir. Glisser : poser sur une bande.', 'aria-pressed': String(S.kick === k.id), ...dragSrc(k.id), onclick: () => { S.kick = k.id; engine.preview(k, tuned(k)); renderKicks(); sweepKick(); } }, k.name, cv);
    const x = kickWave(k); if (x) drawWave(fit(cv, 92, 19), x, 0, x.length, 92, 19, S.kick === k.id ? '#FFFFFF' : '#FF2E6E'); return b;
  });
  const k = getSound(S.kick);
  kicksEl.replaceChildren(h('div', { className: 'ligne' }, h('h2', {}, 'Kicks'), h('div', { className: 'seg', role: 'tablist' }, [['signature', 'Signature'], ['raw', 'Raw'], ['hardcore', 'Hardcore'], ['uptempo', 'Uptempo'], ['autres', '909'], ['miens', 'Miens']].map(([id, n]) => h('button', { role: 'tab', 'aria-selected': String(kickTab === id), onclick: () => { kickTab = id; renderKicks(); } }, n)))),
    kickScreen(k), pads.length ? h('div', { className: 'pads ' + kickTab }, pads) : h('div', { className: 'pads', style: { display: 'block' } }, 'Aucun kick à toi pour l’instant. Choisis un kick puis « Modifier », ou importe un WAV.'),
    h('div', { className: 'ligne' }, h('button', { className: 'fort', disabled: !k, title: 'Ajoute une mesure vide sur la bande sélectionnée, à la tête de lecture : à toi d’y placer les coups', onclick: () => put(S.kick, selTrack(), Math.floor(engine.beat() / 4) * 4) }, 'Poser'),
      h('button', { disabled: !k, title: 'Remplace le kick des clips sélectionnés, ou de toute la bande sélectionnée', onclick: swapKick }, 'Remplacer'),
      kickTab === 'miens' ? h('button', { onclick: async () => { for (const id of await importFiles(await window.damnit.open({ filters: AUDIO_FILTER, multi: true }), 'kick')) S.kick = id; renderKicks(); } }, 'Importer') : h('button', { disabled: !k, onclick: () => openLab(S.kick) }, 'Modifier')));
  kicksEl.querySelector('.pads').scrollTop = top;
}
const tuned = kickNote;
/** Grand écran du kick choisi : sa forme d'onde, sa note et sa durée. */
let kickMs = 300;
function kickScreen(k) {
  const x = k && kickWave(k), cv = h('canvas'); if (!x) return h('div', { className: 'ecran' });
  kickMs = x.length / SR * 1000; const tail = k.kind === 'kick' ? k.p.tail : k.root;
  requestAnimationFrame(() => { const w = cv.clientWidth, g = cv.isConnected && fit(cv, w, 64); if (!g) return; const f = g.createLinearGradient(0, 0, w, 0); f.addColorStop(0, '#FFFFFF'); f.addColorStop(0.16, '#FF5C8D'); f.addColorStop(1, '#FF2E6E'); g.translate(0, 21); drawWave(g, x, 0, x.length, w, 40, f); });
  return h('div', { className: 'ecran' }, cv, h('b', {}, k.name), h('span', {}, `${tail == null ? '' : noteName(tail + tuned(k) - 60) + ', '}${Math.round(kickMs)} ms`), h('div', { className: 'balai' }));
}
function sweepKick() { kicksEl.querySelector('.balai')?.animate([{ left: 0, opacity: 1 }, { left: '100%', opacity: 1 }], { duration: kickMs }); }
function swapKick() {
  const k = getSound(S.kick), t = S.project.tracks[selTrack()], hit = c => c.type === 'notes' && isKick(getSound(c.sound)) && (![...S.selClips].some(id => isKick(getSound(findClip(id)[0]?.sound))) || S.selClips.has(c.id));
  const cl = S.selClips.size ? S.project.tracks.flatMap(x => x.clips).filter(c => S.selClips.has(c.id) && isKick(getSound(c.sound))) : t.clips.filter(hit);
  if (!cl.length) return toast(`Aucun kick à remplacer sur « ${t.name} ». Sélectionne la bande qui contient tes kicks.`);
  const root = s => (s.kind === 'kick' ? s.p.tail : s.root) ?? 0;
  edit(() => { for (const c of cl) { let d = root(getSound(c.sound)) - root(k); d = root(k) && root(getSound(c.sound)) ? ((d % 12) + 18) % 12 - 6 : 0; const a = c.notes.reduce((s, n) => s + n.n, 0) / c.notes.length + d - 60; if (a > 7) d -= 12; if (a < -7) d += 12; for (const n of c.notes) n.n += d; c.sound = k.id; } });
  toast(`« ${k.name} » joue maintenant dans ${cl.length} clip${cl.length > 1 ? 's' : ''}`);
}

// ---------- Mixage ----------
const setT = (i, fn, tag) => edit(p => fn(p.tracks[i]), 's:' + tag + i);
function strip(t, i) {
  const vu = h('i'); mvus[i] = vu; const out = h('output', {}, dB(t.vol ** 1.5));
  const f = h('input', { type: 'range', min: 0, max: 1.25, step: 0.01, 'aria-label': `Volume ${t.name}`, oninput: () => { out.textContent = dB(f.value ** 1.5); setT(i, x => { x.vol = +f.value; }, 'vol'); }, ondblclick: () => { f.value = 0.8; f.dispatchEvent(new Event('input')); } }); f.value = t.vol;
  return h('div', { className: 'tr ' + (S.selTracks.has(i) ? 'sel' : ''), style: { '--c': t.color }, onclick: e => { if (e.target !== f && !S.selTracks.has(i)) pickTrack(i, e.ctrlKey); } }, h('b', { title: t.name }, t.name), h('div', { className: 'corps' }, f, h('div', { className: 'vum' }, vu, h('u'))), out);
}
function fxPanel(i) {
  const t = S.project.tracks[i], f = t.fx, P = '%01', cv = h('canvas'), draw = () => drawCurve(cv, S.project.tracks[i]);
  const s = (k, label, a, b, st, u, o) => knob(label, a, b, st, f[k], u, v => { setT(i, x => { x.fx[k] = v; }, k); draw(); }, o);
  const sec = (n, choix, ...k) => h('section', {}, h('h3', {}, n), h('div', { className: 'cote' }, choix && h('div', { className: 'choix' }, choix), h('div', { className: 'potards' }, k))), ch = (k, l, o) => select(l, o, f[k], v => edit(p => { p.tracks[i].fx[k] = isNaN(+v) ? v : +v; }));
  requestAnimationFrame(draw);
  return h('div', { className: 'fx', style: { '--c': t.color } }, h('div', { className: 'ecran', title: 'Courbe de l’égaliseur et du filtre' }, cv),
    sec('Égaliseur', null, s('low', 'Graves', -24, 12, 0.5, 'dB', { def: 0 }), s('mid', 'Médiums', -18, 18, 0.5, 'dB', { def: 0 }), s('midf', 'Fréquence', 200, 6000, 10, 'Hz', { log: true, def: 1200 }), s('high', 'Aigus', -24, 12, 0.5, 'dB', { def: 0 })),
    sec('Caractère', null, s('drive', 'Distorsion', 0, 1, 0.01, P, { def: 0 }), knob('Panoramique', -1, 1, 0.01, t.pan, v => (Math.abs(v) < 0.01 ? 'centre' : Math.round(Math.abs(v) * 100) + (v < 0 ? ' G' : ' D')), v => setT(i, x => { x.pan = v; }, 'pan'), { def: 0 }), s('duck', 'Pompage', 0, 1, 0.01, P, { def: 0, title: 'Baisse la bande à chaque kick' })),
    sec('Filtre', [ch('ftype', 'Type de filtre', [['off', 'Désactivé'], ['lowpass', 'Passe-bas'], ['highpass', 'Passe-haut'], ['bandpass', 'Passe-bande']])], s('cut', 'Coupure', 60, 18000, 1, 'Hz', { log: true, def: 8000 }), s('res', 'Résonance', 0.3, 18, 0.1, '', { def: 1 })),
    sec('Modulation', [ch('mod', 'Cible de la modulation', [['off', 'Désactivée'], ['filtre', 'Filtre'], ['volume', 'Volume'], ['panoramique', 'Panoramique']]), ch('modRate', 'Vitesse', [[0.0625, '4 mesures'], [0.25, '1 mesure'], [0.5, '2 temps'], [1, '1 temps'], [2, '1/2'], [3, '1/3'], [4, '1/4'], [8, '1/8']]), ch('modWave', 'Forme', [['sine', 'Ronde'], ['triangle', 'Triangle'], ['sawtooth', 'Rampe'], ['square', 'Hachée']])], s('modDepth', 'Profondeur', 0, 1, 0.01, P, { def: 0.5 })),
    sec('Espace', null, s('delay', 'Écho', 0, 1, 0.01, P, { def: 0 }), s('reverb', 'Réverbération', 0, 1, 0.01, P, { def: 0 })));
}
/** Réponse en fréquence de la bande, de 30 Hz à 18 kHz. */
function drawCurve(cv, t) {
  if (!cv.isConnected) return; const w = cv.clientWidth, hh = cv.clientHeight, g = fit(cv, w, hh), f = t.fx, X = hz => Math.log(hz / 30) / Math.log(600) * w, Y = d => hh / 2 - d / 26 * hh / 2;
  const TY = { lowpass: 'lp', highpass: 'hp', bandpass: 'bp' }[f.ftype], fl = [biquad('ls', 160, 0.707, f.low, SR), biquad('peak', f.midf, 0.9, f.mid, SR), biquad('hs', 5000, 0.707, f.high, SR), ...(TY ? [biquad(TY, f.cut, TY === 'bp' ? f.res : 10 ** (f.res / 20), 0, SR)] : [])];
  g.font = '10.5px Saira'; for (const [hz, n] of [[100, '100'], [1000, '1 k'], [10000, '10 k']]) { g.fillStyle = '#232C49'; g.fillRect(X(hz), 0, 1, hh); g.fillStyle = '#8E9BBF'; g.fillText(n, X(hz) + 4, hh - 5); }
  g.fillStyle = '#232C49'; g.fillRect(0, hh / 2, w, 1); g.beginPath();
  for (let x = 0; x <= w; x += 2) {
    const o = 2 * Math.PI * 30 * 600 ** (x / w) / SR; let m = 1;
    for (const [b0, b1, b2, a1, a2] of fl) { const c = Math.cos(o), s = Math.sin(o), c2 = Math.cos(2 * o), s2 = Math.sin(2 * o); m *= Math.hypot(b0 + b1 * c + b2 * c2, b1 * s + b2 * s2) / Math.hypot(1 + a1 * c + a2 * c2, a1 * s + a2 * s2); }
    g.lineTo(x, Math.max(-9, Math.min(hh + 9, Y(20 * Math.log10(m + 1e-6)))));
  }
  g.strokeStyle = t.color; g.lineWidth = 1.8; g.shadowColor = t.color; g.shadowBlur = 8; g.stroke(); g.shadowBlur = 0; g.lineTo(w, hh); g.lineTo(0, hh); g.globalAlpha = 0.13; g.fillStyle = t.color; g.fill();
}
function mixPanel() {
  const m = slider('Volume général', 0, 1.5, 0.01, S.project.master, '', v => edit(p => { p.master = v; }, 's:master')).querySelector('input'), vu = h('i'), out = h('output', {}, dB(S.project.master)); mvus[8] = vu;
  m.addEventListener('input', () => { out.textContent = dB(+m.value); });
  return h('div', { className: 'mix' }, h('div', { className: 'tranches' }, S.project.tracks.map(strip), h('div', { className: 'tr general' }, h('b', {}, 'Général'), h('div', { className: 'corps' }, m, h('div', { className: 'vum' }, vu, h('u'))), out)), fxPanel(selTrack()));
}

// ---------- Éditeur de clip ----------
let gridStep = 0.25, gridTop = null;
function clipPanel() {
  const [c, t] = findClip([...S.selClips][0]); if (!c) return h('div', { className: 'mix' }, h('p', {}, 'Sélectionne un clip dans une bande pour modifier ses notes, son volume, ses fondus et son filtre.'));
  const snd = getSound(c.sound), up = (fn, tag) => edit(() => { const [k] = findClip(c.id); fn(k); }, tag && 's:' + tag + c.id), P = '%01';
  const choices = [...(isKick(snd) ? [...FACTORY.values()].filter(isKick).sort((a, b) => !!b.notes - !!a.notes) : c.type === 'notes' ? [...originals(), KIT, ...SYNTHS, ...SAMPLES.filter(s => !isKick(s))] : []), ...S.project.sounds.filter(s => (c.type === 'audio' ? s.kind === 'sample' : true) && isKick(s) === isKick(snd))];
  const props = h('div', { className: 'props' },
    h('label', {}, 'Son', select('Son du clip', (snd ? [[c.sound, snd.name], ...choices.filter(s => s.id !== c.sound).map(s => [s.id, s.name])] : [['', 'Son absent'], ...choices.map(s => [s.id, s.name])]), snd ? c.sound : '', v => up(k => { const s = getSound(v); if (s.kind === 'kit') for (const n of k.notes) n.n = Math.min(n.n, 9); else if (snd?.kind === 'kit') for (const n of k.notes) n.n = homeNote(s); else if (snd && k.type === 'notes' && !isKick(s)) { const d = Math.round((homeNote(s) - homeNote(snd)) / 12) * 12; for (const n of k.notes) n.n += d; } k.sound = v; }))),
    snd && h('div', { className: 'ligne' }, h('button', { onclick: () => openLab(c.sound) }, 'Ouvrir dans le module Son')),
    c.type === 'notes' && h('div', { className: 'ligne', style: { 'flex-wrap': 'nowrap' } }, h('label', {}, 'Motif', select('Longueur du motif', [[1, '1 temps'], [2, '2 temps'], [4, '1 mesure'], [8, '2 mesures'], [16, '4 mesures'], [32, '8 mesures'], ...([1, 2, 4, 8, 16, 32].includes(c.loop) ? [] : [[c.loop, c.loop + ' temps']])], c.loop, v => up(k => { const L = +v, o = k.loop; if (L > o) { const base = k.notes.filter(n => n.t < o); k.notes = []; for (let l = 0; l * o < L; l++) for (const n of base) if (n.t + l * o < L) k.notes.push({ ...n, t: n.t + l * o }); } else k.notes = k.notes.filter(n => n.t < L); k.loop = L; }))),
      h('label', {}, 'Pas', select('Pas de la grille', [[1, '1 temps'], [0.5, '1/2'], [0.25, '1/4'], [1 / 3, '1/3'], [0.125, '1/8']], gridStep, v => { gridStep = +v; renderBottom(); }))),
    slider('Volume', 0, 1.5, 0.01, c.gain, P, v => up(k => { k.gain = v; }, 'g'), { def: 1 }), slider('Fondu d’entrée', 0, c.len, 0.25, c.fadeIn, 'temps', v => up(k => { k.fadeIn = v; }, 'fi'), { def: 0 }), slider('Fondu de sortie', 0, c.len, 0.25, c.fadeOut, 'temps', v => up(k => { k.fadeOut = v; }, 'fo'), { def: 0 }),
    h('div', { className: 'ligne' }, h('button', { 'aria-pressed': String(!!c.sweep), title: 'Le filtre s’ouvre ou se ferme pendant le clip', onclick: () => up(k => { k.sweep = k.sweep ? null : [400, 12000]; }) }, 'Balayage de filtre')),
    c.sweep && slider('Début', 60, 18000, 1, c.sweep[0], 'Hz', v => up(k => { k.sweep[0] = v; }, 'w0'), { log: true }), c.sweep && slider('Fin', 60, 18000, 1, c.sweep[1], 'Hz', v => up(k => { k.sweep[1] = v; }, 'w1'), { log: true }));
  if (c.type === 'audio') { const cv = h('canvas', { style: { width: '100%', height: '100%' } }), g = h('div', { className: 'grille' }, cv); requestAnimationFrame(() => { const s = samples.get(snd?.sampleId); if (!s) return; const w = g.clientWidth, hh = g.clientHeight, o = (c.offset || 0) * SR; drawWave(fit(cv, w, hh), s.ch[0], o, o + c.len * 60 / S.project.bpm * SR, w, hh, t.color); }); return h('div', { className: 'edit' }, g, props); }
  return h('div', { className: 'edit' }, noteGrid(c, t, snd, up), props);
}
function noteGrid(c, t, snd, up) {
  const kit = snd?.kind === 'kit', kick = isKick(snd), tail = kick ? (snd.kind === 'kick' ? snd.p.tail : snd.root) : null, home = snd ? homeNote(snd) : 60, rows = kit ? snd.slots.map((s, i) => [i, getSound(s)?.name || s]) : kick ? Array.from({ length: 25 }, (_, i) => [72 - i, tail == null ? (12 - i > 0 ? '+' : '') + (12 - i) : noteName(tail + 12 - i)]) : Array.from({ length: 73 }, (_, i) => [96 - i, noteName(96 - i)]);
  const RH = kit ? 22 : 16, LW = kit ? 128 : 46, box = h('div', { className: 'grille' }), cv = h('canvas', { tabIndex: 0, title: 'Clic : ajouter. Glisser : déplacer ou allonger par le bord droit. Clic droit : effacer.' }); box.append(cv);
  let W = 600, notes = c.notes, ghost = null; const HH = rows.length * RH, X = b => LW + b / c.loop * (W - LW), rowOf = n => rows.findIndex(r => r[0] === n), q = b => Math.floor(b / gridStep + 1e-6) * gridStep;
  const paint = () => {
    const g = fit(cv, W, HH);
    rows.forEach(([n, label], r) => { const black = !kit && !kick && [1, 3, 6, 8, 10].includes(n % 12), zero = (kick && n === home) || (!kit && !kick && n % 12 === S.project.key); g.fillStyle = zero ? '#1B3A55' : black ? '#0A0D18' : '#121729'; g.fillRect(0, r * RH, W, RH - 1); g.fillStyle = zero ? '#2DE2FF' : '#8E9BBF'; g.font = '11.5px Saira'; g.fillText(label, 6, r * RH + RH / 2 + 4); });
    for (let b = 0; b <= c.loop + 1e-6; b += gridStep) { const m = Math.abs(b / 4 - Math.round(b / 4)) < 1e-4, w = Math.abs(b - Math.round(b)) < 1e-4; g.fillStyle = m ? '#5D6EA6' : w ? 'rgba(110,135,210,.42)' : 'rgba(110,135,210,.15)'; g.fillRect(X(b), 0, 1, HH); }
    for (const n of notes) { const r = rowOf(n.n); if (r < 0) continue; g.globalAlpha = 0.45 + 0.55 * n.v; g.fillStyle = n === ghost ? '#fff' : t.color; g.fillRect(X(n.t) + 1, r * RH + 1, Math.max(4, X(n.t + n.d) - X(n.t) - 2), RH - 3); g.globalAlpha = 1; }
  };
  const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - LW) / (W - LW) * c.loop, rows[Math.max(0, Math.min(rows.length - 1, Math.floor((e.clientY - r.top) / RH)))][0]]; };
  const hit = ([b, n]) => notes.findLast(k => k.n === n && b >= k.t && b < k.t + Math.max(k.d, 0.06)), hear = n => snd && engine.preview(snd, n, 0.25, S.project.tracks.indexOf(t));
  const save = () => { const v = notes.map(n => ({ ...n })).sort((a, b) => a.t - b.t); up(k => { k.notes = v; }); };
  cv.addEventListener('contextmenu', e => { e.preventDefault(); const k = hit(at(e)); if (k) { notes = notes.filter(n => n !== k); save(); } });
  cv.addEventListener('pointerdown', e => {
    if (e.button) return; const [b, n] = at(e); if (b < 0) return hear(n); notes = notes.map(k => ({ ...k }));
    let k = hit([b, n]), size = false, b0 = b; if (k) { size = !kick && !kit && (X(k.t + k.d) - X(b)) < 7; } else { k = { t: Math.max(0, q(b)), d: gridStep, n, v: 0.95 }; notes.push(k); size = !kick && !kit; }
    const t0 = k.t; let last = k.n; hear(k.n); ghost = k; paint();
    drag(e, ev => { const [x, m] = at(ev); if (size) k.d = Math.max(gridStep, Math.min(c.loop - k.t, q(x) + gridStep - k.t)); else { k.t = Math.max(0, Math.min(c.loop - gridStep, t0 + Math.round((x - b0) / gridStep) * gridStep)); k.n = m; if (m !== last) hear(last = m); } paint(); }, () => { ghost = null; save(); });
  });
  cv.addEventListener('wheel', e => { if (!e.altKey) return; const k = hit(at(e)); if (!k) return; e.preventDefault(); notes = notes.map(n => (n === k ? { ...n, v: Math.max(0.1, Math.min(1, n.v - Math.sign(e.deltaY) * 0.1)) } : n)); save(); }, { passive: false });
  requestAnimationFrame(() => { if (!box.isConnected) return; W = Math.max(box.clientWidth, LW + c.loop / gridStep * 9); cv.style.width = W + 'px'; cv.style.height = HH + 'px'; paint();
    const key = c.id + snd?.kind; if (gridTop?.key === key) box.scrollTop = gridTop.y; else { const m = notes.length ? notes.reduce((s, n) => s + rowOf(n.n), 0) / notes.length : kit ? 0 : rowOf(home); box.scrollTop = m * RH - box.clientHeight / 2; } gridTop = { key, y: box.scrollTop }; box.onscroll = () => { if (box.isConnected) gridTop = { key, y: box.scrollTop }; }; });
  return box;
}

function renderBottom() {
  const sel = S.selClips.size, tr = S.project.tracks[selTrack()];
  const b = (n, title, fn, off) => h('button', { title, disabled: !!off, onclick: fn }, n);
  regl.replaceChildren(h('div', { className: 'onglets', role: 'tablist' }, [['mix', 'Gestion du son'], ['clip', 'Clip']].map(([id, n]) => h('button', { role: 'tab', 'aria-selected': String(tab === id), onclick: () => { tab = id; renderBottom(); } }, n)),
    h('p', {}, tab === 'mix' ? `Effets de « ${tr.name} »` : ''), h('span', { className: 'pousse' }),
    b('Couper', 'Coupe les clips sélectionnés à la tête de lecture (C)', splitAtHead, !sel), b('Dupliquer', 'Ctrl+D', () => { duplicate(); changed('sel'); }, !sel), b('Effacer', 'Suppr', () => { removeClips(); changed('sel'); }, !sel),
    h('button', { title: 'Mélange les bandes sélectionnées (Ctrl+clic pour en choisir plusieurs) en un seul son', onclick: async () => { if (S.selTracks.size > 1 || await confirmBox('Assembler une seule bande ?', 'La bande sélectionnée sera figée en un seul son, effets compris. Pour mélanger plusieurs bandes, sélectionne-les d’abord avec Ctrl+clic.', 'Figer la bande')) { await mergeTracks(); changed('sel'); } } }, S.selTracks.size > 1 ? `Assembler ${S.selTracks.size} bandes` : 'Assembler')),
  tab === 'mix' ? mixPanel() : clipPanel());
}

// ---------- Bibliothèque ----------
const originals = () => [...FACTORY.values()].filter(s => s.melodic);
function renderBiblio() {
  const y = biblio.querySelector('.liste')?.scrollTop || 0, q = search.toLowerCase();
  const item = (s, own) => h('div', { className: 'item' }, h('button', { ...dragSrc(s.id), title: 'Clic : écouter. Glisser : poser sur une bande.', onclick: () => engine.preview(s, homeNote(s), s.kind === 'synth' ? 0.7 : null) }, s.name),
    h('button', { title: 'Ouvrir dans le module Son', 'aria-label': `Modifier ${s.name}`, onclick: () => openLab(s.id) }, '✎'), own && h('button', { title: 'Supprimer', 'aria-label': `Supprimer ${s.name}`, onclick: async () => { const n = S.project.tracks.flatMap(t => t.clips).filter(c => c.sound === s.id).length; if (n && !await confirmBox(`Supprimer « ${s.name} » ?`, `${n} clip${n > 1 ? 's' : ''} qui l’utilise${n > 1 ? 'nt' : ''} sera${n > 1 ? 'ont' : ''} aussi retiré${n > 1 ? 's' : ''}.`.replace('seraont', 'seront'), 'Supprimer')) return; edit(p => { p.sounds = p.sounds.filter(k => k.id !== s.id); p.tracks.forEach(t => { t.clips = t.clips.filter(c => c.sound !== s.id); }); }); } }, '×'),
    h('button', { title: 'Poser sur la bande sélectionnée, à la tête de lecture', 'aria-label': `Poser ${s.name}`, onclick: () => put(s.id) }, '+'));
  const group = (n, l, own) => { const k = l.filter(s => s.name.toLowerCase().includes(q)); return k.length ? [h('h3', {}, n), ...k.map(s => item(s, own))] : []; }, by = c => SYNTHS.filter(s => s.cat === c), own = S.project.sounds;
  const kids = [...group('Mes sons', own, true), ...group('Synthés originaux', originals()), ...group('Leads', by('lead')), ...group('Screeches', by('screech')), ...group('Basses', by('basse')), ...group('Nappes', by('nappe')), ...group('Batterie', [KIT, ...SAMPLES.filter(s => s.cat === 'batterie')]), ...group('Effets', [...by('effets'), ...SAMPLES.filter(s => s.cat === 'effets')])];
  if (!biblio.firstChild) biblio.append(h('h2', {}, 'Sons'), h('input', { type: 'search', placeholder: 'Chercher un son', 'aria-label': 'Chercher un son', oninput: e => { search = e.target.value; renderBiblio(); } }), h('button', { onclick: async () => importFiles(await window.damnit.open({ filters: AUDIO_FILTER, multi: true })) }, 'Importer un son'), h('div', { className: 'liste' }));
  const l = biblio.querySelector('.liste'); l.replaceChildren(...(kids.length ? kids : [h('p', { style: { padding: '10px' } }, 'Aucun son ne porte ce nom.')])); l.scrollTop = y;
}

// ---------- Rafraîchissement ----------
const peaks = [];
let soundsKey = '';
export function renderAll() { renderTimeline(); renderKicks(); renderBottom(); renderBiblio(); }
export function initBande(open) {
  openLab = open;
  onChange((what, tag) => {
    if (S.module !== 'bande') return;
    if (what === 'load') { tab = 'mix'; kickTab = STYLES[S.project.style] ? S.project.style : 'raw'; renderAll(); fitZoom(); return; }
    renderTimeline(); if (tag?.startsWith('s:')) return; // curseur en main : ne pas le remplacer
    renderBottom(); const k = JSON.stringify([S.project.sounds, S.project.key]); if (k !== soundsKey) { soundsKey = k; renderKicks(); renderBiblio(); }
  });
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => S.module === 'bande' && (renderTimeline(), renderBottom()), 80); });
}
export function frame(beat) {
  tete.style.transform = `translateX(${HEAD + beat * ppb}px)`; tete.style.visibility = beat * ppb < tl.scrollLeft - 1 ? 'hidden' : '';
  if (engine.playing) { const x = beat * ppb, v = tl.clientWidth - HEAD; if (x > tl.scrollLeft + v * 0.92 || x < tl.scrollLeft) tl.scrollLeft = x - v * 0.08; }
  if (!engine.mixer) return;
  const show = (i, l) => { const v = mvus[i]; if (!v) return; const p = peaks[i] = Math.max(l, (peaks[i] || 0) - 0.006); v.style.clipPath = `inset(${100 - l * 100}% 0 0 0)`; const u = v.nextSibling.style; u.bottom = `calc(${p * 100}% - 2px)`; u.opacity = p > 0.02 ? 1 : 0; };
  engine.mixer.tr.forEach((t, i) => { const l = Math.min(1, engine.level(t.an) ** 0.6), a = S.armed.has(i) && S.project.tracks[i].source === 'micro' ? Math.max(l, recorder.peak ** 0.6) : l; if (vus[i]) vus[i].style.transform = `scaleX(${a})`; show(i, l); });
  show(8, Math.min(1, engine.level(engine.mixer.an) ** 0.6));
}
