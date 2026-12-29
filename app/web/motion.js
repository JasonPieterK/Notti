// Movement between and inside screens. Only transform and opacity move, so it stays smooth on older phones.
// With "remove animations" on the phone, nothing here runs. Nothing here runs while the person types.
const less = matchMedia('(prefers-reduced-motion: reduce)'), big = matchMedia('(min-width:900px)'); // asked once: asking again is slow
export const quiet = () => less.matches;
const OUT = 'cubic-bezier(.23,1,.32,1)', SLIDE = 'cubic-bezier(.35,.1,.15,1)';
// A spring that never overshoots, as on an iPhone: it starts gently and settles softly. Older phones get a plain curve.
const spring = k => (1 - (1 + 9 * k) * Math.exp(-9 * k)) / (1 - 10 * Math.exp(-9));
const SPRING = CSS.supports('animation-timing-function', 'linear(0, 1)') ? `linear(${Array.from({ length: 41 }, (_, i) => +spring(i / 40).toFixed(4)).join(',')})` : SLIDE;
if (SPRING !== SLIDE) document.documentElement.style.setProperty('--drawer', SPRING);
const IN = 500, BACK = 460;
/** Work that can wait until the slide is over. */
export const AFTER = IN + 60;
/** A part of the screen that changes in place. */
export const fadeIn = el => { if (!quiet()) el?.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: OUT }); };
const wide = () => big.matches;
const inView = r => r.width > 0 && r.bottom > 0 && r.top < innerHeight;

/** Shows a removed element for a moment while it leaves. It cannot be touched and screen readers skip it. */
function ghost(el, r, frames, ms, easing, layer = 4) {
  const box = document.createElement('div'), at = [...el.querySelectorAll('*')].concat(el).filter(x => x.at);
  box.className = 'ghost';
  box.inert = true;
  box.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;z-index:${layer}`;
  box.append(el);
  document.body.append(box);
  at.forEach(x => { if (x.at) x.scrollTop = x.at; });
  box.animate(frames, { duration: ms, easing, fill: 'forwards' });
  setTimeout(() => box.remove(), ms);
}

// ---- From one screen to another
/** The screen that shows. Home stays in the page under the others. */
const now = () => document.querySelector('#screen main') || document.querySelector('#home:not(.away)');
/** Call before the old screen goes. Returns what `arrive` needs. */
export function leaving() {
  const el = now();
  if (quiet() || !el) return null;
  if (el.id === 'home') return { el, home: true };
  el.querySelectorAll('.scroll').forEach(x => { x.at = x.scrollTop; }); // a removed element forgets its scroll
  // What is below the screen does not need to leave with it.
  const r = el.getBoundingClientRect(), below = wide() ? [] : [...el.querySelectorAll('.tree>li,.body>.b,.dt tbody tr,.bc,.gv>*,.lv>li,.hits>li,.tc,.rest')].filter(x => x.getBoundingClientRect().top > r.bottom + 50);
  return { el, r, below };
}
/** dir: 1 deeper, -1 back, 0 between tabs. */
export function arrive(dir, old) {
  const el = now();
  if (quiet() || !el) return;
  if (!dir || !old) return fadeIn(el);
  old.below?.forEach(x => x.remove());
  if (wide()) return void el.animate([{ opacity: 0, transform: `translateX(${dir * 16}px)` }, { opacity: 1, transform: 'none' }], { duration: 200, easing: OUT });
  if (dir > 0) {
    const out = [{ transform: 'none', opacity: 1 }, { transform: 'translateX(-24%)', opacity: .4 }];
    if (old.home) {
      old.el.classList.remove('away');
      old.el.animate(out, { duration: IN, easing: SPRING }).onfinish = () => old.el.on || old.el.classList.add('away');
    } else ghost(old.el, old.r, out, IN, SPRING, -1);
    el.animate([{ transform: 'translateX(100%)' }, { transform: 'none' }], { duration: IN, easing: SPRING });
  } else {
    if (!old.home) ghost(old.el, old.r, [{ transform: 'none' }, { transform: 'translateX(100%)' }], BACK, SPRING);
    el.animate([{ transform: 'translateX(-24%)', opacity: .4 }, { transform: 'none', opacity: 1 }], { duration: BACK, easing: SPRING });
  }
}

// ---- Rows that come, go and move
const name = el => (el.closest('.sec')?.className || '') + el.dataset.key;
/** Call before a list is drawn again. */
export function marks(root) {
  const out = new Map;
  if (quiet() || !root) return out;
  for (const el of root.querySelectorAll('[data-key]')) { const r = el.getBoundingClientRect(); if (inView(r)) out.set(name(el), { el, r, open: el.querySelector('[aria-expanded]')?.ariaExpanded }); }
  return out;
}
/** Call after: rows slide to their new place, new rows fade in, removed rows fade out. */
export function glide(root, old) {
  if (quiet() || !root || !old.size) return;
  const items = [...root.querySelectorAll('[data-key]')].map(el => [el, name(el), el.getBoundingClientRect()]).filter(x => x[2].width);
  const seen = new Set;
  for (const [el, key, r] of items) {
    const was = old.get(key);
    seen.add(key);
    if (was) slide(el, was.r.left - r.left, was.r.top - r.top);
    else if (inView(r)) el.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: OUT });
    const a = el.querySelector('[aria-expanded]');
    if (a && was?.open && a.ariaExpanded !== was.open) a.querySelector('svg').animate([{ transform: `rotate(${a.ariaExpanded === 'true' ? -90 : 90}deg)` }, { transform: 'none' }], { duration: 200, easing: OUT });
  }
  for (const [key, { el, r }] of old) if (!seen.has(key) && el.tagName !== 'TR') ghost(el, r, [{ opacity: 1 }, { opacity: 0 }], 120, 'ease-out');
}
function slide(el, x, y) {
  if (Math.abs(x) + Math.abs(y) > 1) el.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: 'none' }], { duration: 240, easing: OUT });
}
/** The same for blocks of a page, which stay the same elements while `change` runs. */
export function shiftBlocks(root, change) {
  if (quiet()) return change();
  const old = new Map([...root.children].map(el => [el, el.getBoundingClientRect()]));
  change();
  const now = [...root.children].map(el => [el, el.getBoundingClientRect()]);
  for (const [el, r] of now) {
    const was = old.get(el);
    if (!was || !inView(r) || !r.height) continue;
    if (was.height) slide(el, 0, was.top - r.top);
    else el.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: OUT });
  }
}

// ---- A to-do that is done
/** Draws the line through each row of text, then leaves it to the style sheet. */
export function strike(el) {
  if (quiet()) return;
  const range = document.createRange(), box = el.getBoundingClientRect(), rows = [];
  range.selectNodeContents(el);
  for (const r of range.getClientRects()) {
    const last = rows.at(-1);
    if (last && Math.abs(last.top - r.top) < 6) last.right = Math.max(last.right, r.right); else if (r.width) rows.push({ top: r.top, left: r.left, right: r.right, height: r.height });
  }
  if (!rows.length) return;
  const lines = rows.map((r, i) => {
    const x = document.createElement('i');
    x.className = 'strike';
    x.style.cssText = `left:${r.left - box.left}px;top:${r.top - box.top + r.height * .54}px;width:${r.right - r.left}px`;
    x.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 180, delay: 60 + i * 90, easing: 'ease-out', fill: 'both' });
    return x;
  });
  const layer = document.createElement('div');
  layer.className = 'strikes';
  layer.append(...lines);
  el.parentElement.after(layer); // beside the writing area, never in it
  const home = layer.getBoundingClientRect();
  layer.style.transform = `translate(${box.left - home.left}px,${box.top - home.top}px)`;
  el.classList.add('ticking');
  setTimeout(() => { el.classList.remove('ticking'); layer.remove(); }, 260 + rows.length * 90);
}

// ---- Sheets
/** Takes the sheet out of its layer and lets it leave. */
export function dismiss(root) {
  if (quiet()) return;
  const dim = root.querySelector('.dim'), box = root.lastElementChild;
  if (!box) return;
  const r = { left: 0, top: 0, width: innerWidth, height: innerHeight }, from = box.style.transform || 'none';
  box.style.transform = '';
  if (dim) ghost(dim, r, [{ opacity: 1 }, { opacity: 0 }], 200, 'ease-out', 5);
  box.at = box.scrollTop;
  box.style.transition = 'none';
  ghost(box, r, dim ? [{ transform: from }, { transform: 'translateY(100%)' }] : [{ opacity: 1 }, { opacity: 0 }], dim ? box.flick || 280 : 160, dim ? (box.flick ? OUT : SPRING) : 'ease-out', 6);
}
/** Lets a finger pull the sheet down to close it. */
export function pullDown(box, close) {
  let y = 0, x = 0, at = 0, by = 0, on = null;
  const inner = e => { for (let n = e.target; n && n !== box; n = n.parentElement) if (n.scrollTop > 0) return true; return false; };
  box.addEventListener('touchstart', e => {
    on = e.touches.length > 1 || box.scrollTop > 0 || inner(e) || e.target.closest('input,select,textarea') ? false : null;
    ({ clientX: x, clientY: y } = e.touches[0]); at = e.timeStamp; by = 0;
  }, { passive: true });
  box.addEventListener('touchmove', e => {
    if (on === false) return;
    const dx = e.touches[0].clientX - x, dy = e.touches[0].clientY - y;
    if (on === null) { if (Math.abs(dx) + Math.abs(dy) < 8) return; on = dy > Math.abs(dx); if (!on) return; box.style.transition = 'none'; }
    if (e.cancelable) e.preventDefault();
    by = Math.max(0, dy);
    box.style.transform = `translateY(${by}px)`;
  }, { passive: false });
  const end = e => {
    if (!on) return;
    on = false;
    const speed = by / (e.timeStamp - at);
    if (e.type === 'touchend' && (by > box.offsetHeight * .35 || (by > 24 && speed > .5))) {
      // It leaves at the finger's speed.
      if (speed > .5) box.flick = Math.min(300, Math.max(140, (box.offsetHeight - by) * 2 / speed));
      return close();
    }
    box.style.transition = box.style.transform = '';
  };
  box.addEventListener('touchend', end);
  box.addEventListener('touchcancel', end);
}

// ---- Things that appear one after the other
export function cascade(list, { x = 0, y = 12, step = 45, wait = 0, ms = 320 } = {}) {
  if (!quiet()) [...list].slice(0, 24).forEach((el, i) => el.animate([{ opacity: 0, transform: `translate(${x}px,${y}px)` }, { opacity: 1, transform: 'none' }], { duration: ms, delay: wait + i * step, easing: OUT, fill: 'backwards' }));
}
