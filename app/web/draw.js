// Drawing: strokes are lists of points on a page 1000 units wide, so they fit every screen.
import { t } from './i18n.js';
import { esc } from './store.js';
import { ic } from './ui.js';

const KINDS = { pen: { w: 9, o: 1 }, marker: { w: 22, o: 1 }, hl: { w: 44, o: .45 }, pencil: { w: 5, o: .75 } };
const COLOURS = ['#1F1A10', '#E4623A', '#3F6FB5', '#3E8F52', '#FFD02F', '#F7B9C4'];
const MORE = ['#786C50', '#8E4F1D', '#D8432B', '#F08A35', '#8CC46A', '#1F5A4C', '#BFE3F2', '#6A4FA3', '#B33F78', '#FFFFFF'];

export function path(p) {
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) d += `Q${p[i]} ${p[i + 1]} ${(p[i] + p[i + 2]) / 2} ${(p[i + 1] + p[i + 3]) / 2}`;
  return d + `L${p.at(-2)} ${p.at(-1)}`;
}
const stroke = s => `<path d="${path(s.p)}" fill="none" stroke="${esc(s.c)}" stroke-width="${KINDS[s.k].w}" stroke-opacity="${KINDS[s.k].o}" stroke-linecap="round" stroke-linejoin="round"/>`;
export function drawing(d) {
  const ys = d.s.flatMap(s => s.p.filter((_, i) => i % 2));
  const top = Math.max(0, Math.min(...ys, 1e4) - 50), h = Math.max(300, Math.max(...ys, 0) + 50 - top);
  return `<svg class="drawing" viewBox="0 ${top} 1000 ${h}" role="img" aria-label="${t('draw')}">${d.s.map(stroke).join('')}</svg>`;
}

const tools = [
  ['pen', '#1F1A10', '<path d="M3 36L12 8Q15 2 18 8L27 36Z" fill="#EADFC0"/><path d="M12 8Q15 2 18 8L20 14H10Z" fill="#1F1A10"/>'],
  ['marker', '#3F6FB5', '<path d="M4 36L9 16H21L26 36Z" fill="#EADFC0"/><rect x="9" y="4" width="12" height="16" rx="5" fill="#3F6FB5"/>'],
  ['hl', '#FFD02F', '<path d="M3 36V22H27V36Z" fill="#EADFC0"/><path d="M7 24V12L23 4V24Z" fill="#FFD02F"/>'],
  ['pencil', '#E9A23B', '<path d="M0 36L15 4L30 36Z" fill="#F3DDB3"/><path d="M11 13L15 4L19 13Z" fill="#1F1A10"/>'],
  ['eraser', '#5BA564', '<path d="M0 36V18Q0 8 10 8H20Q30 8 30 18V36Z" fill="#F7A6B4"/>'],
];
const mix = { k: 'pen', c: COLOURS[0] };

/** Fills `root` with the drawing screen. `changed` runs after every stroke, so a closed app loses nothing. */
export function openDrawing(root, d, title, changed, close) {
  let live = null, straight = false, more = false;
  const undone = [], history = [];
  root.innerHTML = `<div class="dw"><header class="nav"><button class="bk" data-d="close">${ic('caret-left')}${t('back')}</button><span class="nr"><button data-d="undo" aria-label="${t('undo')}">${ic('arrow-u-up-left', 22)}</button><button data-d="redo" aria-label="${t('redo')}">${ic('arrow-u-up-right', 22)}</button><button class="done" data-d="close">${t('done')}</button></span></header>
<h1>${esc(title)}</h1><svg class="pad" role="img" aria-label="${t('drawHere')}"><g class="old"></g><g class="live"></g></svg>
<div class="tray"><div class="cl"></div><div class="tl">${tools.map(([k, c, tip]) => `<button data-k="${k}" aria-label="${t(k)}"><svg viewBox="0 0 30 110" aria-hidden="true">${tip}<rect y="34" width="30" height="90" rx="5" fill="${c}"/></svg></button>`).join('')}<button data-d="ruler" aria-label="${t('ruler')}"><svg viewBox="0 0 44 110" aria-hidden="true"><rect y="4" width="44" height="130" rx="5" fill="#EADFC0"/><path d="M44 16H30M44 28H36M44 40H30M44 52H36M44 64H30M44 76H36M44 88H30" stroke="#1F1A10" stroke-width="2.5"/></svg></button></div></div></div>`;
  const pad = root.querySelector('.pad'), old = pad.querySelector('.old'), now = pad.querySelector('.live');
  const scale = () => 1000 / pad.clientWidth;
  const fit = () => pad.clientWidth && pad.setAttribute('viewBox', `0 0 1000 ${pad.clientHeight * scale()}`);
  const paint = () => {
    old.innerHTML = d.s.map(stroke).join('');
    root.querySelector('[data-d=undo]').disabled = !history.length;
    root.querySelector('[data-d=redo]').disabled = !undone.length;
  };
  const bar = () => {
    root.querySelector('.cl').innerHTML = (more ? MORE : COLOURS).map((c, i) => `<button data-c="${c}" style="background:${c}" aria-label="${t('colour', { n: i + 1 })}" aria-pressed="${mix.c === c}"></button>`).join('') + `<button class="add" data-d="more" aria-label="${t('moreColours')}" aria-expanded="${more}">${ic(more ? 'minus' : 'plus', 16)}</button>`;
    root.querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === mix.k));
    root.querySelector('[data-d=ruler]').setAttribute('aria-pressed', straight);
  };
  const save = () => { paint(); changed(d); };
  const at = e => { const r = pad.getBoundingClientRect(); return [Math.round((e.clientX - r.left) * scale()), Math.round((e.clientY - r.top) * scale())]; };
  const rub = ([x, y]) => {
    const left = d.s.filter(s => { for (let i = 0; i < s.p.length; i += 2) if (Math.hypot(s.p[i] - x, s.p[i + 1] - y) < 34) return false; return true; });
    if (left.length < d.s.length) { live.rubbed = true; d.s = left; paint(); }
  };
  pad.onpointerdown = e => {
    if (live || e.button) return;
    pad.setPointerCapture(e.pointerId);
    const p = at(e);
    live = { id: e.pointerId, before: d.s, k: mix.k, c: mix.c, p: [...p, p[0] + 1, p[1]] };
    if (mix.k === 'eraser') rub(p); else now.innerHTML = stroke(live);
  };
  pad.onpointermove = e => {
    if (live?.id !== e.pointerId) return;
    for (const c of e.getCoalescedEvents?.() || [e]) {
      const p = at(c);
      if (live.k === 'eraser') rub(p);
      else if (straight) live.p.splice(2, 2, ...p);
      else if (Math.hypot(p[0] - live.p.at(-2), p[1] - live.p.at(-1)) > 3) live.p.push(...p);
    }
    if (live.k !== 'eraser') now.innerHTML = stroke(live);
  };
  pad.onpointerup = pad.onpointercancel = e => {
    if (live?.id !== e.pointerId) return;
    const s = live;
    live = null;
    now.innerHTML = '';
    if (s.k !== 'eraser') d.s = [...d.s, { k: s.k, c: s.c, p: s.p }];
    else if (!s.rubbed) return;
    history.push(s.before);
    undone.length = 0;
    save();
  };
  root.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    const { d: act, k, c } = b.dataset;
    if (act === 'close') return close();
    if (act === 'undo') { undone.push(d.s); d.s = history.pop(); save(); }
    if (act === 'redo') { history.push(d.s); d.s = undone.pop(); save(); }
    if (act === 'more') more = !more;
    if (act === 'ruler') straight = !straight;
    if (k) mix.k = k;
    if (c) mix.c = c;
    bar();
  };
  new ResizeObserver(fit).observe(pad);
  fit(); paint(); bar();
}
