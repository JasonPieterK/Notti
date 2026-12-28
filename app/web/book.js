// Books. A book is a page with `book`; its chapters are the pages inside it with `ch`: status, summary and place.
import { t, lang } from './i18n.js';
import * as st from './store.js';
import { $, ic, layer, shut } from './ui.js';

const { esc, titleOf, live, prefs } = st;
export const KINDS = ['fiction', 'nonfiction'], GOALS = [0, 30000, 60000, 90000];
const STATUS = ['idea', 'draft', 'revise', 'done'];
const number = n => n.toLocaleString(lang.now);
export const books = () => st.alive().filter(n => n.book).sort((a, b) => a.created - b.created);
export const chaptersOf = b => st.childrenOf(b.id).filter(n => n.ch);
const wordsIn = n => (st.plain(n).match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) || []).length;
const save = n => { n.updated = Date.now(); st.saveNote(n).catch(() => {}); };

/** Makes the book, its first chapters and its helper pages. */
export async function makeBook({ title, type, goal }) {
  const at = Date.now();
  const book = st.newNote({ title: title.trim() || t('bk.untitled'), icon: '📖', book: { type, goal } });
  const fiction = type === 'fiction';
  const page = async (icon, key, heads) => {
    const n = st.newNote({ parent: book.id, title: t(key), icon, blocks: heads.flatMap(h => [{ t: 'h2', h: esc(t(h)) }, { t: 'text', h: '' }]) });
    await st.saveNote(n);
    return { t: 'page', n: n.id };
  };
  const helpers = fiction
    ? [await page('🧑', 'bk.people', ['bk.who', 'bk.wants']), await page('🗺️', 'bk.world', ['bk.places', 'bk.notes'])]
    : [await page('🎯', 'bk.reader', ['bk.forWhom', 'bk.promise']), await page('🔎', 'bk.research', ['bk.sources', 'bk.notes'])];
  book.blocks = [{ t: 'callout', h: esc(t(fiction ? 'bk.premise' : 'bk.idea')) }, ...helpers];
  await st.saveNote(book);
  const names = fiction ? [1, 2, 3].map(i => t('bk.chapterN', { n: i })) : [t('bk.intro'), t('bk.chapterN', { n: 1 }), t('bk.end')];
  for (const [i, name] of names.entries()) await st.saveNote(st.newNote({ parent: book.id, title: name, ch: { s: 'idea', sum: '', o: i }, created: at + i }));
  if (!prefs.open.includes(book.id)) prefs.open.push(book.id);
  await st.savePrefs();
  return book;
}

/** The questions for a new book: name, kind and length. */
export function newBook(done) {
  let type = 'fiction', goal = 60000;
  const chips = (a, list, on, label) => `<div class="chips pick">${list.map(v => `<button data-l="${a}" data-id="${v}" aria-pressed="${v === on}">${label(v)}</button>`).join('')}</div>`;
  const press = b => b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
  layer(`<h1>${t('bk.new')}</h1><input class="field" maxlength="120" placeholder="${t('bk.name')}" aria-label="${t('bk.name')}" enterkeyhint="done"><h2>${t('bk.kind')}</h2>${chips('type', KINDS, type, v => t('bk.' + v))}<h2>${t('bk.length')}</h2>${chips('goal', GOALS, goal, goalName)}<button class="cta wide" data-l="make">${t('bk.make')}</button>`, {
    act: {
      type: b => { type = b.dataset.id; press(b); }, goal: b => { goal = +b.dataset.id; press(b); },
      make: b => { b.disabled = true; const title = $('#layer .field').value; shut(async () => done(await makeBook({ title, type, goal }))); },
    },
  });
}
export const goalName = v => v ? t('bk.words', { n: number(v) }) : t('bk.noGoal');

const progress = b => {
  const list = chaptersOf(b), words = list.reduce((a, n) => a + wordsIn(n), 0), goal = b.book.goal;
  return { list, words, part: goal ? Math.min(1, words / goal) : 0, line: goal ? t('bk.of', { n: number(words), m: number(goal) }) : t('bk.words', { n: number(words) }) };
};
const bar = p => `<span class="prog" aria-hidden="true"><i style="transform:scaleX(${p})"></i></span>`;

/** The books on Home: how far each one is, and the way back into the writing. */
export function shelf() {
  return books().map(b => {
    const p = progress(b), worked = p.list.filter(n => n.updated - n.created > 1000).sort((x, y) => y.updated - x.updated), last = worked[0] || p.list[0]; // a new book starts at its first chapter
    return `<div class="bkc" data-key="${b.id}"><a href="#/n/${b.id}"><b>${esc(titleOf(b))}</b><small>${p.line}</small>${bar(p.part)}</a>${last ? `<a class="go" href="#/n/${last.id}"><span>${t('bk.continue')}</span><small>${esc(titleOf(last))}</small></a>` : ''}</div>`;
  }).join('') + `<button class="row add" data-key="add" data-a="book">${ic('plus', 19)}<span>${t('bk.new')}</span></button>`;
}

const word = s => t(s === 'idea' ? 'bk.s.idea' : 'bk.' + s);
const tag = s => `<span class="tag st-${s}">${word(s)}</span>`;

/** The chapter list on a book's page: open, add, and drag into another order. */
export function chapterList(box, b, go) {
  const draw = () => {
    const p = progress(b);
    box.innerHTML = `<div class="bkh"><small>${p.line}</small>${bar(p.part)}</div><h2>${t('bk.chapters')}</h2><ol class="chl">${p.list.map((n, i) => `<li data-id="${n.id}"><a href="#/n/${n.id}"><i>${i + 1}</i><span><b>${esc(titleOf(n))}</b>${n.ch.sum ? `<small>${esc(n.ch.sum)}</small>` : ''}</span>${tag(n.ch.s)}</a><button class="grip" aria-label="${t('bk.move', { t: titleOf(n) })}">${ic('list-dashes', 20)}</button></li>`).join('')}</ol><button class="row add" data-add>${ic('plus', 19)}<span>${t('bk.add')}</span></button>`;
  };
  const place = ids => { ids.forEach((id, i) => { const n = live(id); if (n && n.ch.o !== i) { n.ch.o = i; save(n); } }); draw(); };
  const ids = () => chaptersOf(b).map(n => n.id);
  box.onclick = e => {
    if (!e.target.closest('[data-add]')) return;
    const list = chaptersOf(b), n = st.newNote({ parent: b.id, title: t('bk.chapterN', { n: list.length + 1 }), ch: { s: 'idea', sum: '', o: list.length ? list.at(-1).ch.o + 1 : 0 } });
    st.notes.set(n.id, n);
    save(n);
    draw();
  };
  box.onkeydown = e => {
    const li = e.target.closest('.grip')?.parentElement, by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!li || !by) return;
    e.preventDefault();
    const all = ids(), i = all.indexOf(li.dataset.id), j = i + by;
    if (j < 0 || j >= all.length) return;
    [all[i], all[j]] = [all[j], all[i]];
    place(all);
    box.querySelector(`li[data-id="${li.dataset.id}"] .grip`).focus();
  };
  // The row follows the finger; the others step aside.
  box.onpointerdown = e => {
    const grip = e.target.closest('.grip');
    if (!grip) return;
    e.preventDefault();
    const li = grip.parentElement, rows = [...li.parentElement.children], from = rows.indexOf(li), tops = rows.map(r => r.offsetTop), high = li.offsetHeight, y = e.clientY;
    let to = from;
    li.classList.add('held');
    grip.setPointerCapture(e.pointerId);
    grip.onpointermove = m => {
      const dy = m.clientY - y, mid = tops[from] + dy + high / 2;
      to = rows.reduce((at, r, i) => i < from && mid < tops[i] + r.offsetHeight / 2 ? Math.min(at, i) : i > from && mid > tops[i] + r.offsetHeight / 2 ? i : at, from);
      li.style.transform = `translateY(${dy}px)`;
      rows.forEach((r, i) => { if (r !== li) r.style.transform = i >= to && i < from ? `translateY(${high}px)` : i <= to && i > from ? `translateY(${-high}px)` : ''; });
    };
    grip.onpointerup = grip.onpointercancel = () => {
      grip.onpointermove = grip.onpointerup = grip.onpointercancel = null;
      const all = rows.map(r => r.dataset.id);
      all.splice(to, 0, ...all.splice(from, 1));
      place(all);
    };
  };
  draw();
}

/** Status and summary at the top of a chapter's page. */
export function chapterHead(box, n, locked) {
  box.innerHTML = `<div class="chips pick" role="group" aria-label="${t('bk.status')}">${STATUS.map(s => `<button data-s="${s}" aria-pressed="${n.ch.s === s}">${word(s)}</button>`).join('')}</div><textarea class="field sum" rows="2" maxlength="300" placeholder="${t('bk.summary')}" aria-label="${t('bk.summary')}">${esc(n.ch.sum)}</textarea>`;
  box.inert = !!locked;
  let wait = 0;
  box.onclick = e => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    n.ch.s = b.dataset.s;
    box.querySelectorAll('[data-s]').forEach(x => x.setAttribute('aria-pressed', x === b));
    save(n);
  };
  box.oninput = e => { n.ch.sum = e.target.value; n.updated = Date.now(); clearTimeout(wait); wait = setTimeout(() => save(n), 300); };
  box.onfocusout = () => { clearTimeout(wait); st.saveNote(n).catch(() => {}); };
}
