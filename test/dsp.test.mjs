import test from 'node:test';
import assert from 'node:assert/strict';
import { renderKick, stretch, resample, EDIT_FX, encodeWav, peakOf, SR, midiHz } from '../src/js/dsp.js';
import { KICKS, FACTORY } from '../src/js/presets.js';

const sine = (f, s, a = 0.5) => Float32Array.from({ length: SR * s }, (_, i) => a * Math.sin(2 * Math.PI * f * i / SR));
const level = (x, f, a = 0, b = x.length) => { let c = 0, s = 0; for (let i = a; i < b; i++) { const w = 2 * Math.PI * f * i / SR; c += x[i] * Math.cos(w); s += x[i] * Math.sin(w); } return 2 * Math.hypot(c, s) / (b - a); };

test('chaque kick est fini, plein, et sa queue est à la bonne note', () => {
  for (const k of KICKS) {
    const x = renderKick(k.p);
    assert.ok(x.every(Number.isFinite), k.name);
    assert.ok(peakOf([x]) > 0.45 && peakOf([x]) < 0.99, k.name);
    assert.equal(x.length, Math.floor(Math.round(k.p.len * SR * 4) / 4), k.name);
    if (k.p.slide || k.p.len < 0.25) continue;
    const f = midiHz(k.p.tail), a = Math.floor(x.length * 0.45);
    assert.ok(level(x, f, a) > level(x, f * 1.35, a) * 1.5, k.name + ' : note absente');
  }
});
test('transposer un kick déplace la queue', () => {
  const p = { ...FACTORY.get('kick:bomber').p, len: 0.5 }, x = renderKick(p, 5), a = Math.floor(x.length * 0.4), f = midiHz(p.tail);
  assert.ok(level(x, f * 2 ** (5 / 12), a) > level(x, f, a));
});
test('étirer garde la hauteur et change la durée', () => {
  const [y] = stretch([sine(440, 1)], 1.5);
  assert.equal(y.length, SR * 1.5);
  assert.ok(level(y, 440, 5000, 60000) > 0.4);
});
test('hauteur : +12 demi-tons double la fréquence, même durée', () => {
  const [y] = EDIT_FX.pitch.run([sine(300, 1)], { st: 12 });
  assert.equal(y.length, SR); assert.ok(level(y, 600, 4000, 40000) > 0.35); assert.ok(level(y, 300, 4000, 40000) < 0.05);
});
test('tous les effets rendent un son fini', () => {
  for (const [id, fx] of Object.entries(EDIT_FX)) {
    const out = fx.run([sine(200, 0.3), sine(300, 0.3)], Object.fromEntries(fx.args.map(a => [a[0], a[5]])), 160);
    assert.equal(out.length, 2, id); assert.ok(out[0].length > 0 && out.every(c => c.every(Number.isFinite)), id);
  }
});
test('WAV 16 et 24 bits : taille et valeurs', () => {
  for (const b of [16, 24]) { const w = encodeWav([Float32Array.of(0, 1, -1)], SR, b); assert.equal(w.length, 44 + 3 * b / 8); }
  assert.equal(new DataView(encodeWav([Float32Array.of(1)]).buffer).getInt16(44, true), 32767);
  assert.equal(resample(new Float32Array(100), 2).length, 50);
});
