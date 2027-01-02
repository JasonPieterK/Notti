// Accounts: the real server over HTTP, and the real account screens without a browser. Run: node app/account.test.mjs
import { createServer, request } from 'node:http';
import { createHash, createHmac } from 'node:crypto';
import { readFile, writeFile, copyFile, mkdir, mkdtemp, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';

const DAY = 86400, now = () => Math.floor(Date.now() / 1000);
const sha = x => createHash('sha256').update(x).digest('hex');
const box = await mkdtemp(join(tmpdir(), 'notti-account-')); // left for the system to clear
await copyFile(new URL('../server/index.php', import.meta.url), join(box, 'index.php'));
const people = createServer(async (q, r) => {
  let body = ''; for await (const c of q) body += c;
  const who = new URLSearchParams(body).get('code');
  const jwt = `x.${Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'gid', sub: `g-${who}`, exp: now() + 600, email: `${who}@example.com`, email_verified: true })).toString('base64url')}.x`;
  r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id_token: jwt }));
}).listen(0);
const P = `http://127.0.0.1:${people.address().port}`;
await writeFile(join(box, 'config.php'), `<?php return ['data' => __DIR__ . '/data', 'google_id' => 'gid', 'google_secret' => 's', 'endpoints' => ['google_auth' => '${P}/auth', 'google_token' => '${P}/google']];`);

// A database from before this version, with one account in it.
await mkdir(join(box, 'data/files'), { recursive: true });
const file = join(box, 'data/notti.db');
const sql = (q, ...v) => { const db = new DatabaseSync(file, { timeout: 5000 }); try { return db.prepare(q).all(...v); } finally { db.close(); } };
const OLD = 'f'.repeat(32);
{
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL);
    CREATE TABLE codes (email TEXT PRIMARY KEY, hash TEXT NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL);
    CREATE TABLE sends (who TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE sessions (access TEXT, access_expires INTEGER, refresh TEXT PRIMARY KEY, refresh_expires INTEGER, user_id TEXT NOT NULL);
    CREATE TABLE vaults (user_id TEXT PRIMARY KEY, salt TEXT NOT NULL, by_password TEXT NOT NULL, by_recovery TEXT NOT NULL);
    CREATE TABLE counter (n INTEGER NOT NULL); INSERT INTO counter VALUES (1);
    CREATE TABLE items (user_id TEXT NOT NULL, id TEXT NOT NULL, seq INTEGER NOT NULL, deleted INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (user_id, id));
    CREATE INDEX items_seq ON items (user_id, seq);
    CREATE TABLE identities (provider TEXT NOT NULL, pid TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (provider, pid));
    CREATE TABLE passwords (user_id TEXT PRIMARY KEY, hash TEXT NOT NULL);
    CREATE TABLE flows (state TEXT PRIMARY KEY, provider TEXT NOT NULL, verifier TEXT NOT NULL, challenge TEXT NOT NULL, back TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE grants (code TEXT PRIMARY KEY, user_id TEXT NOT NULL, challenge TEXT NOT NULL, expires INTEGER NOT NULL);
    INSERT INTO users VALUES ('${OLD}', 'old@example.com');
    INSERT INTO identities VALUES ('google', 'g-old', '${OLD}');
    INSERT INTO vaults VALUES ('${OLD}', 'salt', 'locked', 'locked2');
    INSERT INTO items VALUES ('${OLD}', 'p1', 1, 0, 'sealed text');
    INSERT INTO sessions VALUES ('${sha('old-access')}', ${now() + 3000}, '${sha('old-refresh')}', ${now() + 80 * DAY}, '${OLD}');`);
  db.close();
}
const port = await new Promise(ok => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => ok(p)); }); });
const php = spawn('php', ['-d', 'error_reporting=-1', '-d', 'log_errors=1', '-d', `error_log=${box}/errors.txt`, '-d', `sendmail_path=cat >> ${box}/mail.txt`, '-S', `0.0.0.0:${port}`, `${box}/index.php`], { stdio: 'ignore' });
const API = `http://127.0.0.1:${port}`;
for (let i = 0; ; i++) { try { await fetch(API); break; } catch (e) { if (i > 100) throw e; await new Promise(ok => setTimeout(ok, 100)); } }

const mail = async () => (await readFile(join(box, 'mail.txt'), 'utf8').catch(() => ''));
const lastCode = async () => (await mail()).match(/code is (\d{6,8})/g).at(-1).slice(8);
const lastLink = async kind => new URL((await mail()).match(new RegExp(`http\\S+/email/${kind}\\?\\S+`, 'g')).at(-1));
const mailsTo = async (to, subject) => (await mail()).split(/^To: /m).filter(x => x.startsWith(to) && x.includes(`Subject: ${subject}`)).length;
/** One request, from any loopback address, so there can be several people on several networks. */
const api = (path, json, { token, from = '127.0.0.1', method = 'POST', form, agent = 'Mozilla/5.0 (Windows NT 10.0) Chrome/130' } = {}) => new Promise((ok, no) => {
  const body = form ? new URLSearchParams(form).toString() : json ? JSON.stringify(json) : '';
  const q = request(API + path, { method, localAddress: from, headers: { 'user-agent': agent, 'content-length': Buffer.byteLength(body), ...(form && { 'content-type': 'application/x-www-form-urlencoded' }), ...(token && { authorization: `Bearer ${token}` }) } }, async r => {
    let t = ''; for await (const c of r) t += c;
    let b = t; try { b = JSON.parse(t); } catch { /* a web page */ }
    ok({ status: r.statusCode, body: b, headers: r.headers });
  });
  q.on('error', no); q.end(body);
});
const calm = () => { sql('DELETE FROM sends'); sql('DELETE FROM strikes'); };
const dev = n => String(n).repeat(32).slice(0, 32);
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
/** Waits when a 30-second step is about to end, so a code made here is still right at the server. */
const steady = async () => { while (now() % 30 > 24) await new Promise(r => setTimeout(r, 500)); };
function totp(key, shift = 0) {
  const bits = [...key].map(c => B32.indexOf(c).toString(2).padStart(5, '0')).join('');
  const raw = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
  const n = Buffer.alloc(8); n.writeBigUInt64BE(BigInt(Math.floor(now() / 30) + shift));
  const h = createHmac('sha1', raw).update(n).digest(), at = h[19] & 15;
  return String((h.readUInt32BE(at) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const codeIn = async (email, { device = dev(1), from, ...more } = {}) => {
  const { body } = await api('/auth/v1/otp', { email, device }, { from });
  return api('/auth/v1/verify', { email, token: await lastCode(), id: body.id, device, ...more }, { from });
};
const join18 = async (email, o) => (await api('/auth/v1/signup', { ticket: (await codeIn(email, o)).body.ticket, birth: '1990-01-02', terms: true, device: o?.device || dev(1) }, o)).body;
const prove = async (token, second) => { await api('/auth/v1/prove/start', {}, { token }); return api('/auth/v1/prove', { code: await lastCode(), ...(second && { second }) }, { token }); };
const userId = email => sql('SELECT id FROM users WHERE email = ?', email)[0]?.id;
const step = async (name, f) => { calm(); if (name.includes('authenticator')) await steady(); try { await f(); console.log('ok  ', name); } catch (e) { console.error('FAIL', name); throw e; } };

try {
  await step('an older database is upgraded: still signed in, nothing lost, no age question', async () => {
    assert.equal((await api('/rest/v1/items?seq=gt.0', null, { token: 'old-access', method: 'GET' })).body[0].data, 'sealed text');
    const r = await api('/auth/v1/token', { refresh_token: 'old-refresh' });
    assert.equal(r.status, 200);
    const s = sql('SELECT * FROM sessions WHERE user_id = ?', OLD)[0];
    assert.ok(s.refresh_expires <= now() + 30 * DAY); assert.ok(s.started > now() - 60);
    // From an app that knows neither ids nor devices.
    await api('/auth/v1/otp', { email: 'old@example.com' });
    const old = await api('/auth/v1/verify', { type: 'email', email: 'old@example.com', token: await lastCode() });
    assert.equal(old.status, 200); assert.equal(old.body.user.id, OLD);
  });
  await step('18+ and terms: asked once, the date is not kept', async () => {
    const first = await codeIn('kid@example.com');
    assert.equal(first.status, 428); assert.equal(first.body.need, 'signup');
    const sign = (birth, terms = true, ticket = first.body.ticket) => api('/auth/v1/signup', { ticket, birth, terms });
    for (const bad of ['', '2001-02-30', '1/2/1990', '1800-01-01']) assert.equal((await sign(bad)).status, 400, bad);
    assert.equal((await sign('1990-01-02', false)).status, 400); assert.equal((await sign('1990-01-02', 'yes')).status, 400);
    const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - 18); d.setUTCDate(d.getUTCDate() + 1);
    const almost = await sign(d.toISOString().slice(0, 10));
    assert.equal(almost.status, 403); assert.equal(almost.body.error, 'age');
    assert.equal((await sign('1990-01-02')).status, 403, 'no second answer'); assert.equal(userId('kid@example.com'), undefined);
    const ok = await codeIn('kid@example.com');
    d.setUTCDate(d.getUTCDate() - 1);
    const day = d.toISOString().slice(0, 10), made = await sign(day, true, ok.body.ticket);
    assert.equal(made.status, 200, 'eighteen today');
    assert.ok(sql('SELECT terms FROM users WHERE email = ?', 'kid@example.com')[0].terms > 0);
    for (const { name } of sql("SELECT name FROM sqlite_master WHERE type = 'table'")) assert.ok(!JSON.stringify(sql(`SELECT * FROM ${name}`)).includes(day), name);
    assert.equal((await codeIn('kid@example.com')).status, 200, 'not asked again');
  });
  await step('codes: same answer for everyone, hashed, and a stranger cannot lock them', async () => {
    const a = await api('/auth/v1/otp', { email: 'kid@example.com', device: dev(1) }), code = await lastCode();
    const b = await api('/auth/v1/otp', { email: 'nobody@example.com', device: dev(1) });
    assert.equal(a.status, b.status); assert.deepEqual(Object.keys(a.body), Object.keys(b.body));
    const row = JSON.stringify(sql('SELECT * FROM mail_codes'));
    assert.ok(!row.includes(code) && !row.includes(a.body.id) && !row.includes(sha(code)));
    // A stranger elsewhere guesses, and asks for codes until the server says stop.
    const from = '127.0.9.1', wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 15; i++) assert.equal((await api('/auth/v1/verify', { email: 'kid@example.com', token: wrong }, { from })).status, 403);
    assert.equal((await api('/auth/v1/verify', { email: 'kid@example.com', token: wrong }, { from })).status, 429);
    for (let i = 0; i < 5; i++) await api('/auth/v1/otp', { email: 'kid@example.com', device: dev(9) }, { from });
    assert.equal((await api('/auth/v1/otp', { email: 'kid@example.com', device: dev(9) }, { from })).status, 429);
    sql("INSERT INTO sends SELECT 'e:kid@example.com', ? FROM sqlite_master, sqlite_master LIMIT 40", now()); // from many networks
    sql("INSERT INTO sends SELECT 'all', ? FROM sqlite_master, sqlite_master LIMIT 200", now());
    assert.equal((await api('/auth/v1/verify', { email: 'kid@example.com', token: code, id: a.body.id })).status, 200, 'the code from before still works');
    assert.equal((await codeIn('kid@example.com')).status, 200, 'and so does a new one');
    // Many wrong codes: longer ones, not a lock.
    sql("INSERT INTO strikes SELECT 'cw:kid@example.com', ? FROM sqlite_master, sqlite_master LIMIT 20", now());
    assert.equal((await codeIn('kid@example.com')).status, 200); assert.equal((await lastCode()).length, 8);
    const c = await api('/auth/v1/otp', { email: 'kid@example.com', device: dev(1) }), right = await lastCode();
    for (let i = 0; i < 5; i++) await api('/auth/v1/verify', { email: 'kid@example.com', token: '12345678', id: c.body.id });
    assert.equal((await api('/auth/v1/verify', { email: 'kid@example.com', token: right, id: c.body.id })).status, 403, 'five tries for each code');
  });
  await step('sessions: 30 days without use, 180 days at most', async () => {
    const s = (await codeIn('kid@example.com')).body, key = sha(s.refresh_token), again = () => api('/auth/v1/token', { refresh_token: s.refresh_token });
    assert.ok(!JSON.stringify(sql('SELECT * FROM sessions')).includes(s.refresh_token));
    sql('UPDATE sessions SET started = ? WHERE refresh = ?', now() - 170 * DAY, key);
    assert.equal((await again()).status, 200);
    const left = sql('SELECT refresh_expires AS e FROM sessions WHERE refresh = ?', key)[0].e - now();
    assert.ok(Math.abs(left - 10 * DAY) < 60);
    sql('UPDATE sessions SET started = ? WHERE refresh = ?', now() - 181 * DAY, key);
    assert.equal((await again()).status, 401);
    sql('UPDATE sessions SET started = ?, refresh_expires = ? WHERE refresh = ?', now() - 40 * DAY, now() - 1, key);
    assert.equal((await again()).status, 401);
  });
  const google = async who => {
    const verifier = 'v'.repeat(43), start = await api(`/auth/v1/oauth/google?challenge=${createHash('sha256').update(verifier).digest('base64url')}&to=notti%3A%2F%2Fauth`, null, { method: 'GET' });
    const state = new URL(start.headers.location).searchParams.get('state');
    const end = await fetch(`${API}/auth/v1/oauth/google/callback?state=${state}&code=${who}`, { redirect: 'manual', headers: { cookie: start.headers['set-cookie'][0].split(';')[0] } });
    return api('/auth/v1/oauth/exchange', { code: new URL(end.headers.get('location')).searchParams.get('code'), verifier, device: dev(1) });
  };
  await step('Google: linked before stays linked; a new link needs a code from the email; new people get the questions', async () => {
    assert.equal((await google('old')).body.user.id, OLD);
    const r = await google('kid');
    assert.equal(r.body.need, 'link'); assert.equal(sql("SELECT 1 FROM identities WHERE pid = 'g-kid'").length, 0);
    assert.equal((await api('/auth/v1/link', { ticket: r.body.ticket, code: 'nope' })).status, 403);
    assert.equal((await api('/auth/v1/link', { ticket: r.body.ticket, code: await lastCode() })).body.user.id, userId('kid@example.com'));
    assert.equal((await api('/auth/v1/link', { ticket: r.body.ticket, code: await lastCode() })).status, 403);
    assert.equal((await google('kid')).status, 200);
    const n = await google('fresh');
    assert.equal(n.body.need, 'signup'); assert.equal(userId('fresh@example.com'), undefined);
    assert.equal((await api('/auth/v1/signup', { ticket: n.body.ticket, birth: '1990-01-02', terms: true })).status, 200);
    assert.equal((await google('fresh')).status, 200);
  });
  await step('a new device on a new network gets a warning; the last ten sign-ins are kept', async () => {
    const s = await join18('eve@example.com'), n = () => mailsTo('eve@example.com', 'Notti: new sign-in');
    assert.equal(await n(), 0, 'not at the start');
    sql('UPDATE users SET created = created - 9999 WHERE email = ?', 'eve@example.com');
    await codeIn('eve@example.com', { device: dev(1), from: '127.0.5.1' }); assert.equal(await n(), 0, 'known device');
    await codeIn('eve@example.com', { device: dev(2) }); assert.equal(await n(), 0, 'known network');
    await codeIn('eve@example.com', { device: dev(3), from: '127.0.77.1' }); assert.equal(await n(), 1);
    calm();
    for (let i = 0; i < 4; i++) await codeIn('eve@example.com');
    calm();
    for (let i = 0; i < 5; i++) await codeIn('eve@example.com');
    const { logins } = (await api('/auth/v1/account', null, { token: s.access_token, method: 'GET' })).body;
    assert.equal(logins.length, 10); assert.equal(logins[0].device, 'Chrome, Windows'); assert.equal(logins[0].net, '127.0.0.0/24');
    assert.equal((await api('/auth/v1/everywhere', {}, { token: s.access_token })).status, 200);
    assert.equal(sql('SELECT 1 FROM sessions WHERE user_id = ?', userId('eve@example.com')).length, 0);
  });
  const setPassword = (token, password, more) => api('/auth/v1/password/set', { password, ...more }, { token });
  const pw = (email, password, o) => api('/auth/v1/password', { email, password, device: dev(1) }, o);
  await step('sensitive steps want a fresh code; so does replacing a password', async () => {
    const s = await join18('two@example.com'), token = s.access_token;
    assert.equal((await setPassword(token, 'proof-1')).status, 200);
    sql('UPDATE sessions SET proved = 0');
    for (const p of ['second/email', 'second/app', 'second/off', 'second/backups', 'delete']) assert.equal((await api('/auth/v1/' + p, {}, { token })).body.need, 'proof', p);
    assert.equal((await api('/auth/v1/email', { email: 'x@example.com' }, { token })).body.need, 'proof');
    assert.equal((await setPassword(token, 'proof-2')).body.need, 'proof');
    assert.equal((await setPassword(token, 'proof-1')).status, 200, 'the same one is fine');
    assert.equal((await api('/auth/v1/prove', { code: 'x' }, { token })).status, 403);
    assert.equal((await prove(token)).status, 200);
    sql('UPDATE sessions SET proved = ?', now() - 601);
    assert.equal((await api('/auth/v1/second/off', {}, { token })).status, 428, 'ten minutes only');
  });
  await step('second step by email, with backup codes that work once', async () => {
    const token = (await codeIn('two@example.com')).body.access_token;
    const { codes } = (await api('/auth/v1/second/email', {}, { token })).body;
    assert.equal(new Set(codes).size, 10); assert.match(codes[0], /^[2-9A-Z]{5}-[2-9A-Z]{5}$/);
    assert.ok(!JSON.stringify(sql('SELECT * FROM backups')).includes(codes[0].replace('-', '')));
    let r = await pw('two@example.com', 'proof-1');
    assert.equal(r.status, 428); assert.equal(r.body.kind, 'email'); assert.equal((await lastCode()).length, 8);
    assert.equal((await api('/auth/v1/second', { ticket: r.body.ticket, code: '00000000' })).status, 403);
    assert.equal((await api('/auth/v1/second', { ticket: r.body.ticket, code: await lastCode() })).status, 200);
    assert.equal((await api('/auth/v1/second', { ticket: r.body.ticket, code: codes[0] })).body.error, 'late', 'a ticket works once');
    r = await pw('two@example.com', 'proof-1');
    await api('/auth/v1/second/resend', { ticket: r.body.ticket });
    assert.equal((await api('/auth/v1/second', { ticket: r.body.ticket, code: codes[1].toLowerCase() })).status, 200);
    r = await pw('two@example.com', 'proof-1');
    assert.equal((await api('/auth/v1/second', { ticket: r.body.ticket, code: codes[1] })).status, 403);
    assert.equal((await codeIn('two@example.com')).status, 200, 'an emailed code is already from the email');
  });
  let key, backups;
  await step('authenticator: no code twice, no emailed code alone, limits for a minute, a day and a week', async () => {
    const token = (await codeIn('two@example.com')).body.access_token;
    key = (await api('/auth/v1/second/app', {}, { token })).body.key;
    assert.ok(!JSON.stringify(sql('SELECT * FROM second_new')).includes(key));
    assert.equal((await api('/auth/v1/second/app/confirm', { code: '12' }, { token })).status, 403);
    backups = (await api('/auth/v1/second/app/confirm', { code: totp(key, -1) }, { token })).body.codes;
    assert.equal(backups.length, 10);
    assert.equal((await codeIn('two@example.com')).body.need, 'password');
    let r = await pw('two@example.com', 'proof-1');
    assert.equal(r.body.kind, 'app');
    const second = (code, ticket = r.body.ticket) => api('/auth/v1/second', { ticket, code });
    assert.equal((await second(totp(key, -1))).status, 403, 'used at setup');
    const c = totp(key);
    assert.equal((await second(c)).status, 200);
    r = await pw('two@example.com', 'proof-1');
    assert.equal((await second(c)).status, 403, 'used at sign-in');
    assert.equal((await second(backups[0])).status, 200);
    // Forgot password: the emailed code, and then still the authenticator.
    const f = await codeIn('two@example.com', { forgot: true });
    assert.equal(f.body.need, 'second');
    const back = await second(backups[1], f.body.ticket);
    assert.equal(back.status, 200);
    sql('UPDATE sessions SET proved = 0');
    assert.equal((await prove(back.body.access_token)).status, 400, 'the authenticator belongs to the proof');
    assert.equal((await prove(back.body.access_token, backups[2])).status, 200);
    calm(); r = await pw('two@example.com', 'proof-1');
    for (let i = 0; i < 8; i++) assert.equal((await second('000')).status, 403);
    assert.equal((await second(backups[3])).status, 429, 'a minute');
    const u = userId('two@example.com');
    sql('DELETE FROM strikes'); sql("INSERT INTO strikes SELECT ?, ? FROM sqlite_master, sqlite_master LIMIT 20", `2w:${u}`, now() - 3600);
    assert.equal((await second(backups[3])).status, 429, 'a day');
    sql('UPDATE strikes SET at = ?', now() - 2 * DAY);
    assert.equal((await second(backups[3])).status, 200);
    sql("INSERT INTO strikes SELECT ?, ? FROM sqlite_master, sqlite_master LIMIT 40", `2w:${u}`, now() - 3 * DAY);
    r = await pw('two@example.com', 'proof-1');
    assert.equal((await second(backups[4])).status, 429, 'a week');
  });
  await step('a new email: link and password, every device out, and seven days to undo', async () => {
    const s = await join18('ann@example.com'), token = s.access_token, id = s.user.id;
    await setPassword(token, 'ann-old');
    await api('/rest/v1/vaults', { salt: 's', by_password: 'lock-1', by_recovery: 'r' }, { token });
    const finish = (password = 'ann-old', t = token) => api('/auth/v1/email/finish', { password, next: 'ann-new' }, { token: t });
    assert.equal((await api('/auth/v1/email', { email: 'two@example.com' }, { token })).status, 200, 'does not say it is taken');
    assert.equal((await finish()).body.error, 'unopened');
    assert.equal((await api('/auth/v1/email', { email: 'ann2@example.com' }, { token })).status, 200);
    const link = await lastLink('confirm'), at = link.pathname, v = { t: link.searchParams.get('t') };
    assert.match((await api(at + link.search, null, { method: 'GET' })).body, /ann2@example\.com/);
    assert.equal((await finish()).body.error, 'unopened', 'only looking does nothing');
    assert.equal((await api(at, null, { form: v })).status, 200);
    assert.equal((await finish('wrong')).status, 403);
    assert.equal((await finish()).status, 200);
    assert.equal((await api('/auth/v1/account', null, { token, method: 'GET' })).status, 401);
    assert.equal((await pw('ann@example.com', 'ann-old')).status, 403);
    const thief = await pw('ann2@example.com', 'ann-new');
    assert.equal(thief.body.user.id, id);
    // Nobody else can take the old address while it can still be undone.
    assert.equal((await codeIn('ann@example.com')).body.error, 'held');
    // Whoever changed it also switches on a second step, a new password and a Google account.
    const t2 = (await codeIn('ann2@example.com')).body.access_token;
    await api('/auth/v1/second/email', {}, { token: t2 }); await setPassword(t2, 'thief', { by_password: 'lock-2' }); await api('/auth/v1/delete', {}, { token: t2 });
    sql("INSERT INTO identities (provider, pid, user_id, at) VALUES ('google', 'g-thief', ?, ?)", id, now() + 1);
    const undo = await lastLink('undo');
    assert.match((await api(undo.pathname + undo.search, null, { method: 'GET' })).body, /Go back/);
    assert.equal(userId('ann@example.com'), undefined);
    assert.equal((await api(undo.pathname, null, { form: { t: undo.searchParams.get('t') } })).status, 200);
    const mine = await pw('ann@example.com', 'ann-old');
    assert.equal(mine.status, 200); assert.equal(mine.body.user.id, id); assert.equal(mine.body.stays, false);
    assert.equal((await api('/rest/v1/vaults', null, { token: mine.body.access_token, method: 'GET' })).body[0].by_password, 'lock-1');
    assert.equal(sql("SELECT 1 FROM identities WHERE pid = 'g-thief'").length, 0);
    assert.equal((await api(undo.pathname, null, { form: { t: undo.searchParams.get('t') } })).status, 400, 'once');
  });
  await step('delete account: 30 days, a sign-in keeps it, then everything goes', async () => {
    let s = await join18('bye@example.com');
    await setPassword(s.access_token, 'bye');
    await api('/rest/v1/rpc/push_item', { item_id: 'p', body: 'sealed', base: 0 }, { token: s.access_token });
    await api(`/storage/v1/object/vault/${s.user.id}/f1`, { some: 'bytes' }, { token: s.access_token });
    const folder = join(box, 'data/files', s.user.id);
    assert.ok((await stat(join(folder, 'f1'))).size);
    assert.equal((await api('/auth/v1/delete', {}, { token: s.access_token })).status, 200);
    assert.equal((await api('/auth/v1/token', { refresh_token: s.refresh_token })).status, 401);
    s = (await pw('bye@example.com', 'bye')).body;
    assert.equal(s.stays, true); assert.equal(sql('SELECT delete_at FROM users WHERE id = ?', s.user.id)[0].delete_at, 0);
    await prove(s.access_token); await api('/auth/v1/delete', {}, { token: s.access_token });
    await codeIn('kid@example.com'); assert.ok(userId('bye@example.com'), 'not before the day');
    sql('UPDATE users SET delete_at = ? WHERE id = ?', now() - 1, s.user.id);
    await codeIn('kid@example.com');
    for (const table of ['users', 'items', 'passwords', 'logins', 'known']) assert.equal(sql(`SELECT 1 FROM ${table} WHERE ${table === 'users' ? 'id' : 'user_id'} = ?`, s.user.id).length, 0, table);
    await assert.rejects(stat(folder));
    assert.equal(sql('SELECT data FROM items WHERE user_id = ?', OLD)[0].data, 'sealed text', 'others stay');
  });

  // ---- The app's own screens and sync code, with a stand-in for the page.
  const fake = globalThis.fake = { kv: new Map(), html: '', act: {}, values: {}, said: [] };
  const STORE = `const f = globalThis.fake; export const kvGet = async k => f.kv.get(k); export const kvPut = async (k, v) => { v == null ? f.kv.delete(k) : f.kv.set(k, v); };
    export const esc = s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'); export const notes = new Map(), prefs = {}, events = {}; export const historyKeys = async () => []; export const savePrefs = async () => {};`;
  const UI = `const f = globalThis.fake; const inputs = () => [...f.html.matchAll(/<input[^>]*name="(\\w+)" type="(\\w+)"/g)].map(m => ({ name: m[1], type: m[2], value: f.values[m[1]] ?? '', checked: !!f.values[m[1]], focus() {} }));
    const box = { querySelectorAll: inputs };
    export const $ = s => s === '#layer .sheet' ? box : s === '[data-l=ok]' || s === '#layer [data-l=ok]' ? {} : null;
    export const layer = (html, o = {}) => { f.html = html; f.act = o.act || {}; f.values = {}; o.ready?.(box); }; export const shut = then => { f.html = ''; f.act = {}; then?.(); };
    export const toast = x => f.said.push(x); export const confirmSheet = (q, w, y, run) => layer(q + w, { act: { yes: () => shut(run) } }); export const when = String; export const row = (a, i, l) => '<button data-l="' + a + '">' + l + '</button>'; export const openLink = () => {};`;
  const swap = { 'store.js': STORE, 'ui.js': UI, 'config.js': `export const SERVER = '${API}', TERMS = 'REPLACE_ME_TERMS_URL';` };
  registerHooks({ load: (url, ctx, go) => { const n = url.split('/').pop(); return url.includes('/web/') && swap[n] ? { format: 'module', source: swap[n], shortCircuit: true } : go(url, ctx); } });
  globalThis.window = {}; globalThis.location = { origin: 'http://x', pathname: '/' }; globalThis.document = { documentElement: {} };
  const warn = console.warn; console.warn = () => {};
  const { accountClick, accountHtml } = await import('./web/account.js'), sync = await import('./web/sync.js'), i18n = await import('./web/i18n.js');
  const until = async (ok, what) => { for (let i = 0; i < 400; i++) { if (await ok()) return; await new Promise(r => setTimeout(r, 20)); } throw Error(`waited for ${what}; on screen: ${fake.html.slice(0, 300)}; said: ${fake.said.slice(-2)}`); };
  const sees = (...k) => until(() => k.some(x => fake.html.includes(`<h1>${i18n.t(x)}`)), k.join());
  const said = k => until(() => fake.said.includes(i18n.t(k)), k);
  const press = (act, values) => { fake.said.length = 0; Object.assign(fake.values, values); assert.ok(fake.act[act], `${act} in ${fake.html.slice(0, 200)}`); return fake.act[act](); };
  const unprove = () => sql('UPDATE sessions SET proved = 0');
  const proof = async second => { await sees('sec.prove'); await press('ok', { code: await lastCode(), ...(second && { second }) }); };
  const security = async () => { accountClick('secure'); await sees('sec'); };
  const withPassword = async (email, password) => { accountClick('signin'); await press('pw'); await press('ok', { email, password }); };

  await step('screens: new account, age, terms, easy passwords refused', async () => {
    accountClick('signin'); await press('ok', { email: 'ui@example.com' });
    await sees('sync.code'); await press('ok', { code: await lastCode() });
    await sees('sync.signUp'); assert.ok(!fake.html.includes('REPLACE_ME'));
    await press('ok', { birth: '1990-01-02' }); await sees('sync.signUp'); // the box is not ticked
    await press('ok', { birth: '1990-01-02', terms: true }); await sees('sync.newPassword');
    await press('ok', { a: 'password1234', b: 'password1234' }); await said('sync.common');
    await press('ok', { a: 'violet tram 83 moss', b: 'violet tram 83 moss' }); await sees('sync.recovery');
    fake.key = fake.html.match(/class="key"[^>]*>([^<]+)/)[1];
    await press('kept'); await said('sync.on'); assert.ok(accountHtml().includes('data-s="secure"'));
  });
  let codes;
  await step('screens: authenticator on, sign in with it, sign-in history', async () => {
    await until(() => sql('SELECT 1 FROM passwords WHERE user_id = ?', userId('ui@example.com')).length, 'the password'); unprove();
    await security(); await press('second'); await sees('sec.second'); await press('app'); await proof();
    await sees('sec.app'); const k = fake.html.match(/class="key"[^>]*>([^<]+)/)[1].replaceAll(' ', '');
    await press('ok', { code: totp(k, -1) }); await sees('sec.backups');
    codes = [...fake.html.matchAll(/<span>([^<]+)<\/span>/g)].map(m => m[1]); assert.equal(codes.length, 10);
    await press('kept'); await sync.signOut();
    await withPassword('ui@example.com', 'violet tram 83 moss'); await sees('sec.second');
    await press('ok', { code: totp(k) }); await said('sync.on'); assert.equal(sync.status.unlocked, true);
    await security(); await press('logins'); await sees('sec.logins'); assert.equal(fake.html.match(/<li>/g).length, 2);
  });
  await step('screens: forgot password with the authenticator and the recovery key', async () => {
    await sync.signOut(); accountClick('signin'); await press('pw'); await press('forgot'); await press('ok', { email: 'ui@example.com' });
    await sees('sync.code'); await press('ok', { code: await lastCode() }); await sees('sec.second'); await press('ok', { code: codes[0] });
    await sees('sync.useRecovery'); await press('ok', { code: fake.key }); await sees('sync.reset');
    await press('ok', { a: 'copper lake 19 fern', b: 'copper lake 19 fern' }); await said('sync.on');
  });
  await step('screens: new email, and the pages still open with the same password', async () => {
    unprove(); await security(); await press('email'); await sees('sec.email'); await press('ok', { email: 'ui2@example.com' }); await proof(codes[1]);
    await sees('sec.email.finish'); await press('ok', { password: 'copper lake 19 fern' }); await said('sec.email.unopened');
    const link = await lastLink('confirm'); await api(link.pathname, null, { form: { t: link.searchParams.get('t') } });
    await press('ok', { password: 'not this one' }); await said('sync.wrong');
    await press('ok', { password: 'copper lake 19 fern' }); await said('sec.email.done'); assert.equal(sync.status.email, '');
    await withPassword('ui2@example.com', 'copper lake 19 fern'); await sees('sec.second'); await press('ok', { code: codes[2] }); await said('sync.on');
  });
  await step('screens: delete the account, sign in again, second step off, in Indonesian', async () => {
    i18n.setLang('id');
    unprove(); await security(); await press('gone'); await press('yes'); await until(() => fake.html.includes(i18n.t('sec.prove')), 'proof');
    const code = (await mail()).match(/Notti-mu adalah (\d+)/g).at(-1).match(/\d+/)[0];
    await press('ok', { code, second: codes[3] }); await said('sec.delete.done');
    await withPassword('ui2@example.com', 'copper lake 19 fern'); await sees('sec.second'); await press('ok', { code: codes[4] }); await said('sync.stays');
    i18n.setLang('en'); unprove();
    await security(); await press('second'); await press('off'); await press('yes'); await proof(codes[5]); await said('sec.second.gone');
    await security(); await press('all'); await press('yes'); await until(() => sync.status.email === '', 'signed out');
  });
  await step('screens: under 18 gets no account, and the phone remembers only that', async () => {
    accountClick('signin'); await press('ok', { email: 'young@example.com' }); await sees('sync.code'); await press('ok', { code: await lastCode() });
    await sees('sync.signUp'); await press('ok', { birth: `${new Date().getFullYear() - 15}-01-02`, terms: true }); await said('sync.young');
    assert.equal(typeof fake.kv.get('young'), 'number'); assert.equal(userId('young@example.com'), undefined);
    accountClick('signin'); await press('ok', { email: 'young@example.com' }); await sees('sync.code'); await press('ok', { code: await lastCode() }); await said('sync.young');
  });
  await step('every text used is there, in both languages', async () => {
    const src = await readFile(new URL('web/account.js', import.meta.url), 'utf8');
    for (const [, k] of src.matchAll(/'((?:sync|sec)\.[\w.]+|sec)'/g)) for (const l of ['en', 'id']) { i18n.lang.now = l; assert.ok(i18n.t(k), k); }
    i18n.lang.now = 'en';
  });
  await step('easy passwords are found, good ones pass', async () => {
    const { common } = await import('./web/common.js');
    for (const p of ['1234567890', 'qwertyuiop', 'Password123!', 'P@ssw0rd2024', 'iloveyou12', 'aaaaaaaaaaaa', 'abcabcabcabc', 'bismillah123', 'indonesia1945', 'martina2026!!']) assert.ok(common(p, 'martina@example.com'), p);
    for (const p of ['correct horse 42', 'brand new pass', 'x7Kp2mQz9aLw', 'kopi panas di teras', 'violet tram 83 moss']) assert.ok(!common(p, 'martina@example.com'), p);
  });
  console.warn = warn;
  const errors = (await readFile(join(box, 'errors.txt'), 'utf8').catch(() => '')).split('\n').filter(l => /PHP|notti:/.test(l));
  assert.deepEqual(errors, []);
  console.log('account ok');
} finally {
  php.kill(); people.close(); people.closeAllConnections();
}
process.exit(0);
