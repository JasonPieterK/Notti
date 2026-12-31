// Notes on this device (IndexedDB) and the Rust search core.
import { t } from './i18n.js';
import { PROP_TYPES, VIEW_TYPES, CALCS, OPS, textOf as valueText } from './db.js';

export const ARTS = ['shopping', 'plant', 'trip', 'cat', 'rain', 'recipe', 'study', 'idea'];
export const STICKERS = ['egg', 'star', 'heart', 'leaf'];
export const TYPES = ['text', 'h', 'h2', 'h3', 'todo', 'ul', 'ol', 'toggle', 'th', 'th2', 'th3', 'quote', 'callout'];
export const FOLDS = ['toggle', 'th', 'th2', 'th3'];
export const HEADS = ['h', 'h2', 'h3', 'th', 'th2', 'th3'];
export const COLOURS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
export const MAX_INDENT = 6;
export const notes = new Map();
export const ACCENTS = ['', 'tomato', 'egg', 'leaf', 'sky', 'plum', 'berry'];
export const FONTS = ['', 'serif', 'mono'];
// `folders` is only read to turn the folders of version 0.1 into pages.
export const prefs = { lang: '', theme: 'system', folders: [], open: [], closed: [], week: 0, writes: [], name: '', photo: '', space: '', spaceIcon: '', dates: 'auto', textSize: 'm', start: 'home', last: '', accent: '', uses: [], graph: {}, intro: false, tip: false, ob: null, starters: false,
  kind: 'fiction', goal: 60000, spell: true, font: '', width: 'm', lead: 'm', author: '', paper: 'a4', onlyDone: false, remind: true, backedUp: '', since: '', keep: true, install: '' };
export const events = { failed: () => {}, saved: () => {} };
// Making a date writer is slow, so each one is made once. A phone can change its time zone while the app is in the background.
const writers = new Map;
globalThis.document?.addEventListener('visibilitychange', () => writers.clear());
export function dateWriter(lang, o) {
  const k = lang + JSON.stringify(o);
  if (!writers.has(k)) writers.set(k, new Intl.DateTimeFormat(lang, o));
  return writers.get(k);
}
/** A date the way the person chose in Settings. `utc` for plain days such as 2026-04-20. */
export function dateText(ms, lang, utc = false) {
  const zone = utc ? { timeZone: 'UTC' } : {};
  if (prefs.dates === 'auto') return dateWriter(lang, { day: 'numeric', month: 'short', year: 'numeric', ...zone }).format(ms);
  const p = Object.fromEntries(dateWriter('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', ...zone }).formatToParts(ms).map(x => [x.type, x.value]));
  return prefs.dates === 'ymd' ? `${p.year}-${p.month}-${p.day}` : prefs.dates === 'mdy' ? `${p.month}/${p.day}/${p.year}` : `${p.day}/${p.month}/${p.year}`;
}
export const uid = () => crypto.randomUUID();
export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

let db, core;
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const write = (store, fn) => new Promise((ok, no) => {
  const tx = db.transaction(store, 'readwrite');
  fn(Array.isArray(store) ? tx : tx.objectStore(store));
  tx.oncomplete = ok;
  tx.onabort = tx.onerror = () => no(tx.error);
}).catch(e => { console.error(e); events.failed(); throw e; });

export async function load() {
  const open = indexedDB.open('notti', 2);
  open.onupgradeneeded = () => ['notes', 'files', 'kv', 'history'].forEach(s => open.result.objectStoreNames.contains(s) || open.result.createObjectStore(s));
  db = await req(open);
  navigator.storage?.persist?.();
  core = (await WebAssembly.instantiate(await (await fetch('core.wasm')).arrayBuffer())).instance.exports;
  Object.assign(prefs, await req(db.transaction('kv').objectStore('kv').get('prefs')));
  for (const n of await req(db.transaction('notes').objectStore('notes').getAll())) notes.set(n.id, n);
  notes.forEach(n => unread.add(n.id));
  setTimeout(indexSome, 300);
  await foldersToPages(prefs.folders);
  dropUnusedFiles();
}
/** Only the person empties Trash: nothing in it is removed by time. */
export const kvGet = k => req(db.transaction('kv').objectStore('kv').get(k));
export const kvPut = (k, v) => write('kv', s => (v == null ? s.delete(k) : s.put(v, k)));
export const putFile = (id, blob) => write('files', s => s.put(blob, id));
export const savePrefs = () => write('kv', s => s.put({ ...prefs }, 'prefs')).catch(() => {});

export function newNote(x = {}) {
  const now = Date.now();
  return { id: uid(), title: '', blocks: [{ t: 'text', h: '' }], cover: '', icon: '', font: '', sticker: '', folder: '', parent: '', pin: false, day: '', starter: false, created: now, updated: now, deleted: 0, ...x };
}
export async function saveNote(n) {
  notes.set(n.id, n);
  index(n);
  await write(['notes', 'history'], tx => {
    const s = tx.objectStore('notes');
    s.get(n.id).onsuccess = e => {
      const old = e.target.result; // what is on the device now, before this save
      if (old && !n.tpl && !isBlank(old) && content(old) !== content(n)) keepVersion(tx, old);
      s.put(n, n.id);
    };
  });
  events.saved();
}

// ---- Page history: the page as it was, at most one version for each 10 minutes of editing
const PARTS = ['title', 'blocks', 'icon', 'cover', 'vals', 'db'];
const content = n => JSON.stringify(PARTS.map(k => n[k] ?? null));
const rangeOf = id => IDBKeyRange.bound(`${id}:`, `${id}:\uffff`);
const timeOf = key => +key.slice(key.lastIndexOf(':') + 1);
function keepVersion(tx, old, force) {
  const h = tx.objectStore('history');
  h.getAllKeys(rangeOf(old.id)).onsuccess = e => {
    const keys = e.target.result, now = Date.now();
    if (!force && keys.length && now - timeOf(keys.at(-1)) < 6e5) return;
    h.put({ at: old.updated, ...Object.fromEntries(PARTS.flatMap(k => old[k] === undefined ? [] : [[k, old[k]]])) }, `${old.id}:${String(now).padStart(15, '0')}`);
    keys.filter((k, i) => now - timeOf(k) > 30 * 864e5 || i <= keys.length - 50).forEach(k => h.delete(k));
  };
}
export const historyKeys = () => req(db.transaction('history').objectStore('history').getAllKeys());
export const historyGet = key => req(db.transaction('history').objectStore('history').get(key));
/** A version made on another device. It is cleaned like any page from outside. */
export function historyPut(page, at, v) {
  const clean = fixNote({ ...v, id: page, updated: v?.at });
  if (!clean || !Number.isSafeInteger(at)) return Promise.resolve();
  const part = { at: clean.updated, ...Object.fromEntries(PARTS.flatMap(k => v[k] === undefined ? [] : [[k, clean[k]]])) };
  return write('history', s => s.put(part, `${page}:${String(at).padStart(15, '0')}`));
}
/** Older versions of a page, newest first. */
export const versions = async id => (await req(db.transaction('history').objectStore('history').getAll(rangeOf(id)))).reverse();
/** Puts an older version back. The page as it is now becomes a version first. */
export async function restoreVersion(n, v) {
  await write(['history'], tx => keepVersion(tx, n, true));
  const { at, ...parts } = structuredClone(v);
  Object.assign(n, parts, { updated: Date.now() });
  await saveNote(n);
}

export async function erase(id) {
  notes.delete(id);
  call('remove', id);
  await write('notes', s => s.delete(id));
  await write('history', s => s.delete(rangeOf(id)));
}
export async function eraseAll() {
  for (const s of ['notes', 'files', 'history']) await write(s, x => x.clear());
  for (const id of notes.keys()) call('remove', id);
  notes.clear();
  prefs.folders = [];
  prefs.open = [];
  await savePrefs();
}

// ---- Search core. Strings go in and out as UTF-8 bytes.
function call(fn, text) {
  const b = new TextEncoder().encode(text), p = core.alloc(b.length);
  new Uint8Array(core.memory.buffer, p, b.length).set(b);
  return core[fn](p, b.length);
}
const unread = new Set; // pages not in the search index yet: they go in after the first screen
function indexSome() {
  const end = performance.now() + 12;
  for (const id of unread) { if (notes.has(id)) index(notes.get(id)); else unread.delete(id); if (performance.now() > end) break; }
  if (unread.size) setTimeout(indexSome, 20);
}
function index(n) {
  unread.delete(n.id);
  if (n.deleted || n.tpl) call('remove', n.id); // templates are not pages you search
  else call('put', JSON.stringify({ id: n.id, title: n.title, tags: tagsOf(n).join(' '), body: `${plain(n)}\n${values(n).join(' ')}` }));
}
export function search(q) {
  for (const id of unread) if (notes.has(id)) index(notes.get(id)); // a search needs every page
  unread.clear();
  const p = call('search', q) >>> 0, len = new DataView(core.memory.buffer).getUint32(p, true);
  const out = JSON.parse(new TextDecoder().decode(new Uint8Array(core.memory.buffer, p + 4, len)));
  core.release(p, len + 4);
  return out;
}

// ---- Reading a note
const box = document.createElement('template');
export const textOf = html => { if (!/[<&]/.test(html || '')) return html || ''; box.innerHTML = html || ''; return box.content.textContent; };
const words = {
  table: b => b.r.map(r => r.map(textOf).join(' ')).join('\n'),
  code: b => b.s, eq: b => b.s, photo: b => b.cap, video: b => b.cap, file: b => b.name, web: b => `${b.cap || ''} ${b.u}`,
};
export function plain(n) {
  return n.blocks.map(b => TYPES.includes(b.t) ? textOf(b.h) : words[b.t]?.(b) || '').filter(x => x.trim()).join('\n');
}
/** A row's property values as words, so search and Trash can find them. */
function values(n) {
  const db = n.vals && notes.get(n.parent)?.db;
  return db ? db.props.map(p => ['relation', 'rollup', 'formula'].includes(p.type) ? '' : valueText(n, p, { db, get: live, titleOf })).filter(Boolean) : [];
}
/** Numbers for numbered lists: each indent level counts on its own. */
export function numbers(list) {
  const at = [];
  return list.map(b => {
    const i = b.i || 0;
    at.length = i + 1;
    return (at[i] = b.t === 'ol' ? (at[i] || 0) + 1 : 0);
  });
}
/** The note as text for other apps. */
export function asText(n) {
  if (n.db) {
    const ctx = { db: n.db, get: live, titleOf };
    return [titleOf(n), '', ['', ...n.db.props.map(p => p.name)].join(' | '), ...childrenOf(n.id).map(r => [titleOf(r), ...n.db.props.map(p => valueText(r, p, ctx))].join(' | '))].join('\n').trim();
  }
  const nums = numbers(n.blocks);
  const line = (b, k) => {
    if (b.t === 'table') return b.r.map(r => r.map(textOf).join(' | ')).join('\n');
    if (b.t === 'page' || b.t === 'db') return live(b.n) ? titleOf(notes.get(b.n)) : '';
    if (b.t === 'code') return b.s;
    if (b.t === 'eq') return b.s;
    if (b.t === 'web') return [b.cap, b.u].filter(Boolean).join(' ');
    if (b.t === 'file') return b.name;
    if (b.t === 'photo' || b.t === 'video') return b.cap || '';
    const mark = { todo: b.done ? '☑ ' : '☐ ', ul: '• ', ol: k + '. ', toggle: '▸ ', callout: '' }[b.t] || '';
    return mark + textOf(b.h);
  };
  return [n.title, '', ...n.blocks.map((b, i) => '  '.repeat(b.i || 0) + line(b, nums[i]))].join('\n').trim();
}
export const titleOf = n => n ? n.title.trim() || plain(n).split('\n')[0].slice(0, 80) || t(n.starter ? 'new' : 'untitled') : t('untitled');
export const tagsOf = n => [...new Set([...plain({ blocks: n.blocks.filter(b => !['code', 'eq', 'web', 'file'].includes(b.t) && (b.t === 'table' || (b.h || b.cap || '').includes('#'))) }).matchAll(/(?:^|\s)#([\p{L}\p{N}_-]*\p{L}[\p{L}\p{N}_-]*)/gu)].map(m => m[1].toLowerCase()))];
export const alive = () => [...notes.values()].filter(n => !n.deleted && !n.tpl);
export const live = id => { const n = notes.get(id); return n && !n.deleted ? n : null; };
/** The page this page is inside. A loop from a bad backup counts as no parent, so no page gets lost. */
export function parentOf(n) {
  const first = live(n.parent), seen = new Set([n.id]);
  for (let p = first; p; p = live(p.parent)) { if (seen.has(p.id)) return null; seen.add(p.id); }
  return first;
}
export const childrenOf = id => [...notes.values()].filter(n => !n.deleted && n.parent === id && parentOf(n)).sort((a, b) => (a.ch?.o ?? a.created) - (b.ch?.o ?? b.created)); // chapters first, in book order
/** Every page inside a page, deleted ones too. */
export function inside(id) {
  const out = [], seen = new Set([id]);
  for (const at of seen) for (const n of notes.values()) if (n.parent === at && !seen.has(n.id)) { seen.add(n.id); out.push(n); }
  return out;
}

// ---- The page tree
/** Puts the block that opens `child` at the end of its parent page. */
export async function addLink(parent, child) {
  if (parent.db || parent.blocks.some(b => b.n === child)) return; // a database lists its rows itself
  const last = parent.blocks.at(-1), empty = last?.t === 'text' && !textOf(last.h).trim();
  parent.blocks.splice(parent.blocks.length - (empty ? 1 : 0), 0, { t: 'page', n: child });
  if (!empty) parent.blocks.push({ t: 'text', h: '' });
  parent.updated = Date.now();
  await saveNote(parent);
}
export async function move(n, to) {
  const from = notes.get(n.parent);
  if (from) {
    from.blocks = from.blocks.filter(b => b.n !== n.id);
    if (!from.blocks.length) from.blocks = [{ t: 'text', h: '' }];
    await saveNote(from);
  }
  n.parent = to;
  if (live(to)?.db) n.vals ||= {};
  await saveNote(n);
  if (live(to)) await addLink(notes.get(to), n.id);
}
/** A page and the pages inside it go to Trash together, and come back together. */
export async function trash(n) {
  const at = Date.now();
  for (const x of [n, ...inside(n.id).filter(x => !x.deleted)]) { x.deleted = at; await saveNote(x); }
}
export async function restorePage(n) {
  const at = n.deleted;
  for (const x of [n, ...inside(n.id).filter(x => x.deleted === at)]) { x.deleted = 0; delete x.kept; await saveNote(x); }
}
export async function eraseTree(n) {
  for (const x of [n, ...inside(n.id).filter(x => x.deleted === n.deleted)]) await erase(x.id);
}
export async function duplicate(n, title, parent = n.parent, seen = new Set(), tpl = '') {
  seen.add(n.id);
  const x = newNote({ ...structuredClone(n), id: uid(), title, parent, created: Date.now(), updated: Date.now(), day: '', pin: false, starter: false });
  if (tpl) x.tpl = tpl; else delete x.tpl;
  delete x.locked; // a copy is there to be changed
  for (const [i, b] of x.blocks.entries()) {
    const child = (b.t === 'page' || b.t === 'db') && live(b.n);
    if (child && child.parent === n.id && !seen.has(child.id)) x.blocks[i] = { ...b, n: (await duplicate(child, child.title, x.id, seen, tpl)).id };
  }
  if (n.db || n.book) for (const row of childrenOf(n.id)) if (!seen.has(row.id)) await duplicate(row, row.title, x.id, seen, tpl);
  await saveNote(x);
  return x;
}
// ---- Your own templates: kept as hidden copies of pages, so backups and photos work for them too
export const ownTemplates = () => [...notes.values()].filter(n => n.tpl && !n.deleted && !n.parent).sort((a, b) => a.created - b.created);
export const saveTemplate = n => duplicate(n, n.title, '', new Set(), titleOf(n));
async function foldersToPages(list) {
  if (!list.length) return;
  for (const f of list) {
    if (!notes.has(f.id)) await saveNote(newNote({ id: f.id, title: f.name, icon: 'folder' }));
    for (const n of [...notes.values()]) if (n.folder === f.id && !n.parent && n.id !== f.id) {
      await saveNote(Object.assign(n, { folder: '', parent: f.id }));
      if (!n.deleted) await addLink(notes.get(f.id), n.id);
    }
  }
  prefs.folders = [];
  prefs.photo = prefs.last = '';
  await savePrefs();
}

export const isBlank = n => !n.db && !n.book && !n.ch && !n.vals && !n.icon && !n.cover && !n.sticker && (!n.title.trim() || !!n.day) && !plain(n).trim() && n.blocks.every(b => TYPES.includes(b.t) || b.t === 'hr' || b.t === 'table' || (b.t === 'code' && !b.s));
export const backlinks = id => alive().filter(n => n.id !== id && n.blocks.some(b => b.h?.includes(`data-note="${id}"`) || b.r?.some(r => r.some(c => c.includes(`data-note="${id}"`)))));

// ---- Photos and recordings
const urls = new Map();
export async function saveFile(blob) { const id = uid(); await write('files', s => s.put(blob, id)); return id; }
export const getFile = id => req(db.transaction('files').objectStore('files').get(id));
/** Fills every [data-file] element inside `root`. */
export function showFiles(root) {
  root.querySelectorAll('[data-file]').forEach(async el => {
    const id = el.dataset.file;
    if (!urls.has(id)) { const b = await getFile(id); if (!b) return; if (!urls.has(id)) urls.set(id, URL.createObjectURL(b)); }
    el.src = urls.get(id);
  });
}
const inVals = v => Object.values(v || {}).map(x => x?.f);
export const filesOf = n => [...(n.blocks || []).map(b => b.f), ...inVals(n.vals), ...(n.db?.templates || []).flatMap(x => [...inVals(x.vals), ...(x.blocks || []).map(b => b.f)]), n.cover?.startsWith('file:') && n.cover.slice(5)].filter(Boolean);
async function dropUnusedFiles() {
  const old = await req(db.transaction('history').objectStore('history').getAll());
  const used = new Set([prefs.photo, ...[...notes.values(), ...old].flatMap(filesOf)]);
  for (const id of await req(db.transaction('files').objectStore('files').getAllKeys())) if (!used.has(id)) await write('files', s => s.delete(id));
}
export async function usage() {
  let size = 0;
  for (const b of await req(db.transaction('files').objectStore('files').getAll())) size += b.size;
  return size + JSON.stringify([...notes.values()]).length;
}

// ---- Safe text: only these tags can get into a note, from paste, a backup or the editor.
const KEEP = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', STRIKE: 's', DEL: 's', MARK: 'mark' };
export function clean(html) {
  if (!/[<>&"\u200b\r\0]/.test(html)) return html; // plain words: nothing to filter, and reading them as a page is slow
  const walk = node => [...node.childNodes].map(c => {
    if (c.nodeType === 3) return esc(c.data).replace(/&#39;/g, "'").replace(/\u200b/g, '');
    if (c.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(c.tagName)) return '';
    const inner = walk(c);
    if (c.tagName === 'BR') return '<br>';
    if (c.tagName === 'A' && ID.test(c.dataset.note || '')) return `<a data-note="${c.dataset.note}" contenteditable="false">${inner}</a>`;
    if (c.tagName === 'TIME' && DATE.test(c.getAttribute('datetime') || '')) return `<time datetime="${c.getAttribute('datetime')}" contenteditable="false">${inner}</time>`;
    const tag = KEEP[c.tagName];
    return tag && inner ? `<${tag}>${inner}</${tag}>` : inner;
  }).join('');
  return walk(new DOMParser().parseFromString(`<body>${html}`, 'text/html').body);
}

// ---- Backup file
const ID = /^[\w-]{1,64}$/;
const DATE = /^\d{4}-\d\d-\d\d$/;
const ICON = /^[a-z0-9][a-z0-9-]{0,39}$|^\p{Extended_Pictographic}[\p{Extended_Pictographic}\p{Emoji_Component}\u200d\ufe0f]{0,10}$/u;
const str = (x, max = 1e5) => typeof x === 'string' ? x.slice(0, max) : '';
const id = x => ID.test(x) ? x : '';
const num = x => Number.isFinite(x) ? x : 0;
export function fixDrawing(d) {
  return { s: (Array.isArray(d?.s) ? d.s : []).slice(0, 5000).map(s => ({ k: ['pen', 'marker', 'hl', 'pencil'].includes(s?.k) ? s.k : 'pen', c: /^#[0-9a-f]{6}$/i.test(s?.c) ? s.c : '#111111', p: (Array.isArray(s?.p) ? s.p : []).map(num) })).filter(s => s.p.length > 1) };
}
export const webAddress = x => { try { const u = new URL(x); return ['http:', 'https:'].includes(u.protocol) && u.href.length <= 2000 ? u.href : ''; } catch { return ''; } };
function fixBlock(b) {
  const x = fixKind(b);
  if (!x) return null;
  const i = Math.min(MAX_INDENT, Math.max(0, num(b.i) | 0));
  if (i) x.i = i;
  if (COLOURS.includes(b.k?.replace?.(/^bg-/, ''))) x.k = b.k;
  return x;
}
function fixKind(b) {
  if (TYPES.includes(b?.t)) return { t: b.t, h: clean(str(b.h)), ...(b.t === 'todo' && b.done ? { done: true } : {}), ...(FOLDS.includes(b.t) && b.c ? { c: true } : {}), ...(b.t === 'callout' && ICON.test(b.e) ? { e: b.e } : {}) };
  const cap = str(b?.cap, 300);
  if (b?.t === 'hr' || b?.t === 'toc') return { t: b.t };
  if ((b?.t === 'page' || b?.t === 'db') && id(b.n)) return { t: b.t, n: b.n };
  if ((b?.t === 'photo' || b?.t === 'video') && id(b.f)) return { t: b.t, f: b.f, ...(cap && { cap }) };
  if (b?.t === 'audio' && id(b.f)) return { t: b.t, f: b.f };
  if (b?.t === 'file' && id(b.f)) return { t: 'file', f: b.f, name: str(b.name, 200) || 'file', size: num(b.size) };
  if (b?.t === 'web' && webAddress(b.u)) return { t: 'web', u: webAddress(b.u), ...(cap && { cap }) };
  if (b?.t === 'code' || b?.t === 'eq') return { t: b.t, s: str(b.s, b.t === 'eq' ? 2000 : 1e5) };
  if (b?.t === 'draw') return { t: 'draw', d: fixDrawing(b.d) };
  if (b?.t === 'table' && Array.isArray(b.r) && b.r.length) {
    const w = Math.max(1, ...b.r.map(r => Array.isArray(r) ? r.length : 0));
    return { t: 'table', r: b.r.map(r => Array.from({ length: w }, (_, i) => clean(str(r?.[i])))), ...(b.plain && { plain: true }) };
  }
  return null;
}
// Database parts from a backup: only known keys, known kinds and safe ids get in.
const list = (x, max) => (Array.isArray(x) ? x.slice(0, max) : []);
const own = x => typeof x === 'string' && ID.test(x) && !(x in {}); // ids are used as object keys
function fixVals(v) {
  return Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).slice(0, 200).flatMap(([k, x]) => {
    const ok = !own(k) ? undefined : typeof x === 'string' ? x.slice(0, 5000) : Number.isFinite(x) || x === true ? x : Array.isArray(x) ? list(x, 500).filter(own)
      : DATE.test(x?.s) ? { s: x.s, ...(DATE.test(x.e) && { e: x.e }) } : own(x?.f) ? { f: x.f, name: str(x.name, 200) || 'file', size: num(x.size) } : undefined;
    return ok === undefined ? [] : [[k, ok]];
  }));
}
function fixDb(db) {
  const props = list(db.props, 100).filter(p => own(p?.id) && p.id !== 'title' && PROP_TYPES.includes(p.type)).map(p => ({
    id: p.id, name: str(p.name, 60), type: p.type,
    ...(['select', 'multi', 'status'].includes(p.type) && { options: list(p.options, 500).filter(o => own(o?.id)).map(o => ({ id: o.id, name: str(o.name, 60), colour: COLOURS.includes(o.colour) ? o.colour : 'gray' })) }),
    ...(p.type === 'relation' && own(p.db) && { db: p.db }),
    ...(p.type === 'rollup' && { rel: id(p.rel), of: id(p.of), fn: CALCS.includes(p.fn) ? p.fn : '' }),
    ...(p.type === 'formula' && { expr: str(p.expr, 2000) }),
  }));
  const ref = x => (own(x) ? x : ''), kinds = Object.values(OPS).flat();
  const views = list(db.views, 50).filter(v => own(v?.id) && VIEW_TYPES.includes(v.type)).map(v => ({
    id: v.id, name: str(v.name, 60), type: v.type, group: ref(v.group), date: ref(v.date), ...(v.any && { any: true }),
    filters: list(v.filters, 50).filter(f => own(f?.p) && kinds.includes(f.op)).map(f => ({ p: f.p, op: f.op, v: str(f.v, 200) })),
    sort: list(v.sort, 20).filter(s => own(s?.p)).map(s => ({ p: s.p, dir: s.dir === 'down' ? 'down' : 'up' })),
    hidden: list(v.hidden, 100).filter(own),
    calc: Object.fromEntries(Object.entries(v.calc || {}).filter(([k, x]) => own(k) && CALCS.includes(x) && x)),
  }));
  if (!views.length) views.push({ id: uid(), name: 'Table', type: 'table', filters: [], sort: [], hidden: [], calc: {} });
  const templates = list(db.templates, 50).filter(x => own(x?.id)).map(x => ({ id: x.id, name: str(x.name, 200), title: str(x.title, 500), icon: ICON.test(x.icon) ? x.icon : '', vals: fixVals(x.vals), blocks: list(x.blocks, 2000).map(fixBlock).filter(Boolean) }));
  const gone = list(db.gone, 100).filter(p => own(p?.id) && PROP_TYPES.includes(p.type)).map(p => ({ ...fixDb({ props: [p], views: [] }).props[0] }));
  return { props, views, view: views.some(v => v.id === db.view) ? db.view : views[0].id, templates, ...(gone.length && { gone }) };
}
const PAGE_FLAGS = ['small', 'wide', 'locked', 'nolinks', 'kept']; // the page's own look and lock
export function fixNote(n) {
  if (!n || !id(n.id) || !Array.isArray(n.blocks)) return null;
  const blocks = n.blocks.map(fixBlock).filter(Boolean);
  const cover = str(n.cover, 80), [kind, ref] = cover.split(':');
  return newNote({
    ...(n.book && { book: { type: n.book.type === 'nonfiction' ? 'nonfiction' : 'fiction', goal: Math.max(0, num(n.book.goal)), ...(DATE.test(n.book.due) && { due: n.book.due }), ...(DATE.test(n.book.day?.d) && { day: { d: n.book.day.d, base: Math.max(0, num(n.book.day.base)) } }),
      ...Object.fromEntries(['people', 'places', 'reader'].flatMap(k => (id(n.book[k]) ? [[k, n.book[k]]] : []))) } }),
    ...(n.ch && { ch: { s: ['idea', 'draft', 'revise', 'done'].includes(n.ch.s) ? n.ch.s : 'idea', sum: str(n.ch.sum, 300), o: num(n.ch.o), ...(n.ch.part === true && { part: true }) } }),
    ...(n.tpl && typeof n.tpl === 'string' && { tpl: n.tpl.slice(0, 200) }),
    ...(n.db && typeof n.db === 'object' && { db: fixDb(n.db) }), ...(n.vals && typeof n.vals === 'object' && { vals: fixVals(n.vals) }),
    id: n.id, title: str(n.title, 500), blocks: blocks.length ? blocks : [{ t: 'text', h: '' }],
    cover: (kind === 'art' && ARTS.includes(ref)) || (kind === 'file' && id(ref)) ? cover : '',
    sticker: STICKERS.includes(n.sticker) ? n.sticker : '', icon: ICON.test(n.icon) ? n.icon : '', font: FONTS.includes(n.font) ? n.font : '', folder: id(n.folder), parent: id(n.parent), pin: !!n.pin,
    ...Object.fromEntries(PAGE_FLAGS.filter(k => n[k] === true).map(k => [k, true])),
    day: DATE.test(n.day) ? n.day : '', starter: !!n.starter, created: num(n.created), updated: num(n.updated), deleted: num(n.deleted),
  });
}
const b64 = blob => new Promise((ok, no) => { const r = new FileReader; r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
/** Sends the backup in pieces, so many photos do not need one huge string. */
export async function backup(out) {
  await out(`{"notti":1,"notes":${JSON.stringify([...notes.values()])},"files":{`);
  let first = true;
  for (const k of new Set([...notes.values()].flatMap(filesOf))) {
    const f = await getFile(k);
    if (!f) continue;
    await out(`${first ? '' : ','}${JSON.stringify(k)}:${JSON.stringify(await b64(f))}`);
    first = false;
  }
  await out('}}');
}
/** Adds notes from a backup. A newer note on this device stays. Returns how many notes came in, or -1. */
export async function restore(text) {
  let d;
  try { d = JSON.parse(text); } catch { return -1; }
  if (d?.notti !== 1 || !Array.isArray(d.notes)) return -1;
  for (const [k, v] of Object.entries(d.files || {})) {
    // Attached files are always kept as plain bytes, so a backup cannot plant a web page.
    const m = /^data:((?:image|audio|video)\/[\w.+-]+(?:;codecs=[\w.,"-]+)?|application\/octet-stream);base64,([A-Za-z0-9+/=]*)$/.exec(v);
    if (!id(k) || !m || /svg/.test(m[1])) continue;
    const blob = new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))], { type: m[1] });
    await write('files', s => s.put(blob, k));
  }
  let n = 0;
  for (const raw of d.notes) {
    const x = fixNote(raw), mine = x && notes.get(x.id);
    if (!x || (mine && mine.updated >= x.updated)) continue;
    await saveNote(x);
    n++;
  }
  await foldersToPages((Array.isArray(d.folders) ? d.folders : []).filter(f => id(f?.id)).map(f => ({ id: f.id, name: str(f.name, 60) })));
  return n;
}
