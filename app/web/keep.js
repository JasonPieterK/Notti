// A copy of everything as an ordinary file outside the app, so it stays when the app or the browser data is gone.
// Android: Documents/Notti. A computer: a folder the person chooses (Chrome and Edge).
import * as st from './store.js';
import { toMarkdown, dbToCsv } from './transfer.js';

const { live, titleOf } = st;
const EXT = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' };

const { prefs } = st;
const MAX = 5; // days kept
export const canPick = () => !window.Android && 'showDirectoryPicker' in window;
export const status = { at: 0, ask: false }; // ask: the browser wants a tap before the folder can be written again
let timer, dirty = false, running = null, wholeAt = 0;

/** Each installation writes its own files, so a new one never writes over the copies of an old one. */
export async function newSeries() { prefs.install = st.uid().slice(0, 4); await st.kvPut('keptFiles', {}); await st.savePrefs(); }
const name = () => `notti-${new Date().toLocaleDateString('en-CA')}-${prefs.install}.json`;
const mine = f => new RegExp(`^notti-\\d{4}-\\d\\d-\\d\\d-${prefs.install}\\.json$`).test(f);

async function folder() {
  const dir = await st.kvGet('folder');
  if (!dir) return null;
  status.ask = await dir.queryPermission({ mode: 'readwrite' }) !== 'granted';
  return status.ask ? null : dir;
}
/** Call from a tap. */
export async function pickFolder() {
  const old = await st.kvGet('folder');
  if (old && status.ask && await old.requestPermission({ mode: 'readwrite' }) === 'granted') status.ask = false;
  else { await st.kvPut('folder', await showDirectoryPicker({ mode: 'readwrite', id: 'notti' })); await st.kvPut('keptFiles', {}); status.ask = false; }
  return save();
}
export const folderName = async () => (await st.kvGet('folder'))?.name || '';

// ---- The two places a copy can go. Paths are like "notes-ab12/Trip/Packing.md".
const android = {
  read: path => Android.keepRead(path),
  async put(path, data) {
    Android.keepStart();
    if (typeof data === 'string') { for (let i = 0; i < data.length; i += 5e5) if (!Android.keepPart(data.slice(i, i + 5e5))) return false; }
    else for (let i = 0; i < data.length; i += 3e5) if (!Android.bytesPart(btoa(String.fromCharCode(...data.subarray(i, i + 3e5))))) return false;
    return Android.keepSave(path);
  },
  remove: path => Android.keepDelete(path),
  list: () => JSON.parse(Android.keepList()),
};
function onDisk(dir) {
  const into = async (path, create) => { const parts = path.split('/'), name = parts.pop(); let d = dir; for (const p of parts) d = await d.getDirectoryHandle(p, { create }); return [d, name]; };
  return {
    async read(path) { try { const [d, n] = await into(path); return await (await (await d.getFileHandle(n)).getFile()).text(); } catch (e) { if (e.name === 'NotFoundError') return null; throw e; } },
    async put(path, data) { const [d, n] = await into(path, true), out = await (await d.getFileHandle(n, { create: true })).createWritable(); await out.write(data); await out.close(); return true; },
    async remove(path) { try { const [d, n] = await into(path); await d.removeEntry(n); } catch { /* already gone */ } },
    async list() { const out = []; for await (const f of dir.keys()) out.push(f); return out; },
  };
}

// Big characters that file systems refuse become spaces.
const safe = name => name.replace(/[\/\\:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '').slice(0, 60) || 'page';
function hash(s) { let a = 0x811c9dc5; for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619); return `${s.length}.${(a >>> 0).toString(36)}`; }

/**
 * Every page as a Markdown file (a database as CSV), in folders like the page tree, readable without Notti.
 * A file that the person changed outside the app is never written over, and no file is removed because a page was deleted.
 */
async function pages(to) {
  const root = `notes-${prefs.install}`, done = await st.kvGet('keptFiles') || {}, used = new Set([`${root}/files`]), assets = new Map();
  const asset = async id => {
    const blob = await st.getFile(id);
    if (!blob) return;
    const name = `${id}.${EXT[blob.type.split(';')[0]] || 'bin'}`;
    assets.set(id, name);
    if (!done[id] && await to.put(`${root}/files/${name}`, new Uint8Array(await blob.arrayBuffer()))) done[id] = { path: name };
  };
  const add = async (n, dir, number, seen) => {
    if (seen.has(n.id)) return;
    seen.add(n.id);
    const title = (number ? `${String(number).padStart(2, '0')} ` : '') + safe(titleOf(n)), ext = n.db ? 'csv' : 'md';
    let base = `${dir}/${title}`;
    for (let k = 2; used.has(base.toLowerCase()); k++) base = `${dir}/${title} ${k}`;
    used.add(base.toLowerCase());
    for (const b of n.blocks) if (b.f) await asset(b.f);
    const up = '../'.repeat(base.split('/').length - 2);
    const text = n.db ? dbToCsv(n, st.childrenOf(n.id), { db: n.db, get: live, titleOf }) : toMarkdown(n, { get: live, titleOf, asset: id => (assets.has(id) ? `${up}files/${assets.get(id)}` : '') });
    let path = `${base}.${ext}`;
    const last = done[n.id], h = hash(text);
    if (!last || last.hash !== h || last.base !== base) {
      const there = await to.read(path);
      // Changed outside Notti: it stays, and the app's page goes beside it.
      if (there !== null && there !== text && !(last?.path === path && hash(there) === last.hash)) path = `${base} (Notti).${ext}`;
      if (await to.put(path, text)) {
        if (last && last.path !== path) { const old = await to.read(last.path); if (old !== null && hash(old) === last.hash) await to.remove(last.path); }
        done[n.id] = { path, base, hash: h };
      }
    }
    let chapter = 0;
    for (const child of st.childrenOf(n.id)) await add(child, base, child.ch && !child.ch.part ? ++chapter : 0, seen);
  };
  const seen = new Set();
  for (const n of st.alive().filter(n => !st.parentOf(n) && (!st.isBlank(n) || n.starter))) await add(n, root, 0, seen);
  await st.kvPut('keptFiles', done);
}

async function write(whole) {
  if (!st.alive().length) return false; // never replace a good copy with an empty one
  if (!prefs.install) await newSeries();
  let to = android;
  if (!window.Android) {
    const dir = await folder();
    if (!dir) return false;
    to = onDisk(dir);
  }
  await pages(to);
  // One file with everything, for "Bring back my notes". The last few days are kept.
  // It holds every photo and video, so while the person is writing it is made at most every 10 minutes.
  if (!whole && Date.now() - wholeAt < 6e5) { dirty = true; return true; }
  const parts = [];
  await st.backup(s => { parts.push(s); });
  if (!await to.put(name(), parts.join(''))) return false;
  for (const f of (await to.list()).filter(mine).sort().slice(0, -MAX)) await to.remove(f);
  wholeAt = Date.now();
  return true;
}
/** Writes the copy now. True when the file is on the disk. */
export async function save(whole = true) {
  clearTimeout(timer);
  while (running) await running;
  if (!prefs.keep) return false;
  dirty = false;
  running = write(whole).catch(e => { console.warn('keep', e.message); return false; });
  const ok = await running;
  running = null;
  if (ok) status.at = Date.now(); else dirty = true;
  return ok;
}
function soon(ms = 20000) { dirty = true; clearTimeout(timer); timer = setTimeout(() => save(false), ms); }
export function load() {
  const before = st.events.saved; // sync listens too
  st.events.saved = () => { before(); soon(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden && dirty) save(); });
  soon(3000);
}
