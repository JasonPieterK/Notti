// The graph: a dot for each page, a line for each link. Drawn on a canvas, so many pages stay smooth on a phone.
// A list with the same pages, not visible, serves keyboards and screen readers.
import { t, count } from './i18n.js';
import { esc, titleOf, alive, live, parentOf, isBlank, prefs, savePrefs } from './store.js';
import { $, ic, layer, choice } from './ui.js';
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

// Each emoji is written once, large, and every dot uses a smaller copy.
const emojis = new Map;
function emojiOf(text, size, colour) {
  const k = text + size + colour;
  if (!emojis.has(k)) {
    const pic = Object.assign(document.createElement('canvas'), { width: size * 1.4, height: size * 1.4 }), g = pic.getContext('2d');
    g.font = `${size}px Rubik, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = colour;
    g.fillText(text, pic.width / 2, pic.height / 2 + size * .07);
    if (emojis.size > 300) emojis.clear();
    emojis.set(k, pic);
  }
  return emojis.get(k);
}
// Does this phone need lighter pictures? Yes, until a row of quick ones shows that it does not.
let weak = true, tested = false, quick = 0;
let view = null, cover = 0, stir = 0; // the open graph, the height the options sheet covers, how much to move after a change
let kept = null; // the last graph keeps its places, so Back from a page finds it as it was
export const freshGraph = () => { kept = null; }; // opened from a menu, not with Back

/** Fills `box`. Returns the function that stops it. */
export function openGraph(box, { id, all, head, show, go, again }) {
  const { pages, lines } = graphOf(all ? '' : id, opt('rows'), opt('alone')), key = all ? '' : id;
  const hasRows = alive().some(n => parentOf(n)?.db);
  box.innerHTML = `${head}<button data-g="opts" aria-label="${t('graph.opts')}">${ic('sliders-horizontal', 23)}</button></header>${id ? `<div class="ch gchips">${choice(`data-g="${all ? 'one' : 'all'}"`, 'share-network', t('graph.all'), { on: all, mark: 'sw' })}</div>` : ''}
<div class="gbox"><canvas role="img" aria-label="${count('graph.n', pages.length)}, ${count('graph.l', lines.length)}"></canvas><ul class="glist"></ul>
<div class="gfoot"><div class="gkey"></div><button class="gfit" data-g="fit" aria-label="${t('graph.fit')}">${ic('corners-out', 22)}</button><div class="gcard"></div></div></div>`;
  const cv = $('canvas', box), c = cv.getContext('2d'), area = $('.gbox', box), card = $('.gcard', box);

  // ---- Dots
  if (kept?.key !== key) kept = null;
  const old = kept, cam = old?.cam || { k: 1, x: 0, y: 0 };
  const dots = pages.map(n => ({ id: n.id, n, icon: n.icon, name: short(titleOf(n)), near: new Set, links: 0, lit: 1 }));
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
  const FAR = 260, room = sized_('space'), many = dots.length;
  dots.forEach((d, i) => { d.i = i; });
  // Plain lists of numbers: this runs for each pair of near dots, many times a second.
  const px = new Float64Array(many), py = new Float64Array(many), vx = new Float64Array(many), vy = new Float64Array(many), rad = Float64Array.from(dots, d => d.r), next = new Int32Array(many), cellX = new Int32Array(many), cellY = new Int32Array(many);
  let w = 0, h = 0, frame = 0, moves = 0; // moves counts the changes of place
  function step() {
    heat *= weak ? .97 : .977; moves++; // a slow phone comes to rest sooner
    for (const d of dots) { px[d.i] = d.x; py[d.i] = d.y; }
    for (const { a, b } of wires) {
      const i = a.i, j = b.i, dx = px[j] - px[i], dy = py[j] - py[i], far = Math.sqrt(dx * dx + dy * dy) || 1, na = a.near.size, nb = b.near.size;
      const f = (far - 78 * room - a.r - b.r) / far * heat / Math.min(na, nb), share = na / (na + nb);
      vx[j] -= dx * f * share; vy[j] -= dy * f * share; vx[i] += dx * f * (1 - share); vy[i] += dy * f * (1 - share);
    }
    // Squares of the plane: only dots in the same or the next square push each other.
    let x0 = 1e9, y0 = 1e9, x1 = -1e9;
    for (let i = 0; i < many; i++) { cellX[i] = Math.floor(px[i] / FAR); cellY[i] = Math.floor(py[i] / FAR); x0 = Math.min(x0, cellX[i]); x1 = Math.max(x1, cellX[i]); y0 = Math.min(y0, cellY[i]); }
    const row = x1 - x0 + 3, first = new Map, key = (x, y) => (y - y0 + 1) * row + x - x0 + 1, push = 520 * room, gap = 26 * room;
    for (let i = 0; i < many; i++) {
      const cx = cellX[i], cy = cellY[i];
      for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) for (let o = first.get(key(x, y)) ?? -1; o >= 0; o = next[o]) {
        const dx = px[o] - px[i] || .1, dy = py[o] - py[i] || .1, two = dx * dx + dy * dy;
        if (two > FAR * FAR) continue;
        const far = Math.max(12, Math.sqrt(two)), close = rad[i] + rad[o] + gap - far, f = push / (far * far) * heat + (close > 0 ? close / far * .25 : 0);
        vx[o] += dx * f; vy[o] += dy * f; vx[i] -= dx * f; vy[i] -= dy * f;
      }
      const k = key(cx, cy); next[i] = first.get(k) ?? -1; first.set(k, i);
    }
    const tall = w && h ? Math.min(1.6, Math.max(.35, w / h * .7)) : 1; // a tall screen gets a tall graph
    for (const d of dots) {
      const i = d.i;
      vx[i] = (vx[i] - px[i] * .07 * heat) * .6; vy[i] = (vy[i] - py[i] * .05 * tall * heat) * .6;
      if (d === held) vx[i] = vy[i] = 0; else { d.x += vx[i]; d.y += vy[i]; }
    }
  }
  const on = new Map; // the fingers on the graph
  const still = () => heat < .012;
  // Most of the settling happens before the first picture. The rest is what the person sees.
  const until = performance.now() + (quiet() ? 500 : weak ? 4 : 40);
  while (!still() && (quiet() || heat > .22) && performance.now() < until) step();
  if (quiet()) heat = 0;

  // ---- Picture
  let ink = {}, dotSize = 1, nameSize = 13, fontsAt = 0;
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
  // A picture of each dot and name is made once and used again: drawing them anew is the slow part.
  // A weak phone gets a less sharp picture while things move, and the sharp one when they rest.
  const sharp = Math.min(2, devicePixelRatio || 1);
  let res = sharp, moving = false, pictures = new Map;
  const sheet = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.ceil(w), height: Math.ceil(h) });
  function resize(to) { res = to; cv.width = Math.round(w * res); cv.height = Math.round(h * res); }
  /** A dot with its gap, circle and icon. In movement only a few are made for each picture; until then the last one is drawn at the new size. */
  let shown_ = [], made = 0, zooms = false, shownK = 1;
  function dotOf(d, circles, tint, on) {
    const s = moving ? 1.06 ** Math.round(Math.log(d.S) / Math.log(1.06)) : Math.round(d.S * 4) / 4, colour = circles ? tint || (on && !d.emoji ? ink.y : '') : '';
    const look = (d.emoji ? d.icon : '') + colour + circles + ink.paper + ink.pale, k = look + s + '/' + res, had = d.pic;
    if (moving && had && had.look === look && had.res === res) { const by = d.S / had.s; if (Math.abs(by - 1) < .04 || (by > .7 && by < 1.4 && (zooms || (!pictures.has(k) && made > 3)))) return had; }
    if (moving && !pictures.has(k) && made > 4) return had?.look === look ? had : null;
    if (!pictures.has(k)) {
      if (pictures.size > 900 + many * 3) pictures.clear();
      const half = s * 1.1 + 3, side = Math.ceil(half * 2 * res), pic = sheet(side, side), g = pic.getContext('2d'), m = side / 2 / res;
      const disc = (r, fill, a = 1) => { g.globalAlpha = a; g.fillStyle = fill; g.beginPath(); g.arc(m, m, r, 0, 7); g.fill(); g.globalAlpha = 1; };
      g.scale(res, res);
      disc((circles ? s : s * .8) + 2, ink.paper); // a gap, so lines do not touch the dot
      if (circles) if (d.emoji) disc(s, colour || ink.pale, colour ? .28 : 1); else disc(s * .62, colour || ink.hint);
      if (d.emoji) {
        const size = s * (circles ? 1.12 : 1.5), one = emojiOf(d.icon, size * res > 80 ? 200 : 80, ink.ink), wide = size * 1.4;
        g.imageSmoothingQuality = 'medium';
        g.drawImage(one, m - wide / 2, m - wide / 2, wide, wide);
      }
      made++;
      pictures.set(k, { pic, s, look, res });
    }
    return d.pic = pictures.get(k);
  }
  /** Draws a picture with its middle at x, y. Whole pixels and no change of size are the fast way. */
  const stretch = (pic, x, y, by) => { const a = pic.width * by, b = pic.height * by; c.imageSmoothingEnabled = !weak; c.drawImage(pic, x * res - a / 2, y * res - b / 2, a, b); };
  const stamp = (pic, x, y) => c.drawImage(pic, Math.round(x * res - pic.width / 2), Math.round(y * res - pic.height / 2));
  function nameOf(d, on, halo) {
    const k = [on, halo, nameSize, ink.ink, ink.soft, ink.paper, res].join();
    if (d.tag?.[res]?.k !== k) {
      const f = font(on ? 600 : 450);
      c.font = f;
      const wide = c.measureText(d.name).width + halo * 2 + 4, high = nameSize * 1.4 + halo * 2, pic = sheet(wide * res, high * res), g = pic.getContext('2d');
      g.scale(res, res); g.font = f; g.textBaseline = 'top'; g.lineJoin = 'round'; g.strokeStyle = ink.paper; g.lineWidth = halo;
      g.strokeText(d.name, halo + 2, halo); g.fillStyle = on ? ink.ink : ink.soft; g.fillText(d.name, halo + 2, halo);
      (d.tag ||= {})[res] = { k, pic, high, halo };
    }
    return d.tag[res];
  }
  /** Which names have room: the chosen page first, then pages with many links. The others wait until you zoom in. */
  let placed = new Set, placedFor = '', placedAt = 0;
  const change = () => [moves, cam.k, chosen?.id, dotSize, nameSize, opt('names'), opt('icons'), opt('circles'), fontsAt].join();
  function place() {
    if (placedFor === change()) return;
    placed = new Set; placedFor = change(); placedAt = performance.now();
    if (!opt('names')) return;
    const most = Math.max(...dots.map(size), 1), cell = Math.max(64, most), cells = new Map, tall = nameSize + 3;
    const put = (x, y, what) => { const k = x * 1e5 + y; cells.has(k) ? cells.get(k).push(what) : cells.set(k, [what]); };
    const each = (a, b, e, f, run) => { for (let x = Math.floor(a / cell); x <= Math.floor(e / cell); x++) for (let y = Math.floor(b / cell); y <= Math.floor(f / cell); y++) if (run(x, y)) return true; return false; };
    for (const d of dots) { d.px = d.x * cam.k; d.py = d.y * cam.k; if (!d.bare) put(Math.floor(d.px / cell), Math.floor(d.py / cell), d); }
    const first = d => (d === chosen ? 1e6 : chosen && near(d) ? 1e3 : 0) + d.near.size;
    for (const d of [...dots].sort((a, b) => first(b) - first(a))) {
      const half = widthOf(d) / 2 + 3, r = size(d), x = d.px, y = d.bare ? d.py - tall / 2 : d.py + r + (d === chosen ? 8 : 4), l = x - half, e = x + half, u = y - 1, b = y + tall;
      const full = d !== chosen && each(l - most, u - most, e + most, b + most, (cx, cy) => (cells.get(cx * 1e5 + cy) || []).some(o => o.box ? l < o.e && e > o.l && u < o.b && b > o.u : o !== d && Math.abs(o.px - x) < half + size(o) - 4 && Math.abs(o.py - y - tall / 2) < tall / 2 + size(o)));
      if (full) continue;
      placed.add(d);
      each(l, u, e, b, (cx, cy) => { put(cx, cy, { box: true, l, u, e, b }); });
    }
  }
  /** Draws. Returns true when the names are a moment old and must be placed again. */
  function paint() {
    const icons = opt('icons'), circles = opt('circles'), names = opt('names') && !(weak && heat > .5 && !held), groups = opt('colour') === 'groups', tall = nameSize + 3;
    c.setTransform(res, 0, 0, res, 0, 0);
    c.globalAlpha = 1;
    c.clearRect(0, 0, w, h);
    for (const d of dots) {
      d.X = d.x * cam.k + cam.x; d.Y = d.y * cam.k + cam.y; d.S = size(d); d.on = Math.round((.25 + .75 * d.lit) * 50) / 50;
      d.emoji = icons && d.icon && d.S > 7; d.bare = !d.emoji && !circles; // only a name, or a small dot when there is no name
    }
    let waiting = false;
    const low = cover ? h - cover + 24 : h + 31; // what the options sheet covers is not drawn
    made = 0; zooms = Math.abs(cam.k / shownK - 1) > .002; shownK = cam.k;
    const late = placedFor !== change();
    if (names && late && (quiet() || performance.now() - placedAt > 160)) place();
    // Thick lines go one at a time: one long path of them takes three times as long without a graphics chip.
    const showLinks = opt('links'), showInside = opt('inside'), mine = [];
    // On a weak phone in movement, two thin lines side by side stand for a thick one, and lines of one look go in one path.
    const light = moving && weak, double = heat < .2, paths = new Map;
    const line = ({ a, b, link }) => {
      c.moveTo(a.X, a.Y); c.lineTo(b.X, b.Y);
      if (link && light && double) { const flat = Math.abs(b.X - a.X) > Math.abs(b.Y - a.Y), x = flat ? 0 : .9, y = flat ? .9 : 0; c.moveTo(a.X + x, a.Y + y); c.lineTo(b.X + x, b.Y + y); }
    };
    const look = (link, colour, alpha) => { c.strokeStyle = colour; c.globalAlpha = alpha; c.lineWidth = link && !light ? 2.25 : 1; };
    const draw = (e, colour, alpha) => {
      if (light) { const k = colour + alpha; if (!paths.has(k)) paths.set(k, { colour, alpha, list: [] }); return paths.get(k).list.push(e); }
      look(e.link, colour, alpha); c.beginPath(); line(e); c.stroke();
    };
    const flush = () => { for (const { colour, alpha, list } of paths.values()) { look(false, colour, alpha); c.beginPath(); list.forEach(line); c.stroke(); } paths.clear(); };
    for (const e of wires) {
      const { a, b } = e;
      if (!(e.link ? showLinks : showInside) || a.X < -9 && b.X < -9 || a.Y < -9 && b.Y < -9 || a.X > w + 9 && b.X > w + 9 || a.Y > low + 9 && b.Y > low + 9) continue;
      if (chosen && (a === chosen || b === chosen)) mine.push(e); else draw(e, e.link ? ink.line : ink.in, Math.min(a.on, b.on));
    }
    flush();
    for (const e of mine) draw(e, ink.y, 1);
    flush();
    const seen = shown_ = dots.filter(d => d.X > -d.S - 90 && d.X < w + d.S + 90 && d.Y > -d.S - 40 && d.Y < low + d.S + 9);
    for (const d of seen) {
      const tint = groups && ink.groups[d.group - 1] || '', on = d === chosen;
      d.half = d.bare && placed.has(d) ? widthOf(d) / 2 + 3 : 0;
      if (d.bare && d.half) continue;
      if (d.bare) { c.globalAlpha = d.on; c.fillStyle = on ? ink.y : tint || ink.hint; c.beginPath(); c.arc(d.X, d.Y, Math.max(3, d.S * .3), 0, 7); c.fill(); continue; }
      const dot = dotOf(d, circles, tint, on);
      if (!dot) { waiting = true; c.globalAlpha = d.on; c.fillStyle = ink.pale; c.beginPath(); c.arc(d.X, d.Y, d.S, 0, 7); c.fill(); continue; }
      if (d.on < 1 && !light) { c.globalAlpha = 1; c.fillStyle = ink.paper; c.beginPath(); c.arc(d.X, d.Y, d.S * (circles ? 1 : .8) + 2, 0, 7); c.fill(); }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = d.on;
      const by = d.S / dot.s * res / dot.res;
      if (Math.abs(by - 1) < .04) stamp(dot.pic, d.X, d.Y); else stretch(dot.pic, d.X, d.Y, by);
      c.setTransform(res, 0, 0, res, 0, 0);
    }
    if (chosen && !chosen.half) { c.globalAlpha = 1; c.strokeStyle = ink.y; c.lineWidth = chosen.bare ? 2 : 3; c.beginPath(); c.arc(chosen.X, chosen.Y, chosen.bare ? 10 : (chosen.emoji ? chosen.S : chosen.S * .62) + 3, 0, 7); c.stroke(); }
    let fresh = 0; // names made for this picture
    if (names) for (const d of seen) {
      if (!placed.has(d)) continue;
      const on = d === chosen;
      if (moving && d !== chosen && !d.tag?.[res] && ++fresh > 2) { waiting = true; continue; } // a few new names each time, so no picture is late
      const { pic, high, halo } = nameOf(d, on, d.bare ? 8 : 4), y = d.bare ? d.Y - tall / 2 : d.Y + d.S + (on ? 8 : 4);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = d.on;
      stamp(pic, d.X, y - halo + high / 2);
      c.setTransform(res, 0, 0, res, 0, 0);
      if (d.bare && on) { c.globalAlpha = 1; c.fillStyle = ink.y; c.fillRect(d.X - d.half + 3, y + tall, d.half * 2 - 6, 2); }
    }
    c.globalAlpha = 1;
    return waiting || (names && placedFor !== change());
  }
  let lastAt = 0, before_ = 0, slowness = 0, rest = 0;
  function loop(now) {
    frame = 0;
    clearTimeout(rest);
    // How long pictures take, while they follow each other.
    if (now - before_ < 200) slowness += (now - before_ - slowness) * .25; else slowness = 16;
    before_ = now;
    if (weak && !tested) { quick = now - lastAt < 19 ? quick + 1 : 0; if (quick > 24) { weak = false; tested = true; } }
    else if (slowness > 21) weak = true;
    lastAt = now;
    moving = true;
    if (weak && res > 1) resize(1);
    if (!weak && res !== sharp) resize(sharp);
    if (!still() && !(weak && on.size > 1)) { step(); if (!touched && (moves % 5 === 0 || still())) fit(true); }
    let easing = false;
    if (goal) {
      const { k, x, y } = goal, pace = weak ? .3 : .22, far = Math.abs(k - cam.k) * 300 + Math.abs(x - cam.x) + Math.abs(y - cam.y);
      if (far < 1) { Object.assign(cam, goal); goal = null; } else { cam.k += (k - cam.k) * pace; cam.x += (x - cam.x) * pace; cam.y += (y - cam.y) * pace; easing = true; }
    }
    for (const d of dots) { const to = near(d) ? 1 : 0, gap = to - d.lit; d.lit = quiet() || Math.abs(gap) < .02 ? to : d.lit + gap * .22; easing ||= d.lit !== to; }
    if (paint() || !still() || easing || held) return wakeUp();
    rest = setTimeout(settle, on.size ? 400 : 160);
  }
  /** Everything stands still: the sharp picture. */
  function settle() {
    if (!cv.isConnected || frame) return;
    // A weak phone makes the sharp pictures a few at a time, then shows them together. A touch stops it.
    if (res !== sharp) {
      const now = res, end = performance.now() + 6;
      let ready = true;
      res = sharp; moving = false;
      place();
      for (const d of shown_) {
        if (performance.now() > end) { ready = false; break; }
        if (!d.bare) dotOf(d, opt('circles'), opt('colour') === 'groups' && ink.groups[d.group - 1] || '', d === chosen);
        if (placed.has(d)) nameOf(d, d === chosen, d.bare ? 8 : 4);
      }
      res = now; moving = true;
      if (!ready) { rest = setTimeout(settle, 20); return; }
      resize(sharp);
    }
    moving = false;
    if (paint()) wakeUp();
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
  // The list for screen readers: nobody sees it, so it waits for the slide and comes in small parts.
  let later = 0, listed = 0;
  const fill = () => {
    list.insertAdjacentHTML('beforeend', order.slice(listed, listed += 25).map(d => `<li><button data-id="${d.id}">${esc(titleOf(d.n))}, ${about(d)}</button></li>`).join(''));
    if (listed < order.length) later = setTimeout(fill, 30);
  };
  later = setTimeout(fill, quiet() ? 0 : 600);
  list.onclick = e => { const x = e.target.closest('button')?.dataset.id; if (x) go('#/n/' + x); };
  list.addEventListener('focusin', e => choose(by.get(e.target.dataset.id), true));

  // ---- Fingers, mouse and wheel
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
    else if (held) { held.x += (p.x - was.x) / cam.k; held.y += (p.y - was.y) / cam.k; moves++; if (!quiet()) heat = Math.max(heat, .25); }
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
    const small = dots.length <= 40 ? 1.2 : 1; // few pages: larger dots and names fill the screen better
    dotSize = sized_('dot') * small; nameSize = sized_('name') * small;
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
    resize(res);
    if (!touched) fit();
    if (moving && !before_) return wakeUp(); // the first picture comes with the next frame, after the screen
    if (paint()) wakeUp();
  };
  const sized = new ResizeObserver(measure), look = new MutationObserver(() => { colours(); pictures.clear(); wakeUp(); });
  moving = !still() && !quiet();
  if (moving && weak) res = 1;
  colours(); restyle(); choose(chosen); for (const d of dots) d.lit = near(d) ? 1 : 0; measure();
  sized.observe(area); look.observe(document.documentElement, { attributes: true });
  document.fonts.ready.then(() => { if (!cv.isConnected) return; for (const d of dots) d.wide = 0, d.tag = null; fontsAt++; wakeUp(); });
  cv.spot = x => { const d = by.get(x); return d && { x: d.x * cam.k + cam.x, y: d.y * cam.k + cam.y }; }; // for the tests
  return () => {
    clearTimeout(later); clearTimeout(rest);
    cancelAnimationFrame(frame); frame = -1; // nothing may start again
    view = null;
    sized.disconnect(); look.disconnect();
    kept = { key, cam, touched, chosen: chosen?.id, at: new Map(dots.map(d => [d.id, { x: d.x, y: d.y }])) };
  };
}
const short = s => { const x = [...s]; return x.length > 20 ? x.slice(0, 19).join('').trim() + '…' : s; };

// ---- The options sheet. It leaves the graph in view, so each change shows at once.
function options(hasRows) {
  const SHOW = [['icons', 'graph.icons', 'smiley'], ['names', 'graph.names', 'text-t'], ['circles', 'graph.circles', 'circle-half'], ['links', 'graph.links', 'link'], ['inside', 'graph.inside', 'folder'], ['alone', 'graph.alone', 'file'], ...(hasRows ? [['rows', 'graph.rows', 'table']] : [])];
  const sizes = [['s', 'size.s'], ['m', 'size.m'], ['l', 'size.l']];
  const PICK = [['dot', 'graph.dot', sizes], ['name', 'graph.name', sizes], ['space', 'graph.space', [['s', 'graph.tight'], ['m', 'size.m'], ['l', 'graph.loose']]], ['colour', 'graph.colour', [['grey', 'graph.grey'], ['groups', 'graph.groups']]]];
  const heavy = k => k === 'alone' || k === 'rows' || k === 'space'; // other pages or other places
  let box;
  const set = (k, v) => { if (opt(k) === v) return; prefs.graph = { ...prefs.graph, [k]: v }; redraw(heavy(k)); };
  const marks = () => {
    box.querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-pressed', b.dataset.id ? opt(b.dataset.k) === b.dataset.id : opt(b.dataset.k)));
    box.querySelectorAll('[data-r]').forEach(r => {
      const list = PICK.find(p => p[0] === r.dataset.r)[2];
      r.value = list.findIndex(([v]) => v === opt(r.dataset.r));
      const word = t(list[+r.value][1]);
      r.setAttribute('aria-valuetext', word); r.nextElementSibling.textContent = word;
    });
  };
  const redraw = big => { savePrefs(); marks(); if (big) { stir = .7; view?.again(); } else view?.restyle(); };
  const room = () => { cover = view && box?.isConnected ? Math.max(0, view.area.getBoundingClientRect().bottom - box.offsetTop) : 0; if (innerWidth >= 900) cover = 0; else view?.makeRoom(true); };
  layer(`<div class="gopts"><h1>${t('graph.opts')}</h1><div class="gshow"><h2>${t('graph.show')}</h2><button data-l="reset">${t('graph.reset')}</button></div><div class="ch two">${SHOW.map(([k, label, icon]) => choice(`data-l="flip" data-k="${k}"`, icon, t(label), { on: opt(k), mark: 'sw' })).join('')}</div>
${PICK.map(([k, label, list]) => k === 'colour'
    ? `<h2>${t(label)}</h2><div class="ch two" role="group" aria-label="${t(label)}">${list.map(([v, x]) => choice(`data-l="pick" data-k="${k}" data-id="${v}"`, v === 'grey' ? 'circle-half' : 'palette', t(x), { on: opt(k) === v })).join('')}</div>`
    : `<div class="gline"><b>${t(label)}</b><input type="range" min="0" max="2" step="1" data-r="${k}" aria-label="${t(label)}"><output></output></div>`).join('')}</div>`, {
    act: {
      flip: b => { const { k } = b.dataset; prefs.graph = { ...prefs.graph, [k]: !opt(k) }; redraw(heavy(k)); },
      pick: b => set(b.dataset.k, b.dataset.id),
      reset: () => { prefs.graph = {}; redraw(true); },
    },
    ready: x => { box = x; x.oninput = e => { const k = e.target.dataset.r; if (k) set(k, PICK.find(p => p[0] === k)[2][e.target.value][0]); }; x.classList.add('gsheet'); x.previousElementSibling.classList.add('clear'); marks(); if (weak && !quiet()) setTimeout(room, 260); else room(); }, // a slow phone moves the sheet first, then the graph
    closed: () => { cover = 0; if (innerWidth < 900) view?.makeRoom(false); },
  });
}
