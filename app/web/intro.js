// The introduction: four short screens. Each answer changes the app. The plan is in docs/onboarding.md.
import { t, count, lang, setLang } from './i18n.js';
import * as st from './store.js';
import { $, ic, pickSheet, pickFile, toast } from './ui.js';
import { quiet, cascade } from './motion.js';
import { makeBook, kindRows, lengthPick, wireLength } from './book.js';

const { esc, prefs } = st;
// welcome, name, then four choices; a book adds its title and length
const SHORT = 5, LAST = 7;
const WHY = [['work', 'briefcase'], ['personal', 'house'], ['school', 'graduation-cap'], ['book', 'book-open']];
const WRITES = [['todo', 'check-circle'], ['ideas', 'lightbulb'], ['journal', 'moon'], ['meeting', 'chat-circle'], ['study', 'graduation-cap']];
const LOOKS = [['light', 'sun'], ['dark', 'moon'], ['system', 'device-mobile']];
const STARTS = [['home', 'house'], ['today', 'calendar-blank'], ['last', 'clock-counter-clockwise']];
const USED = { work: ['work'], personal: ['home', 'journal'], school: ['study'], book: [] }; // which templates to offer first
let shown = -1; // the step on the screen before this one
const LANGS = { en: 'English', id: 'Indonesia' };
export const swatches = a => `<div class="acc" role="group" aria-label="${t('accent')}">${st.ACCENTS.map(x => `<button ${a} data-id="${x}" data-accent="${x || 'ink'}" aria-pressed="${prefs.accent === x}" aria-label="${t('a.' + (x || 'ink'))}">${ic('check', 20)}</button>`).join('')}</div>`;

/** tools: app, paint, depth, and done(first time). */
export function intro({ app, paint, depth, done }) {
  if (prefs.ob?.say) prefs.ob = null; // an older version kept other answers
  const o = prefs.ob ||= { step: 0, name: prefs.name };
  o.writes ||= [];
  const again = () => intro({ app, paint, depth, done });
  const keep = () => st.savePrefs();
  const to = n => {
    const d = depth(), fwd = n > o.step;
    if (!fwd && d) return history.back();
    o.step = n;
    history[fwd ? 'pushState' : 'replaceState']({ n: fwd ? d + 1 : 0, i: n }, '');
    keep(); again();
  };
  const head = (title, sub) => `<div class="oh"><h1>${esc(title).replace('\n', '<br>')}</h1>${sub ? `<p>${sub}</p>` : ''}</div>`;
  const foot = label => `<div class="ft"><button class="cta wide" data-i="next">${label}</button></div>`;
  /** One question, large cards. Continue waits for a choice. */
  const choice = (key, list, on, words) => `<div class="scroll">${head(t('q.' + key), t('q.' + key + 'Sub'))}<div class="cards">${list.map(([k, i]) => `<button class="pick" data-i="${key}" data-id="${k}" aria-pressed="${on.includes(k)}">${ic(i, 26)}<span>${t(words + k)}</span></button>`).join('')}</div></div><div class="ft"><button class="cta wide" data-i="next" ${on.some(Boolean) ? '' : 'disabled'}>${t('next')}</button></div>`;
  const pages = [
    () => `<div class="ow"><section><header class="lgx"><img class="logo" src="logo/logo-ink.svg" alt="Notti"><button class="lang" data-i="lang">${ic('globe', 20)}<span>${LANGS[lang.now]}</span>${ic('caret-down', 15)}</button></header><div class="ot1"><h1>${esc(t('w.title')).replace('\n', '<br>')}</h1><p>${t('w.sub')}</p></div></section><div class="yb"><button class="cta wide" data-i="next">${t('start')}</button><button class="lnk" data-i="restore">${t('bringBack')}</button></div></div>`,
    () => `<div class="scroll">${head(t('n.title'), t('n.sub'))}<input class="field nm" maxlength="40" value="${esc(o.name)}" placeholder="${t('n.ph')}" aria-label="${t('n.ph')}" autocomplete="given-name" enterkeyhint="next"></div>${foot(t('next'))}`,
    () => choice('why', WHY, [o.why], 'why.'),
    () => choice('write', WRITES, o.writes, 'wr.'),
    () => choice('look', LOOKS, [o.theme], 'look.'),
    () => choice('start', STARTS, [o.start], 'start.'),
    () => `<div class="scroll">${head(t('w.book'), t('w.bookSub'))}<input class="field bt" maxlength="120" value="${esc(o.title || '')}" placeholder="${t('bk.name')}" aria-label="${t('bk.name')}" enterkeyhint="next">${kindRows('data-i="kind"', o.kind || prefs.kind)}</div>${foot(t('next'))}`,
    () => `<div class="scroll">${head(t('w.len'), t('w.lenSub'))}${lengthPick('data-i="goal"', o.goal ?? prefs.goal)}</div>${foot(t('bk.make'))}`,
  ];
  const n = o.step = Math.min(o.step, LAST), of = o.why === 'book' ? LAST : SHORT, bar = `<header class="ot"><button data-i="back" aria-label="${t('back')}">${ic('caret-left', 22)}</button><div class="pr" role="img" aria-label="${t('step', { n, m: of })}"><i style="transform:scaleX(${n / of})"></i></div><button data-i="skip">${t('skip')}</button></header>`;
  app.innerHTML = `<div class="intro s${n}">${n ? bar : ''}${pages[n]()}</div>`;
  const box = $('.intro'), parts = box.querySelectorAll('.scroll > *');
  if (shown !== n) {
    const dir = shown < 0 ? 0 : n > shown ? 1 : -1;
    cascade(parts, { x: dir * 28, y: 0 });
    if (n && !quiet()) $('.pr i').animate([{ transform: `scaleX(${Math.max(0, shown) / of})` }, { transform: `scaleX(${n / of})` }], { duration: 400, easing: 'cubic-bezier(.23,1,.32,1)' });
    shown = n;
  }
  const bt = $('.bt'), nm = $('.nm'), none = $('.len') && wireLength(box, v => { o.goal = v; keep(); });
  if (bt) { bt.oninput = () => { o.title = bt.value; keep(); }; bt.onkeydown = e => { if (e.key === 'Enter') to(LAST); }; }
  if (nm) { nm.oninput = () => { o.name = nm.value.trim(); keep(); }; nm.onkeydown = e => { if (e.key === 'Enter') to(2); }; nm.focus({ preventScroll: true }); }

  /** Makes the book, if one was described. */
  async function finish(made) {
    if (made) await makeBook({ title: o.title || '', type: o.kind || prefs.kind, goal: o.goal ?? prefs.goal });
    prefs.name = o.name;
    prefs.intro = true;
    prefs.uses = USED[o.why] || [];
    prefs.writes = o.writes;
    if (o.start) prefs.start = o.start;
    prefs.ob = null;
    shown = -1;
    await st.savePrefs();
    done();
  }
  box.onclick = e => {
    const b = e.target.closest('[data-i]'), a = b?.dataset.i, id = b?.dataset.id;
    if (a === 'lang') pickSheet(t('language'), Object.entries(LANGS).map(([k, v]) => [k, 'globe', v]), lang.now, k => { setLang(prefs.lang = k); again(); keep(); });
    if (a === 'back') to(n - 1);
    if (a === 'next') { if (n === LAST || (n === SHORT && o.why !== 'book')) { b.disabled = true; finish(n === LAST); } else to(n + 1); }
    if (a === 'restore') pickFile(window.Android ? '*/*' : '.json,application/json', async f => {
      try {
        const got = await st.restore(await f.text());
        if (got < 0) return toast(t('backupBad'));
        toast(count('backupIn', got));
        finish(false);
      } catch (e) { console.error(e); toast(t('failed')); }
    });
    if (a === 'skip') { b.disabled = true; finish(false); }
    if (a === 'why') { o.why = id; again(); keep(); }
    if (a === 'write') { o.writes = o.writes.includes(id) ? o.writes.filter(x => x !== id) : [...o.writes, id]; again(); keep(); }
    if (a === 'look') { o.theme = prefs.theme = id; paint(); again(); keep(); }
    if (a === 'start') { o.start = id; again(); keep(); }
    if (a === 'kind') { o.kind = id; again(); keep(); }
    if (a === 'goal') none();
  };
}
export function greeting(name) {
  const h = new Date().getHours(), hi = t('hi.' + (h >= 4 && h < 11 ? 1 : h >= 11 && h < 18 ? 2 : 3));
  return name ? `${hi}, ${name}` : hi;
}
