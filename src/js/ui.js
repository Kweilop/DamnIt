// Petites briques d'interface
export function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) e.style.setProperty(p, x);
    else if (k in e && !['list', 'form', 'style'].includes(k)) e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(x => x != null && x !== false)); return e;
}
export const fmt = (v, unit) => {
  if (unit === '%01' ) return Math.round(v * 100) + ' %';
  if (unit === 'Hz') return v >= 1000 ? (v / 1000).toFixed(1).replace('.', ',') + ' kHz' : Math.round(v) + ' Hz';
  if (unit === 's') return v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2).replace('.', ',') + ' s';
  if (typeof unit === 'function') return unit(v);
  const s = String(+(+v).toFixed(2)).replace('.', ','); return unit ? s + ' ' + unit : s;
};
/** Curseur. Double-clic : valeur par défaut. `log` pour les fréquences et les durées. */
export function slider(label, min, max, step, value, unit, oninput, { log = false, def, title } = {}) {
  const to = v => (log ? Math.log(Math.max(v, min) / min) / Math.log(max / min) * 1000 : v), from = x => (log ? min * (max / min) ** (x / 1000) : +x);
  const out = h('output', {}, fmt(value, unit));
  const inp = h('input', { type: 'range', min: log ? 0 : min, max: log ? 1000 : max, step: log ? 1 : step, 'aria-label': label });
  const paint = () => { inp.style.setProperty('--pc', (inp.value - inp.min) / (inp.max - inp.min) * 100 + '%'); inp.setAttribute('aria-valuetext', out.textContent); };
  inp.value = to(value); paint();
  const put = v => { out.textContent = fmt(v, unit); paint(); oninput(v); };
  inp.addEventListener('input', () => put(from(+inp.value)));
  if (def != null) inp.addEventListener('dblclick', () => { inp.value = to(def); put(def); });
  return h('label', { className: 'sl', title: title || null }, h('span', {}, label), out, inp);
}
const ARC = 'M9.4 30.6A15 15 0 1 1 30.6 30.6', NS = 'http://www.w3.org/2000/svg';
const svg = (tag, a, ...k) => { const e = document.createElementNS(NS, tag); for (const [x, v] of Object.entries(a)) e.setAttribute(x, v); e.append(...k); return e; };
/** Potard : mêmes arguments que slider(). L'arc part du centre quand la plage passe par zéro. */
export function knob(label, min, max, ...rest) {
  const el = slider(label, min, max, ...rest), inp = el.querySelector('input'), zero = min < 0 && max > 0 ? -min / (max - min) : 0;
  const val = svg('path', { d: ARC, pathLength: 100, class: 'val' }), hand = svg('line', { x1: 20, y1: 17, x2: 20, y2: 11 });
  const paint = () => { const t = (inp.value - inp.min) / (inp.max - inp.min), a = Math.min(t, zero), l = Math.abs(t - zero); val.setAttribute('stroke-dasharray', `${l * 100} 300`); val.setAttribute('stroke-dashoffset', -a * 100); val.style.visibility = l < 0.004 ? 'hidden' : ''; hand.setAttribute('transform', `rotate(${-135 + 270 * t} 20 20)`); };
  el.className = 'kn'; el.title ||= label; el.prepend(svg('svg', { viewBox: '2 3 36 32', 'aria-hidden': 'true' }, svg('path', { d: ARC }), val, svg('circle', { cx: 20, cy: 20, r: 10.5 }), hand));
  inp.addEventListener('input', paint); inp.addEventListener('dblclick', paint); paint();
  const move = d => { const k = +inp.value; inp.value = k + d * (inp.max - inp.min); if (+inp.value !== k) inp.dispatchEvent(new Event('input')); };
  inp.addEventListener('mousedown', e => e.preventDefault());
  inp.addEventListener('pointerdown', e => {
    if (e.button) return; e.preventDefault(); inp.focus({ focusVisible: false }); let y = e.clientY, t = (inp.value - inp.min) / (inp.max - inp.min);
    drag(e, ev => { t = Math.max(0, Math.min(1, t + (y - ev.clientY) / (ev.shiftKey ? 900 : 170))); y = ev.clientY; move(t - (inp.value - inp.min) / (inp.max - inp.min)); });
  });
  inp.addEventListener('wheel', e => { e.preventDefault(); move(-Math.sign(e.deltaY) * Math.max(e.shiftKey ? 0.002 : 0.02, inp.step / (inp.max - inp.min))); }, { passive: false });
  return el;
}
export const css = n => getComputedStyle(document.documentElement).getPropertyValue('--' + n).trim();
export const dB = v => (v < 0.001 ? '-∞' : (20 * Math.log10(v)).toFixed(1).replace('.', ',').replace('-0,0', '0,0'));
export function select(label, options, value, onchange) {
  const s = h('select', { 'aria-label': label, onchange: () => onchange(s.value) }, options.map(([v, n]) => h('option', { value: v }, n)));
  s.value = value; return s;
}
export function toast(msg, ms = 4200) { const t = h('div', {}, msg); document.getElementById('toasts').append(t); setTimeout(() => t.remove(), ms); }
export function dialog(...kids) { const d = h('dialog', {}, ...kids); document.body.append(d); d.addEventListener('close', () => d.remove()); d.showModal(); return d; }
export function confirmBox(title, text, yes, no = 'Annuler') {
  return new Promise(res => {
    const d = dialog(h('h2', {}, title), h('p', {}, text), h('div', { className: 'fin' }, h('button', { onclick: () => d.close() }, no), h('button', { className: 'fort', autofocus: true, onclick: () => { res(true); d.close(); } }, yes)));
    d.addEventListener('close', () => res(false));
  });
}
export function fit(c, w, hh) { const r = Math.min(2, devicePixelRatio || 1); w = Math.max(1, Math.round(w * r)); hh = Math.max(1, Math.round(hh * r)); if (c.width !== w || c.height !== hh) { c.width = w; c.height = hh; } const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, hh); return g; }
/** Dessine l'enveloppe min/max d'un signal entre deux indices. */
export function drawWave(g, x, i0, i1, w, hh, color, ox = 0) {
  g.fillStyle = color; const per = (i1 - i0) / w, mid = hh / 2;
  for (let px = 0; px < w; px++) {
    const a = Math.floor(i0 + px * per), b = Math.min(x.length, Math.max(a + 1, Math.floor(i0 + (px + 1) * per))); if (a >= x.length) break;
    let lo = 1, hi = -1; const st = Math.max(1, Math.floor((b - a) / 64));
    for (let i = Math.max(0, a); i < b; i += st) { if (x[i] < lo) lo = x[i]; if (x[i] > hi) hi = x[i]; }
    if (hi < lo) continue;
    lo = Math.max(-1, lo); hi = Math.min(1, hi); g.fillRect(ox + px, mid - hi * mid, 1, Math.max(1, (hi - lo) * mid));
  }
}
export function drag(e, move, up) {
  const el = e.currentTarget; el.setPointerCapture?.(e.pointerId);
  const mv = ev => move(ev), end = ev => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end); up?.(ev); };
  el.addEventListener('pointermove', mv); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
