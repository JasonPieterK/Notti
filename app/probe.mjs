// Temporary: which browser setting stops when a page keeps a folder handle in its database.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdtemp } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)('playwright');
const server = createServer((q, r) => r.writeHead(200, { 'content-type': 'text/html' }).end('<p>x')).listen(0), url = `http://localhost:${server.address().port}/`;
const act = {
  write: async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('picked', { create: true }); const w = await (await d.getFileHandle('a', { create: true })).createWritable(); await w.write('x'); await w.close(); return 'wrote'; },
  keep: async () => { const h = await (await navigator.storage.getDirectory()).getDirectoryHandle('picked', { create: true }); const db = await new Promise((y, n) => { const o = indexedDB.open('a'); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onsuccess = () => y(o.result); o.onerror = () => n(o.error); }); await new Promise((y, n) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(h, 'f'); t.oncomplete = y; t.onabort = () => n(t.error); }); window.db = db; return 'kept'; },
  get: async () => { window.h = await new Promise((y, n) => { const g = db.transaction('kv').objectStore('kv').get('f'); g.onsuccess = () => y(g.result); g.onerror = () => n(g.error); }); return h.name; },
  ask: () => h.queryPermission({ mode: 'readwrite' }),
  writeKept: async () => { const w = await (await h.getFileHandle('b', { create: true })).createWritable(); await w.write('x'); await w.close(); return 'wrote'; },
};
for (const [name, start] of Object.entries({
  shell: async () => { const b = await chromium.launch(); return [await b.newContext(), b]; },
  full: async () => { const b = await chromium.launch({ channel: 'chromium' }); return [await b.newContext(), b]; },
  'shell, kept profile': async () => { const c = await chromium.launchPersistentContext(await mkdtemp('/tmp/p-')); return [c, c]; },
  'full, kept profile': async () => { const c = await chromium.launchPersistentContext(await mkdtemp('/tmp/p-'), { channel: 'chromium' }); return [c, c]; },
})) {
  let at = 'start', b;
  try { const [c, x] = await start(); b = x; const p = await c.newPage(); await p.goto(url); for (at of Object.keys(act)) console.log('PROBE', name, at, await p.evaluate(act[at])); } catch (e) { console.log('PROBE', name, at, 'FAILED', e.message.split('\n')[0]); }
  await b?.close().catch(() => {});
}
server.close();
