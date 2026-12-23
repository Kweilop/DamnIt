import test from 'node:test';
import assert from 'node:assert/strict';
import { generateTrack } from '../src/js/generator.js';
import { FACTORY, STYLES } from '../src/js/presets.js';
import { packProject, unpackProject, addSample, samples, projectEnd, S, edit, undo, redo, newProject } from '../src/js/state.js';

test('les tracks générées sont entières et valides, dans chaque style et tonalité', () => {
  for (const style of Object.keys(STYLES)) for (const size of ['courte', 'complete']) for (let key = 0; key < 12; key++) for (let seed = 1; seed < 6; seed++) {
    const p = generateTrack({ style, key, size, seed }), sec = projectEnd(p) * 60 / p.bpm;
    assert.equal(p.tracks.length, 8);
    assert.ok(size === 'courte' ? sec > 60 : sec > 210 && sec < 330, `${style} ${sec}`);
    for (const c of p.tracks.flatMap(t => t.clips)) {
      const s = FACTORY.get(c.sound); assert.ok(s, c.sound); assert.ok(c.len > 0 && c.notes.length > 0);
      for (const n of c.notes) { assert.ok(n.t >= 0 && n.t < c.loop && n.d > 0 && Number.isInteger(n.n), `${c.sound} ${JSON.stringify(n)}`); if (s.kind === 'kick') assert.ok(Math.abs(n.n - 60) <= 10, 'kick ' + n.n); if (s.kind === 'kit') assert.ok(n.n < s.slots.length); }
    }
  }
});
test('même numéro, même track', () => {
  const f = o => JSON.stringify(generateTrack(o).tracks.map(t => t.clips.map(c => [c.sound, c.start, c.notes])));
  assert.equal(f({ seed: 4 }), f({ seed: 4 })); assert.notEqual(f({ seed: 4 }), f({ seed: 5 }));
});
test('un projet enregistré se relit à l’identique, audio compris', () => {
  const p = generateTrack({ seed: 2 }), id = addSample('prise é', [Float32Array.of(0.1, -0.2, 0.3), Float32Array.of(1, 2, 3)]);
  p.sounds.push({ id: 'u1', name: 'prise é', kind: 'sample', sampleId: id });
  const b = packProject(p); samples.delete(id);
  assert.deepEqual(unpackProject(b), p); assert.deepEqual([...samples.get(id).ch[0]], [...Float32Array.of(0.1, -0.2, 0.3)]);
  assert.throws(() => unpackProject(b.slice(0, b.length - 4)), /incomplet/); assert.throws(() => unpackProject(new Uint8Array(20)), /pas un projet/);
});
test('annuler et rétablir', () => {
  S.project = newProject(); edit(p => { p.bpm = 200; }); edit(p => { p.bpm = 210; });
  undo(); assert.equal(S.project.bpm, 200); undo(); assert.equal(S.project.bpm, 155); redo(); assert.equal(S.project.bpm, 200);
});
