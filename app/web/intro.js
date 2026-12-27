// The introduction: seven short screens. Each answer changes the app. The plan is in docs/onboarding.md.
import { t, lang, setLang } from './i18n.js';
import * as st from './store.js';
import { $, ic } from './ui.js';
import { quiet, cascade } from './motion.js';
import { mascot, wake } from './mascot.js';
import { USES, templateOf } from './templates.js';

const { esc, prefs } = st;
const inLang = pair => pair[lang.now === 'id' ? 1 : 0];
const LAST = 6;
const useOf = id => USES.find(u => u.id === id);
let shown = -1; // the step on the screen before this one
export const langHtml = a => [['en', 'English'], ['id', 'Indonesia']].map(([k, v]) => `<button ${a} data-id="${k}" lang="${k}" aria-pressed="${lang.now === k}">${v}</button>`).join('');
export const swatches = a => `<div class="acc" role="group" aria-label="${t('accent')}">${st.ACCENTS.map(x => `<button ${a} data-id="${x}" data-accent="${x || 'ink'}" aria-pressed="${prefs.accent === x}" aria-label="${t('a.' + (x || 'ink'))}">${ic('check', 20)}</button>`).join('')}</div>`;

/** The pages an answer sheet makes: [{ use, pages: [{ tpl, title }] }]. */
export function planOf(o) {
  return o.uses.map(useOf).filter(Boolean).map(u => {
    const said = o.say[u.id] || [], own = o.own[u.id] || [];
    const pages = [...said.map(i => u.say[i]).filter(Boolean).map(s => ({ tpl: s[2], title: inLang(s) })), ...own.map(title => ({ tpl: u.own, title }))];
    return { use: u, pages: pages.length ? pages : u.base.map(id => ({ tpl: id, title: inLang(templateOf(id).title) })) };
  });
}

/** tools: app, paint, depth, make(template id, fields) and done(first time). */
export function intro({ app, paint, depth, make, done }) {
  if (!prefs.ob?.say) prefs.ob = null; // an older version kept other answers
  const o = prefs.ob ||= { step: 0, name: prefs.name, uses: [], say: {}, own: {}, text: '' };
  const again = () => intro({ app, paint, depth, make, done });
  const keep = () => st.savePrefs();
  // Two questions at most. With nothing chosen, there is nothing to ask.
  const asked = () => o.uses.slice(0, 2).map(useOf).filter(Boolean);
  const to = n => {
    const d = depth(), fwd = n > o.step;
    if (n === 3 && !o.uses.length) n = fwd ? 4 : 2;
    if (!fwd && d) return history.back();
    o.step = n;
    history[fwd ? 'pushState' : 'replaceState']({ n: fwd ? d + 1 : 0, i: n }, '');
    keep(); again();
  };
  const head = (title, sub) => `<div class="oh"><h1>${esc(title).replace('\n', '<br>')}</h1>${sub ? `<p>${sub}</p>` : ''}</div>`;
  const foot = label => `<div class="ft"><button class="cta wide" data-i="next">${label}</button></div>`;
  const choice = (a, id, on, label, extra = '') => `<button data-i="${a}" data-id="${esc(id)}" aria-pressed="${on}" ${extra}>${on ? ic('check', 15) : ''}${esc(label)}</button>`;
  const words = u => `${u.say.map((s, i) => choice('say', i, (o.say[u.id] || []).includes(i), inLang(s), `data-u="${u.id}"`)).join('')}${(o.own[u.id] || []).map((w, i) => choice('unown', i, true, w, `data-u="${u.id}"`)).join('')}`;
  const sample = () => {
    const rows = planOf(o).flatMap(g => g.pages.map(p => [templateOf(p.tpl)?.icon || g.use.icon, p.title])).slice(0, 3);
    if (!rows.length) rows.push(['🛒', inLang(templateOf('shopping').title)], ['🌙', inLang(templateOf('journal').title)]);
    return `<div class="pv" aria-hidden="true"><b>${esc(greeting(o.name))}</b>${rows.map(([i, x], n) => `<span><i class="ck ${n ? '' : 'on'}">${n ? '' : ic('check', 14)}</i><i class="emo">${i}</i>${esc(x)}</span>`).join('')}<em>${t('new')}</em></div>`;
  };
  const pages = [
    () => `<div class="ow"><section><header class="lgx"><img class="logo" src="logo/logo-ink.svg" alt="Notti"><div class="lang">${langHtml('data-i="lang"')}</div></header><div class="ot1"><h1>${esc(t('w.title')).replace('\n', '<br>')}</h1><p>${t('w.sub')}</p></div></section><div class="yb">${mascot('normal', 132)}<button class="cta wide" data-i="next">${t('start')}</button></div></div>`,
    () => `<div class="scroll">${head(t('n.title'), t('n.sub'))}<input class="field nm" maxlength="40" value="${esc(o.name)}" placeholder="${t('n.ph')}" aria-label="${t('n.ph')}" autocomplete="given-name" enterkeyhint="next"></div>${foot(t('next'))}`,
    () => `<div class="scroll">${head(o.name ? t('g.titleN', { t: o.name }) : t('g.title'), t('g.sub'))}<div class="gs">${USES.map(u => `<button class="gl" data-i="use" data-id="${u.id}" aria-pressed="${o.uses.includes(u.id)}"><span class="pic"><img class="art" src="art/${u.art}.webp" alt="" draggable="false"></span><b>${t('u.' + u.id)}</b><i class="tk">${ic('check', 15)}</i></button>`).join('')}</div></div>${foot(t('next'))}`,
    () => `<div class="scroll">${head(t('f.title'), t('f.sub'))}${asked().map(u => `<section class="qs" data-u="${u.id}"><h2><i class="emo">${u.icon}</i>${esc(inLang(u.ask))}</h2><div class="chips">${words(u)}</div><form class="own"><input class="field" maxlength="40" placeholder="${esc(inLang(u.ph))}" aria-label="${esc(inLang(u.ph))}" enterkeyhint="done"><button aria-label="${t('addOwn')}: ${esc(inLang(u.ph))}">${ic('plus', 20)}</button></form></section>`).join('')}</div>${foot(t('next'))}`,
    () => `<div class="scroll">${head(t('c.title'), t('c.sub'))}${sample()}${swatches('data-i="accent"')}<div class="chips thm">${['system', 'light', 'dark'].map(x => choice('theme', x, prefs.theme === x, t(x))).join('')}</div></div>${foot(t('next'))}`,
    () => `<div class="scroll">${head(t('s.title'), t('s.sub'))}<div class="opn">${[['home', 'house'], ['today', 'calendar-blank'], ['last', 'clock-counter-clockwise']].map(([k, i]) => `<button class="row big" data-i="open" data-id="${k}" aria-pressed="${prefs.start === k}">${ic(i, 24)}<span><b>${t('start.' + k)}</b><small>${t('open.' + k)}</small></span><i class="tk">${ic('check', 15)}</i></button>`).join('')}</div></div>${foot(t('next'))}`,
    () => `<div class="scroll">${head(t('q.title'), t('q.sub'))}<textarea class="wr" maxlength="500" placeholder="${t('q.ph')}" aria-label="${t('q.title')}">${esc(o.text)}</textarea><div class="chips try"><span>${t('q.try')}</span>${['q.a', 'q.b'].map(k => `<button data-i="try">${t(k)}</button>`).join('')}</div></div>${foot(t(o.text.trim() ? 'q.save' : 'q.open'))}`,
  ];
  const n = o.step, bar = `<header class="ot"><button data-i="back" aria-label="${t('back')}">${ic('caret-left', 22)}</button><div class="pr" role="img" aria-label="${t('step', { n, m: LAST })}"><i style="transform:scaleX(${n / LAST})"></i></div><button data-i="skip">${t('skip')}</button></header>`;
  app.innerHTML = `<div class="intro s${n}">${n ? bar : ''}${pages[n]()}</div>`;
  const box = $('.intro'), parts = box.querySelectorAll('.scroll > *');
  if (shown !== n) {
    const dir = shown < 0 ? 0 : n > shown ? 1 : -1;
    cascade(parts, { x: dir * 28, y: 0 });
    if (n === 2) cascade(box.querySelectorAll('.gl'), { wait: 60, step: 35 });
    if (n && !quiet()) $('.pr i').animate([{ transform: `scaleX(${Math.max(0, shown) / LAST})` }, { transform: `scaleX(${n / LAST})` }], { duration: 400, easing: 'cubic-bezier(.23,1,.32,1)' });
    shown = n;
  }
  wake($('.yb .masc'), quiet());
  const wr = $('.wr'), nm = $('.nm');
  if (wr) { wr.oninput = () => { o.text = wr.value; $('.ft .cta').textContent = t(o.text.trim() ? 'q.save' : 'q.open'); keep(); }; wr.focus({ preventScroll: true }); }
  if (nm) { nm.oninput = () => { o.name = nm.value.trim(); keep(); }; nm.onkeydown = e => { if (e.key === 'Enter') to(2); }; nm.focus({ preventScroll: true }); }

  /** Makes a page for each group, with its pages inside, then the first note. */
  async function finish() {
    const now = Date.now();
    let at = now - 5000;
    for (const { use, pages: list } of planOf(o)) {
      const made = [];
      for (const p of list) made.push(await make(p.tpl, { title: p.title, starter: true, created: ++at, updated: at }));
      const top = st.newNote({ title: t('u.' + use.id), icon: use.icon, cover: 'art:' + use.art, starter: true, created: ++at, updated: at, blocks: [...made.map(x => ({ t: 'page', n: x.id })), { t: 'text', h: '' }] });
      await st.saveNote(top);
      for (const x of made) { x.parent = top.id; await st.saveNote(x); }
      prefs.open.push(top.id);
    }
    const noted = !!o.text.trim();
    if (noted) {
      const [title, ...rest] = o.text.trim().split('\n');
      await st.saveNote(st.newNote({ title, blocks: (rest.length ? rest : ['']).map(l => ({ t: 'text', h: esc(l) })) }));
    }
    prefs.name = o.name;
    prefs.uses = o.uses;
    prefs.intro = prefs.tip = true;
    prefs.ob = null;
    shown = -1;
    await st.savePrefs();
    done();
  }
  /** Draws only the words again, so the keyboard and the text stay. */
  const redraw = u => { $(`.qs[data-u="${u}"] .chips`).innerHTML = words(useOf(u)); keep(); };
  const flip = (list, x) => list.includes(x) ? list.filter(y => y !== x) : [...list, x];
  const only = b => b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
  const add = form => {
    const i = $('input', form), u = form.parentElement.dataset.u, w = i.value.trim();
    if (w && !(o.own[u] ||= []).includes(w) && o.own[u].length < 6) o.own[u].push(w);
    i.value = '';
    redraw(u);
  };
  box.onsubmit = e => { e.preventDefault(); add(e.target); };
  box.onclick = e => {
    const b = e.target.closest('[data-i]'), a = b?.dataset.i, id = b?.dataset.id, u = b?.dataset.u;
    if (a === 'lang') { setLang(prefs.lang = id); again(); keep(); }
    if (a === 'back') to(n - 1);
    if (a === 'next') { box.querySelectorAll('.own').forEach(f => $('input', f).value.trim() && add(f)); if (n === LAST) { b.disabled = true; finish(); } else to(n + 1); }
    if (a === 'skip') { b.disabled = true; finish(); }
    if (a === 'use') { o.uses = flip(o.uses, id); b.setAttribute('aria-pressed', o.uses.includes(id)); keep(); }
    if (a === 'say') { o.say[u] = flip(o.say[u] || [], +id); redraw(u); }
    if (a === 'unown') { o.own[u].splice(+id, 1); redraw(u); }
    if (a === 'accent') { prefs.accent = id; only(b); paint(); keep(); }
    if (a === 'theme') { prefs.theme = id; paint(); keep(); again(); }
    if (a === 'open') { prefs.start = id; only(b); keep(); }
    if (a === 'try') { wr.value = o.text = b.textContent; wr.oninput(); }
  };
}
export function greeting(name) {
  const h = new Date().getHours(), hi = t('hi.' + (h >= 4 && h < 11 ? 1 : h >= 11 && h < 18 ? 2 : 3));
  return name ? `${hi}, ${name}` : hi;
}
