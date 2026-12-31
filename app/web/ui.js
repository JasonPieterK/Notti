// Small shared parts: icons, messages, sheets and Back.
import { t, lang } from './i18n.js';
import { esc, prefs, dateText, dateWriter } from './store.js';
import { AFTER, quiet, dismiss, pullDown } from './motion.js';

export const $ = (s, r = document) => r.querySelector(s);
// The icons are put in the page once. As a file, the phone read them again for each new screen.
let sheet = 'icons.svg#';
export async function loadIcons() {
  try {
    const text = await (await fetch('icons.svg')).text(), box = document.createElement('div');
    box.hidden = true;
    box.innerHTML = text.replaceAll('<symbol id="', '<symbol id="i-');
    document.body.append(box);
    sheet = '#i-';
  } catch (e) { console.error(e); } // the file still works
}
export const ic = (n, s = 20) => `<svg width="${s}" height="${s}" aria-hidden="true"><use href="${sheet}${n}"/></svg>`;

let timer;
export function toast(text, action, run) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(text)}</span>${action ? `<button>${esc(action)}</button>` : ''}`;
  if (action) $('button', el).onclick = () => { el.classList.remove('on'); run(); };
  el.classList.add('on');
  clearTimeout(timer);
  timer = setTimeout(() => el.classList.remove('on'), action ? 6000 : 3500);
}
/** Takes a message away before its time. */
export function hush() {
  clearTimeout(timer);
  $('#toast').classList.remove('on');
}

// A sheet or a full screen over the page. The phone's Back closes it.
let open = null;
export function layer(html, { full = false, act = {}, ready, closed } = {}) {
  const swap = !!open;
  open?.closed?.();
  const root = $('#layer'), from = swap ? open.from : document.activeElement;
  open = { closed, from, then: null };
  root.innerHTML = full ? `<div class="full" role="dialog" aria-modal="true"></div>` : `<div class="dim" data-l="close"></div><div class="sheet" role="dialog" aria-modal="true" tabindex="-1"><button class="x" data-l="close" aria-label="${t('close')}">${ic('x', 18)}</button>${html}</div>`;
  root.className = swap ? 'on swap' : 'on';
  setTimeout(() => { if (open) $('#app').inert = true; }, quiet() ? 0 : AFTER); // it styles the whole screen again, so not while the sheet moves
  const box = root.lastElementChild;
  box.onclick = null;
  root.onclick = e => {
    const b = e.target.closest('[data-l]');
    if (!b) return;
    if (b.dataset.l === 'close') return shut();
    act[b.dataset.l]?.(b);
  };
  if (!swap) history.pushState({ layer: 1 }, '');
  if (!full) { box.focus({ preventScroll: true }); pullDown(box, () => shut()); }
  ready?.(box);
}
/** Closes the sheet, then runs `then`. */
export function shut(then) {
  if (!open) return then?.();
  open.then = then;
  history.back();
}
/** True when Back only closed a sheet. */
export function closedByBack() {
  if (!open) return false;
  const o = open;
  open = null;
  const root = $('#layer');
  dismiss(root);
  root.className = '';
  root.innerHTML = '';
  $('#app').inert = false;
  o.closed?.();
  if (o.then) o.then();
  else if (o.from?.isConnected && !o.from.isContentEditable && !/^(INPUT|TEXTAREA)$/.test(o.from.tagName)) o.from.focus({ preventScroll: true });
  return true;
}

export const row = (act, icon, label, extra = '') => `<button class="row" data-l="${act}" ${extra}>${ic(icon, 22)}<span>${esc(label)}</span></button>`;
// ---- Choices are rows with an icon: `mark` is 'check' for one of a list, 'sw' for on or off, 'go' to open a list.
export const choice = (attrs, icon, label, { on, sub = '', now = '', mark = 'check' } = {}) => `<button class="pk" ${attrs}${on === undefined ? '' : ` aria-pressed="${!!on}"`}>${ic(icon, 22)}<span><b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>${now ? `<em>${esc(now)}</em>` : ''}${mark === 'go' ? ic('caret-right', 15) : `<i class="${mark === 'sw' ? 'psw' : 'pmk'}">${mark === 'sw' ? '' : ic('check', 15)}</i>`}</button>`;
/** A list to pick one from. `items` = [id, icon, label]. */
export function pickSheet(title, items, now, run) {
  layer(`<h1>${esc(title)}</h1><div class="ch">${items.map(([id, icon, label]) => choice(`data-l="one" data-id="${esc(id)}"`, icon, label, { on: id === now })).join('')}</div>`, { act: { one: b => shut(() => run(b.dataset.id)) } });
}
/** For what cannot be undone: the button must be held for two seconds. */
export function holdSheet(q, w, yes, run) {
  let wait = 0;
  layer(`<h1>${esc(q)}</h1><p>${esc(w)}</p><button class="cta wide danger hold"><span>${esc(yes)}</span></button><p class="soft">${t('hold')}</p><button class="lnk" data-l="close">${t('cancel')}</button>`, {
    ready: box => {
      const b = $('.hold', box), stop = () => { clearTimeout(wait); wait = 0; b.classList.remove('on'); };
      const start = () => { if (wait) return; b.classList.add('on'); wait = setTimeout(() => { wait = 0; shut(run); }, 2000); };
      b.onpointerdown = start;
      b.onpointerup = b.onpointerleave = b.onpointercancel = b.onblur = stop;
      b.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); start(); } };
      b.onkeyup = stop;
      b.oncontextmenu = e => e.preventDefault();
    },
    closed: () => clearTimeout(wait),
  });
}
/** The person types a word before everything goes. */
export function typeSheet(q, w, word, yes, run) {
  layer(`<h1>${esc(q)}</h1><p>${esc(w)}</p><input class="field" autocomplete="off" autocapitalize="characters" aria-label="${esc(t('typeIt', { w: word }))}" placeholder="${esc(t('typeIt', { w: word }))}"><button class="cta wide danger" data-l="yes" disabled>${esc(yes)}</button><button class="lnk" data-l="close">${t('cancel')}</button>`, {
    act: { yes: () => shut(run) },
    ready: box => { $('input', box).oninput = e => { $('[data-l=yes]', box).disabled = e.target.value.trim().toUpperCase() !== word; }; },
  });
}
export function confirmSheet(q, w, yes, run) {
  layer(`<h1>${esc(q)}</h1><p>${esc(w)}</p><button class="cta wide danger" data-l="yes">${esc(yes)}</button><button class="lnk" data-l="close">${t('cancel')}</button>`, { act: { yes: () => shut(run) } });
}
export function askText(title, value, run) {
  layer(`<h1>${esc(title)}</h1><input class="field" maxlength="60" value="${esc(value)}" aria-label="${esc(title)}" enterkeyhint="done"><button class="cta wide" data-l="ok">${t('save')}</button>`, {
    act: { ok }, ready: b => { const i = $('input', b); i.focus(); i.select(); i.onkeydown = e => e.key === 'Enter' && ok(); },
  });
  function ok() { const v = $('#layer input').value.trim(); if (v) shut(() => run(v)); }
}

export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function when(ms) {
  const fmt = o => dateWriter(lang.now, o).format(ms), age = Date.now() - ms;
  if (age < 6e4) return t('now');
  if (localDay(new Date(ms)) === localDay()) return fmt({ hour: 'numeric', minute: '2-digit' });
  if (age < 6 * 864e5) return fmt({ weekday: 'long' });
  return prefs.dates !== 'auto' ? dateText(ms, lang.now) : fmt({ day: 'numeric', month: 'short', ...(age > 300 * 864e5 && { year: 'numeric' }) });
}
export function pickFile(accept, run) {
  const i = Object.assign(document.createElement('input'), { type: 'file', accept, hidden: true });
  document.body.append(i); // Android needs it in the page
  i.onchange = () => { if (i.files[0]) run(i.files[0]); i.remove(); };
  i.oncancel = () => i.remove();
  i.click();
}
/** Gives a kept file back to the person. */
/** Hands a file to the Android app, piece by piece. */
async function pass(blob) {
  Android.backupStart();
  for (let at = 0; at < blob.size; at += 3e5) {
    const part = await new Promise((ok, no) => { const r = new FileReader; r.onload = () => ok(r.result.split(',')[1] || ''); r.onerror = () => no(r.error); r.readAsDataURL(blob.slice(at, at + 3e5)); });
    if (!Android.bytesPart(part)) throw Error('no space');
  }
}
/** Sends a file to another app. A computer that cannot do that saves it. */
export async function send({ blob, name, type }, title) {
  if (window.Android) { await pass(blob); return Android.shareFile(name, type, title); }
  const file = new File([blob], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file], title }); } catch (e) { if (e.name !== 'NotAllowedError') throw e; }
  }
  return download(blob, name);
}
export async function download(blob, name) {
  if (window.Android) {
    await pass(blob);
    return Android.saveAs(name);
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function openLink(u) {
  if (window.Android) Android.openLink(u); else window.open(u, '_blank', 'noopener,noreferrer');
}
