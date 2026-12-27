// The graph: a dot for each page, a line for each link. Drawn on a canvas, so many pages stay smooth on a phone.
// A list with the same pages, not visible, serves keyboards and screen readers.
import { t, count } from './i18n.js';
import { esc, titleOf, alive, live, parentOf, isBlank } from './store.js';
import { $, ic } from './ui.js';
import { quiet } from './motion.js';

/** The pages and the lines between them. `around` keeps only that page and its neighbours. */
export function graphOf(around = '', rows = false) {
  const middle = live(around), isRow = n => !!parentOf(n)?.db;
  const pages = new Map(alive().filter(n => n === middle || (rows || !isRow(n)) && (!isBlank(n) || n.starter || parentOf(n))).map(n => [n.id, n]));
  const edges = new Map;
  const add = (a, b, link) => {
    if (a === b || !pages.has(a) || !pages.has(b)) return;
    const k = a < b ? a + ' ' + b : b + ' ' + a, old = edges.get(k);
    if (old) old.link ||= link; else edges.set(k, { a, b, link });
  };
  for (const n of pages.values()) {
    const up = parentOf(n);
    if (up) add(up.id, n.id, false);
    for (const b of n.blocks) {
      for (const m of [b.h, ...(b.r || []).flat()].join(' ').matchAll(/data-note="([^"]+)"/g)) add(n.id, m[1], true);
      if (b.n && live(b.n)?.parent !== n.id) add(n.id, b.n, true);
    }
    for (const p of up?.db?.props || []) if (p.type === 'relation' && Array.isArray(n.vals?.[p.id])) n.vals[p.id].forEach(id => add(n.id, id, true));
  }
  let lines = [...edges.values()];
  if (middle) {
    const near = new Set([around, ...lines.filter(e => e.a === around || e.b === around).flatMap(e => [e.a, e.b])]);
    for (const id of pages.keys()) if (!near.has(id)) pages.delete(id);
    lines = lines.filter(e => near.has(e.a) && near.has(e.b));
  }
  return { pages: [...pages.values()], lines };
}

let rows = false, kept = null; // the last graph keeps its places, so Back from a page finds it as it was
export const freshGraph = () => { kept = null; }; // opened from a menu, not with Back
const chip = (g, label, on) => `<button data-g="${g}" aria-pressed="${on}">${t(label)}</button>`;

/** Fills `box`. Returns the function that stops it. */
export function openGraph(box, { id, all, head, show, go, again }) {
  const { pages, lines } = graphOf(all ? '' : id, rows), key = [all ? '' : id, rows].join();
  const hasRows = alive().some(n => parentOf(n)?.db);
  box.innerHTML = `${head}${id || hasRows ? `<div class="chips gchips">${id ? chip('one', 'graph.one', !all) + chip('all', 'graph.all', all) : ''}${hasRows ? chip('rows', 'graph.rows', rows) : ''}</div>` : ''}
<div class="gbox"><canvas role="img" aria-label="${count('graph.n', pages.length)}, ${count('graph.l', lines.length)}"></canvas><ul class="glist"></ul>
<div class="gfoot"><div class="gkey"><span><i></i>${t('graph.link')}</span><span><i class="in"></i>${t('graph.in')}</span></div><button class="gfit" data-g="fit" aria-label="${t('graph.fit')}">${ic('corners-out', 22)}</button><div class="gcard"></div></div></div>`;
  const cv = $('canvas', box), c = cv.getContext('2d'), area = $('.gbox', box), card = $('.gcard', box);

  // ---- Dots
  if (kept?.key !== key) kept = null;
  const old = kept, cam = old?.cam || { k: 1, x: 0, y: 0 };
  const dots = pages.map(n => ({ id: n.id, n, icon: n.icon, name: short(titleOf(n)), near: new Set, links: 0, vx: 0, vy: 0, lit: 1 }));
  const by = new Map(dots.map(d => [d.id, d]));
  const wires = lines.map(e => ({ a: by.get(e.a), b: by.get(e.b), link: e.link }));
  for (const { a, b } of wires) { a.near.add(b); b.near.add(a); }
  for (const d of dots) d.r = 13 + Math.min(13, Math.sqrt(d.near.size) * 3.2);
  let heat = 0, chosen = by.get(old ? old.chosen : id) || null, held = null, touched = !!old?.touched;
  // First places: a spiral that walks from page to page along the lines, so few lines cross.
  const order = [], met = new Set;
  for (const s of [by.get(id), ...[...dots].sort((a, b) => b.near.size - a.near.size)]) {
    if (!s || met.has(s)) continue;
    met.add(s);
    for (const q = [s]; q.length;) { const d = q.shift(); order.push(d); for (const x of d.near) if (!met.has(x)) { met.add(x); q.push(x); } }
  }
  order.forEach((d, i) => {
    const was = old?.at.get(d.id);
    if (was) return Object.assign(d, was);
    const beside = old && [...d.near].find(x => x.x !== undefined), r = beside ? 40 : 34 * Math.sqrt(i), turn = i * 2.4;
    d.x = (beside?.x || 0) + r * Math.cos(turn); d.y = (beside?.y || 0) + r * Math.sin(turn);
    heat = old ? .3 : 1;
  });

  // ---- Movement: lines pull, dots push apart, all lean to the middle. It cools down and stops.
  const FAR = 260;
  let w = 0, h = 0, frame = 0;
  function step() {
    heat *= .977;
    for (const { a, b } of wires) {
      const dx = b.x - a.x, dy = b.y - a.y, far = Math.hypot(dx, dy) || 1, na = a.near.size, nb = b.near.size;
      const f = (far - 78 - a.r - b.r) / far * heat / Math.min(na, nb), share = na / (na + nb);
      b.vx -= dx * f * share; b.vy -= dy * f * share; a.vx += dx * f * (1 - share); a.vy += dy * f * (1 - share);
    }
    const cells = new Map, cell = (x, y) => x * 73856 + y;
    for (const d of dots) { d.cx = Math.floor(d.x / FAR); d.cy = Math.floor(d.y / FAR); const k = cell(d.cx, d.cy); cells.has(k) ? cells.get(k).push(d) : cells.set(k, [d]); }
    dots.forEach((d, i) => { d.i = i; });
    for (const d of dots) for (let x = d.cx - 1; x <= d.cx + 1; x++) for (let y = d.cy - 1; y <= d.cy + 1; y++) for (const o of cells.get(cell(x, y)) || []) {
      if (o.i <= d.i) continue;
      const dx = o.x - d.x || .1, dy = o.y - d.y || .1, far = Math.max(12, Math.hypot(dx, dy));
      if (far > FAR) continue;
      const f = (520 / (far * far)) * heat + Math.max(0, d.r + o.r + 26 - far) / far * .25;
      o.vx += dx * f; o.vy += dy * f; d.vx -= dx * f; d.vy -= dy * f;
    }
    const tall = w && h ? Math.min(1.6, Math.max(.35, w / h * .7)) : 1; // a tall screen gets a tall graph
    for (const d of dots) {
      d.vx -= d.x * .07 * heat; d.vy -= d.y * .05 * tall * heat;
      d.vx *= .6; d.vy *= .6;
      if (d !== held) { d.x += d.vx; d.y += d.vy; }
    }
  }
  const still = () => heat < .012;
  // Most of the settling happens before the first picture. The rest is what the person sees.
  const until = performance.now() + (quiet() ? 500 : 60);
  while (!still() && (quiet() || heat > .22) && performance.now() < until) step();
  if (quiet()) heat = 0;

  // ---- Picture
  let ink = {};
  const colours = () => { const s = getComputedStyle(area), v = k => s.getPropertyValue(k).trim(); ink = { ink: v('--ink'), hint: v('--hint'), line: v('--gline'), in: v('--gin'), soft: v('--soft'), pale: v('--pale'), paper: v('--paper'), y: v('--gy') || v('--y') }; };
  const widthOf = d => d.wide ||= c.measureText(d.name).width;
  function fit() {
    if (!dots.length || !w) return;
    const low = card.offsetHeight ? card.offsetHeight + 84 : 72, ys = dots.map(d => d.y), u = Math.min(...ys), b = Math.max(...ys);
    let k = Math.min(1.5, (h - low - 70) / (b - u || 1)), l, r;
    c.font = '450 13px Rubik, sans-serif';
    // Names keep their size, so they need more room when the graph is small.
    for (let i = 0; i < 6; i++) {
      l = 1e9; r = -1e9;
      for (const d of dots) { const half = Math.max(d.r * k, widthOf(d) / 2); l = Math.min(l, d.x * k - half); r = Math.max(r, d.x * k + half); }
      if (r - l <= w - 24) break;
      k *= Math.max(.5, (w - 24) / (r - l));
    }
    cam.k = Math.max(.12, k);
    cam.x = w / 2 - (l + r) / 2; cam.y = (h - low) / 2 - (u + b) / 2 * cam.k;
  }
  const near = d => !chosen || d === chosen || chosen.near.has(d);
  const size = d => Math.max(3.5, d.r * cam.k);
  function paint() {
    const px = cv.width / w || 1;
    c.setTransform(px, 0, 0, px, 0, 0);
    c.clearRect(0, 0, w, h);
    const X = d => d.x * cam.k + cam.x, Y = d => d.y * cam.k + cam.y;
    const line = (e, on) => { c.globalAlpha = on ? 1 : .25 + .75 * Math.min(e.a.lit, e.b.lit); c.strokeStyle = on ? ink.y : e.link ? ink.line : ink.in; c.lineWidth = e.link ? 2.25 : 1; c.beginPath(); c.moveTo(X(e.a), Y(e.a)); c.lineTo(X(e.b), Y(e.b)); c.stroke(); };
    const mine = e => chosen && (e.a === chosen || e.b === chosen);
    for (const e of wires) if (!mine(e)) line(e, false);
    for (const e of wires) if (mine(e)) line(e, true);
    const seen = dots.filter(d => { const x = X(d), y = Y(d); return x > -60 && x < w + 60 && y > -60 && y < h + 60; });
    c.textAlign = 'center';
    for (const d of seen) {
      const x = X(d), y = Y(d), r = size(d), emoji = d.icon && r > 7;
      c.globalAlpha = 1; c.fillStyle = ink.paper; c.beginPath(); c.arc(x, y, r + 2, 0, 7); c.fill(); // a gap, so lines do not touch the dot
      c.globalAlpha = .25 + .75 * d.lit;
      c.fillStyle = d === chosen ? ink.y : emoji ? ink.pale : ink.hint;
      const own = emoji ? r : r * .62;
      c.beginPath(); c.arc(x, y, own, 0, 7); c.fill();
      if (d === chosen) { c.strokeStyle = ink.y; c.lineWidth = 2; c.beginPath(); c.arc(x, y, own + 4, 0, 7); c.stroke(); if (emoji) { c.fillStyle = ink.pale; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } }
      if (emoji) { c.fillStyle = ink.ink; c.textBaseline = 'middle'; c.font = `${Math.round(r * 1.12)}px Rubik, sans-serif`; c.fillText(d.icon, x, y + r * .08); }
    }
    // Names: the chosen page first, then pages with many links. A name that has no room waits until you zoom in.
    const taken = [];
    c.textBaseline = 'top'; c.lineJoin = 'round';
    const first = d => (d === chosen ? 1e6 : chosen && near(d) ? 1e3 : 0) + d.near.size;
    for (const d of [...seen].sort((a, b) => first(b) - first(a))) {
      const x = X(d), y = Y(d) + size(d) + (d === chosen ? 8 : 4);
      c.font = `${d === chosen ? 600 : 450} 13px Rubik, sans-serif`;
      const half = widthOf(d) / 2 + 3, b = [x - half, y - 1, x + half, y + 16];
      if (d !== chosen && (taken.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) || seen.some(o => o !== d && Math.abs(X(o) - x) < half + size(o) - 4 && Math.abs(Y(o) - y - 7) < 7 + size(o)))) continue;
      taken.push(b);
      c.globalAlpha = .25 + .75 * d.lit;
      c.strokeStyle = ink.paper; c.lineWidth = 4; c.strokeText(d.name, x, y);
      c.fillStyle = d === chosen ? ink.ink : ink.soft; c.fillText(d.name, x, y);
    }
    c.globalAlpha = 1;
  }
  function loop() {
    frame = 0;
    if (!still()) { step(); if (!touched) fit(); }
    let easing = false;
    for (const d of dots) { const to = near(d) ? 1 : 0, gap = to - d.lit; d.lit = quiet() || Math.abs(gap) < .02 ? to : d.lit + gap * .22; easing ||= d.lit !== to; }
    paint();
    if (!still() || easing || held) wakeUp();
  }
  const wakeUp = () => { frame ||= requestAnimationFrame(loop); };

  // ---- Choosing
  const about = d => count('graph.l', d.near.size);
  function choose(d, centre) {
    chosen = d;
    card.innerHTML = d ? `<span><b>${d.icon ? `<i class="emo">${esc(d.icon)}</i> ` : ''}${esc(titleOf(d.n))}</b><small>${about(d)}</small></span><a class="cta" href="#/n/${d.id}">${t('graph.open')}</a>` : '';
    area.classList.toggle('on', !!d);
    if (d && centre) { cam.x = w / 2 - d.x * cam.k; cam.y = h / 2 - 50 - d.y * cam.k; touched = true; }
    const under = d && w ? d.y * cam.k + cam.y + size(d) + 40 - (h - card.offsetHeight - 24) : 0;
    if (under > 0 && touched) cam.y -= under; // the card must not cover the chosen dot
    wakeUp();
  }
  const list = $('.glist', box);
  list.innerHTML = order.map(d => `<li><button data-id="${d.id}">${esc(titleOf(d.n))}, ${about(d)}</button></li>`).join('');
  list.onclick = e => { const x = e.target.closest('button')?.dataset.id; if (x) go('#/n/' + x); };
  list.addEventListener('focusin', e => choose(by.get(e.target.dataset.id), true));

  // ---- Fingers, mouse and wheel
  const on = new Map; // the fingers on the graph
  let from = null, pinch = null;
  const at = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const hit = p => {
    let best = null, least = 1e9;
    for (const d of dots) { const far = Math.hypot(d.x * cam.k + cam.x - p.x, d.y * cam.k + cam.y - p.y) - size(d); if (far < 14 && far < least) { best = d; least = far; } }
    return best;
  };
  const zoom = (k, p) => { k = Math.max(.12, Math.min(4, k)); cam.x = p.x - (p.x - cam.x) * k / cam.k; cam.y = p.y - (p.y - cam.y) * k / cam.k; cam.k = k; touched = true; wakeUp(); };
  const two = () => { const [a, b] = on.values(); return { far: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  cv.onpointerdown = e => {
    if (e.button) return;
    cv.setPointerCapture(e.pointerId);
    const p = at(e);
    on.set(e.pointerId, p);
    if (on.size === 1) from = { p, dot: hit(p), moved: false };
    if (on.size === 2) { held = null; from.moved = true; pinch = two(); }
  };
  cv.onpointermove = e => {
    const p = at(e), was = on.get(e.pointerId);
    if (!was) { if (e.pointerType === 'mouse') cv.style.cursor = hit(p) ? 'pointer' : ''; return; }
    if (on.size === 1 && from && !from.moved) {
      if (Math.hypot(p.x - from.p.x, p.y - from.p.y) < 7) return;
      from.moved = true; touched = true;
      held = from.dot;
    }
    on.set(e.pointerId, p);
    if (on.size === 2 && pinch) { const n = two(); cam.x += n.x - pinch.x; cam.y += n.y - pinch.y; zoom(cam.k * n.far / pinch.far, n); pinch = n; }
    else if (held) { held.x += (p.x - was.x) / cam.k; held.y += (p.y - was.y) / cam.k; held.vx = held.vy = 0; if (!quiet()) heat = Math.max(heat, .25); }
    else if (on.size === 1) { cam.x += p.x - was.x; cam.y += p.y - was.y; }
    wakeUp();
  };
  cv.onpointerup = cv.onpointercancel = e => {
    if (!on.delete(e.pointerId)) return;
    pinch = null; held = null;
    if (on.size) return;
    const f = from;
    from = null;
    if (f.moved || e.type === 'pointercancel') return;
    if (f.dot && f.dot === chosen) return go('#/n/' + f.dot.id); // the second tap opens the page
    touched = true;
    choose(f.dot);
  };
  cv.onwheel = e => { e.preventDefault(); zoom(cam.k * Math.exp(-Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 20 : 1))) * (e.ctrlKey ? .01 : .003)), at(e)); };

  box.onclick = e => {
    const g = e.target.closest('[data-g]')?.dataset.g;
    if (g === 'fit') { touched = false; fit(); wakeUp(); }
    if (g === 'rows') { rows = !rows; again(); }
    if (g === 'one' || g === 'all') show(g === 'all');
  };

  // ---- Size and colours follow the screen
  const measure = () => {
    if (!area.clientWidth) return;
    w = area.clientWidth; h = area.clientHeight;
    const px = Math.min(3, devicePixelRatio || 1);
    cv.width = Math.round(w * px); cv.height = Math.round(h * px);
    if (!touched) fit();
    paint();
  };
  const sized = new ResizeObserver(measure), look = new MutationObserver(() => { colours(); wakeUp(); });
  colours(); choose(chosen); for (const d of dots) d.lit = near(d) ? 1 : 0; measure();
  sized.observe(area); look.observe(document.documentElement, { attributes: true });
  document.fonts.ready.then(() => { for (const d of dots) d.wide = 0; wakeUp(); });
  cv.spot = x => { const d = by.get(x); return d && { x: d.x * cam.k + cam.x, y: d.y * cam.k + cam.y }; }; // for the tests
  return () => {
    cancelAnimationFrame(frame); frame = -1; // nothing may start again
    sized.disconnect(); look.disconnect();
    kept = { key, cam, touched, chosen: chosen?.id, at: new Map(dots.map(d => [d.id, { x: d.x, y: d.y }])) };
  };
}
const short = s => { const x = [...s]; return x.length > 20 ? x.slice(0, 19).join('').trim() + '…' : s; };
