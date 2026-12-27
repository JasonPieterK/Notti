// Notes on this device (IndexedDB) and the Rust search core.
import { t } from './i18n.js';

export const ARTS = ['shopping', 'plant', 'trip', 'cat', 'rain', 'recipe', 'study', 'idea'];
export const STICKERS = ['egg', 'star', 'heart', 'leaf'];
export const TYPES = ['text', 'h', 'todo', 'ul', 'ol', 'quote'];
export const notes = new Map();
export const prefs = { lang: '', sort: 'updated', folders: [], intro: false, tip: false, ob: null };
export const events = { failed: () => {} };
export const uid = () => crypto.randomUUID();
export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

let db, core;
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const write = (store, fn) => new Promise((ok, no) => {
  const tx = db.transaction(store, 'readwrite');
  fn(tx.objectStore(store));
  tx.oncomplete = ok;
  tx.onabort = tx.onerror = () => no(tx.error);
}).catch(e => { console.error(e); events.failed(); throw e; });

export async function load() {
  const open = indexedDB.open('notti', 1);
  open.onupgradeneeded = () => ['notes', 'files', 'kv'].forEach(s => open.result.createObjectStore(s));
  db = await req(open);
  navigator.storage?.persist?.();
  core = (await WebAssembly.instantiate(await (await fetch('core.wasm')).arrayBuffer())).instance.exports;
  Object.assign(prefs, await req(db.transaction('kv').objectStore('kv').get('prefs')));
  for (const n of await req(db.transaction('notes').objectStore('notes').getAll())) notes.set(n.id, n);
  const old = Date.now() - 30 * 864e5;
  for (const n of [...notes.values()]) if (n.deleted && n.deleted < old) await erase(n.id);
  notes.forEach(index);
  dropUnusedFiles();
}
export const savePrefs = () => write('kv', s => s.put({ ...prefs }, 'prefs')).catch(() => {});

export function newNote(x = {}) {
  const now = Date.now();
  return { id: uid(), title: '', blocks: [{ t: 'text', h: '' }], cover: '', sticker: '', folder: '', parent: '', pin: false, day: '', starter: false, created: now, updated: now, deleted: 0, ...x };
}
export async function saveNote(n) {
  notes.set(n.id, n);
  index(n);
  await write('notes', s => s.put(n, n.id));
}
export async function erase(id) {
  notes.delete(id);
  call('remove', id);
  await write('notes', s => s.delete(id));
}
export async function eraseAll() {
  for (const s of ['notes', 'files']) await write(s, x => x.clear());
  for (const id of notes.keys()) call('remove', id);
  notes.clear();
  prefs.folders = [];
  await savePrefs();
}

// ---- Search core. Strings go in and out as UTF-8 bytes.
function call(fn, text) {
  const b = new TextEncoder().encode(text), p = core.alloc(b.length);
  new Uint8Array(core.memory.buffer, p, b.length).set(b);
  return core[fn](p, b.length);
}
function index(n) {
  if (n.deleted) call('remove', n.id);
  else call('put', JSON.stringify({ id: n.id, title: n.title, tags: tagsOf(n).join(' '), body: plain(n) }));
}
export function search(q) {
  const r = BigInt.asUintN(64, call('search', q)), p = Number(r & 0xffffffffn), len = Number(r >> 32n);
  const out = JSON.parse(new TextDecoder().decode(new Uint8Array(core.memory.buffer, p, len)));
  core.release(p, len);
  return out;
}

// ---- Reading a note
const box = document.createElement('template');
export const textOf = html => { box.innerHTML = html || ''; return box.content.textContent; };
export function plain(n) {
  return n.blocks.map(b => b.t === 'table' ? b.r.map(r => r.map(textOf).join(' ')).join('\n') : TYPES.includes(b.t) ? textOf(b.h) : '').filter(x => x.trim()).join('\n');
}
/** The note as text for other apps. */
export function asText(n) {
  let k = 0;
  return [n.title, '', ...n.blocks.map(b => {
    k = b.t === 'ol' ? k + 1 : 0;
    if (b.t === 'table') return b.r.map(r => r.map(textOf).join(' | ')).join('\n');
    if (b.t === 'page') return titleOf(notes.get(b.n));
    return ({ todo: b.done ? '☑ ' : '☐ ', ul: '• ', ol: k + '. ' }[b.t] || '') + textOf(b.h);
  })].join('\n').trim();
}
export const titleOf = n => n ? n.title.trim() || plain(n).split('\n')[0].slice(0, 80) || t('untitled') : t('untitled');
export const tagsOf = n => [...new Set([...plain(n).matchAll(/(?:^|\s)#([\p{L}\p{N}_-]*\p{L}[\p{L}\p{N}_-]*)/gu)].map(m => m[1].toLowerCase()))];
export const alive = () => [...notes.values()].filter(n => !n.deleted);
export const parentOf = n => { const p = notes.get(n.parent); return p && !p.deleted ? p : null; };
export const isBlank = n => !n.cover && !n.sticker && (!n.title.trim() || !!n.day) && !plain(n).trim() && n.blocks.every(b => TYPES.includes(b.t) || b.t === 'hr' || b.t === 'table');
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
const filesOf = n => [...n.blocks.map(b => b.f), n.cover.startsWith('file:') && n.cover.slice(5)].filter(Boolean);
async function dropUnusedFiles() {
  const used = new Set([...notes.values()].flatMap(filesOf));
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
  const walk = node => [...node.childNodes].map(c => {
    if (c.nodeType === 3) return esc(c.data).replace(/&#39;/g, "'").replace(/\u200b/g, '');
    if (c.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(c.tagName)) return '';
    const inner = walk(c);
    if (c.tagName === 'BR') return '<br>';
    if (c.tagName === 'A' && ID.test(c.dataset.note || '')) return `<a data-note="${c.dataset.note}" contenteditable="false">${inner}</a>`;
    const tag = KEEP[c.tagName];
    return tag && inner ? `<${tag}>${inner}</${tag}>` : inner;
  }).join('');
  return walk(new DOMParser().parseFromString(`<body>${html}`, 'text/html').body);
}

// ---- Backup file
const ID = /^[\w-]{1,64}$/;
const str = (x, max = 1e5) => typeof x === 'string' ? x.slice(0, max) : '';
const id = x => ID.test(x) ? x : '';
const num = x => Number.isFinite(x) ? x : 0;
export function fixDrawing(d) {
  return { s: (Array.isArray(d?.s) ? d.s : []).slice(0, 5000).map(s => ({ k: ['pen', 'marker', 'hl', 'pencil'].includes(s?.k) ? s.k : 'pen', c: /^#[0-9a-f]{6}$/i.test(s?.c) ? s.c : '#1F1A10', p: (Array.isArray(s?.p) ? s.p : []).map(num) })).filter(s => s.p.length > 1) };
}
function fixBlock(b) {
  if (TYPES.includes(b?.t)) return { t: b.t, h: clean(str(b.h)), ...(b.t === 'todo' && b.done ? { done: true } : {}) };
  if (b?.t === 'hr') return { t: 'hr' };
  if (b?.t === 'page' && id(b.n)) return { t: 'page', n: b.n };
  if ((b?.t === 'photo' || b?.t === 'audio') && id(b.f)) return { t: b.t, f: b.f };
  if (b?.t === 'draw') return { t: 'draw', d: fixDrawing(b.d) };
  if (b?.t === 'table' && Array.isArray(b.r) && b.r.length) {
    const w = Math.max(1, ...b.r.map(r => Array.isArray(r) ? r.length : 0));
    return { t: 'table', r: b.r.map(r => Array.from({ length: w }, (_, i) => clean(str(r?.[i])))) };
  }
  return null;
}
export function fixNote(n) {
  if (!n || !id(n.id) || !Array.isArray(n.blocks)) return null;
  const blocks = n.blocks.map(fixBlock).filter(Boolean);
  const cover = str(n.cover, 80), [kind, ref] = cover.split(':');
  return newNote({
    id: n.id, title: str(n.title, 500), blocks: blocks.length ? blocks : [{ t: 'text', h: '' }],
    cover: (kind === 'art' && ARTS.includes(ref)) || (kind === 'file' && id(ref)) ? cover : '',
    sticker: STICKERS.includes(n.sticker) ? n.sticker : '', folder: id(n.folder), parent: id(n.parent), pin: !!n.pin,
    day: /^\d{4}-\d\d-\d\d$/.test(n.day) ? n.day : '', starter: !!n.starter, created: num(n.created), updated: num(n.updated), deleted: num(n.deleted),
  });
}
const b64 = blob => new Promise((ok, no) => { const r = new FileReader; r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
/** Sends the backup in pieces, so many photos do not need one huge string. */
export async function backup(out) {
  await out(`{"notti":1,"folders":${JSON.stringify(prefs.folders)},"notes":${JSON.stringify([...notes.values()])},"files":{`);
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
    const m = /^data:((?:image|audio|video)\/[\w.+-]+(?:;codecs=[\w.,"-]+)?);base64,([A-Za-z0-9+/=]*)$/.exec(v);
    if (!id(k) || !m || /svg/.test(m[1])) continue;
    const blob = new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))], { type: m[1] });
    await write('files', s => s.put(blob, k));
  }
  for (const f of Array.isArray(d.folders) ? d.folders : []) if (id(f?.id) && !prefs.folders.some(x => x.id === f.id)) prefs.folders.push({ id: f.id, name: str(f.name, 60) });
  await savePrefs();
  let n = 0;
  for (const raw of d.notes) {
    const x = fixNote(raw), mine = x && notes.get(x.id);
    if (!x || (mine && mine.updated >= x.updated)) continue;
    await saveNote(x);
    n++;
  }
  return n;
}
