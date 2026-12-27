// The graph: a dot for each page, a line for each link. Drawn on a canvas, so many pages stay smooth on a phone.
// A list with the same pages, not visible, serves keyboards and screen readers.
import { t, count } from './i18n.js';
import { esc, titleOf, alive, live, parentOf, isBlank, prefs, savePrefs } from './store.js';
import { $, ic, layer } from './ui.js';
import { quiet } from './motion.js';

/** The pages and the lines between them. `around` keeps only that page and its neighbours. */
export function graphOf(around = '', rows = false, alone = true) {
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
  if (!alone) { const tied = new Set(lines.flatMap(e => [e.a, e.b])); for (const id of pages.keys()) if (id !== around && !tied.has(id)) pages.delete(id); }
  return { pages: [...pages.values()], lines };
}

// ---- What the person chose to see. Saved with the other settings.
const FIRST = { icons: true, names: true, circles: true, links: true, inside: true, alone: true, rows: false, dot: 'm', name: 'm', space: 'm', colour: 'grey' };
const SIZES = { dot: { s: .72, m: 1, l: 1.45 }, name: { s: 11.5, m: 13, l: 16.5 }, space: { s: .6, m: 1, l: 1.7 } };
const opt = k => prefs.graph?.[k] ?? FIRST[k], sized_ = k => SIZES[k][opt(k)] || SIZES[k].m;
const COLOURS = 6; // the colours --g1 to --g6 stay apart for colour-blind eyes too
/** Each top page with pages inside it gets a colour, oldest first. Later groups and single pages stay grey. */
function groupColours() {
  const top = n => { for (let p = parentOf(n); p; p = parentOf(p)) n = p; return n; };
  const groups = [...new Set(alive().filter(n => parentOf(n)).map(top))].sort((a, b) => a.created - b.created).slice(0, COLOURS).map(n => n.id);
  return n => groups.indexOf(top(n).id) + 1;
}

let view = null, cover = 0, stir = 0; // the open graph, the height the options sheet covers, how much to move after a change
let kept = null; // the last graph keeps its places, so Back from a page finds it as it was
export const freshGraph = () => { kept = null; }; // opened from a menu, not with Back
const chip = (g, label, on) => `<button data-g="${g}" aria-pressed="${on}">${t(label)}</button>`;

/** Fills `box`. Returns the function that stops it. */
export function openGraph(box, { id, all, head, show, go, again }) {
  const { pages, lines } = graphOf(all ? '' : id, opt('rows'), opt('alone')), key = all ? '' : id;
  const hasRows = alive().some(n => parentOf(n)?.db);
  box.innerHTML = `${head}<button data-g="opts" aria-label="${t('graph.opts')}">${ic('sliders-horizontal', 23)}</button></header>${id ? `<div class="chips gchips">${chip('one', 'graph.one', !all) + chip('all', 'graph.all', all)}</div>` : ''}
<div class="gbox"><canvas role="img" aria-label="${count('graph.n', pages.length)}, ${count('graph.l', lines.length)}"></canvas><ul class="glist"></ul>
<div class="gfoot"><div class="gkey"></div><button class="gfit" data-g="fit" aria-label="${t('graph.fit')}">${ic('corners-out', 22)}</button><div class="gcard"></div></div></div>`;
  const cv = $('canvas', box), c = cv.getContext('2d'), area = $('.gbox', box), card = $('.gcard', box);

  // ---- Dots
  if (kept?.key !== key) kept = null;
  const old = kept, cam = old?.cam || { k: 1, x: 0, y: 0 };
  const dots = pages.map(n => ({ id: n.id, n, icon: n.icon, name: short(titleOf(n)), near: new Set, links: 0, vx: 0, vy: 0, lit: 1 }));
  const groupOf = groupColours();
  for (const d of dots) d.group = groupOf(d.n);
  const by = new Map(dots.map(d => [d.id, d]));
  const wires = lines.map(e => ({ a: by.get(e.a), b: by.get(e.b), link: e.link }));
  for (const { a, b } of wires) { a.near.add(b); b.near.add(a); }
  for (const d of dots) d.r = 13 + Math.min(13, Math.sqrt(d.near.size) * 3.2);
  let heat = 0, chosen = by.get(old ? old.chosen : id) || null, held = null, touched = !!old?.touched && !stir;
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

  if (stir) heat = Math.max(heat, stir);
  stir = 0;

  // ---- Movement: lines pull, dots push apart, all lean to the middle. It cools down and stops.
  const FAR = 260, room = sized_('space');
  let w = 0, h = 0, frame = 0;
  function step() {
    heat *= .977;
    for (const { a, b } of wires) {
      const dx = b.x - a.x, dy = b.y - a.y, far = Math.hypot(dx, dy) || 1, na = a.near.size, nb = b.near.size;
      const f = (far - 78 * room - a.r - b.r) / far * heat / Math.min(na, nb), share = na / (na + nb);
      b.vx -= dx * f * share; b.vy -= dy * f * share; a.vx += dx * f * (1 - share); a.vy += dy * f * (1 - share);
    }
    const cells = new Map, cell = (x, y) => x * 73856 + y;
    for (const d of dots) { d.cx = Math.floor(d.x / FAR); d.cy = Math.floor(d.y / FAR); const k = cell(d.cx, d.cy); cells.has(k) ? cells.get(k).push(d) : cells.set(k, [d]); }
    dots.forEach((d, i) => { d.i = i; });
    for (const d of dots) for (let x = d.cx - 1; x <= d.cx + 1; x++) for (let y = d.cy - 1; y <= d.cy + 1; y++) for (const o of cells.get(cell(x, y)) || []) {
      if (o.i <= d.i) continue;
      const dx = o.x - d.x || .1, dy = o.y - d.y || .1, far = Math.max(12, Math.hypot(dx, dy));
      if (far > FAR) continue;
      const f = (520 * room / (far * far)) * heat + Math.max(0, d.r + o.r + 26 * room - far) / far * .25;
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
  let ink = {}, dotSize = 1, nameSize = 13;
  const font = weight => `${weight} ${nameSize}px Rubik, sans-serif`;
  const colours = () => { const s = getComputedStyle(area), v = k => s.getPropertyValue(k).trim(); ink = { ink: v('--ink'), hint: v('--hint'), line: v('--gline'), in: v('--gin'), soft: v('--soft'), pale: v('--pale'), paper: v('--paper'), y: v('--gy') || v('--y'), groups: [1, 2, 3, 4, 5, 6].map(i => v('--g' + i)) }; };
  const widthOf = d => { if (!d.wide) { c.font = font(450); d.wide = c.measureText(d.name).width; } return d.wide; };
  let goal = null, before = null; // where the view glides to, and the person's own zoom while the options are open
  const slide = to => { goal = quiet() || !w ? null : to; if (!goal) Object.assign(cam, to); wakeUp(); };
  function fit(soft) {
    if (!dots.length || !w) return;
    const low = cover || (card.offsetHeight ? card.offsetHeight + 84 : 72), ys = dots.map(d => d.y), u = Math.min(...ys), b = Math.max(...ys);
    let k = Math.min(1.5, Math.max(60, h - low - 70) / (b - u || 1)), l, r;
    c.font = font(450);
    // Names keep their size, so they need more room when the graph is small.
    for (let i = 0; i < 6; i++) {
      l = 1e9; r = -1e9;
      for (const d of dots) { const half = Math.max(d.r * dotSize * k, opt('names') ? widthOf(d) / 2 : 0); l = Math.min(l, d.x * k - half); r = Math.max(r, d.x * k + half); }
      if (r - l <= w - 24) break;
      k *= Math.max(.5, (w - 24) / (r - l));
    }
    k = Math.max(.12, k);
    const to = { k, x: w / 2 - (l + r) / 2, y: (h - low) / 2 - (u + b) / 2 * k };
    if (cover && k < .85) { // beside the options, a part at a readable size says more than the whole
      const d = chosen || order.reduce((a, b) => b.near.size > a.near.size ? b : a);
      Object.assign(to, { k: .85, x: w / 2 - d.x * .85, y: (h - low) / 2 - d.y * .85 });
    }
    if (soft) return slide(to);
    goal = null;
    Object.assign(cam, to);
  }
  const near = d => !chosen || d === chosen || chosen.near.has(d);
  const size = d => Math.max(3.5, d.r * dotSize * cam.k);
  function paint() {
    const px = cv.width / w || 1;
    c.setTransform(px, 0, 0, px, 0, 0);
    c.clearRect(0, 0, w, h);
    const X = d => d.x * cam.k + cam.x, Y = d => d.y * cam.k + cam.y;
    const line = (e, on) => { c.globalAlpha = on ? 1 : .25 + .75 * Math.min(e.a.lit, e.b.lit); c.strokeStyle = on ? ink.y : e.link ? ink.line : ink.in; c.lineWidth = e.link ? 2.25 : 1; c.beginPath(); c.moveTo(X(e.a), Y(e.a)); c.lineTo(X(e.b), Y(e.b)); c.stroke(); };
    const mine = e => chosen && (e.a === chosen || e.b === chosen);
    const drawn = wires.filter(e => opt(e.link ? 'links' : 'inside'));
    for (const e of drawn) if (!mine(e)) line(e, false);
    for (const e of drawn) if (mine(e)) line(e, true);
    const seen = dots.filter(d => { const x = X(d), y = Y(d); return x > -60 && x < w + 60 && y > -60 && y < h + 60; });
    c.textAlign = 'center';
    const icons = opt('icons'), circles = opt('circles'), names = opt('names'), groups = opt('colour') === 'groups';
    const disc = (x, y, r, fill, alpha) => { c.globalAlpha = alpha; c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
    const small = d => { disc(X(d), Y(d), Math.max(3, size(d) * .3), d === chosen ? ink.y : groups && ink.groups[d.group - 1] || ink.hint, .25 + .75 * d.lit); };
    for (const d of seen) {
      const x = X(d), y = Y(d), r = size(d), emoji = icons && d.icon && r > 7, on = .25 + .75 * d.lit, own = emoji ? r : r * .62;
      const tint = groups && ink.groups[d.group - 1];
      d.half = 0; d.bare = !emoji && !circles; // only a name, or a small dot when there is no name
      if (d.bare) continue;
      disc(x, y, (circles ? r : r * .8) + 2, ink.paper, 1); // a gap, so lines do not touch the dot
      if (d === chosen) { c.globalAlpha = 1; c.strokeStyle = ink.y; c.lineWidth = 3; c.beginPath(); c.arc(x, y, own + 3, 0, 7); c.stroke(); }
      if (circles) {
        if (emoji) disc(x, y, r, tint || ink.pale, tint ? on * .28 : on);
        else disc(x, y, own, d === chosen && !tint ? ink.y : tint || ink.hint, on);
      }
      if (emoji) { c.globalAlpha = on; c.fillStyle = ink.ink; c.textBaseline = 'middle'; c.font = `${Math.round(r * (circles ? 1.12 : 1.5))}px Rubik, sans-serif`; c.fillText(d.icon, x, y + r * .08); }
    }
    // Names: the chosen page first, then pages with many links. A name that has no room waits until you zoom in.
    const taken = [], tall = nameSize + 3;
    c.textBaseline = 'top'; c.lineJoin = 'round';
    const first = d => (d === chosen ? 1e6 : chosen && near(d) ? 1e3 : 0) + d.near.size;
    for (const d of names ? [...seen].sort((a, b) => first(b) - first(a)) : seen) {
      const half = names ? widthOf(d) / 2 + 3 : 0, x = X(d), y = d.bare ? Y(d) - tall / 2 : Y(d) + size(d) + (d === chosen ? 8 : 4), b = [x - half, y - 1, x + half, y + tall];
      const full = !names || d !== chosen && (taken.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) || seen.some(o => o !== d && !o.bare && Math.abs(X(o) - x) < half + size(o) - 4 && Math.abs(Y(o) - y - tall / 2) < tall / 2 + size(o)));
      if (full) { if (d.bare) small(d); if (d.bare && d === chosen) { c.globalAlpha = 1; c.strokeStyle = ink.y; c.lineWidth = 2; c.beginPath(); c.arc(X(d), Y(d), 10, 0, 7); c.stroke(); } continue; }
      taken.push(b);
      if (d.bare) d.half = half;
      c.font = font(d === chosen ? 600 : 450);
      c.globalAlpha = d.bare ? 1 : .25 + .75 * d.lit; c.strokeStyle = ink.paper; c.lineWidth = d.bare ? 8 : 4; c.strokeText(d.name, x, y);
      c.globalAlpha = .25 + .75 * d.lit; c.fillStyle = d === chosen ? ink.ink : ink.soft; c.fillText(d.name, x, y);
      if (d.bare && d === chosen) { c.globalAlpha = 1; c.fillStyle = ink.y; c.fillRect(x - half + 3, y + tall, half * 2 - 6, 2); }
    }
    c.globalAlpha = 1;
  }
  function loop() {
    frame = 0;
    if (!still()) { step(); if (!touched) fit(); }
    let easing = false;
    if (goal) {
      const { k, x, y } = goal, far = Math.abs(k - cam.k) * 300 + Math.abs(x - cam.x) + Math.abs(y - cam.y);
      if (far < 1) { Object.assign(cam, goal); goal = null; } else { cam.k += (k - cam.k) * .22; cam.x += (x - cam.x) * .22; cam.y += (y - cam.y) * .22; easing = true; }
    }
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
    for (const d of dots) { const far = d.half && Math.abs(d.y * cam.k + cam.y - p.y) < 14 ? Math.abs(d.x * cam.k + cam.x - p.x) - d.half : Math.hypot(d.x * cam.k + cam.x - p.x, d.y * cam.k + cam.y - p.y) - (d.bare ? 5 : size(d)); if (far < 14 && far < least) { best = d; least = far; } }
    return best;
  };
  const zoom = (k, p) => { goal = null; k = Math.max(.12, Math.min(4, k)); cam.x = p.x - (p.x - cam.x) * k / cam.k; cam.y = p.y - (p.y - cam.y) * k / cam.k; cam.k = k; touched = true; wakeUp(); };
  const two = () => { const [a, b] = on.values(); return { far: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  cv.onpointerdown = e => {
    if (e.button) return;
    cv.setPointerCapture(e.pointerId);
    goal = null;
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
    if (f.dot) touched = true;
    choose(f.dot);
  };
  cv.onwheel = e => { e.preventDefault(); zoom(cam.k * Math.exp(-Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 20 : 1))) * (e.ctrlKey ? .01 : .003)), at(e)); };

  box.onclick = e => {
    const g = e.target.closest('[data-g]')?.dataset.g;
    if (g === 'fit') { touched = false; fit(true); }
    if (g === 'opts') options(hasRows);
    if (g === 'one' || g === 'all') show(g === 'all');
  };

  // ---- The options change the picture at once. Those that change the pages or the space draw the graph again.
  function restyle() {
    dotSize = sized_('dot'); nameSize = sized_('name');
    c.font = font(450);
    for (const d of dots) d.wide = 0;
    $('.gkey', box).innerHTML = (opt('links') ? `<span><i></i>${t('graph.link')}</span>` : '') + (opt('inside') ? `<span><i class="in"></i>${t('graph.in')}</span>` : '');
    if (!touched) fit(!!cam.set);
    cam.set = true;
    wakeUp();
  }
  /** Makes room for the options, then gives the person's own zoom back. */
  function makeRoom(on) {
    if (on) { before = touched ? { k: cam.k, x: cam.x, y: cam.y } : null; touched = false; fit(true); }
    else if (before) { touched = true; slide(before); before = null; } else fit(true);
  }
  view = { restyle, area, again, makeRoom };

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
  colours(); restyle(); choose(chosen); for (const d of dots) d.lit = near(d) ? 1 : 0; measure();
  sized.observe(area); look.observe(document.documentElement, { attributes: true });
  document.fonts.ready.then(() => { for (const d of dots) d.wide = 0; wakeUp(); });
  cv.spot = x => { const d = by.get(x); return d && { x: d.x * cam.k + cam.x, y: d.y * cam.k + cam.y }; }; // for the tests
  return () => {
    cancelAnimationFrame(frame); frame = -1; // nothing may start again
    view = null;
    sized.disconnect(); look.disconnect();
    kept = { key, cam, touched, chosen: chosen?.id, at: new Map(dots.map(d => [d.id, { x: d.x, y: d.y }])) };
  };
}
const short = s => { const x = [...s]; return x.length > 20 ? x.slice(0, 19).join('').trim() + '…' : s; };

// ---- The options sheet. It leaves the graph in view, so each change shows at once.
function options(hasRows) {
  const SHOW = [['icons', 'graph.icons'], ['names', 'graph.names'], ['circles', 'graph.circles'], ['links', 'graph.links'], ['inside', 'graph.inside'], ['alone', 'graph.alone'], ...(hasRows ? [['rows', 'graph.rows']] : [])];
  const sizes = [['s', 'size.s'], ['m', 'size.m'], ['l', 'size.l']];
  const PICK = [['dot', 'graph.dot', sizes], ['name', 'graph.name', sizes], ['space', 'graph.space', [['s', 'graph.tight'], ['m', 'size.m'], ['l', 'graph.loose']]], ['colour', 'graph.colour', [['grey', 'graph.grey'], ['groups', 'graph.groups']]]];
  const heavy = k => k === 'alone' || k === 'rows' || k === 'space'; // other pages or other places
  let box;
  const marks = () => box.querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-pressed', b.dataset.id ? opt(b.dataset.k) === b.dataset.id : opt(b.dataset.k)));
  const redraw = big => { savePrefs(); marks(); if (big) { stir = .7; view?.again(); } else view?.restyle(); };
  const room = () => { cover = view && box?.isConnected ? Math.max(0, view.area.getBoundingClientRect().bottom - box.offsetTop) : 0; if (innerWidth >= 900) cover = 0; else view?.makeRoom(true); };
  layer(`<div class="gopts"><h1>${t('graph.opts')}</h1><div class="gshow"><h2>${t('graph.show')}</h2><button data-l="reset">${t('graph.reset')}</button></div><div class="chips">${SHOW.map(([k, label]) => `<button data-l="flip" data-k="${k}">${t(label)}</button>`).join('')}</div>
${PICK.map(([k, label, list]) => `<div class="gline"><b>${t(label)}</b><div class="seg" role="group" aria-label="${t(label)}">${list.map(([v, x]) => `<button data-l="pick" data-k="${k}" data-id="${v}">${t(x)}</button>`).join('')}</div></div>`).join('')}</div>`, {
    act: {
      flip: b => { const { k } = b.dataset; prefs.graph = { ...prefs.graph, [k]: !opt(k) }; redraw(heavy(k)); },
      pick: b => { const { k, id } = b.dataset; if (opt(k) === id) return; prefs.graph = { ...prefs.graph, [k]: id }; redraw(heavy(k)); },
      reset: () => { prefs.graph = {}; redraw(true); },
    },
    ready: x => { box = x; x.classList.add('gsheet'); x.previousElementSibling.classList.add('clear'); marks(); room(); },
    closed: () => { cover = 0; if (innerWidth < 900) view?.makeRoom(false); },
  });
}
