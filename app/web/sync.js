// Sign-in and sync with the server in config.js. Pages and files are encrypted before they leave the device.
import { SERVER } from './config.js';
import { lang } from './i18n.js';
import * as st from './store.js';
import * as C from './crypto.js';

export const ready = !SERVER.includes('replace-me');
export const status = { email: '', user: '', unlocked: false, busy: false, error: false, big: false, at: 0 };
/** before(): save what is on screen; false means "not now". after(ids): pages changed. changed(): status changed. */
export const hooks = { before: () => true, after: () => {}, changed: () => {} };
let session = null, key = null, state = null, running = null, again = false, timer;

const fresh = (user, salt) => ({ user, salt, seq: 0, known: {}, files: {} });
function show() {
  Object.assign(status, { email: session?.email || '', user: session?.user || '', unlocked: !!key });
  hooks.changed();
}
export async function load() {
  if (!ready) return;
  [session, key, state] = await Promise.all(['session', 'vaultKey', 'sync'].map(st.kvGet));
  status.at = state?.at || 0;
  show();
  st.events.saved = () => soon(4000);
  addEventListener('online', () => soon(500));
  document.addEventListener('visibilitychange', () => soon(document.hidden ? 0 : 500));
  setInterval(() => { if (!document.hidden) run(); }, 60000);
  soon(1000);
}
function soon(ms) { clearTimeout(timer); timer = setTimeout(run, ms); }

// ---- Talking to the server
async function send(path, { method = 'GET', json, bytes, token } = {}) {
  const r = await fetch(SERVER + path, {
    method, cache: 'no-store',
    headers: { ...(token && { authorization: `Bearer ${token}` }), ...(json && { 'content-type': 'application/json' }), ...(bytes && { 'content-type': 'application/octet-stream' }) },
    body: bytes || (json && JSON.stringify(json)),
  });
  if (r.ok) return r;
  const body = await r.text().catch(() => '');
  let more = {};
  try { more = JSON.parse(body) || {}; } catch { /* not from Notti's server */ }
  throw Object.assign(Error(`server ${r.status}`), { status: r.status, body, more });
}
/** What goes with each account request: the language for emails, and a random id so the server can tell a new device. */
let device;
async function about() {
  device ||= await st.kvGet('device');
  if (!device) await st.kvPut('device', device = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join(''));
  return { device, lang: lang.now };
}
async function keepSession(d) {
  session = { access: d.access_token, refresh: d.refresh_token, expires: Date.now() + (d.expires_in || 3600) * 1000, user: d.user.id, email: d.user.email };
  await st.kvPut('session', session);
}
async function call(path, options, retried) {
  if (!session) throw Error('signed out');
  if (session.expires < Date.now() + 60000) {
    try { await keepSession(await (await send('/auth/v1/token?grant_type=refresh_token', { method: 'POST', json: { refresh_token: session.refresh, ...await about() } })).json()); }
    catch (e) { if (e.status === 400 || e.status === 401) await signOut(); throw e; }
  }
  try { return await send(path, { ...options, token: session.access }); }
  catch (e) {
    // Ended from elsewhere (a password reset): asking for a new token finds out, and signs out.
    if (e.status !== 401 || retried || !session) throw e;
    session.expires = 0;
    return call(path, options, true);
  }
}

// ---- Sign in, password, sign out
const post = async (path, json) => send(path, { method: 'POST', json: { ...json, ...await about() } });
/** One step of signing in. Gives { need: … } when the server asks for another step, or { stays } once signed in. */
async function step(path, json) {
  let d;
  try { d = await (await post(path, json)).json(); }
  catch (e) { if (e.status === 428 && e.more.need) return e.more; throw e; }
  await keepSession(d);
  await signedIn();
  return { stays: !!d.stays };
}
/** Gives the id of this code. It goes back with the code, so nobody else can use up its tries. */
export const sendCode = async email => (await (await post('/auth/v1/otp', { email, create_user: true })).json()).id;
export const verify = (email, code, id, forgot) => step('/auth/v1/verify', { type: 'email', email, token: code, ...(id && { id }), ...(forgot && { forgot }) });
export const signUp = (ticket, birth) => step('/auth/v1/signup', { ticket, birth, terms: true });
export const secondStep = (ticket, code) => step('/auth/v1/second', { ticket, code });
export const resendSecond = ticket => post('/auth/v1/second/resend', { ticket });
export const linkProvider = (ticket, code) => step('/auth/v1/link', { ticket, code });
// Another account starts from nothing; the same one carries on.
async function signedIn() {
  if (state?.user !== session.user) { state = null; key = null; await st.kvPut('vaultKey', null); }
  show();
}
// ---- Google, GitHub and email with password
/** Where Google and GitHub send the person back: the app, or this web page. */
const returnTo = () => window.Android ? 'notti://auth' : location.origin + location.pathname;
/** Which buttons to show. An older server answers 404: then only the emailed code is offered. */
export async function providers() {
  try {
    const p = await (await send(`/auth/v1/providers?to=${encodeURIComponent(returnTo())}`)).json();
    // An older Android app cannot open the browser.
    if (window.Android && !Android.openSignIn) p.google = p.github = false;
    return p;
  } catch { return {}; }
}
export async function oauthStart(provider) {
  const verifier = C.b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' })[c]);
  const challenge = C.b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' })[c]);
  await st.kvPut('oauth', { verifier, at: Date.now() });
  const url = `${SERVER}/auth/v1/oauth/${provider}?challenge=${challenge}&to=${encodeURIComponent(returnTo())}`;
  if (window.Android) Android.openSignIn(url);
  else location.assign(url);
}
/** What came back from the browser, if anything: null, why not, or what step() gives. */
export async function oauthReturn() {
  if (!ready) return null;
  const link = window.Android ? Android.takeLink?.() : location.search;
  if (!link) return null;
  const q = new URLSearchParams(link.slice(link.indexOf('?') + 1)), code = q.get('code'), error = q.get('error');
  if (!code && !error) return null;
  if (!window.Android) history.replaceState(history.state, '', location.pathname + location.hash);
  const flow = await st.kvGet('oauth');
  // A link nobody here asked for does nothing.
  if (!flow) return null;
  if (error) { await st.kvPut('oauth', null); return error; }
  let r;
  try { r = await step('/auth/v1/oauth/exchange', { code, verifier: flow.verifier }); }
  catch (e) { console.warn('sync', e.message); return e.status ? 'failed' : 'offline'; }
  await st.kvPut('oauth', null);
  return r;
}
export const passwordSignIn = async (email, password) => step('/auth/v1/password', { email, password: await C.loginProof(email, password) });
// ---- Sign-in and security, for a signed-in person
const mine = async (path, json) => (await call('/auth/v1/' + path, { method: 'POST', json: { ...json, ...await about() } })).json();
export const account = async () => (await call('/auth/v1/account')).json();
/** Mails a code. { app: true } means the authenticator code is needed too. */
export const proveStart = () => mine('prove/start');
export const prove = v => mine('prove', v);
export const secondEmail = () => mine('second/email');
export const secondApp = () => mine('second/app');
export const secondAppConfirm = code => mine('second/app/confirm', { code });
export const secondOff = () => mine('second/off');
export const newBackups = () => mine('second/backups');
export const changeEmail = email => mine('email', { email });
/** After the link in the new mailbox was opened. The password is checked here first, because the server cannot. */
export async function finishEmail(email, password) {
  await C.openVault(await vault(), password);
  await setPassword(password); // accounts from before passwords could sign in have none on the server yet
  await mine('email/finish', { password: await C.loginProof(session.email, password), next: await C.loginProof(email, password) });
  await signOut();
}
export async function signOutEverywhere() { await mine('everywhere'); await signOut(); }
export async function deleteAccount() { await mine('delete'); await signOut(); }
async function setPassword(password, byPassword) {
  await call('/auth/v1/password/set', { method: 'POST', json: { password: await C.loginProof(session.email, password), ...(byPassword && { by_password: byPassword }), ...await about() } });
}
/** After the recovery key: a new password for sign-in and for the pages. Signs the other devices out. */
export async function resetPassword(row, recovery, password) {
  await setPassword(password, await C.relock(row, recovery, password));
}
export const vault = async () => (await (await call('/rest/v1/vaults?select=salt,by_password,by_recovery')).json())[0];
async function use(k, salt) {
  key = k;
  if (state?.salt !== salt) state = fresh(session.user, salt);
  await st.kvPut('vaultKey', key);
  await st.kvPut('sync', state);
  show();
  run();
}
/** First sign-in: makes the key. Returns the recovery key and a function that stores it all. */
export async function createVault(password) {
  const v = await C.newVault(password);
  return { recovery: v.recovery, keep: async () => {
    await call('/rest/v1/vaults', { method: 'POST', json: v.row });
    await use(v.key, v.row.salt);
    await setPassword(password).catch(e => console.warn('sync', e.message));
  } };
}
export async function unlock(row, secret, recovery) {
  await use(await C.openVault(row, secret, recovery), row.salt);
  // Accounts made before passwords could sign in get that now, without waiting for it.
  if (!recovery) setPassword(secret).catch(e => console.warn('sync', e.message));
}
export async function signOut() {
  const token = session?.access, refresh = session?.refresh;
  session = key = state = null;
  clearTimeout(timer);
  await Promise.all(['session', 'vaultKey', 'sync'].map(k => st.kvPut(k, null)));
  status.at = 0; status.error = status.big = false;
  show();
  // By the long token, so it works after the short one has run out. An older server knows only the second way.
  if (token) post('/auth/v1/revoke', { refresh_token: refresh }).catch(() => send('/auth/v1/logout?scope=local', { method: 'POST', token })).catch(() => {});
}
/** Removes everything of this person from the server. Pages on this device stay. */
export async function deleteRemote() {
  await running;
  const uid = session.user;
  for (;;) {
    const list = await (await call('/storage/v1/object/list/vault', { method: 'POST', json: { prefix: uid, limit: 100 } })).json();
    if (!list.length) break;
    await call('/storage/v1/object/vault', { method: 'DELETE', json: { prefixes: list.map(x => `${uid}/${x.name}`) } });
  }
  for (const table of ['items', 'vaults']) await call(`/rest/v1/${table}?user_id=eq.${uid}`, { method: 'DELETE' });
  await signOut();
}

// ---- Sync
/** Same content gives the same text, whatever order the keys are in. */
const canon = x => JSON.stringify(x, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v));
function hash(x) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const c of canon(x)) { const n = c.codePointAt(0); a = Math.imul(a ^ n, 2654435761); b = Math.imul(b ^ n, 1597334677); }
  return `${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}
/** A new page with nothing in it yet is not sent. */
const skip = n => n.kept || !state.known[n.id] && !n.parent && !n.starter && st.isBlank(n);

export function run() {
  if (!key || !session || !state || navigator.onLine === false) return Promise.resolve();
  if (running) { again = true; return running; }
  status.busy = true; show();
  running = cycle().then(() => { status.error = false; }, e => { console.warn('sync', e.message); status.error = true; })
    .finally(() => { running = null; status.busy = false; show(); if (again) { again = false; soon(1000); } });
  return running;
}
async function cycle() {
  const mine = state; // signing out in the middle stops the cycle
  // Synced data deleted from another device: stop, and do not fill the server again with the old key.
  if ((await vault())?.salt !== mine.salt) return signOut();
  const rows = [];
  for (let seq = mine.seq; ;) {
    const page = await (await call(`/rest/v1/items?select=id,seq,deleted,data&seq=gt.${seq}&order=seq.asc&limit=200`)).json();
    for (const r of page) {
      // A tombstone is signed with the key too, so the server alone cannot delete a page here.
      try { const note = await C.openJson(key, r.data, r.id); rows.push({ id: r.id, seq: r.seq, note }); } catch { console.warn('sync: cannot open', r.id); }
      seq = r.seq;
    }
    // The server may send fewer than asked, so only an empty answer is the end.
    if (!page.length) { if (seq > mine.seq) rows.push({ upTo: seq }); break; }
  }
  if (state !== mine) return;
  if (rows.length) {
    if (!hooks.before()) return void (again = true);
    // From here to the last page applied there is no await, so nothing typed can slip in between.
    const saves = [], changed = [];
    for (const r of rows) {
      if (r.upTo) { mine.seq = r.upTo; continue; }
      apply(r, saves, changed);
    }
    await Promise.all(saves);
    await st.kvPut('sync', mine);
    if (changed.length) hooks.after(changed);
  }
  await push(mine);
  await files(mine);
  if (state !== mine) return;
  mine.at = status.at = Date.now();
  await st.kvPut('sync', mine);
}
// ---- Settings that follow the person. One item beside the pages.
const SHARED = ['name', 'space', 'theme', 'accent', 'textSize', 'lang', 'week', 'dates', 'kind', 'goal', 'spell', 'font', 'width', 'lead', 'author', 'paper', 'onlyDone'];
const shared = () => Object.fromEntries(SHARED.map(k => [k, st.prefs[k]]));
function applyPrefs(seq, theirs, saves, changed) {
  const known = state.known.prefs;
  if (!theirs || (known && (known[0] >= seq || hash(shared()) !== known[1]))) return; // changed here: ours goes up
  for (const k of SHARED) if (typeof theirs[k] === typeof st.prefs[k]) st.prefs[k] = theirs[k];
  state.known.prefs = [seq, hash(shared())];
  saves.push(st.savePrefs());
  changed.push('prefs');
}
function apply({ id, seq, note }, saves, changed) {
  if (id === 'prefs') return applyPrefs(seq, note, saves, changed);
  if (id.startsWith('h-')) { // one older version of a page; it never changes
    if (note) { saves.push(st.historyPut(String(note.page), note.at, note.v)); state.known[id] = [seq, `h:${note.page}`]; } else state.known[id] = [seq, 'gone'];
    return;
  }
  const local = st.notes.get(id), known = state.known[id];
  // Seen already, such as our own write coming back. A page deleted here since then must stay deleted.
  if (known && known[0] >= seq) return;
  const edited = local && !skip(local) && !(local.starter && !known) && (!known || hash(local) !== known[1]);
  if (note === null) {
    // Erased on another device. It waits in Trash here, and is not sent back.
    if (local && !edited) { local.kept = true; local.deleted ||= Date.now(); saves.push(st.saveNote(local)); changed.push(id); }
    state.known[id] = [seq, local && edited ? '' : 'gone']; // edited here: it goes up again
    return;
  }
  const theirs = st.fixNote(note);
  if (!theirs || theirs.id !== id) return;
  const put = x => { saves.push(st.saveNote(x)); changed.push(x.id); };
  state.known[id] = [seq, hash(theirs)];
  if (!local) return put(theirs);
  if (canon(local) === canon(theirs)) return;
  if (!edited) return put(theirs);
  // Changed on both: the newer one keeps the page, the older one is kept beside it.
  const [win, lose] = local.updated >= theirs.updated ? [local, theirs] : [theirs, local];
  if (win === theirs) put(theirs);
  // A database keeps its rows under one id, so its older form stays in page history instead.
  if (!lose.db && canon(win.blocks) + win.title !== canon(lose.blocks) + lose.title) put({ ...structuredClone(lose), id: st.uid(), title: `${st.titleOf(lose)} (conflict)`.slice(0, 500) });
}
async function push(mine) {
  const write = async (id, note) => {
    const known = mine.known[id];
    const seq = await (await call('/rest/v1/rpc/push_item', { method: 'POST', json: { item_id: id, body: await C.sealJson(key, note, id), gone: note === null, base: known?.[0] || 0 } })).json();
    if (seq) mine.known[id] = [seq, note === null ? 'gone' : id.startsWith('h-') ? `h:${note.page}` : hash(note)];
    else { mine.seq = 0; again = true; } // someone else wrote first: read everything again
  };
  for (const n of [...st.notes.values()]) {
    if (state !== mine) return;
    if (skip(n) || mine.known[n.id]?.[1] === hash(n)) continue;
    const note = structuredClone(n);
    for (const f of st.filesOf(note)) await upload(mine, f);
    await write(note.id, note);
  }
  for (const [id, [, h]] of Object.entries(mine.known)) if (id !== 'prefs' && !h.startsWith('h:') && h !== 'gone' && !st.notes.has(id) && state === mine) await write(id, null);
  await history(mine, write);
  if (state === mine && mine.known.prefs?.[1] !== hash(shared())) await write('prefs', shared());
}
/** Page history goes too. A page deleted forever takes its versions off the server. */
async function history(mine, write) {
  for (const key of await st.historyKeys()) {
    const cut = key.lastIndexOf(':'), page = key.slice(0, cut), at = +key.slice(cut + 1), id = `h-${page}-${at}`;
    if (state !== mine) return;
    if (mine.known[id] || id.length > 80 || !st.notes.has(page)) continue;
    const v = await st.historyGet(key);
    for (const f of st.filesOf({ blocks: [], ...v })) await upload(mine, f);
    await write(id, { page, at, v });
  }
  for (const [id, [, h]] of Object.entries(mine.known)) if (h.startsWith('h:') && !st.notes.has(h.slice(2)) && state === mine) await write(id, null);
}
const path = id => `${session.user}/${encodeURIComponent(id)}`;
async function upload(mine, id) {
  if (mine.files[id]) return;
  const blob = await st.getFile(id);
  if (!blob) return;
  const inner = new TextEncoder().encode(blob.type), bytes = new Uint8Array(await blob.arrayBuffer());
  // The kind of file goes inside the encryption too.
  const all = new Uint8Array(1 + inner.length + bytes.length);
  all[0] = inner.length; all.set(inner, 1); all.set(bytes, 1 + inner.length);
  try { await call(`/storage/v1/object/vault/${path(id)}`, { method: 'POST', bytes: await C.seal(key, all, id) }); }
  catch (e) {
    // Too big for the server: the page still syncs, and Settings says so.
    if (e.status === 413) return void (status.big = true);
    if (e.status !== 409) throw e;
  }
  mine.files[id] = 1;
}
/** Gets the files that pages here point to but this device does not have. */
// shortcut: files of deleted pages stay on the server until "Delete synced data"; clean them up when storage matters.
async function files(mine) {
  for (const id of new Set([...st.notes.values()].flatMap(st.filesOf))) {
    if (state !== mine) return;
    if (await st.getFile(id)) continue;
    let sealed;
    try { sealed = new Uint8Array(await (await call(`/storage/v1/object/authenticated/vault/${path(id)}`)).arrayBuffer()); }
    catch (e) { if (e.status === 400 || e.status === 404) continue; throw e; }
    const all = await C.open(key, sealed, id), type = new TextDecoder().decode(all.subarray(1, 1 + all[0]));
    // The same kinds as a backup: nothing that could run as a web page.
    const safe = /^(image|audio|video)\/[\w.+-]+(;codecs=[\w.,"-]+)?$/.test(type) && !/svg/.test(type) ? type : 'application/octet-stream';
    await st.putFile(id, new Blob([all.subarray(1 + all[0])], { type: safe }));
    mine.files[id] = 1;
    hooks.after([...st.notes.values()].filter(n => st.filesOf(n).includes(id)).map(n => n.id));
  }
}
