// The screens for sign-in and sync, used by Settings.
import { t } from './i18n.js';
import * as sync from './sync.js';
import { $, layer, shut, toast, confirmSheet, when, row as rowHtml, openLink } from './ui.js';
import { esc, kvGet, kvPut } from './store.js';
import { common } from './common.js';
import { TERMS } from './config.js';

export function accountHtml() {
  const s = sync.status, btn = (a, k, extra = '') => `<button class="lnk" data-s="${a}" ${extra}>${t(k)}</button>`;
  if (!sync.ready) return `<p class="lead">${t('account.d')}</p><p class="lead">${t('sync.notSet')}</p>`;
  if (!s.email) return `<button class="cta wide" data-s="signin">${t('sync.signIn')}</button><p class="lead">${t('sync.d')}</p>`;
  if (!s.unlocked) return `<p class="lead">${esc(s.email)}</p><button class="cta wide" data-s="signin">${t('sync.finish')}</button>${btn('signout', 'sync.signOut')}`;
  const state = s.busy ? t('sync.busy') : s.error ? t('sync.error') : s.at ? t('sync.at', { t: when(s.at) }) : t('sync.waiting');
  return `<p class="lead">${esc(s.email)}<br><span class="sync-state" role="status">${esc(state)}${s.big ? `<br>${t('sync.big')}` : ''}</span></p>${btn('syncnow', 'sync.now')}${btn('secure', 'sec')}${btn('signout', 'sync.signOut')}${btn('wipe', 'sync.wipe', 'data-bad')}`;
}
export function accountClick(a) {
  if (a === 'signin') sync.status.email ? vaultStep() : emailStep();
  if (a === 'syncnow') sync.run();
  if (a === 'secure') secureSheet().catch(oops);
  if (a === 'signout') confirmSheet(t('sync.signOut.q'), t('sync.signOut.w'), t('sync.signOut'), () => sync.signOut());
  if (a === 'wipe') confirmSheet(t('sync.wipe.q'), t('sync.wipe.w'), t('sync.wipe'), () => sync.deleteRemote().catch(() => toast(t('failed'))));
}

function oops(e) {
  console.warn(e.message);
  const said = { late: 'sync.late', held: 'sync.held', denied: 'sync.denied', unopened: 'sec.email.unopened' }[e.more?.error];
  toast(t(said || (e.status === 429 ? 'sync.slow' : e.status ? 'sync.refused' : e.name === 'OperationError' ? 'sync.wrong' : 'sync.offline')));
}
/** A sheet with fields and one button. The button waits while the server answers. A field can also be ready HTML. */
function form(title, note, fields, button, run, extra = '', acts = {}) {
  const input = f => typeof f === 'string' ? f : field(...f), field = (name, label, type, more = '') => `<input class="field" name="${name}" type="${type}" aria-label="${t(label)}" placeholder="${t(label)}" ${more}>`;
  let busy = false;
  const go = async () => {
    if (busy) return;
    const box = $('#layer .sheet'), values = Object.fromEntries([...box.querySelectorAll('input')].map(i => [i.name, i.type === 'password' ? i.value : i.type === 'checkbox' ? i.checked : i.value.trim()]));
    if (Object.values(values).some(v => !v)) return;
    busy = true; $('[data-l=ok]', box).disabled = true;
    try { await run(values); }
    catch (e) { oops(e); }
    busy = false;
    const b = $('#layer [data-l=ok]'); if (b) b.disabled = false;
  };
  layer(`<h1>${t(title)}</h1><p>${note}</p>${fields.map(input).join('')}<button class="cta wide" data-l="ok">${t(button)}</button>${extra}`, {
    act: { ok: go, ...acts },
    ready: box => { $('input', box)?.focus(); box.onkeydown = e => { if (e.key === 'Enter') go(); }; },
  });
}
const link = (act, k) => `<button class="lnk" data-l="${act}">${t(k)}</button>`;
const newFields = [['a', 'sync.password', 'password', 'autocomplete="new-password" maxlength="1024"'], ['b', 'sync.again', 'password', 'autocomplete="new-password" maxlength="1024"']];
const usable = (a, b) => a.length < 10 ? (toast(t('sync.short')), false) : common(a, sync.status.email) ? (toast(t('sync.common')), false) : a !== b ? (toast(t('sync.differ')), false) : true;
const emailField = ['email', 'sync.email', 'email', 'autocomplete="email" maxlength="200"'];
function emailStep(forgot = false) {
  form(forgot ? 'sync.forgot' : 'sync.signIn', t(forgot ? 'sync.forgot.d' : 'sync.email.d'), [emailField], 'sync.send', ({ email }) => codeStep(email, forgot),
    '', { pw: () => passwordStep(), google: () => social('google'), github: () => social('github') });
  if (!forgot) addProviders();
}
/** Google and GitHub above the email box and the password link below, when the server has them. */
async function addProviders() {
  const has = await sync.providers(), first = $('#layer .sheet input[name=email]');
  if (!first || $('#layer [data-l=google], #layer [data-l=github]')) return;
  if (has.password) first.parentElement.insertAdjacentHTML('beforeend', link('pw', 'sync.usePassword'));
  first.insertAdjacentHTML('beforebegin', ['google', 'github'].filter(p => has[p]).map(p => `<button class="cta wide alt" data-l="${p}">${t('sync.with', { p: p === 'google' ? 'Google' : 'GitHub' })}</button>`).join(''));
}
const social = p => shut(() => sync.oauthStart(p).catch(e => { console.warn(e.message); toast(t('failed')); }));
/** A code box with "Send a new code" under it. */
const codeField = (label = 'sync.code', name = 'code') => [name, label, 'text', 'inputmode="numeric" autocomplete="one-time-code" maxlength="12"'];
/** Here a backup code, which has letters, is right too. */
const secondField = (label = 'sync.code', name = 'code') => [name, label, 'text', 'autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="12"'];
function resending(send) {
  let sent = Date.now();
  return { resend: async () => {
    if (Date.now() - sent < 30000) return toast(t('sync.resend.wait'));
    sent = Date.now();
    try { await send(); toast(t('sync.resent')); } catch (e) { oops(e); }
  } };
}
let stays = false;
const on = () => { toast(t(stays ? 'sync.stays' : 'sync.on')); stays = false; };
/** Goes on after one step of signing in: the next step the server asks for, or the pages. */
async function next(r, how = {}) {
  if (r.need === 'signup') return signUpStep(r.ticket, how);
  if (r.need === 'second') return secondStep(r, how);
  if (r.need === 'link') return form('sync.link', esc(t('sync.link.d', { e: r.email })), [codeField()], 'sync.next', async ({ code }) => next(await sync.linkProvider(r.ticket, code), how));
  if (r.need === 'password') { passwordStep(); return toast(t('sync.needPassword')); }
  stays = r.stays;
  if (!how.password) return vaultStep(how.forgot);
  const row = await sync.vault();
  try { if (row) await sync.unlock(row, how.password); } catch (e) { if (e.name !== 'OperationError') throw e; }
  return sync.status.unlocked ? shut(on) : vaultStep();
}
/** Age and terms, asked once when an account is made. The birth date is not kept. */
async function signUpStep(ticket, how) {
  const young = () => shut(() => toast(t('sync.young')));
  if (Date.now() - (await kvGet('young') || 0) < 30 * 864e5) return young();
  const terms = TERMS.startsWith('https://') ? `<button class="lnk" data-l="terms">${t('sync.terms.read')}</button>` : '';
  form('sync.signUp', t('sync.signUp.d'), [`<label class="lab">${t('sync.birth')}<input class="field" name="birth" type="date" min="1900-01-01" max="${new Date().toISOString().slice(0, 10)}" autocomplete="bday"></label>`,
    `<label class="agree"><input name="terms" type="checkbox"><span>${t('sync.terms')}</span></label>`], 'sync.signUp.go', async ({ birth }) => {
    try { await next(await sync.signUp(ticket, birth), how); }
    catch (e) {
      if (e.more?.error !== 'age') throw e;
      await kvPut('young', Date.now()); // the day of the answer, not the birth date
      young();
    }
  }, terms, { terms: () => openLink(TERMS) });
}
function secondStep({ ticket, kind }, how) {
  form('sec.second', t(kind === 'app' ? 'sec.app.ask' : 'sec.email2.ask'), [secondField()], 'sync.next', async ({ code }) => next(await sync.secondStep(ticket, code), how),
    (kind === 'email' ? link('resend', 'sync.resend') : '') + `<p class="soft">${t('sec.backup.ask')}</p>`, resending(() => sync.resendSecond(ticket)));
}
async function codeStep(email, forgot) {
  let id = await sync.sendCode(email);
  form('sync.code', esc(t('sync.code.d', { e: email })), [codeField()], 'sync.next', async ({ code }) => next(await sync.verify(email, code, id, forgot), { forgot }),
    link('resend', 'sync.resend'), resending(async () => { id = await sync.sendCode(email); }));
}
function passwordStep() {
  form('sync.signIn', t('sync.usePassword.d'), [emailField, ['password', 'sync.password', 'password', 'autocomplete="current-password"']], 'sync.enter', async ({ email, password }) => {
    let r;
    try { r = await sync.passwordSignIn(email, password); }
    catch (e) { if (e.status !== 403) throw e; return toast(t('sync.badLogin')); }
    await next(r, { password });
  }, link('forgot', 'sync.forgot') + link('code', 'sync.useCode'), { forgot: () => emailStep(true), code: () => emailStep() });
}
/** Called when the app or page gets the person back from Google or GitHub. */
export async function resume(show) {
  const r = await sync.oauthReturn();
  if (!r) return;
  if (typeof r === 'string') return toast(t({ cancelled: 'sync.cancelled', noemail: 'sync.noemail', denied: 'sync.denied', offline: 'sync.offline' }[r] || 'failed'));
  show();
  await next(r).catch(oops);
}
let row;
async function vaultStep(forgot = false) {
  try { row = await sync.vault(); } catch (e) { console.warn(e.message); return toast(t('sync.offline')); }
  if (row && forgot) return recoveryStep();
  if (row) return form('sync.password', t('sync.password.d'), [['password', 'sync.password', 'password', 'autocomplete="current-password"']], 'sync.open', async ({ password }) => {
    await sync.unlock(row, password);
    shut(on);
  }, link('recovery', 'sync.useRecovery'), { recovery: () => recoveryStep() });
  form('sync.newPassword', t('sync.newPassword.d'), newFields, 'sync.next', async ({ a, b }) => {
    if (!usable(a, b)) return;
    const made = await sync.createVault(a);
    layer(`<h1>${t('sync.recovery')}</h1><p>${t('sync.recovery.d')}</p><p class="key" translate="no">${made.recovery}</p><button class="lnk" data-l="copy">${t('copy')}</button><button class="cta wide" data-l="kept">${t('sync.kept')}</button>`, {
      act: {
        copy: () => navigator.clipboard.writeText(made.recovery).then(() => toast(t('copied')), () => toast(t('failed'))),
        kept: async () => { try { await made.keep(); shut(on); } catch (e) { console.warn(e.message); toast(t('sync.offline')); } },
      },
    });
  });
}
function recoveryStep() {
  form('sync.useRecovery', t('sync.useRecovery.d'), [['code', 'sync.recovery', 'text', 'autocomplete="off" autocapitalize="characters" spellcheck="false"']], 'sync.open', async ({ code }) => {
    await sync.unlock(row, code, true);
    // An older server cannot keep a password.
    if (!(await sync.providers()).password) return shut(on);
    form('sync.reset', t('sync.reset.d'), newFields, 'sync.next', async ({ a, b }) => {
      if (!usable(a, b)) return;
      await guarded(async () => { await sync.resetPassword(row, code, a); shut(on); });
    });
  }, link('lost', 'sync.lost'), { lost: () => confirmSheet(t('sync.wipe.q'), t('sync.wipe.w'), t('sync.wipe'), () => sync.deleteRemote().catch(() => toast(t('failed')))) });
}

// ---- Sign-in and security
/** Runs a step that the server allows only to the person themselves. When it asks for proof, a code from their email comes first. */
async function guarded(run) {
  try { return await run(); } catch (e) { if (e.more?.need !== 'proof') throw e; }
  const { app } = await sync.proveStart();
  form('sec.prove', esc(t('sync.code.d', { e: sync.status.email })), [codeField(), ...(app ? [secondField('sec.app.code', 'second')] : [])], 'sync.next', async v => {
    await sync.prove(v);
    await run();
  }, link('resend', 'sync.resend'), resending(sync.proveStart));
}
const HOW = { code: 'sec.how.code', forgot: 'sec.how.code', password: 'sync.password' };
async function secureSheet() {
  let a;
  try { a = await sync.account(); } catch (e) { if (e.status !== 404) throw e; return toast(t('sec.old')); }
  const open = run => () => run(a).catch(oops);
  layer(`<h1>${t('sec')}</h1>${rowHtml('second', 'lock-simple', t('sec.second'), '').replace('</button>', `<small>${t(a.second === 'app' ? 'sec.app' : a.second ? 'sync.email' : 'sec.off')}</small></button>`)}`
    + rowHtml('logins', 'clock-counter-clockwise', t('sec.logins')) + rowHtml('email', 'pencil-simple-line', t(a.new_email ? 'sec.email.finish' : 'sec.email')) + rowHtml('all', 'device-mobile', t('sec.everywhere')) + rowHtml('gone', 'trash', t('sec.delete'), 'data-bad'), { act: {
    second: open(secondSheet), logins: open(loginsSheet), email: open(async () => a.new_email ? finishEmailStep(a.new_email) : newEmailStep()),
    all: () => confirmSheet(t('sec.everywhere.q'), t('sec.everywhere.w'), t('sec.everywhere'), () => sync.signOutEverywhere().catch(oops)),
    gone: () => confirmSheet(t('sec.delete.q'), t('sec.delete.w'), t('sec.delete'), () => guarded(async () => { await sync.deleteAccount(); shut(() => toast(t('sec.delete.done'))); }).catch(oops)),
  } });
}
async function secondSheet(a) {
  const run = f => () => guarded(f).catch(oops);
  layer(`<h1>${t('sec.second')}</h1><p>${t('sec.second.d')}</p>`
    + (a.second === 'app' ? '' : rowHtml('app', 'device-mobile', t('sec.app.on')))
    + (a.second ? '' : rowHtml('email', 'tray', t('sec.email2.on')))
    + (a.second ? rowHtml('codes', 'list-numbers', t('sec.backups.new', { n: a.backups })) + rowHtml('off', 'x', t('sec.second.off'), 'data-bad') : ''), { act: {
    app: run(appStep), email: run(async () => showBackups((await sync.secondEmail()).codes)), codes: run(async () => showBackups((await sync.newBackups()).codes)),
    off: () => confirmSheet(t('sec.second.off.q'), t('sec.second.off.w'), t('sec.second.off'), run(async () => { await sync.secondOff(); shut(() => toast(t('sec.second.gone'))); })),
  } });
}
async function appStep() {
  const { key } = await sync.secondApp();
  form('sec.app', `${t('sec.app.d')}<br><br><b class="key" translate="no">${esc(key.match(/.{1,4}/g).join(' '))}</b>`, [codeField('sec.app.code')], 'sync.next', ({ code }) => guarded(async () => showBackups((await sync.secondAppConfirm(code)).codes)),
    link('copy', 'copy'), { copy: () => copy(key) });
}
const copy = text => navigator.clipboard.writeText(text).then(() => toast(t('copied')), () => toast(t('failed')));
function showBackups(codes) {
  layer(`<h1>${t('sec.backups')}</h1><p>${t('sec.backups.d')}</p><p class="key codes" translate="no">${codes.map(c => `<span>${esc(c)}</span>`).join(' ')}</p><button class="lnk" data-l="copy">${t('copy')}</button><button class="cta wide" data-l="kept">${t('sync.kept')}</button>`, {
    act: { copy: () => copy(codes.join('\n')), kept: () => shut(() => toast(t('sec.second.done'))) },
  });
}
async function loginsSheet(a) {
  const how = h => h === 'google' ? 'Google' : h === 'github' ? 'GitHub' : t(HOW[h] || 'sync.code');
  layer(`<h1>${t('sec.logins')}</h1><p>${t('sec.logins.d')}</p><ul class="info">${a.logins.map(l => `<li><b>${esc(l.device)}</b><br>${esc([when(l.at), how(l.how), l.net].filter(Boolean).join(' · '))}</li>`).join('') || `<li>${t('sec.logins.none')}</li>`}</ul>`);
}
function newEmailStep() {
  form('sec.email', t('sec.email.d'), [emailField], 'sync.next', ({ email }) => guarded(async () => { await sync.changeEmail(email); finishEmailStep(email); }));
}
function finishEmailStep(email) {
  form('sec.email.finish', esc(t('sec.email.finish.d', { e: email })), [['password', 'sync.password', 'password', 'autocomplete="current-password"']], 'sec.email.go', ({ password }) => guarded(async () => {
    await sync.finishEmail(email, password);
    shut(() => toast(t('sec.email.done')));
  }), link('other', 'sec.email.other'), { other: () => newEmailStep() });
}
