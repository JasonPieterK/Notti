// The note body: one editable area. Each child is a block: text, list item, table, photo, drawing and so on.
// Nesting is an indent level on each block (data-i). A toggle hides the deeper blocks that follow it.
import { pic, picUrl } from './icons.js';
import { t, lang } from './i18n.js';
import { esc, clean, TYPES, FOLDS, HEADS, COLOURS, MAX_INDENT, webAddress, numbers, titleOf, notes, live, alive, saveFile, getFile, showFiles, newNote, saveNote, dateText, inside, move } from './store.js';
import { $, ic, layer, shut, toast, hush, pickFile, download, openLink, localDay } from './ui.js';
import { AFTER, quiet, shiftBlocks, strike } from './motion.js';
import { drawing, openDrawing } from './draw.js';
import { chooseKind, makeDatabase } from './dbview.js';

const isText = el => el && TYPES.includes(el.dataset.t);
const isEmpty = el => !el.textContent.replace(/\u200b/g, '').trim() && !el.querySelector('a,time');
const lvl = el => +el.dataset.i || 0;
function setLvl(el, n) { if (n > 0) el.dataset.i = Math.min(n, MAX_INDENT); else delete el.dataset.i; }
/** A block and the deeper blocks under it. */
function tree(el) {
  const out = [el];
  for (let x = el.nextElementSibling; x && lvl(x) > lvl(el); x = x.nextElementSibling) out.push(x);
  return out;
}
let showDatabase = () => {}; // set by editor(), used when a database block is drawn
let setUp = false; // these two hold for the whole session
/** How many blocks fill the first screen. Each is counted a little lower than it is, so the screen is never half empty. */
function firstScreen(list, note) {
  let room = innerHeight - 60 - (note.cover ? 140 : 0) - (note.icon ? 70 : 0);
  return Math.max(6, list.findIndex(b => (room -= 28 + 22 * Math.floor((b.h || '').length / 60)) < 0));
}
const GIANT = 500; // more lines than this: only those near the screen are laid out
const MAX_FILE = 50e6; // shortcut: a backup holds every file as text, so keep files small; raise with a zip backup

let katex;
/** The equation library is large, so it loads on the first equation. */
const maths = () => katex ||= new Promise((ok, no) => {
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'vendor/katex/katex.min.css' }));
  const x = Object.assign(document.createElement('script'), { src: 'vendor/katex/katex.min.js', onload: () => ok(window.katex), onerror: () => { katex = null; no(Error('no katex')); } });
  document.head.append(x);
});
function showMaths(el, src) {
  el.textContent = src || t('eq');
  if (src) maths().then(k => k.render(src, el, { throwOnError: false, displayMode: true, maxSize: 50 })).catch(e => console.error(e));
}
const sizeText = n => n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`;

function make(b) {
  const el = document.createElement('div');
  el.className = 'b';
  el.dataset.t = b.t;
  setLvl(el, b.i || 0);
  if (b.k) el.dataset.k = b.k;
  if (TYPES.includes(b.t)) {
    el.innerHTML = b.h || '<br>';
    if (b.done) el.dataset.done = '1';
    if (b.c) el.dataset.c = '1';
    if (b.t === 'callout') calloutIcon(el, b.e);
    mark(el);
    return el;
  }
  el.contentEditable = 'false';
  el.data = { ...b };
  const more = `<button class="opt" data-e="options" aria-label="${t('options')}">${ic('dots-three-vertical', 20)}</button>`;
  const caption = b.cap ? `<input class="cap" maxlength="300" value="${esc(b.cap)}" aria-label="${t('caption')}" placeholder="${t('caption')}">` : '';
  const views = {
    hr: () => '<hr>',
    photo: () => `<img data-file="${esc(b.f)}" alt="${esc(b.cap || t('photo'))}">${caption}`,
    video: () => `<video controls playsinline preload="metadata" controlslist="nodownload noplaybackrate" data-file="${esc(b.f)}"></video>${caption}`,
    audio: () => `<audio controls controlslist="nodownload noplaybackrate" data-file="${esc(b.f)}"></audio>`,
    file: () => `<button class="box" data-e="get">${ic('paperclip', 22)}<span><b>${esc(b.name)}</b><small>${sizeText(b.size)}</small></span></button>`,
    web: () => `<button class="box" data-e="open">${ic('globe', 22)}<span><b>${esc(b.cap || new URL(b.u).hostname)}</b><small>${esc(b.u)}</small></span></button>`,
    code: () => `<div class="code"><button class="cp" data-e="copy" aria-label="${t('copyCode')}">${ic('copy', 18)}</button><pre contenteditable="plaintext-only" spellcheck="false" aria-label="${t('code')}">${esc(b.s)}</pre></div>`,
    eq: () => `<button class="eq" data-e="eq" aria-label="${t('eq')}: ${esc(b.s)}"></button>`,
    toc: () => `<nav class="toc" aria-label="${t('toc')}"></nav>`,
    db: () => { el.classList.toggle('gone', !live(b.n)); return '<div class="dbv"></div>'; },
    draw: () => `<button class="dr" data-e="draw" aria-label="${t('edit')}">${drawing(b.d)}</button>`,
    page: () => { const n = live(b.n); el.classList.toggle('gone', !n); /* kept, so the page comes back after Restore */ return `<button class="pg" data-note="${esc(b.n)}">${n?.icon ? `<i class="emo">${pic(n.icon)}</i>` : ic('file-text', 22)}<span>${esc(titleOf(n))}</span></button>`; },
    table: () => `<div class="ts"><table class="${b.plain ? 'plain_' : ''}">${b.r.map(r => `<tr>${r.map(c => `<td contenteditable="true">${c || '<br>'}</td>`).join('')}</tr>`).join('')}</table></div>`,
  };
  el.innerHTML = (views[b.t]?.() || '') + more;
  if (b.t === 'eq') showMaths(el.firstChild, b.s);
  if (b.t === 'db') showDatabase(el.firstChild, b.n);
  // A new recording does not know its own length until the player looks for the end.
  if (b.t === 'audio') el.firstChild.addEventListener('loadedmetadata', e => { const a = e.target; if (a.duration === Infinity) { a.currentTime = 1e9; a.addEventListener('seeked', () => { a.currentTime = 0; }, { once: true }); } });
  return el;
}
/** Screen readers hear a to-do as a checkbox. Drops what the new type does not use. */
function mark(el) {
  const type = el.dataset.t;
  if (type === 'todo') { el.setAttribute('role', 'checkbox'); el.setAttribute('aria-checked', !!el.dataset.done); }
  else { el.removeAttribute('role'); el.removeAttribute('aria-checked'); delete el.dataset.done; }
  if (FOLDS.includes(type)) el.setAttribute('aria-expanded', !el.dataset.c);
  else { el.removeAttribute('aria-expanded'); delete el.dataset.c; }
  if (type === 'callout') calloutIcon(el, el.dataset.emo); else delete el.dataset.emo;
}
const html = el => clean(el.innerHTML).replace(/(<br>)+$/, '');
function read(el) {
  const extra = { ...(lvl(el) && { i: lvl(el) }), ...(el.dataset.k && { k: el.dataset.k }) };
  if (isText(el)) return { t: el.dataset.t, h: html(el), ...(el.dataset.done && { done: true }), ...(el.dataset.c && { c: true }), ...(el.dataset.emo && { e: el.dataset.emo }), ...extra };
  if (!el.data) return null;
  const { i, k, cap, ...b } = el.data;
  if (b.t === 'table') b.r = [...el.querySelectorAll('tr')].map(r => [...r.cells].map(html));
  if (b.t === 'code') b.s = el.querySelector('pre').innerText.replace(/\n$/, '');
  const text = el.querySelector('.cap')?.value.trim() ?? cap;
  return { ...b, ...(text && { cap: text }), ...extra };
}

const calloutIcon = (el, v) => { el.dataset.emo = v || 'lightbulb'; el.style.setProperty('--ico', picUrl(el.dataset.emo)); };
export function editor(root, bar, note, { changed, go, pickEmoji, database, locked, mention }) {
  showDatabase = database;
  const blocks = () => { fill(); return [...root.children].map(read).filter(Boolean); };
  let past = [], future = [], shown = '', last = null, busy = false, pop = null;

  const add_ = els => { const f = document.createDocumentFragment(); for (const el of els) f.appendChild(el); root.appendChild(f); };
  function show(list) {
    rest = null;
    root.classList.toggle('giant', list.length > GIANT || rest?.length > GIANT);
    root.textContent = '';
    add_(list.map(make)); // one by one: a spread of 200,000 lines overflows the stack
    tidy();
    showFiles(root);
  }
  // A long page slides in with its first lines. The others follow after the slide, or at once when they are needed.
  let rest = null, asRead = []; // asRead: what is on the page now, block by block
  function start(list) {
    const first = firstScreen(list, note);
    const from = quiet() || list.length <= first + 8 || list.some(b => b.t === 'toc' || b.c) ? list.length : first;
    show(list.slice(0, from));
    root.classList.toggle('giant', list.length > GIANT);
    if (from === list.length) { asRead = [...root.children].map(read).filter(Boolean); return ready(); }
    while (root.children.length > from) root.lastElementChild.remove(); // the empty line that ends each page
    asRead = [...root.children].map(read);
    rest = list.slice(from);
    setTimeout(some, AFTER);
  }
  function grow(n) {
    const more = rest.splice(0, n).map(make);
    add_(more);
    for (const el of more) asRead.push(read(el));
  }
  function some() {
    if (!rest || !root.isConnected) return;
    grow(root.classList.contains('giant') ? 100 : 8);
    if (rest.length) setTimeout(some, 24); else fill();
  }
  /** Every line now. */
  function fill() {
    if (!rest) return;
    grow(rest.length);
    rest = null;
    const end = root.lastElementChild;
    tidy();
    if (root.lastElementChild !== end) asRead.push(read(root.lastElementChild));
    showFiles(root);
    ready();
  }
  function ready() {
    if (locked) {
      root.querySelectorAll('[contenteditable]:not([contenteditable=false])').forEach(x => { x.contentEditable = 'false'; });
      root.querySelectorAll('input').forEach(x => { x.readOnly = true; });
    }
    shown = JSON.stringify(asRead.filter(Boolean));
    asRead = [];
    seen.observe(root, { childList: true, subtree: true, characterData: true, attributes: true });
    seen.takeRecords();
  }
  // Tells if anything changed, so a page that was only read is not read out again block by block.
  let touched = false;
  const seen = new MutationObserver(() => { touched = true; });
  function tidy() {
    for (const n of [...root.childNodes]) {
      if (n.nodeType === 1 && n.classList.contains('b') && (isText(n) || n.data)) continue;
      // The browser can leave loose text or a plain box after a big delete.
      const b = make({ t: 'text', h: clean(n.nodeType === 1 ? n.innerHTML : n.data || '') });
      n.replaceWith(b);
      if (document.activeElement === root) caret(b, true);
    }
    let hide = null;
    const nums = numbers([...root.children].map(el => ({ t: el.dataset.t, i: lvl(el) })));
    [...root.children].forEach((el, at) => {
      if (hide !== null && lvl(el) <= hide) hide = null;
      el.classList.toggle('hid', hide !== null);
      if (hide === null && el.dataset.c) hide = lvl(el);
      if (nums[at]) el.dataset.num = nums[at]; else delete el.dataset.num;
    });
    const end = root.lastElementChild;
    if (!isText(end) || end.classList.contains('hid')) root.append(make({ t: 'text' }));
    root.querySelectorAll('.b [style]').forEach(x => !x.closest('.drawing,.katex,.dbv') && x.removeAttribute('style'));
    contents();
    root.classList.toggle('blank', root.children.length === 1 && root.firstElementChild.dataset.t === 'text' && isEmpty(root.firstElementChild));
  }
  const heads = () => [...root.children].filter(el => HEADS.includes(el.dataset.t) && el.textContent.trim());
  function contents() {
    const navs = root.querySelectorAll('.toc');
    if (!navs.length) return;
    const list = heads().map((el, n) => `<button data-e="jump" data-j="${n}" class="l${el.dataset.t.slice(-1)}">${esc(el.textContent)}</button>`).join('') || `<p>${t('tocEmpty')}</p>`;
    navs.forEach(x => { if (x.sig !== list) x.innerHTML = x.sig = list; });
  }
  function save() {
    touched = false; seen.takeRecords();
    const now = JSON.stringify(blocks());
    if (now === shown) return;
    past.push(shown);
    if (past.length > 100) past.shift();
    future = [];
    shown = now;
    changed(JSON.parse(now));
    buttons();
    if (pop) drawMenu(); // the page can move when a tag shows up
  }
  let timer;
  let waiting = false; // a change that is not saved yet
  const soon = () => { waiting = true; clearTimeout(timer); timer = setTimeout(flush, 350); };
  const flush = () => { waiting = false; clearTimeout(timer); save(); };
  function step(from, to) {
    flush();
    if (!from.length) return;
    to.push(shown);
    shown = from.pop();
    show(JSON.parse(shown));
    changed(JSON.parse(shown));
    buttons();
  }
  const undo = () => step(past, future), redo = () => step(future, past);

  // ---- Caret
  function caret(el, end) {
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(!end);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
    last = el;
  }
  const block = () => {
    const a = getSelection().anchorNode, el = (a?.nodeType === 1 ? a : a?.parentElement)?.closest('.b');
    return el && root.contains(el) ? el : null;
  };
  const cell = () => { const a = getSelection().anchorNode; return (a?.nodeType === 1 ? a : a?.parentElement)?.closest('td'); };
  const target = () => (last?.isConnected ? last : root.lastElementChild);

  // ---- Changes
  function turn(el, type) {
    if (!isText(el)) return;
    el.dataset.t = type;
    mark(el);
    tidy(); soon(); buttons();
  }
  function insert(b, focus) {
    let at = target();
    const child = at.getAttribute('aria-expanded') === 'true' && !isEmpty(at), level = lvl(at) + child;
    if (at.dataset.c) at = tree(at).at(-1);
    const el = make({ ...b, i: level });
    if (at.dataset.t === 'text' && isEmpty(at)) at.replaceWith(el); else at.after(el);
    if (!isText(el.nextElementSibling)) el.after(make({ t: 'text', i: level }));
    last = isText(el) ? el : el.nextElementSibling;
    tidy(); showFiles(el); flush();
    if (focus) into(el);
    el.scrollIntoView({ block: 'nearest' });
    return el;
  }
  /** Puts the cursor where you can type after a new block. */
  function into(el) {
    const host = el.querySelector('pre') || el.querySelector('td');
    const c = isText(el) ? el : host || el.nextElementSibling;
    (host || root).focus({ preventScroll: true });
    caret(c);
    last = host ? el : c;
  }
  function tick(el) {
    if (el.dataset.done) delete el.dataset.done; else { el.dataset.done = '1'; strike(el); }
    mark(el); flush();
  }
  function fold(el) {
    if (el.dataset.c) delete el.dataset.c; else el.dataset.c = '1';
    mark(el); shiftBlocks(root, tidy); flush();
  }
  function indent(el, by) {
    const prev = el.previousElementSibling, to = Math.max(0, Math.min(lvl(el) + by, prev ? lvl(prev) + 1 : 0, MAX_INDENT)), d = to - lvl(el);
    if (!d) return;
    tree(el).forEach(x => setLvl(x, lvl(x) + d));
    // Moving a block into a closed toggle opens it, so the block stays in view.
    for (let x = el.previousElementSibling; x; x = x.previousElementSibling) if (lvl(x) < to) { if (x.dataset.c) { delete x.dataset.c; mark(x); } break; }
    tidy(); flush();
  }
  /** Swaps a block, with what is under it, with its neighbour on the same level. */
  function shift(el, dir) {
    const group = tree(el);
    if (dir < 0) {
      let x = el.previousElementSibling;
      while (x && lvl(x) > lvl(el)) x = x.previousElementSibling;
      if (!x || lvl(x) < lvl(el)) return;
      x.before(...group);
    } else {
      const next = group.at(-1).nextElementSibling;
      if (!next || lvl(next) < lvl(el)) return;
      tree(next).at(-1).after(...group);
    }
    tidy(); flush(); el.scrollIntoView({ block: 'nearest' });
  }
  function copy(el) {
    // A page card is not copied: two cards would open the same page.
    const list = tree(el).map(read).filter(b => b && b.t !== 'page' && b.t !== 'db').map(b => make(structuredClone(b)));
    tree(el).at(-1).after(...list);
    tidy(); showFiles(root); flush();
  }
  function remove(el) {
    flush();
    tree(el).forEach(x => x.remove());
    tidy(); flush();
    toast(t('removed'), t('undo'), undo);
  }
  const put = type => {
    const el = target();
    root.focus({ preventScroll: true });
    if (isText(el) && isEmpty(el)) { turn(el, type); caret(el, true); } else insert({ t: type }, true);
  };
  const attach = (accept, run) => () => pickFile(accept, async f => {
    if (f.size > MAX_FILE) return toast(t('tooBig'));
    try { await run(f); } catch (e) { console.error(e); toast(t('failed')); }
  });
  function ask(title, value, { area, max = 2000, rows = 3, yes = t('save'), check = x => x }, run) {
    layer(`<h1>${esc(title)}</h1>${area ? `<textarea class="field" rows="${rows}" maxlength="${max}" spellcheck="false" aria-label="${esc(title)}">${esc(value)}</textarea>` : `<input class="field" maxlength="2000" value="${esc(value)}" aria-label="${esc(title)}" enterkeyhint="done">`}<button class="cta wide" data-l="ok">${esc(yes)}</button>`, {
      act: { ok }, ready: b => { const i = $('.field', b); i.focus(); if (!area) i.onkeydown = e => e.key === 'Enter' && ok(); },
    });
    function ok() {
      const v = check($('#layer .field').value.trim());
      if (v) shut(() => run(v)); else toast(t('badInput'));
    }
  }
  const address = x => webAddress(/^[a-z][a-z0-9+.-]*:/i.test(x) ? x : x && 'https://' + x);
  // Words from a photo. Android reads them on the phone; the person checks them before they go in the note.
  const textFromPhoto = () => pickFile('image/*', async f => {
    try {
      const picture = await shrink(f);
      toast(t('reading'));
      const found = (await readPhoto(picture))?.trim();
      hush();
      if (!root.isConnected) return;
      if (!found) return toast(t(found === '' ? 'noText' : 'badPhoto'));
      ask(t('ocr'), found, { area: true, rows: 10, max: 100000, yes: t('insert') }, text => {
        for (const line of text.split('\n').map(x => x.trim()).filter(Boolean)) last = insert({ t: 'text', h: esc(line) });
      });
    } catch (e) { console.error(e); toast(t('badPhoto')); }
  });
  const add = {
    ocr: textFromPhoto,
    ...Object.fromEntries(TYPES.map(k => [k, () => put(k)])),
    hr: () => insert({ t: 'hr' }, true),
    toc: () => insert({ t: 'toc' }, true),
    code: () => insert({ t: 'code', s: '' }, true),
    eq: () => ask(t('eq'), '', { area: true }, s => insert({ t: 'eq', s }, true)),
    web: () => ask(t('web'), '', { check: address }, u => insert({ t: 'web', u }, true)),
    table: () => insert({ t: 'table', r: [['', ''], ['', ''], ['', '']] }, true),
    draw: () => sketch(insert({ t: 'draw', d: { s: [] } })),
    photo: () => pickFile('image/*', async f => { try { insert({ t: 'photo', f: await saveFile(await shrink(f)) }); } catch (e) { console.error(e); toast(t('badPhoto')); } }),
    video: attach('video/*', async f => insert({ t: 'video', f: await saveFile(f) })),
    // Kept as plain bytes, so an attached web page can never run inside Notti.
    file: attach('*/*', async f => insert({ t: 'file', f: await saveFile(new Blob([f], { type: 'application/octet-stream' })), name: f.name.slice(0, 200), size: f.size })),
    audio: record,
    page: async () => { const n = newNote({ parent: note.id }); await saveNote(n); insert({ t: 'page', n: n.id }); go('#/n/' + n.id); $('.title').focus(); },
    link: () => trigger('[['),
    db: () => chooseKind(async kind => { const n = newNote({ parent: note.id }); makeDatabase(n, kind); insert({ t: 'db', n: n.id }); }),
    dbpage: () => chooseKind(async kind => { const n = newNote({ parent: note.id }); makeDatabase(n, kind); insert({ t: 'page', n: n.id }); go('#/n/' + n.id); }),
  };
  /** Types the signs that open the small menu. */
  function trigger(signs) {
    root.focus({ preventScroll: true });
    if (!isText(block())) { const el = isText(target()) ? target() : root.lastElementChild; caret(el, true); }
    const s = getSelection(), before = s.anchorNode.nodeType === 3 ? s.anchorNode.data.slice(0, s.anchorOffset) : '';
    document.execCommand('insertText', false, (before && !/\s$/.test(before) ? ' ' : '') + signs);
    typed();
  }
  function sketch(el) {
    flush();
    const b = el.data, before = shown;
    layer('', {
      full: true,
      ready: box => openDrawing(box, b.d, note.title || t('draw'), () => { shown = JSON.stringify(blocks()); changed(JSON.parse(shown)); }, () => shut()),
      closed: () => { if (!el.isConnected) return; if (shown !== before) { past.push(before); future = []; } if (b.d.s.length) { el.replaceWith(make(read(el))); } else el.remove(); tidy(); flush(); buttons(); },
    });
  }
  async function record() {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return toast(t('noMic')); }
    const rec = new MediaRecorder(stream), parts = [], start = Date.now();
    rec.ondataavailable = e => parts.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach(x => x.stop());
      if (parts.some(p => p.size)) insert({ t: 'audio', f: await saveFile(new Blob(parts, { type: rec.mimeType })) });
    };
    let clock;
    layer(`<h1>${t('recording')}</h1><p class="clock" role="timer">0:00</p><button class="cta wide" data-l="close">${ic('stop', 22)}${t('stop')}</button>`, {
      ready: box => { rec.start(); clock = setInterval(() => { const s = (Date.now() - start) / 1000 | 0; $('.clock', box).textContent = `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; }, 500); },
      closed: () => { clearInterval(clock); if (rec.state !== 'inactive') rec.stop(); },
    });
  }

  // ---- The menu of one block
  const wide = (a, i, k) => `<button class="row" data-l="${a}">${ic(i, 22)}<span>${t(k)}</span></button>`;
  const group = x => x ? `<div class="group">${x}</div>` : '';
  /** Changes what a block holds, then draws it again. */
  const redo_ = (el, f) => { const x = read(el); f(x); const next = make(x); el.replaceWith(next); tidy(); showFiles(next); flush(); last = next; };
  async function fileOut(b) {
    try { const blob = await getFile(b.f); if (blob) await download(blob, b.name); } catch (e) { console.error(e); toast(t('failed')); }
  }
  const clip = s => navigator.clipboard.writeText(s).then(() => toast(t('copied')), () => toast(t('failed')));
  function options(el) {
    const b = el.data ? read(el) : null, type = el.dataset.t;
    const cellNow = () => (lastCell && el.contains(lastCell) ? lastCell : [...el.querySelectorAll('td')].at(-1));
    const at = type === 'table' ? { r: cellNow().parentElement.rowIndex, c: cellNow().cellIndex } : null;
    const then = f => () => shut(f), edit = f => then(() => redo_(el, f));
    const own = !b ? wide('turn', 'arrows-down-up', 'turnInto') + wide('colour', 'palette', 'colourT')
      : type === 'draw' ? wide('edit', 'pencil-simple-line', 'edit')
      : type === 'db' ? wide('openDb', 'table', 'openDb')
      : type === 'eq' ? wide('edit', 'pencil-simple-line', 'edit')
      : type === 'code' ? wide('copy', 'copy', 'copyCode')
      : type === 'photo' || type === 'video' ? wide('caption', 'text-t', 'caption')
      : type === 'file' ? wide('get', 'download-simple', 'saveFile')
      : type === 'web' ? wide('open', 'globe', 'openLink') + wide('address', 'link', 'editLink') + wide('caption', 'text-t', 'caption')
      : type === 'table' ? wide('ra', 'plus', 'rowAbove') + wide('rb', 'plus', 'rowBelow') + wide('cl', 'plus', 'colLeft') + wide('cr', 'plus', 'colRight') + (b.r.length > 1 ? wide('rx', 'minus', 'delRow') : '') + (b.r[0].length > 1 ? wide('cx', 'minus', 'delCol') : '') + wide('head', 'table', 'headRow')
      : '';
    const moves = [['up', 'arrow-up'], ['down', 'arrow-down'], ['outdent', 'text-outdent'], ['indent', 'text-indent']].map(([k, i]) => `<button data-l="${k}" aria-label="${t(k)}">${ic(i, 22)}</button>`).join('');
    layer(`<h1>${t(type)}</h1><div class="fmt">${moves}</div>${group(own)}${group((type === 'page' || type === 'db' ? '' : wide('dup', 'copy', 'duplicate')) + wide('moveTo', 'arrow-elbow-up-right', 'move') + wide('del', 'trash', 'removeItem'))}`, {
      act: {
        up: then(() => shift(el, -1)), down: then(() => shift(el, 1)), indent: then(() => indent(el, 1)), outdent: then(() => indent(el, -1)),
        dup: then(() => copy(el)), del: then(() => { remove(el); toast(t('deleted'), t('undo'), () => undo()); }),
        turn: () => turnSheet(el), colour: () => colourSheet(el), moveTo: () => moveSheet(el),
        openDb: then(() => go('#/n/' + b.n)),
        edit: then(() => type === 'draw' ? sketch(el) : ask(t('eq'), b.s, { area: true }, s => redo_(el, x => { x.s = s; }))),
        copy: then(() => clip(b.s)),
        caption: then(() => ask(t('caption'), b.cap || '', { check: x => x || ' ' }, v => redo_(el, x => { x.cap = v.trim(); if (!x.cap) delete x.cap; }))),
        get: then(() => fileOut(b)), open: then(() => openLink(b.u)),
        address: then(() => ask(t('web'), b.u, { check: address }, u => redo_(el, x => { x.u = u; }))),
        ra: edit(x => x.r.splice(at.r, 0, x.r[0].map(() => ''))), rb: edit(x => x.r.splice(at.r + 1, 0, x.r[0].map(() => ''))),
        cl: edit(x => x.r.forEach(r => r.splice(at.c, 0, ''))), cr: edit(x => x.r.forEach(r => r.splice(at.c + 1, 0, ''))),
        rx: edit(x => x.r.splice(at.r, 1)), cx: edit(x => x.r.forEach(r => r.splice(at.c, 1))),
        head: edit(x => { if (x.plain) delete x.plain; else x.plain = true; }),
      },
    });
  }
  function turnSheet(el) {
    layer(`<h1>${t('turnInto')}</h1><div class="grid2">${items.filter(([k]) => TYPES.includes(k)).map(([k, i]) => `<button class="row" data-l="${k}" aria-pressed="${k === el.dataset.t}">${ic(i, 22)}<span>${t(k)}</span></button>`).join('')}${wide('topage', 'file-plus', 'asSubPage')}</div>`, {
      act: { ...Object.fromEntries(TYPES.map(k => [k, () => shut(() => turn(el, k))])), topage: () => shut(() => toPage(el)) },
    });
  }
  function colourSheet(el) {
    const now = el.dataset.k || '';
    const one = (k, name) => `<button class="row" data-l="c" data-k_="${k}" aria-pressed="${k === now}"><i class="sw_" data-k="${k}">A</i><span>${esc(name)}</span></button>`;
    layer(`<h1>${t('colourT')}</h1><div class="grid2">${one('', t('c.none'))}${COLOURS.map(c => one(c, t('c.' + c))).join('')}${COLOURS.map(c => one('bg-' + c, t('c.bg', { c: t('c.' + c) }))).join('')}</div>`, {
      act: { c: b => shut(() => { const k = b.getAttribute('data-k_'); if (k) el.dataset.k = k; else delete el.dataset.k; flush(); }) },
    });
  }

  // ---- Pages inside pages
  /** Blocks as data, their indent counted from the first one. */
  const lifted = list => { const data = list.map(read).filter(Boolean), base = data[0]?.i || 0; return data.map(({ i = 0, ...b }) => ({ ...b, ...(i > base && { i: i - base }) })); };
  /** Page and database cards that move to another page take their page with them. */
  async function adopt(list, id) {
    for (const b of list) { const child = b.n && live(b.n); if (child && child.parent === note.id) { child.parent = id; await saveNote(child); } }
  }
  /** A line becomes a page: the words are its name, the lines under it are its text. */
  async function toPage(el) {
    flush();
    const [head, ...under] = tree(el), inner = under.length ? lifted(under) : [{ t: 'text', h: '' }];
    const n = newNote({ parent: note.id, title: head.textContent.trim().slice(0, 500), blocks: inner });
    await saveNote(n);
    await adopt(inner, n.id);
    under.forEach(x => x.remove());
    el.replaceWith(make({ t: 'page', n: n.id, i: lvl(el) }));
    tidy(); flush();
    past = []; future = []; buttons(); // Undo would leave the new page behind
  }
  function moveSheet(el) {
    const group = tree(el), data = lifted(group);
    const taken = new Set([note.id, ...data.flatMap(b => (b.n ? [b.n, ...inside(b.n).map(x => x.id)] : []))]);
    const list = alive().filter(x => !taken.has(x.id) && !x.db && !x.locked && (x.title || x.parent)).sort((a, b) => b.updated - a.updated).slice(0, 100);
    const rows = list.map(x => `<button class="row" data-l="to" data-id="${x.id}">${x.icon ? `<i class="emo">${pic(x.icon)}</i>` : ic('file-text', 21)}<span>${esc(titleOf(x))}</span></button>`).join('');
    layer(`<h1>${t('move')}</h1>${rows || `<p>${t('noPages')}</p>`}`, {
      act: { to: b => shut(async () => {
        const to = notes.get(b.dataset.id);
        group.forEach(x => x.remove());
        tidy(); flush();
        past = []; future = []; buttons(); // Undo here would make a second copy
        if (data.length === 1 && data[0].n && live(data[0].n)) await move(live(data[0].n), to.id);
        else {
          const last = to.blocks.at(-1), empty = last?.t === 'text' && !last.h;
          to.blocks.splice(to.blocks.length - (empty ? 1 : 0), 0, ...data);
          to.updated = Date.now();
          await saveNote(to);
          await adopt(data, to.id);
        }
        toast(t('movedTo', { t: titleOf(to) }));
      }) },
    });
  }

  // ---- The small menu: "/" adds something, "@" mentions a date or page, "[[" links a page
  const GROUPS = [
    ['basic', [['text', 'text-t'], ['h', 'text-h'], ['h2', 'text-h'], ['h3', 'text-h'], ['todo', 'check-square'], ['ul', 'list-bullets'], ['ol', 'list-numbers'], ['toggle', 'caret-right'], ['th', 'caret-right'], ['th2', 'caret-right'], ['th3', 'caret-right'], ['quote', 'quotes'], ['callout', 'lightbulb'], ['hr', 'minus'], ['page', 'file-plus'], ['link', 'link']]],
    ['media', [['photo', 'image'], ...(window.Android?.readText ? [['ocr', 'camera']] : []), ['video', 'video-camera'], ['audio', 'microphone'], ['file', 'paperclip'], ['web', 'globe'], ['draw', 'pencil-simple-line']]],
    ['database', [['db', 'table'], ['dbpage', 'squares-four']]],
    ['advanced', [['table', 'table'], ['code', 'code'], ['eq', 'math-operations'], ['toc', 'list-dashes']]],
  ];
  const items = GROUPS.flatMap(([, list]) => list);
  const menu = document.createElement('div');
  menu.className = 'menu';
  menu.hidden = true;
  menu.setAttribute('role', 'listbox');
  root.after(menu);
  menu.onmousedown = e => e.preventDefault();
  menu.onclick = e => { const b = e.target.closest('button'); if (b) choose(+b.dataset.at); };
  function typed() {
    const s = getSelection(), n = s.anchorNode;
    pop = null;
    if (s.isCollapsed && n?.nodeType === 3 && isText(block())) {
      const before = n.data.slice(0, s.anchorOffset), slash = /(?:^|\s)\/([\p{L}\p{N} -]{0,16})$/u.exec(before), link = /\[\[([^\]\[]{0,40})$/.exec(before), at = /(?:^|\s)@([\p{L}\p{N} ]{0,24})$/u.exec(before);
      const has = (x, q) => x.toLowerCase().includes(q.toLowerCase());
      const pages = q => alive().filter(x => x.id !== note.id && has(titleOf(x), q)).sort((a, b) => b.updated - a.updated).slice(0, 8).map(x => ({ i: 'file-text', a: titleOf(x), run: () => linkTo(x) }));
      const days = q => [['today', 0], ['tomorrow', 1], ['yesterday', -1]].filter(([k]) => has(t(k), q)).map(([k, d]) => {
        const day = new Date(); day.setDate(day.getDate() + d);
        return { i: 'calendar-blank', a: t(k), b: dayText(day), run: () => dateTo(day) };
      });
      if (link) pop = { n, from: before.length - link[1].length - 2, list: pages(link[1]) };
      else if (at) pop = { n, from: before.length - at[1].length - 1, list: [...days(at[1]), ...pages(at[1]), ...(mention?.(at[1].trim()) || []).map(x => ({ i: x.i, a: x.a, run: () => linkTo(x.make()) }))] };
      else if (slash) pop = { n, from: before.length - slash[1].length - 1, list: GROUPS.flatMap(([g, list]) => list.filter(([k]) => has(t(k), slash[1])).map(([k, i]) => ({ g: t(g), i, a: t(k), b: t(k + '.d'), run: add[k] }))) };
      if (!link && pop && !pop.list.length) pop = null;
    }
    if (pop) { pop.on = 0; drawMenu(); } else menu.hidden = true;
  }
  function drawMenu() {
    menu.innerHTML = pop.list.map((x, i) => `${x.g && x.g !== pop.list[i - 1]?.g ? `<p class="mg">${esc(x.g)}</p>` : ''}<button role="option" aria-selected="${i === pop.on}" data-at="${i}">${ic(x.i, 22)}<b>${esc(x.a)}</b>${x.b ? `<span>${esc(x.b)}</span>` : ''}</button>`).join('') || `<p>${t('noMatch')}</p>`;
    menu.hidden = false;
    const r = getSelection().getRangeAt(0).getBoundingClientRect(), foot = innerHeight - bar.offsetHeight;
    const under = foot - r.bottom - 16, over = r.top - 70, down = under >= Math.min(260, over);
    menu.style.maxHeight = Math.min(340, down ? under : over) + 'px';
    menu.style.left = Math.max(12, Math.min(r.left - 12, innerWidth - menu.offsetWidth - 12)) + 'px';
    menu.style.top = down ? r.bottom + 8 + 'px' : r.top - 8 - menu.offsetHeight + 'px';
    menu.querySelector(`[data-at="${pop.on}"]`)?.scrollIntoView({ block: 'nearest' });
  }
  function choose(i) {
    const p = pop, x = p.list[i];
    pop = null;
    menu.hidden = true;
    if (!x) return;
    const s = getSelection(), end = s.anchorNode === p.n ? s.anchorOffset : p.n.length;
    s.setBaseAndExtent(p.n, p.from, p.n, end);
    busy = true;
    document.execCommand('delete');
    busy = false;
    last = block() || last;
    x.run();
  }
  function chip(el, text) {
    const after = document.createTextNode('\u00a0'), r = getSelection().getRangeAt(0);
    el.contentEditable = 'false';
    el.textContent = text;
    r.insertNode(after);
    r.insertNode(el);
    getSelection().collapse(after, 1);
    flush();
  }
  function linkTo(n) {
    const a = document.createElement('a');
    a.dataset.note = n.id;
    chip(a, titleOf(n));
  }
  const dayText = d => dateText(d, lang.now);
  function dateTo(d) {
    const x = document.createElement('time');
    x.setAttribute('datetime', localDay(d));
    chip(x, dayText(d));
  }

  // ---- Tools above the keyboard
  const tool = (a, i, k) => `<button data-e="${a}" aria-label="${t(k)}">${ic(i, 24)}</button>`;
  bar.innerHTML = tool('add', 'plus', 'add') + tool('style', 'text-aa', 'style') + tool('todo', 'check-square', 'todo') + tool('photo', 'image', 'photo') + tool('undo', 'arrow-u-up-left', 'undo') + tool('redo', 'arrow-u-up-right', 'redo') + tool('indent', 'text-indent', 'indent') + tool('outdent', 'text-outdent', 'outdent') + tool('page', 'file-plus', 'subPage') + tool('at', 'at', 'mention') + tool('draw', 'pencil-simple-line', 'draw') + tool('up', 'arrow-up', 'up') + tool('down', 'arrow-down', 'down') + tool('block', 'dots-three-vertical', 'blockMenu') + tool('hide', 'keyboard', 'hideKb') + tool('more', 'dots-three', 'moreTools');
  bar.classList.remove('open');
  // As many tools as the width holds, the rest behind "more", which goes when all fit.
  const all = [...bar.children], more = all.at(-1);
  function fit() {
    const room = Math.max(5, Math.floor((bar.clientWidth - 8) / 46)), every = room >= all.length - 1;
    all.slice(0, -1).forEach((b, i) => b.classList.toggle('x2', !every && i >= room - 1));
    more.hidden = every;
    if (every) bar.classList.remove('open');
  }
  function buttons() {
    $('[data-e=undo]', bar).disabled = !past.length;
    $('[data-e=redo]', bar).disabled = !future.length;
    $('[data-e=todo]', bar).setAttribute('aria-pressed', target()?.dataset.t === 'todo');
  }
  bar.onmousedown = e => e.preventDefault(); // keeps the keyboard open
  const formats = [['bold', 'text-b'], ['italic', 'text-italic'], ['underline', 'text-underline'], ['strike', 'text-strikethrough'], ['mark', 'highlighter-circle']];
  bar.insertAdjacentHTML('afterbegin', formats.map(([k, i]) => tool('f-' + k, i, k)).join(''));
  const edge = () => bar.classList.toggle('more', bar.scrollWidth - bar.clientWidth - bar.scrollLeft > 4);
  bar.addEventListener('scroll', edge, { passive: true });
  new ResizeObserver(() => { if (bar.clientWidth) fit(); edge(); }).observe(bar);
  function format(k) {
    if (k !== 'mark') return document.execCommand({ bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikeThrough' }[k]);
    const s = getSelection();
    if (s.isCollapsed) return;
    const a = s.anchorNode, m = (a.nodeType === 1 ? a : a.parentElement).closest('mark');
    if (m) m.replaceWith(...m.childNodes);
    else if (block() && block().contains(s.focusNode)) { const r = s.getRangeAt(0), x = document.createElement('mark'); x.append(r.extractContents()); r.insertNode(x); s.selectAllChildren(x); }
    soon();
  }
  /** One searchable list: the last used blocks, then the groups. Half the screen; a drag up shows the rest. */
  function sheetAdd() {
    const have = k => items.find(x => x[0] === k), heads = ['h', 'h2', 'h3'], folds = { h: 'th', h2: 'th2', h3: 'th3' };
    let fold = false;
    const line = ([k, i]) => `<button class="ad" data-l="add" data-id="${k}">${ic(i, 22)}<b>${t(k)}</b><small>${t(k + '.d')}</small></button>`;
    const headRow = `<div class="hds" role="group" aria-label="${t('headings')}">${heads.map((k, i) => `<button data-l="head" data-id="${k}" aria-label="${t(k)}">H${i + 1}</button>`).join('')}<button class="fsw" data-l="fold" aria-pressed="false">${ic('caret-right', 17)}<span>${t('foldable')}</span></button></div>`;
    const GROUPED = [['g.text', ['text', 'heads', 'quote', 'callout', 'code', 'eq']], ['g.lists', ['todo', 'ul', 'ol', 'toggle']], ['media', ['photo', 'ocr', 'video', 'audio', 'file', 'web', 'draw']], ['g.page', ['page', 'link', 'db', 'dbpage', 'table', 'toc', 'hr']]];
    let recent = [];
    try { recent = JSON.parse(localStorage.getItem('notti-recent')) || []; } catch {}
    recent = [...new Set([...recent, 'text', 'todo', 'photo', 'table'])].filter(have).slice(0, 4);
    const groups = () => `<h2>${t('recents')}</h2>${recent.map(k => line(have(k))).join('')}${GROUPED.map(([g, keys]) => `<h2>${t(g)}</h2>${keys.map(k => (k === 'heads' ? headRow : have(k) ? line(have(k)) : '')).join('')}`).join('')}`;
    const found = q => items.filter(([k]) => `${t(k)} ${t(k + '.d')}`.toLowerCase().includes(q)).map(line).join('') || `<p>${t('noMatch')}</p>`;
    const run = k => {
      try { localStorage.setItem('notti-recent', JSON.stringify([k, ...recent.filter(x => x !== k)])); } catch {}
      shut(add[k]);
    };
    layer(`<h1>${t('add')}</h1><input class="field" type="search" enterkeyhint="go" autocomplete="off" aria-label="${t('findBlock')}" placeholder="${t('findBlock')}"><div class="ads">${groups()}</div>`, {
      act: {
        add: b => run(b.dataset.id),
        head: b => run(fold ? folds[b.dataset.id] : b.dataset.id),
        fold: b => { fold = !fold; b.setAttribute('aria-pressed', fold); },
      },
      ready: box => {
        box.classList.add('half');
        const input = $('input', box), list = $('.ads', box), tall = () => box.classList.add('tall');
        let y = null;
        box.addEventListener('touchstart', e => { y = e.touches[0].clientY; }, { passive: true });
        box.addEventListener('touchmove', e => { if (y !== null && y - e.touches[0].clientY > 24) tall(); }, { passive: true });
        box.addEventListener('wheel', e => { if (e.deltaY > 0) tall(); }, { passive: true });
        input.onfocus = tall;
        input.oninput = () => { const q = input.value.trim().toLowerCase(); fold = false; list.innerHTML = q ? found(q) : groups(); };
        input.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('.ad', list)?.click(); } };
      },
    });
  }
  function sheetStyle() {
    const s = getSelection(), r = s.rangeCount && root.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null, now = target()?.dataset.t;
    const back = f => () => shut(() => { root.focus({ preventScroll: true }); if (r) { s.removeAllRanges(); s.addRange(r); } f(); });
    layer(`<h1>${t('style')}</h1>${r && !r.collapsed ? `<div class="fmt">${formats.map(([k, i]) => `<button data-l="${k}" aria-label="${t(k)}">${ic(i, 22)}</button>`).join('')}</div>` : ''}<div class="grid2">${items.filter(([k]) => TYPES.includes(k)).map(([k, i]) => `<button class="row" data-l="${k}" aria-pressed="${k === now}">${ic(i, 22)}<span>${t(k)}</span></button>`).join('')}</div>`, {
      act: { ...Object.fromEntries(TYPES.map(k => [k, back(() => turn(target(), k))])), ...Object.fromEntries(formats.map(([k]) => [k, back(() => format(k))])) },
    });
  }
  bar.onclick = e => {
    if (e.target.closest('[data-e=more]')) { bar.classList.toggle('open'); $('[data-e=more]', bar).setAttribute('aria-expanded', bar.classList.contains('open')); edge(); return; }
    const a = e.target.closest('button')?.dataset.e;
    if (a === 'add') sheetAdd();
    if (a?.startsWith('f-')) { format(a.slice(2)); soon(); }
    if (a === 'page') add.page();
    if (a === 'style') sheetStyle();
    if (a === 'todo') { const el = target(); if (isText(el)) turn(el, el.dataset.t === 'todo' ? 'text' : 'todo'); else add.todo(); }
    if (a === 'photo' || a === 'draw') add[a]();
    if (a === 'undo') undo();
    if (a === 'redo') redo();
    if (a === 'at') trigger('@');
    if (a === 'indent' || a === 'outdent') indent(target(), a === 'indent' ? 1 : -1);
    if (a === 'up' || a === 'down') shift(target(), a === 'up' ? -1 : 1);
    if (a === 'block') options(target());
    if (a === 'hide') document.activeElement.blur();
  };

  // ---- Typing
  const code = () => { const a = getSelection().anchorNode; return (a?.nodeType === 1 ? a : a?.parentElement)?.closest('pre'); };
  root.addEventListener('beforeinput', e => {
    if (e.target.tagName === 'INPUT') return;
    const b = block();
    if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { e.preventDefault(); return e.inputType === 'historyUndo' ? undo() : redo(); }
    if (busy || !b) return;
    if (cell() || code()) { if (e.inputType === 'insertParagraph') { e.preventDefault(); document.execCommand('insertLineBreak'); } return; }
    const s = getSelection();
    if (!isText(b) || !s.isCollapsed) return;
    // Enter on an empty block, or Backspace at its start, goes one level out, then back to plain text.
    const special = b.dataset.t !== 'text';
    if (e.inputType === 'insertParagraph' && isEmpty(b) && (special || lvl(b))) { e.preventDefault(); return lvl(b) ? indent(b, -1) : turn(b, 'text'); }
    if (e.inputType === 'deleteContentBackward') {
      const r = s.getRangeAt(0).cloneRange(), prev = b.previousElementSibling;
      r.setStart(b, 0);
      if (r.toString()) return;
      if (special) { e.preventDefault(); turn(b, 'text'); }
      else if (lvl(b)) { e.preventDefault(); indent(b, -1); }
      else if (prev?.classList.contains('hid')) { e.preventDefault(); let x = prev; while (x && !x.dataset.c) x = x.previousElementSibling; if (x) fold(x); }
    }
  });
  /** Enter copies the whole block. Sets what the new line really is. */
  function split(b) {
    const prev = b.previousElementSibling;
    delete b.dataset.done; delete b.dataset.k;
    if (!prev || !isText(prev)) return mark(b);
    if (isEmpty(prev) && !isEmpty(b)) { turn(prev, 'text'); return mark(b); } // Enter at the start of a line
    if (FOLDS.includes(prev.dataset.t)) {
      if (prev.dataset.c) {
        delete b.dataset.c;
        const under = [];
        for (let x = b.nextElementSibling; x && lvl(x) > lvl(prev); x = x.nextElementSibling) under.push(x);
        if (under.length) { under.at(-1).after(b); caret(b); }
      } else { b.dataset.t = 'text'; setLvl(b, lvl(prev) + 1); }
    } else if (HEADS.includes(b.dataset.t) || b.dataset.t === 'quote' || b.dataset.t === 'callout') b.dataset.t = 'text';
    mark(b);
  }
  root.addEventListener('input', e => {
    if (e.target.tagName === 'INPUT') return soon();
    if (busy) return;
    const b = block();
    if (e.inputType === 'insertParagraph' && isText(b)) split(b);
    // "- ", "1. ", "[] ", "# ", "> " and "\" " also work, for people who know them.
    const m = b?.dataset.t === 'text' && e.data === ' ' && /^(#{1,3}|-|\*|1\.|\[ ?\]|>|["\u201c])[ \u00a0]/.exec(b.textContent), s = getSelection();
    if (m && s.anchorNode.nodeType === 3 && s.anchorOffset === m[0].length) {
      s.anchorNode.deleteData(0, m[0].length);
      if (!b.childNodes.length || isEmpty(b)) b.innerHTML = '<br>';
      turn(b, { '-': 'ul', '*': 'ul', '1.': 'ol', '>': 'toggle', '"': 'quote', '\u201c': 'quote', '#': 'h', '##': 'h2', '###': 'h3' }[m[1]] || 'todo');
      caret(b);
    }
    if (b?.dataset.t === 'text' && (b.textContent === '```' || b.textContent === '---')) {
      const made = b.textContent === '```' ? { t: 'code', s: '' } : { t: 'hr' };
      b.textContent = '';
      last = b;
      return insert(made, true);
    }
    // In a giant page, a letter in a plain line changes nothing else, so do not walk every line again.
    if (!(root.classList.contains('giant') && e.inputType === 'insertText' && b?.dataset.t === 'text' && b !== root.lastElementChild)) tidy();
    typed(); soon();
  });
  root.addEventListener('paste', e => {
    if (e.target.tagName === 'INPUT') return;
    e.preventDefault();
    if (code()) return document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\r/g, ''));
    const lines = e.clipboardData.getData('text/plain').replace(/\r/g, '').split('\n');
    if (cell()) return document.execCommand('insertText', false, lines.join(' '));
    document.execCommand('insertText', false, lines[0]);
    const el = block();
    if (lines.length > 1 && el) {
      const more = lines.slice(1).map(h => make({ t: isText(el) && !HEADS.includes(el.dataset.t) ? el.dataset.t : 'text', h: esc(h), i: lvl(el) }));
      const bunch = document.createDocumentFragment();
      for (const x of more) bunch.appendChild(x);
      el.after(bunch);
      caret(more.at(-1), true);
      more.at(-1).scrollIntoView({ block: 'nearest' });
    }
    tidy(); flush();
  });
  root.addEventListener('drop', e => e.preventDefault());
  root.addEventListener('keydown', e => {
    if (pop && !menu.hidden) {
      const n = pop.list.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pop.on = (pop.on + (e.key === 'ArrowDown' ? 1 : n - 1)) % (n || 1); return drawMenu(); }
      if (e.key === 'Enter' && n) { e.preventDefault(); return choose(pop.on); }
      if (e.key === 'Escape') { pop = null; menu.hidden = true; }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && block()?.dataset.t === 'todo') { e.preventDefault(); tick(block()); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && block()?.hasAttribute('aria-expanded')) { e.preventDefault(); fold(block()); }
    if (e.key === 'Tab' && !e.defaultPrevented && isText(block()) && !cell()) { e.preventDefault(); indent(block(), e.shiftKey ? -1 : 1); }
  });
  // The tick box, toggle arrow and callout icon are the space on the left. No keyboard opens when you tap it.
  const box = e => { const b = e.target.closest?.('.b'); return b && (b.dataset.t === 'todo' || b.dataset.t === 'callout' || FOLDS.includes(b.dataset.t)) && e.clientX - b.getBoundingClientRect().left < 40 ? b : null; };
  root.addEventListener('mousedown', e => { if (box(e) || e.target.closest('[data-note],[data-e]')) e.preventDefault(); });
  root.addEventListener('click', e => {
    const b = box(e), link = e.target.closest('[data-note]'), act = e.target.closest('[data-e]')?.dataset.e;
    if (locked && (b?.dataset.t === 'todo' || b?.dataset.t === 'callout' || act === 'draw' || act === 'eq')) return;
    if (b?.dataset.t === 'todo') return tick(b);
    if (b?.dataset.t === 'callout') return pickEmoji(b.dataset.emo, x => { calloutIcon(b, x); flush(); });
    if (b) return fold(b);
    if (link) { const n = notes.get(link.dataset.note); return n && !n.deleted ? go('#/n/' + n.id) : toast(t('noMatch')); }
    if (act === 'draw') sketch(e.target.closest('.b'));
    if (act === 'options') { last = e.target.closest('.b'); options(last); }
    const own = act && e.target.closest('.b');
    if (act === 'eq') ask(t('eq'), own.data.s, { area: true }, s => redo_(own, x => { x.s = s; }));
    if (act === 'copy') clip(read(own).s);
    if (act === 'get') fileOut(own.data);
    if (act === 'open') openLink(own.data.u);
    if (act === 'jump') {
      const h = heads()[e.target.closest('[data-j]').dataset.j];
      // Open the toggles above, so the heading is in view.
      for (let x = h.previousElementSibling, at = lvl(h); x; x = x.previousElementSibling) if (lvl(x) < at) { at = lvl(x); if (x.dataset.c) fold(x); }
      h.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  });
  // Hold a block to open its menu. While the keyboard is open, a hold selects text as usual.
  let wasOut = false, lastCell = null;
  root.addEventListener('pointerdown', () => { wasOut = !root.contains(document.activeElement); });
  root.addEventListener('focusin', e => { if (e.target.tagName === 'TD') lastCell = e.target; });
  root.addEventListener('contextmenu', e => {
    const b = e.target.closest('.b');
    if (locked || !wasOut || !b || e.target.closest('a,input,audio,video')) return;
    e.preventDefault();
    document.activeElement.blur();
    getSelection().removeAllRanges();
    last = b;
    options(b);
  });
  const moved = () => {
    if (!root.isConnected) return document.removeEventListener('selectionchange', moved);
    const b = block(), td = cell();
    if (td && root.contains(td)) lastCell = td;
    if (b && b !== last) { last = b; buttons(); }
    const s = getSelection(), sel = !locked && !s.isCollapsed && root.contains(s.anchorNode) && isText(b);
    if (bar.classList.contains('sel') !== !!sel) { bar.classList.toggle('sel', !!sel); bar.scrollLeft = 0; edge(); }
    if (pop && getSelection().anchorNode !== pop.n) { pop = null; menu.hidden = true; }
  };
  document.addEventListener('selectionchange', moved);
  root.addEventListener('blur', () => { menu.hidden = true; pop = null; });

  if (!setUp) setTimeout(() => { setUp = true; document.execCommand('defaultParagraphSeparator', false, 'div'); document.execCommand('styleWithCSS', false, false); }, AFTER); // the phone starts with the same two values
  if (locked) root.contentEditable = 'false';
  for (const x of ['pointerdown', 'focusin', 'keydown', 'beforeinput']) { root.addEventListener(x, fill, true); bar.addEventListener(x, fill, true); }
  root.closest('.scroll')?.addEventListener('scroll', fill, { once: true, passive: true });
  start(note.blocks);
  buttons();
  return { flush: () => { if (rest) return; if (touched || waiting || seen.takeRecords().length) flush(); }, focus: () => { root.focus(); caret(root.firstElementChild); }, load: list => { show(list); flush(); } };
}

const reading = new Map();
let reads = 0;
window.textRead = (id, text) => { reading.get(id)?.(text); reading.delete(id); }; // called by the Android app
function readPhoto(blob) {
  return new Promise((ok, no) => {
    const file = new FileReader();
    file.onerror = () => no(file.error);
    file.onload = () => { const id = ++reads; reading.set(id, ok); Android.readText(file.result.split(',')[1], id); };
    file.readAsDataURL(blob);
  });
}

/** Makes a photo small enough to keep, and drops its hidden location data. */
export async function shrink(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 2000 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.max(1, img.width * k); c.height = Math.max(1, img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(Error('empty picture')), 'image/webp', .85));
}
