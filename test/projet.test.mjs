import test from 'node:test';
import assert from 'node:assert/strict';
import { clipFor, newClip, splitClip } from '../src/js/actions.js';
import { FACTORY } from '../src/js/presets.js';
import { packProject, unpackProject, addSample, samples, projectEnd, S, edit, undo, redo, newProject } from '../src/js/state.js';

test('un projet neuf a 8 bandes vides', () => {
  const p = newProject(); assert.equal(p.tracks.length, 8); assert.ok(p.tracks.every(t => t.clips.length === 0)); assert.equal(projectEnd(p), 0);
});
test('poser un son à jouer donne un motif vide, un enregistrement garde sa durée', () => {
  S.project = newProject();
  for (const id of ['kick:rempart', 'kit:909', 'syn:screech']) { const c = clipFor(FACTORY.get(id), 8); assert.deepEqual([c.notes, c.start], [[], 8], id); }
  const sampleId = addSample('prise', [new Float32Array(44100)]); const c = clipFor({ id: 'u', kind: 'sample', sampleId }, 0, 120); assert.equal(c.len, 2);
});
test('couper un motif garde les notes à leur place', () => {
  const t = { clips: [] }, c = newClip({ sound: 'kick:rempart', start: 0, len: 8, loop: 4, notes: [{ t: 0, d: 1, n: 60, v: 1 }, { t: 2.5, d: 0.5, n: 60, v: 1 }] });
  const heard = l => l.flatMap(k => Array.from({ length: 4 }, (_, i) => k.notes.map(n => k.start + i * k.loop + n.t)).flat().filter(b => b < k.start + k.len)).sort((a, b) => a - b), before = heard([c]);
  const r = splitClip(c, t, 3); assert.deepEqual(heard([c, r]), before);
});
test('un projet enregistré se relit à l’identique, audio compris', () => {
  const p = newProject(), id = addSample('prise é', [Float32Array.of(0.1, -0.2, 0.3), Float32Array.of(1, 2, 3)]);
  p.tracks[0].clips.push(clipFor(FACTORY.get('kick:rempart'), 0)); p.markers.push({ beat: 0, name: 'Intro' });
  p.sounds.push({ id: 'u1', name: 'prise é', kind: 'sample', sampleId: id });
  const b = packProject(p); samples.delete(id);
  assert.deepEqual(unpackProject(b), p); assert.deepEqual([...samples.get(id).ch[0]], [...Float32Array.of(0.1, -0.2, 0.3)]);
  assert.throws(() => unpackProject(b.slice(0, b.length - 4)), /incomplet/); assert.throws(() => unpackProject(new Uint8Array(20)), /pas un projet/);
});
test('annuler et rétablir', () => {
  S.project = newProject(); edit(p => { p.bpm = 200; }); edit(p => { p.bpm = 210; });
  undo(); assert.equal(S.project.bpm, 200); undo(); assert.equal(S.project.bpm, 155); redo(); assert.equal(S.project.bpm, 200);
});
