// Two devices and a stand-in server. Run: node app/sync.test.mjs
// The server's real access rules are tested by supabase/test.sh.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('./web/', import.meta.url), shots = process.argv[2], API = 'https://test.supabase.co';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html';
  try { const b = await readFile(new URL(p, root)); r.writeHead(200, { 'content-type': types[extname(p)] }).end(b); } catch { r.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

let seq = 0, vaultRow;
const items = new Map(), files = new Map(), sent = [];
async function fake(route) {
  const q = route.request(), u = new URL(q.url()), path = u.pathname, method = q.method();
  const reply = (body, status = 200) => route.fulfill({ status, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, contentType: 'application/json', body: Buffer.isBuffer(body) ? body : JSON.stringify(body ?? null) });
  if (method === 'OPTIONS') return reply();
  const raw = q.postDataBuffer(); sent.push(raw?.toString('latin1') || '');
  const json = () => q.postDataJSON();
  if (path === '/auth/v1/otp') return reply({});
  if (path === '/auth/v1/verify') return json().token === '123456' ? reply({ access_token: 'a', refresh_token: 'r', expires_in: 3600, user: { id: 'u1', email: json().email } }) : reply({}, 403);
  if (path === '/auth/v1/logout') return reply({});
  if (path === '/rest/v1/vaults') {
    if (method === 'GET') return reply(vaultRow ? [vaultRow] : []);
    vaultRow = method === 'POST' ? json() : undefined; return reply(null, 201);
  }
  if (path === '/rest/v1/items' && method === 'GET') return reply([...items.values()].filter(x => x.seq > +u.searchParams.get('seq').slice(3)).sort((a, b) => a.seq - b.seq).slice(0, 200));
  if (path === '/rest/v1/items') { items.clear(); return reply(); }
  if (path === '/rest/v1/rpc/push_item') {
    const { item_id: id, body: data, gone: deleted, base } = json(), old = items.get(id);
    if (base === 0 ? old : old?.seq !== base) return reply(null);
    items.set(id, { id, data, deleted, seq: ++seq }); return reply(seq);
  }
  if (path === '/storage/v1/object/list/vault') return reply([...files.keys()].map(k => ({ name: k.split('/').pop() })));
  if (path === '/storage/v1/object/vault' && method === 'DELETE') { files.clear(); return reply([]); }
  if (path.startsWith('/storage/v1/object/authenticated/vault/')) { const f = files.get(path.slice('/storage/v1/object/authenticated/vault/'.length)); return f ? reply(f) : reply({}, 404); }
  if (path.startsWith('/storage/v1/object/vault/')) { files.set(path.slice('/storage/v1/object/vault/'.length), raw); return reply({}); }
  problems.push(`unknown request ${method} ${path}`); return reply({}, 404);
}

const browser = await chromium.launch(), problems = [];
async function device() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, locale: 'en-US' });
  ctx.setDefaultTimeout(8000);
  await ctx.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: `export const SERVER = '${API}', KEY = 'public';` }));
  await ctx.route(`${API}/**`, fake);
  const p = await ctx.newPage();
  p.on('pageerror', e => problems.push(e.stack));
  await p.goto(url);
  await tap(p, 'Get started'); await tap(p, 'Skip');
  return p;
}
const tap = (p, name) => p.getByRole('button', { name, exact: true }).click();
const shot = async (p, n) => { await p.waitForTimeout(450); if (shots) await p.screenshot({ path: `${shots}/${n}.png` }); };
const field = (p, name, v) => p.locator('#layer').getByLabel(name, { exact: true }).fill(v);
const settings = async p => { await p.goto(`${url}#/settings`); };
async function signIn(p) {
  await settings(p); await tap(p, 'Sign in to sync');
  await field(p, 'Email', 'a@example.com'); await tap(p, 'Send code');
  await field(p, 'Code', '123456'); await tap(p, 'Continue');
}
const synced = async p => { await settings(p); await tap(p, 'Sync now'); await p.getByText(/Last synced/).waitFor(); await p.waitForTimeout(400); };
const read = p => p.evaluate(async () => {
  const st = await import('./store.js');
  return [...st.notes.values()].map(n => ({ id: n.id, title: n.title, deleted: !!n.deleted, text: n.blocks.map(b => st.textOf(b.h)).join('|') }));
});
const write = (p, note) => p.evaluate(async note => {
  const st = await import('./store.js');
  const n = st.notes.get(note.id) || st.newNote({ id: note.id });
  await st.saveNote({ ...n, title: note.title ?? n.title, blocks: note.blocks || n.blocks, updated: Date.now(), ...note.more });
}, note);
const step = async (name, f) => { try { await f(); console.log('ok  ', name); } catch (e) { console.error('FAIL', name); console.error(e.message, problems.join('\n')); throw e; } };

try {
  let a, b, recovery;
  await step('first device signs in and makes a password', async () => {
    a = await device();
    await write(a, { id: 'n1', title: 'Secret plan', blocks: [{ t: 'text', h: 'meet at noon' }, { t: 'photo', f: 'f1', cap: '' }] });
    await a.evaluate(async () => (await import('./store.js')).putFile('f1', new Blob(['PHOTOBYTES'], { type: 'image/webp' })));
    await settings(a); await shot(a, 's1-settings');
    await signIn(a);
    await field(a, 'Sync password', 'short'); await field(a, 'Type it again', 'short'); await tap(a, 'Continue');
    await a.getByText('Use at least 10 characters.').waitFor();
    await field(a, 'Sync password', 'correct horse 42'); await field(a, 'Type it again', 'correct horse 42'); await shot(a, 's2-password'); await tap(a, 'Continue');
    recovery = await a.locator('.key').innerText(); await shot(a, 's3-recovery');
    assert.match(recovery, /^([2-9A-Z]{4}-){5}[2-9A-Z]{4}$/);
    await tap(a, 'I saved it');
    await a.getByText(/Last synced/).waitFor(); await shot(a, 's4-on');
    assert.equal(items.size, 1); assert.equal(files.size, 1);
  });
  await step('nothing readable reaches the server', async () => {
    const all = sent.join('\n') + [...files.values()].join('') + JSON.stringify([...items.values(), vaultRow]);
    for (const word of ['Secret plan', 'meet at noon', 'PHOTOBYTES', 'image/webp', 'correct horse 42', recovery.replaceAll('-', '')]) assert.ok(!all.includes(word), word);
  });
  await step('second device: wrong password refused, recovery key opens', async () => {
    b = await device(); await signIn(b);
    await field(b, 'Sync password', 'not the password'); await tap(b, 'Open my pages');
    await b.getByText('Wrong password or key.').waitFor();
    await tap(b, 'Use recovery key'); await field(b, 'Recovery key', recovery.toLowerCase()); await tap(b, 'Open my pages');
    await b.getByText(/Last synced/).waitFor(); await b.waitForTimeout(500);
    assert.deepEqual((await read(b)).find(n => n.id === 'n1'), { id: 'n1', title: 'Secret plan', deleted: false, text: 'meet at noon|' });
    assert.equal(await b.evaluate(async () => (await (await import('./store.js')).getFile('f1')).text()), 'PHOTOBYTES');
  });
  await step('a change travels both ways', async () => {
    await write(b, { id: 'n1', title: 'Plan B' }); await synced(b); await synced(a);
    assert.equal((await read(a)).find(n => n.id === 'n1').title, 'Plan B');
    await write(a, { id: 'n2', title: 'From A' }); await synced(a); await synced(b);
    assert.equal((await read(b)).length, 2);
  });
  await step('changed on both while offline: both kept', async () => {
    await a.context().setOffline(true);
    await write(a, { id: 'n1', blocks: [{ t: 'text', h: 'written on A' }] });
    await a.waitForTimeout(50);
    await write(b, { id: 'n1', blocks: [{ t: 'text', h: 'written on B' }] });
    await synced(b);
    await a.context().setOffline(false); await synced(a); await synced(a); await synced(b);
    for (const p of [a, b]) {
      const n = await read(p);
      assert.equal(n.length, 3, JSON.stringify(n));
      assert.equal(n.find(x => x.id === 'n1').text, 'written on B');
      assert.equal(n.find(x => x.title === 'Plan B (conflict)').text, 'written on A');
    }
  });
  await step('open page follows the other device', async () => {
    await b.goto(`${url}#/n/n2`); await b.locator('.title').waitFor();
    await write(a, { id: 'n2', title: 'Renamed on A' }); await synced(a);
    await b.evaluate(async () => (await import('./sync.js')).run());
    await b.waitForFunction(() => document.querySelector('.title')?.value === 'Renamed on A' || document.querySelector('.title')?.textContent === 'Renamed on A');
  });
  await step('delete forever travels; a later edit wins over a delete', async () => {
    await a.evaluate(async () => (await import('./store.js')).erase('n2')); await synced(a); await synced(b);
    assert.ok(!(await read(b)).some(n => n.id === 'n2'));
    await write(b, { id: 'n3', title: 'Keep me' }); await synced(b); await synced(a);
    await a.evaluate(async () => (await import('./store.js')).erase('n3'));
    await write(b, { id: 'n3', title: 'Keep me, edited' }); await synced(b); await synced(a);
    assert.equal((await read(a)).find(n => n.id === 'n3')?.title, 'Keep me, edited');
  });
  await step('a delete does not come back on the device that made it', async () => {
    await write(a, { id: 'n4', title: 'Short lived' }); await synced(a);
    await a.evaluate(async () => (await import('./store.js')).erase('n4')); await synced(a); await synced(b);
    for (const p of [a, b]) assert.ok(!(await read(p)).some(n => n.id === 'n4'));
  });
  await step('delete synced data empties the server; the other device stops', async () => {
    await settings(a); await tap(a, 'Delete synced data'); await a.locator('#layer').getByRole('button', { name: 'Delete synced data', exact: true }).click();
    await a.getByRole('button', { name: 'Sign in to sync' }).waitFor();
    assert.equal(items.size, 0); assert.equal(files.size, 0); assert.equal(vaultRow, undefined);
    assert.ok((await read(a)).length >= 3);
    // The other device notices and signs out; it does not upload again.
    await write(b, { id: 'n5', title: 'After the wipe' });
    await settings(b); await b.evaluate(async () => (await import('./sync.js')).run());
    await b.getByRole('button', { name: 'Sign in to sync' }).waitFor();
    assert.equal(items.size, 0); assert.ok((await read(b)).length >= 4);
  });
  await step('sign out keeps pages', async () => {
    const c = await device(); await write(c, { id: 'n6', title: 'Mine' }); await signIn(c);
    await field(c, 'Sync password', 'correct horse 42'); await field(c, 'Type it again', 'correct horse 42'); await tap(c, 'Continue'); await tap(c, 'I saved it');
    await c.getByText(/Last synced/).waitFor();
    await tap(c, 'Sign out'); await c.locator('#layer').getByRole('button', { name: 'Sign out', exact: true }).click();
    await c.getByRole('button', { name: 'Sign in to sync' }).waitFor();
    assert.ok((await read(c)).some(n => n.id === 'n6'));
  });
  assert.deepEqual(problems, []);
  console.log('sync ok');
} finally { await browser.close(); server.close(); }
