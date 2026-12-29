// Books. A book is a page with `book`; its chapters are the pages inside it with `ch`: status, summary and place.
import { t, lang } from './i18n.js';
import * as st from './store.js';
import * as D from './db.js';
import { $, ic, layer, shut, choice, pickSheet } from './ui.js';

const { esc, titleOf, live, prefs } = st;
export const KINDS = ['fiction', 'nonfiction'], ICONS = { fiction: 'quotes', nonfiction: 'lightbulb', idea: 'lightbulb', draft: 'pencil-simple-line', revise: 'arrow-counter-clockwise', done: 'check-square' };
const STATUS = ['idea', 'draft', 'revise', 'done'];
const number = n => n.toLocaleString(lang.now);
export const books = () => st.alive().filter(n => n.book).sort((a, b) => a.created - b.created);
export const chaptersOf = b => st.childrenOf(b.id).filter(n => n.ch);
/** Every page with words of its own, in book order: chapters, each followed by its scenes. */
const written = b => chaptersOf(b).flatMap(n => [n, ...chaptersOf(n)]);
const wordsIn = n => (st.plain(n).match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) || []).length;
export const bookWords = b => written(b).reduce((a, n) => a + wordsIn(n), 0);
const save = n => { n.updated = Date.now(); st.saveNote(n).catch(() => {}); };
/** The book a chapter or scene belongs to. */
export function bookOf(n) { for (let p = n; p; p = st.parentOf(p)) if (p.book) return p; return null; }
export const isScene = n => !!(n.ch && st.parentOf(n)?.ch);

// ---- Words a day
/** Remembers how many words the book had at the start of today. Call before the person writes. */
export function startDay(b) {
  const d = D.day(new Date());
  if (b.book.day?.d === d) return;
  b.book.day = { d, base: bookWords(b) };
  save(b);
}
export function pace(b, words) {
  const today = Math.max(0, words - (b.book.day?.d === D.day(new Date()) ? b.book.day.base : words));
  const { due, goal } = b.book;
  if (!due || !goal) return { today };
  const days = D.daysBetween(D.day(new Date()), due) + 1, left = goal - (words - today);
  return { today, days, need: days > 0 ? Math.max(0, Math.ceil(left / days)) : 0 };
}
const paceLine = (b, words) => {
  const p = pace(b, words);
  if (!b.book.due || !b.book.goal) return p.today ? t('bk.today', { n: number(p.today) }) : '';
  if (p.days <= 0) return t('bk.late');
  return t('bk.pace', { n: number(p.today), m: number(p.need), d: number(p.days) });
};

/** Makes the book, its first chapters and its helper pages. */
export async function makeBook({ title, type, goal }) {
  const at = Date.now();
  const book = st.newNote({ title: title.trim() || t('bk.untitled'), icon: 'book-open', book: { type, goal } });
  const fiction = type === 'fiction';
  const page = async (icon, key, heads) => {
    const n = st.newNote({ parent: book.id, title: t(key), icon, blocks: heads.flatMap(h => [{ t: 'h2', h: esc(t(h)) }, { t: 'text', h: '' }]) });
    await st.saveNote(n);
    return { t: 'page', n: n.id };
  };
  const helpers = fiction
    ? [await page('user', 'bk.people', ['bk.who', 'bk.wants']), await page('map-trifold', 'bk.world', ['bk.places', 'bk.notes'])]
    : [await page('target', 'bk.reader', ['bk.forWhom', 'bk.promise']), await page('magnifying-glass', 'bk.research', ['bk.sources', 'bk.notes'])];
  book.blocks = [{ t: 'callout', h: esc(t(fiction ? 'bk.premise' : 'bk.idea')) }, ...helpers];
  book.book[fiction ? 'people' : 'reader'] = helpers[0].n;
  if (fiction) book.book.places = helpers[1].n;
  await st.saveNote(book);
  const names = fiction ? [1, 2, 3].map(i => t('bk.chapterN', { n: i })) : [t('bk.intro'), t('bk.chapterN', { n: 1 }), t('bk.end')];
  for (const [i, name] of names.entries()) await st.saveNote(st.newNote({ parent: book.id, title: name, ch: { s: 'idea', sum: '', o: i }, created: at + i }));
  if (!prefs.open.includes(book.id)) prefs.open.push(book.id);
  await st.savePrefs();
  return book;
}

/** Fiction or not: two rows. */
export const kindRows = (a, on) => `<div class="ch">${KINDS.map(k => choice(`${a} data-id="${k}"`, ICONS[k], t('bk.' + k), { on: k === on, sub: t(`bk.${k}.d`) })).join('')}</div>`;
/** The length goal: a slider, and a switch for no goal. */
export const lengthPick = (a, goal) => `<div class="len">${ic('file-text', 40)}<output>${goalName(goal)}</output><input type="range" min="10000" max="150000" step="10000" value="${goal || 60000}" aria-label="${t('bk.length')}"><div class="ends" aria-hidden="true"><span>${number(10000)}</span><span>${number(150000)}</span></div></div><div class="ch">${choice(a, 'minus', t('bk.noGoal'), { on: !goal, mark: 'sw' })}</div>`;
/** Keeps the slider, the words and the switch in step. Returns what to do when the switch is tapped. */
export function wireLength(root, set) {
  const range = root.querySelector('.len input'), out = root.querySelector('.len output'), off = root.querySelector('.len+.ch .pk');
  const show = v => { out.textContent = goalName(v); off.setAttribute('aria-pressed', !v); set(v); };
  range.oninput = () => show(+range.value);
  return () => show(off.getAttribute('aria-pressed') === 'true' ? +range.value : 0);
}
/** The questions for a new book: name, kind and length. */
export function newBook(done) {
  let type = prefs.kind, goal = prefs.goal, none;
  layer(`<h1>${t('bk.new')}</h1><input class="field" maxlength="120" placeholder="${t('bk.name')}" aria-label="${t('bk.name')}" enterkeyhint="done"><h2>${t('bk.kind')}</h2>${kindRows('data-l="type"', type)}<h2>${t('bk.length')}</h2>${lengthPick('data-l="goal"', goal)}<button class="cta wide" data-l="make">${t('bk.make')}</button>`, {
    act: {
      type: b => { type = b.dataset.id; b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); },
      goal: () => none(),
      make: b => { b.disabled = true; const title = $('#layer .field').value; shut(async () => done(await makeBook({ title, type, goal }))); },
    },
    ready: box => { none = wireLength(box, v => { goal = v; }); },
  });
}
export const goalName = v => v ? t('bk.words', { n: number(v) }) : t('bk.noGoal');

const progress = b => {
  const list = chaptersOf(b), words = bookWords(b), goal = b.book.goal;
  return { list, words, part: goal ? Math.min(1, words / goal) : 0, line: goal ? t('bk.of', { n: number(words), m: number(goal) }) : t('bk.words', { n: number(words) }) };
};
const bar = p => `<span class="prog" aria-hidden="true"><i style="transform:scaleX(${p})"></i></span>`;

/** The books on Home: how far each one is, and the way back into the writing. */
export function shelf() {
  return books().map(b => {
    startDay(b);
    const p = progress(b), all = written(b).filter(n => !n.ch.part);
    const last = all.filter(n => n.updated - n.created > 1000).sort((x, y) => y.updated - x.updated)[0] || all[0]; // a new book starts at its first chapter
    const day = paceLine(b, p.words);
    return `<div class="bkc" data-key="${b.id}"><a href="#/n/${b.id}"><b>${esc(titleOf(b))}</b><small>${p.line}</small>${day ? `<small>${day}</small>` : ''}${bar(p.part)}</a>${last ? `<a class="go" href="#/n/${last.id}"><span>${t('bk.continue')}</span><small>${esc(titleOf(last))}</small></a>` : ''}</div>`;
  }).join('') + `<button class="row add" data-key="add" data-a="book">${ic('plus', 19)}<span>${t('bk.new')}</span></button>`;
}

const word = s => t(s === 'idea' ? 'bk.s.idea' : 'bk.' + s);
const tag = s => `<span class="chst">${ic(ICONS[s], 16)}${word(s)}</span>`;

/** The list inside a book (parts and chapters) or a chapter (scenes): open, add, and drag into another order. */
export function chapterList(box, top, go) {
  const book = !!top.book;
  let naming = false;
  const draw = () => {
    const list = chaptersOf(top), cards = prefs.bookView === 'cards';
    let num = 0;
    const item = n => {
      if (n.ch.part) return `<li data-id="${n.id}" class="part_"><a href="#/n/${n.id}"><span><b>${esc(titleOf(n))}</b></span></a>${grip(n)}</li>`;
      num++;
      return `<li data-id="${n.id}"><a href="#/n/${n.id}"><i>${num}</i><span><b>${esc(titleOf(n))}</b>${n.ch.sum ? `<small>${esc(n.ch.sum)}</small>` : ''}</span>${tag(n.ch.s)}</a>${grip(n)}</li>`;
    };
    const grip = n => `<button class="grip" aria-label="${t('bk.move', { t: titleOf(n) })}">${ic('list-dashes', 20)}</button>`;
    let head = '';
    if (book) {
      const p = progress(top), day = paceLine(top, p.words);
      head = `<div class="bkh"><small>${p.line}</small>${day ? `<small>${day}</small>` : ''}${bar(p.part)}</div>${top.book.goal ? `<label class="due">${ic('calendar-blank', 22)}<b>${t('bk.due')}</b><input type="date" value="${top.book.due || ''}" min="${D.day(new Date())}"></label>` : ''}`;
    }
    box.innerHTML = `${head}<h2>${t(book ? 'bk.chapters' : 'bk.scenes')}</h2>${list.length > 1 ? `<div class="ch">${choice('data-view', cards ? 'squares-four' : 'list-bullets', t('show_'), { now: t(cards ? 'bk.cards' : 'bk.list'), mark: 'go' })}</div>` : ''}<ol class="chl${cards ? ' cards' : ''}">${list.map(item).join('')}</ol><button class="row add" data-add="ch">${ic('plus', 19)}<span>${t(book ? 'bk.add' : 'bk.addScene')}</span></button>${book ? `<button class="row add" data-add="part">${ic('folder-plus', 19)}<span>${t('bk.addPart')}</span></button>` : ''}`;
  };
  const place = ids => { ids.forEach((id, i) => { const n = live(id); if (n && n.ch.o !== i) { n.ch.o = i; save(n); } }); draw(); };
  const ids = () => chaptersOf(top).map(n => n.id);
  box.onchange = e => { if (e.target.type !== 'date') return; if (e.target.value) top.book.due = e.target.value; else delete top.book.due; save(top); draw(); };
  box.onclick = e => {
    if (e.target.closest('[data-view]')) return pickSheet(t('show_'), [['list', 'list-bullets', t('bk.list')], ['cards', 'squares-four', t('bk.cards')]], prefs.bookView || 'list', v => { prefs.bookView = v; st.savePrefs(); draw(); });
    const add = e.target.closest('[data-add]')?.dataset.add;
    if (!add) return;
    const list = chaptersOf(top), part = add === 'part', count = list.filter(n => !n.ch.part === !part).length + 1;
    const n = st.newNote({ parent: top.id, title: t(part ? 'bk.partN' : book ? 'bk.chapterN' : 'bk.sceneN', { n: count }), ch: { s: 'idea', sum: '', o: list.length ? list.at(-1).ch.o + 1 : 0, ...(part && { part: true }) } });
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
  // The row or card follows the finger; it lands where the finger is.
  box.onpointerdown = e => {
    const grip = e.target.closest('.grip');
    if (!grip) return;
    e.preventDefault();
    const li = grip.parentElement, rows = [...li.parentElement.children], from = rows.indexOf(li);
    const at = rows.map(r => ({ x: r.offsetLeft + r.offsetWidth / 2, y: r.offsetTop + r.offsetHeight / 2 })), x0 = e.clientX, y0 = e.clientY, cards = li.parentElement.classList.contains('cards');
    let to = from;
    li.classList.add('held');
    grip.setPointerCapture(e.pointerId);
    grip.onpointermove = m => {
      const dx = cards ? m.clientX - x0 : 0, dy = m.clientY - y0, mid = { x: at[from].x + dx, y: at[from].y + dy };
      const gap = i => Math.hypot(at[i].x - mid.x, at[i].y - mid.y);
      to = rows.reduce((best, r, i) => (gap(i) < gap(best) ? i : best), from);
      li.style.transform = `translate(${dx}px,${dy}px)`;
      rows.forEach((r, i) => {
        if (r === li) return;
        const step = i >= to && i < from ? 1 : i <= to && i > from ? -1 : 0;
        r.style.transform = !step ? '' : cards ? `translate(${at[i + step].x - at[i].x}px,${at[i + step].y - at[i].y}px)` : `translateY(${step * li.offsetHeight}px)`;
      });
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

// ---- The whole book as one page, for export
/** Chapters in order with their scenes. Summaries and status stay out. */
export function bookDoc(b, onlyDone, author = '') {
  const blocks = [{ t: 'title', h: esc(titleOf(b)) }, ...(author ? [{ t: 'author', h: esc(author) }] : [])];
  const list = chaptersOf(b).filter(n => n.ch.part || !onlyDone || n.ch.s === 'done');
  blocks.push(...list.map(n => ({ t: 'text', h: esc(titleOf(n)), ...(!n.ch.part && { i: 1 }) })));
  // Headings inside a chapter go below the chapter's own heading.
  const body = n => n.blocks.filter(x => x.h !== '' && x.t !== 'page' && x.t !== 'db').map(x => ({ ...x, t: { h: 'h2', th: 'h2', h2: 'h3', th2: 'h3' }[x.t] || x.t }));
  for (const n of list) {
    blocks.push({ t: 'h', h: esc(titleOf(n)), br: true }, ...body(n));
    chaptersOf(n).filter(x => !onlyDone || x.ch.s === 'done' || n.ch.s === 'done').forEach((x, i) => blocks.push(...(i ? [{ t: 'hr' }] : []), ...body(x)));
  }
  return { id: b.id, title: titleOf(b), icon: '', blocks, whole: true };
}

/** Status and summary at the top of a chapter's page. */
export function chapterHead(box, n, locked) {
  const draw = () => {
    box.innerHTML = `<div class="ch">${choice('data-status', ICONS[n.ch.s], t('bk.status'), { now: word(n.ch.s), mark: 'go' })}</div><textarea class="field sum" rows="2" maxlength="300" placeholder="${t('bk.summary')}" aria-label="${t('bk.summary')}">${esc(n.ch.sum)}</textarea>`;
  };
  draw();
  box.inert = !!locked;
  let wait = 0;
  box.onclick = e => {
    if (!e.target.closest('[data-status]')) return;
    pickSheet(t('bk.status'), STATUS.map(s => [s, ICONS[s], word(s)]), n.ch.s, s => { n.ch.s = s; save(n); draw(); });
  };
  box.oninput = e => { n.ch.sum = e.target.value; n.updated = Date.now(); clearTimeout(wait); wait = setTimeout(() => save(n), 300); };
  box.onfocusout = () => { clearTimeout(wait); st.saveNote(n).catch(() => {}); };
}
