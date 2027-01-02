// Two devices and the real sync server. Run: node app/sync.test.mjs   (PHP_IMAGE=php:7.2-cli to test on PHP 7.2)
import { createServer } from 'node:http';
import { readFile, writeFile, copyFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { spawn, execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { extname } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('./web/', import.meta.url), shots = process.argv[2];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html';
  try { let b = await readFile(new URL(p, root)); if (p === 'index.html') b = String(b).replace(/connect-src 'self'[^;]*;/, `connect-src 'self' ${API};`); r.writeHead(200, { 'content-type': types[extname(p)] }).end(b); } catch { r.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

// The real server code, in a folder of its own, with emails written to a file instead of sent.
const box = await mkdtemp(join(tmpdir(), 'notti-'));
await copyFile(new URL('../server/index.php', import.meta.url), join(box, 'index.php'));
// A stand-in for Google and GitHub. The code says who is signing in: "a", "new" or "unchecked" (address not verified).
const people = createServer(async (q, r) => {
  let body = ''; for await (const c of q) body += c;
  const who = new URLSearchParams(body).get('code') || (q.headers.authorization || '').slice(7);
  const email = `${who}@example.com`, verified = who !== 'unchecked';
  const jwt = `x.${Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'gid', sub: `g-${who}`, exp: Date.now() / 1000 + 600, email, email_verified: verified })).toString('base64url')}.x`;
  const out = q.url === '/google' ? { id_token: jwt } : q.url === '/github' ? { access_token: who }
    : q.url === '/api/user' ? { id: `h-${who}` } : [{ email, primary: true, verified }];
  r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(out));
}).listen(0);
const P = `http://127.0.0.1:${people.address().port}`;
await writeFile(join(box, 'config.php'), `<?php return ['data' => __DIR__ . '/data', 'google_id' => 'gid', 'google_secret' => 's', 'github_id' => 'hid', 'github_secret' => 's', 'web' => ['${url}'],
  'endpoints' => ['google_auth' => '${P}/auth', 'google_token' => '${P}/google', 'github_auth' => '${P}/auth', 'github_token' => '${P}/github', 'github_api' => '${P}/api']];`);
const PHP = process.env.PHP_IMAGE; // such as php:7.2-cli, to test with Docker
const port = await new Promise(ok => { const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const args = ['-d', `sendmail_path=cat >> ${PHP ? '/srv' : box}/mail.txt`, '-S', `127.0.0.1:${port}`, `${PHP ? '/srv' : box}/index.php`];
const name = `notti-test-${port}`;
const php = PHP ? spawn('docker', ['run', '--rm', '--user', `${process.getuid()}:${process.getgid()}`, '--name', name, '--network', 'host', '-v', `${box}:/srv`, PHP, 'php', ...args], { stdio: 'ignore' }) : spawn('php', args, { stdio: 'ignore' });
const API = `http://127.0.0.1:${port}`;
for (let i = 0; ; i++) { try { await fetch(API); break; } catch (e) { if (i > 100) throw e; await new Promise(ok => setTimeout(ok, 100)); } }
const sql = q => { const db = new DatabaseSync(join(box, 'data/notti.db'), { readOnly: true, timeout: 5000 }); try { return db.prepare(q).all(); } finally { db.close(); } };
const sql0 = async q => { const db = new DatabaseSync(join(box, 'data/notti.db'), { timeout: 5000 }); try { db.exec(q); } finally { db.close(); } };
const count = table => sql(`SELECT COUNT(*) AS n FROM ${table}`)[0].n;
const stored = async () => (await Promise.all((await readdir(join(box, 'data'), { recursive: true, withFileTypes: true })).filter(f => f.isFile()).map(f => readFile(join(f.parentPath, f.name), 'latin1')))).join('\n');
const uploads = async () => (await readdir(join(box, 'data/files'), { recursive: true, withFileTypes: true })).filter(f => f.isFile()).length;
const code = async () => (await readFile(join(box, 'mail.txt'), 'utf8')).match(/code is (\d{6})/g).at(-1).slice(-6);
const sent = [];

const browser = await chromium.launch(), problems = [];
async function device() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, locale: 'en-US', reducedMotion: 'reduce' });
  ctx.setDefaultTimeout(8000);
  await ctx.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: `export const SERVER = '${API}', TERMS = 'REPLACE_ME_TERMS_URL';` }));
  ctx.on('request', q => sent.push(q.postDataBuffer()?.toString('latin1') || ''));
  const p = await ctx.newPage();
  p.on('pageerror', e => problems.push(e.stack));
  await p.goto(url);
  await tap(p, 'Get started'); await tap(p, 'Skip'); await p.locator('.home .top').waitFor(); await p.waitForTimeout(500);
  await p.evaluate(async () => { const st = await import('./store.js'); for (const n of [...st.notes.values()]) await st.erase(n.id); }); // the counts here are without the starter pages
  return p;
}
const tap = (p, name) => p.getByRole('button', { name, exact: true }).click();
const shot = async (p, n) => { await p.waitForTimeout(450); if (shots) await p.screenshot({ path: `${shots}/${n}.png` }); };
const field = (p, name, v) => p.locator('#layer').getByLabel(name, { exact: true }).fill(v);
const settings = async p => { await p.goto(`${url}#/settings/you`); };
async function signIn(p) {
  await settings(p); await tap(p, 'Sign in to sync');
  await field(p, 'Email', 'a@example.com'); await tap(p, 'Send code');
  await p.locator('#layer').getByLabel('Code', { exact: true }).waitFor(); await field(p, 'Code', await code()); await tap(p, 'Continue');
  await p.locator('#layer').getByText(/Create your account|The password that locks|Make a password/).first().waitFor();
  if (await p.getByLabel('Birth date').isVisible()) { await field(p, 'Birth date', '1990-05-04'); await p.getByText('I agree to the terms of use').click(); await shot(p, 's1b-age'); await tap(p, 'Create account'); }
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

// The page may only talk to the server it is configured for.
const { SERVER } = await import('./web/config.js');
assert.ok((await readFile(new URL('index.html', root), 'utf8')).includes(`connect-src 'self' ${new URL(SERVER).origin};`), 'connect-src in index.html');

try {
  let a, b, recovery, second;
  await step('first device signs in and makes a password', async () => {
    a = await device();
    await write(a, { id: 'n1', title: 'Secret plan', blocks: [{ t: 'text', h: 'meet at noon' }, { t: 'photo', f: 'f1', cap: '' }] });
    await a.evaluate(async () => (await import('./store.js')).putFile('f1', new Blob(['PHOTOBYTES'], { type: 'image/webp' })));
    await settings(a); await shot(a, 's1-settings');
    await signIn(a);
    await field(a, 'Password', 'short'); await field(a, 'Type it again', 'short'); await tap(a, 'Continue');
    await a.getByText('Use at least 10 characters.').waitFor();
    await field(a, 'Password', 'correct horse 42'); await field(a, 'Type it again', 'correct horse 42'); await shot(a, 's2-password'); await tap(a, 'Continue');
    recovery = await a.locator('.key').innerText(); await shot(a, 's3-recovery');
    assert.match(recovery, /^([2-9A-Z]{4}-){5}[2-9A-Z]{4}$/);
    await tap(a, 'I saved it');
    await a.getByText(/Last synced/).waitFor(); await shot(a, 's4-on');
    assert.equal(count('items'), 2); assert.equal(await uploads(), 1); // the page, and the settings
  });
  await step('nothing readable reaches the server', async () => {
    const all = sent.join('\n') + await stored();
    for (const word of ['Secret plan', 'meet at noon', 'PHOTOBYTES', 'image/webp', 'correct horse 42', recovery.replaceAll('-', '')]) assert.ok(!all.includes(word), word);
  });
  await step('second device: wrong password refused, recovery key opens', async () => {
    b = await device(); await signIn(b);
    await field(b, 'Password', 'not the password'); await tap(b, 'Open my pages');
    await b.getByText('Wrong password or key.').waitFor();
    await tap(b, 'Use recovery key'); await field(b, 'Recovery key', recovery.toLowerCase()); await tap(b, 'Open my pages');
    await b.getByText('Set a new password').waitFor(); await b.locator('#layer').getByLabel('Close').last().click(); // keep the old one
    await settings(b); await b.getByText(/Last synced/).waitFor(); await b.waitForTimeout(500);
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
    assert.equal((await read(b)).find(n => n.id === 'n2').deleted, true); // it waits in Trash there
    await synced(b); await synced(a); assert.ok(!(await read(a)).some(n => n.id === 'n2'));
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
  await step('settings follow', async () => {
    await a.evaluate(async () => { const st = await import('./store.js'); st.prefs.author = 'A. Writer'; await st.savePrefs(); });
    await synced(a); await synced(b);
    assert.equal(await b.evaluate(async () => (await import('./store.js')).prefs.author), 'A. Writer');
  });
  await step('page history follows', async () => {
    await write(a, { id: 'n6', title: 'Old name' }); await write(a, { id: 'n6', title: 'New name' }); await synced(a); await synced(b);
    assert.equal(await b.evaluate(async () => (await (await import('./store.js')).versions('n6'))[0]?.title), 'Old name');
  });
  await step('delete synced data empties the server; the other device stops', async () => {
    await settings(a); await tap(a, 'Delete synced data'); await a.locator('#layer').getByRole('button', { name: 'Delete synced data', exact: true }).click();
    await a.getByRole('button', { name: 'Sign in to sync' }).waitFor();
    assert.equal(count('items'), 0); assert.equal(await uploads(), 0); assert.equal(count('vaults'), 0);
    assert.ok((await read(a)).length >= 3);
    // The other device notices and signs out; it does not upload again.
    await write(b, { id: 'n5', title: 'After the wipe' });
    await settings(b); await b.evaluate(async () => (await import('./sync.js')).run());
    await b.getByRole('button', { name: 'Sign in to sync' }).waitFor();
    assert.equal(count('items'), 0); assert.ok((await read(b)).length >= 4);
  });
  await step('sign out keeps pages', async () => {
    const c = await device(); await write(c, { id: 'n6', title: 'Mine' }); await signIn(c);
    await field(c, 'Password', 'correct horse 42'); await field(c, 'Type it again', 'correct horse 42'); await tap(c, 'Continue');
    second = await c.locator('.key').innerText(); await tap(c, 'I saved it');
    await c.getByText(/Last synced/).waitFor();
    await tap(c, 'Sign out'); await c.locator('#layer').getByRole('button', { name: 'Sign out', exact: true }).click();
    await c.getByRole('button', { name: 'Sign in to sync' }).waitFor();
    assert.ok((await read(c)).some(n => n.id === 'n6'));
  });
  await step('server rules: codes, other people, paths, size', async () => {
    const api = async (path, { token, json, raw, method = 'POST', headers = {} } = {}) => {
      const r = await fetch(API + path, { method, headers: { ...(token && { authorization: `Bearer ${token}` }), ...headers }, body: raw ?? (json && JSON.stringify(json)) });
      const bytes = Buffer.from(await r.arrayBuffer());
      return { status: r.status, body: r.headers.get('content-type') === 'application/json' && bytes.length ? JSON.parse(bytes) : bytes };
    };
    const ask = email => api('/auth/v1/otp', { json: { email } });
    const signIn = async email => {
      await ask(email);
      const r = await api('/auth/v1/verify', { json: { email, token: await code() } });
      return r.status === 200 ? r.body : (await api('/auth/v1/signup', { json: { ticket: r.body.ticket, birth: '1990-05-04', terms: true } })).body;
    };
    await ask('c@example.com');
    const right = await code(), wrong = right === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) assert.equal((await api('/auth/v1/verify', { json: { email: 'c@example.com', token: wrong } })).status, 403);
    assert.equal((await api('/auth/v1/verify', { json: { email: 'c@example.com', token: right } })).status, 403, 'no more tries after five');
    for (let i = 0; i < 4; i++) assert.equal((await ask('c@example.com')).status, 200);
    assert.equal((await ask('c@example.com')).status, 429, 'too many emails');
    assert.equal((await ask('a@example.com\r\nBcc: x@example.com')).status, 400);
    const one = await signIn('one@example.com'), two = await signIn('two@example.com');
    const as = (who, path, more) => api(path, { token: who.access_token, ...more });
    const push = (who, body, base) => as(who, '/rest/v1/rpc/push_item', { json: { item_id: 'p1', body, gone: false, base } });
    const seq = (await push(one, 'first', 0)).body;
    assert.ok(seq > 0);
    assert.equal((await push(one, 'again', 0)).body, null);
    assert.equal((await push(one, 'stale', seq - 1)).body, null);
    assert.ok((await push(one, 'second', seq)).body > seq);
    assert.deepEqual((await as(two, '/rest/v1/items?seq=gt.0', { method: 'GET' })).body, []);
    await as(two, `/rest/v1/items?user_id=eq.${one.user.id}`, { method: 'DELETE' });
    assert.equal((await as(one, '/rest/v1/items?seq=gt.0', { method: 'GET' })).body[0].data, 'second');
    const file = `/storage/v1/object/vault/${one.user.id}/f9`;
    assert.equal((await as(one, file, { raw: 'sealed' })).status, 200);
    assert.equal((await as(one, file, { raw: 'other' })).status, 409);
    assert.equal(String((await as(one, `/storage/v1/object/authenticated/vault/${one.user.id}/f9`, { method: 'GET' })).body), 'sealed');
    assert.equal((await as(two, `/storage/v1/object/authenticated/vault/${one.user.id}/f9`, { method: 'GET' })).status, 403);
    assert.equal((await as(two, file, { raw: 'x' })).status, 403);
    assert.equal((await as(two, '/storage/v1/object/vault', { method: 'DELETE', json: { prefixes: [`${one.user.id}/f9`] } })).status, 403);
    assert.equal((await as(two, '/storage/v1/object/vault', { method: 'DELETE', json: { prefixes: [`${two.user.id}/../${one.user.id}/f9`] } })).status, 400);
    for (const bad of ['..', '.htaccess', '%2e%2e/x']) assert.notEqual((await as(one, `/storage/v1/object/vault/${one.user.id}/${bad}`, { raw: 'x' })).status, 200, bad);
    assert.equal((await api('/rest/v1/items?seq=gt.0', { method: 'GET' })).status, 401);
    assert.equal((await as(one, '/auth/v1/logout')).status, 200);
    assert.equal((await as(one, '/rest/v1/items?seq=gt.0', { method: 'GET' })).status, 401);
    assert.equal((await api('/auth/v1/token', { json: { refresh_token: two.refresh_token } })).status, 200);
  });
  await step('one password signs in and opens; forgot it: code and recovery key', async () => {
    await sql0('DELETE FROM sends');
    const d = await device(); await settings(d); await tap(d, 'Sign in to sync');
    await d.getByRole('button', { name: 'Continue with Google', exact: true }).waitFor(); await shot(d, 's5-providers');
    await tap(d, 'Use a password instead');
    await field(d, 'Email', 'a@example.com'); await field(d, 'Password', 'wrong password'); await tap(d, 'Sign in');
    await d.getByText(/Wrong email or password/).waitFor();
    await field(d, 'Password', 'correct horse 42'); await tap(d, 'Sign in');
    await d.getByText(/Last synced/).waitFor();
    const e = await device(); await settings(e); await tap(e, 'Sign in to sync'); await tap(e, 'Use a password instead'); await tap(e, 'Forgot password?');
    await field(e, 'Email', 'a@example.com'); await tap(e, 'Send code');
    await e.locator('#layer').getByLabel('Code', { exact: true }).waitFor(); await field(e, 'Code', await code()); await tap(e, 'Continue');
    await field(e, 'Recovery key', second); await tap(e, 'Open my pages');
    await field(e, 'Password', 'brand new pass'); await field(e, 'Type it again', 'brand new pass'); await tap(e, 'Continue');
    await e.getByText(/Last synced/).waitFor();
    await settings(d); await d.evaluate(async () => (await import('./sync.js')).run());
    await d.getByRole('button', { name: 'Sign in to sync' }).waitFor(); // signed out by the reset
    await tap(d, 'Sign in to sync'); await tap(d, 'Use a password instead');
    await field(d, 'Email', 'a@example.com'); await field(d, 'Password', 'correct horse 42'); await tap(d, 'Sign in');
    await d.getByText(/Wrong email or password/).waitFor();
    await field(d, 'Password', 'brand new pass'); await tap(d, 'Sign in'); await d.getByText(/Last synced/).waitFor();
  });
  await step('Google and GitHub: linked by checked email, one-time code, only with the secret', async () => {
    await sql0('DELETE FROM sends');
    const { createHash } = await import('node:crypto');
    const verifier = 'v'.repeat(43), challenge = createHash('sha256').update(verifier).digest('base64url');
    const go = async (p, providerCode, to = 'notti://auth') => {
      const start = await fetch(`${API}/auth/v1/oauth/${p}?challenge=${challenge}&to=${encodeURIComponent(to)}`, { redirect: 'manual' });
      if (start.status !== 302) return { status: start.status };
      const state = new URL(start.headers.get('location')).searchParams.get('state');
      const cookie = start.headers.get('set-cookie').split(';')[0];
      const url = `${API}/auth/v1/oauth/${p}/callback?state=${state}&code=${providerCode}`;
      assert.equal((await fetch(url, { redirect: 'manual' })).status, 400, 'another browser');
      const end = await fetch(url, { redirect: 'manual', headers: { cookie } });
      assert.equal((await fetch(url, { redirect: 'manual', headers: { cookie } })).status, 400, 'state used twice');
      return Object.fromEntries(new URL(end.headers.get('location')).searchParams);
    };
    const swap = async (code, v = verifier) => { const r = await fetch(`${API}/auth/v1/oauth/exchange`, { method: 'POST', body: JSON.stringify({ code, verifier: v }) }); return { status: r.status, body: await r.json() }; };
    const before = count('users'), mine = sql("SELECT id FROM users WHERE email = 'a@example.com'")[0].id;
    const post = async (path, json) => { const r = await fetch(API + path, { method: 'POST', body: JSON.stringify(json) }); return { status: r.status, body: await r.json() }; };
    for (const p of ['google', 'github']) {
      const { code: c } = await go(p, 'a');
      assert.equal((await swap(c, 'x'.repeat(43))).status, 403);
      const first = await swap(c);
      assert.equal(first.status, 428); assert.equal(first.body.need, 'link', 'an emailed code decides');
      const got = await post('/auth/v1/link', { ticket: first.body.ticket, code: await code() });
      assert.equal(got.status, 200); assert.equal(got.body.user.id, mine, 'same email, same account');
      assert.equal((await swap(c)).status, 403, 'code used twice');
    }
    assert.equal(count('users'), before); assert.equal(count('identities'), 2);
    assert.deepEqual(await go('google', 'unchecked'), { error: 'noemail' });
    assert.deepEqual(await go('github', 'unchecked'), { error: 'noemail' });
    assert.equal((await go('google', 'a', 'https://evil.example/')).status, 400);
    assert.equal((await swap((await go('google', 'a')).code)).body.user.id, mine, 'linked now: no code');
    const ask = await swap((await go('github', 'new')).code);
    assert.equal(ask.body.need, 'signup');
    const fresh = await post('/auth/v1/signup', { ticket: ask.body.ticket, birth: '1990-05-04', terms: true });
    assert.equal(fresh.body.user.email, 'new@example.com'); assert.equal(count('users'), before + 1);
  });
  assert.deepEqual(problems, []);
  console.log('sync ok');
} finally {
  await browser.close(); people.close(); server.close(); server.closeAllConnections();
  if (PHP) execFileSync('docker', ['rm', '-f', name], { stdio: 'ignore' });
  php.kill();
  await rm(box, { recursive: true, force: true });
}
