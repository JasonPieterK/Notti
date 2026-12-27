// The screens for sign-in and sync, used by Settings.
import { t } from './i18n.js';
import * as sync from './sync.js';
import { $, layer, shut, toast, confirmSheet, when } from './ui.js';
import { esc } from './store.js';

export function accountHtml() {
  const s = sync.status, btn = (a, k, extra = '') => `<button class="lnk" data-s="${a}" ${extra}>${t(k)}</button>`;
  if (!sync.ready) return `<p class="lead">${t('account.d')}</p><p class="lead">${t('sync.notSet')}</p>`;
  if (!s.email) return `<button class="cta wide" data-s="signin">${t('sync.signIn')}</button><p class="lead">${t('sync.d')}</p>`;
  if (!s.unlocked) return `<p class="lead">${esc(s.email)}</p><button class="cta wide" data-s="signin">${t('sync.finish')}</button>${btn('signout', 'sync.signOut')}`;
  const state = s.busy ? t('sync.busy') : s.error ? t('sync.error') : s.at ? t('sync.at', { t: when(s.at) }) : t('sync.waiting');
  return `<p class="lead">${esc(s.email)}<br><span class="sync-state" role="status">${esc(state)}${s.big ? `<br>${t('sync.big')}` : ''}</span></p>${btn('syncnow', 'sync.now')}${btn('signout', 'sync.signOut')}${btn('wipe', 'sync.wipe', 'data-bad')}`;
}
export function accountClick(a) {
  if (a === 'signin') sync.status.email ? vaultStep() : emailStep();
  if (a === 'syncnow') sync.run();
  if (a === 'signout') confirmSheet(t('sync.signOut.q'), t('sync.signOut.w'), t('sync.signOut'), () => sync.signOut());
  if (a === 'wipe') confirmSheet(t('sync.wipe.q'), t('sync.wipe.w'), t('sync.wipe'), () => sync.deleteRemote().catch(() => toast(t('failed'))));
}

/** A sheet with fields and one button. The button waits while the server answers. */
function form(title, note, fields, button, run, extra = '') {
  const input = ([name, label, type, more = '']) => `<input class="field" name="${name}" type="${type}" aria-label="${t(label)}" placeholder="${t(label)}" ${more}>`;
  let busy = false;
  const go = async () => {
    if (busy) return;
    const box = $('#layer .sheet'), values = Object.fromEntries([...box.querySelectorAll('input')].map(i => [i.name, i.type === 'password' ? i.value : i.value.trim()]));
    if (Object.values(values).some(v => !v)) return;
    busy = true; $('[data-l=ok]', box).disabled = true;
    try { await run(values); }
    catch (e) { console.warn(e.message); toast(t(e.status === 429 ? 'sync.slow' : e.status ? 'sync.refused' : e.name === 'OperationError' ? 'sync.wrong' : 'sync.offline')); }
    busy = false;
    const b = $('#layer [data-l=ok]'); if (b) b.disabled = false;
  };
  layer(`<h1>${t(title)}</h1><p>${note}</p>${fields.map(input).join('')}<button class="cta wide" data-l="ok">${t(button)}</button>${extra}`, {
    act: { ok: go, recovery: () => recoveryStep() },
    ready: box => { $('input', box)?.focus(); box.onkeydown = e => { if (e.key === 'Enter') go(); }; },
  });
}
function emailStep() {
  form('sync.signIn', t('sync.email.d'), [['email', 'sync.email', 'email', 'autocomplete="email" maxlength="200"']], 'sync.send', async ({ email }) => {
    await sync.sendCode(email);
    form('sync.code', esc(t('sync.code.d', { e: email })), [['code', 'sync.code', 'text', 'inputmode="numeric" autocomplete="one-time-code" maxlength="10"']], 'sync.next', async ({ code }) => {
      await sync.verify(email, code);
      await vaultStep();
    });
  });
}
let row;
async function vaultStep() {
  try { row = await sync.vault(); } catch (e) { console.warn(e.message); return toast(t('sync.offline')); }
  if (row) return form('sync.password', t('sync.password.d'), [['password', 'sync.password', 'password', 'autocomplete="current-password"']], 'sync.open', async ({ password }) => {
    await sync.unlock(row, password);
    shut(() => toast(t('sync.on')));
  }, `<button class="lnk" data-l="recovery">${t('sync.useRecovery')}</button>`);
  form('sync.newPassword', t('sync.newPassword.d'), [['a', 'sync.password', 'password', 'autocomplete="new-password"'], ['b', 'sync.again', 'password', 'autocomplete="new-password"']], 'sync.next', async ({ a, b }) => {
    if (a.length < 10) return toast(t('sync.short'));
    if (a !== b) return toast(t('sync.differ'));
    const made = await sync.createVault(a);
    layer(`<h1>${t('sync.recovery')}</h1><p>${t('sync.recovery.d')}</p><p class="key" translate="no">${made.recovery}</p><button class="lnk" data-l="copy">${t('copy')}</button><button class="cta wide" data-l="kept">${t('sync.kept')}</button>`, {
      act: {
        copy: () => navigator.clipboard.writeText(made.recovery).then(() => toast(t('copied')), () => toast(t('failed'))),
        kept: async () => { try { await made.keep(); shut(() => toast(t('sync.on'))); } catch (e) { console.warn(e.message); toast(t('sync.offline')); } },
      },
    });
  });
}
function recoveryStep() {
  form('sync.useRecovery', t('sync.useRecovery.d'), [['code', 'sync.recovery', 'text', 'autocomplete="off" autocapitalize="characters" spellcheck="false"']], 'sync.open', async ({ code }) => {
    await sync.unlock(row, code, true);
    shut(() => toast(t('sync.on')));
  });
}
