import { pic, picUrl, iconName, findIcons } from './icons.js';
import { t, count, lang, setLang } from './i18n.js';
import * as st from './store.js';
import { $, ic, loadIcons, layer, shut, closedByBack, toast, row, confirmSheet, askText, localDay, when, pickFile, download, send, choice, pickSheet, holdSheet, typeSheet } from './ui.js';
import { editor, shrink } from './editor.js';
import { drawing } from './draw.js';
import { databaseView, rowProps, chooseKind, makeDatabase, fillRows, sampleTable } from './dbview.js';
import { GROUPS, TEMPLATES, STARTER_LINES, STARTER_TASKS, blocksOf, templateOf, forYou } from './templates.js';
import { shareFile, plainText, formats } from './share.js';
import { AFTER, quiet, leaving, arrive, marks, glide, cascade } from './motion.js';
import { cut, follow } from './long.js';
import { morph, parts } from './morph.js';
import { daysBetween } from './db.js';
import * as keep from './keep.js';
import { shelf, newBook, kindRows, lengthPick, wireLength, chapterList, chapterHead, books, bookDoc, bookOf, isScene, startDay } from './book.js';
import { intro, swatches, greeting } from './intro.js';
import * as sync from './sync.js';
import { openGraph, freshGraph } from './graph.js';
import { accountHtml, accountClick, resume } from './account.js';
import { exportMarkdown, exportCsv, exportHtml, exportPdf, exportAll, importPick, exportDocx } from './export.js';

const { esc, notes, prefs, titleOf } = st;
const app = $('#screen'), homeMain = $('#home'); // on phones Home stays in place under the other screens, so Back is instant
let ed = null, leave = () => {}, saveNow = () => {}, homeScroll = 0;

// ---- Theme
const night = matchMedia('(prefers-color-scheme: dark)');
function paint() {
  const system = window.Android ? Android.systemDark() : night.matches;
  const dark = prefs.theme === 'dark' || (prefs.theme !== 'light' && system);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  Object.assign(document.documentElement.dataset, { size: prefs.textSize, width: prefs.width, lead: prefs.lead });
  if (prefs.accent) document.documentElement.dataset.accent = prefs.accent; else delete document.documentElement.dataset.accent;
  $('meta[name=theme-color]').content = dark ? '#000000' : '#FFFFFF';
  window.Android?.theme(dark);
}
night.onchange = paint;
window.systemTheme = paint; // called by the Android app

// ---- Moving between screens
const route = () => location.hash.slice(2).split('/');
const depth = () => history.state?.n || 0; // how many screens Back can go
export function go(hash, replace) {
  history[replace ? 'replaceState' : 'pushState']({ n: depth() + !replace }, '', hash);
  travel(1);
}
/** Draws the new screen and moves it in: from the right when it is deeper, from the left when it is back. */
let last = null, seen = 0, shownAt = '';
const isTab = p => !p || p === 'books';
function travel(dir) {
  const page = route()[0] || '', same = isTab(page) && isTab(last);
  if (!prefs.intro || location.hash === shownAt) return render(); // the same place does not move
  const old = leaving();
  render();
  arrive(same ? 0 : page === '' ? -1 : dir, old);
}
/** Back to the screen before, or Home when there is none. */
const back = () => depth() ? history.back() : go('#/', true);
addEventListener('popstate', e => {
  if (closedByBack()) return;
  if (welcome.then) { const f = welcome.then; welcome.then = null; return f(); }
  if (prefs.ob) prefs.ob.step = e.state?.i || 0;
  travel(depth() < seen ? -1 : 1);
});

function render() {
  // The same screen again: rows slide to their new place.
  const again = last === route()[0] && last !== null, root = homeMain.on ? homeMain : app, before = again ? marks(root) : new Map;
  draw();
  if (again) glide(root, before);
  last = prefs.intro ? route()[0] || '' : null;
  seen = depth();
  shownAt = location.hash;
}
function draw() {
  leave();
  leave = saveNow = () => {};
  $('#print')?.remove();
  ed = null;
  const [page, id] = route();
  if (page || !prefs.intro || wideScreen.matches) { homeMain.on = false; homeMain.classList.add('away'); }
  if (!prefs.intro) homeMain.replaceChildren();
  if (!prefs.intro) return intro({ app, paint, depth, done: welcome });
  if (page === 'n' && st.live(id)) return noteScreen(notes.get(id));
  if (page === 'search') return searchScreen(decodeURIComponent(id || ''));
  if (page === 'settings') return settingsScreen(id);
  if (page === 'trash') return trashScreen();
  if (page === 'graph') return graphScreen(st.live(id) ? id : '', route()[2] === 'all');
  if (page === 'templates') return templatesScreen();
  if (page === 'books') return booksScreen();
  homeScreen();
}
const wideScreen = matchMedia('(min-width:900px)');
const btn = (a, icon, label, c = '', size = 22, extra = '') => `<button class="${c}" data-a="${a}" aria-label="${esc(label)}" ${extra}>${ic(icon, size)}</button>`;
const shell = main => `<div class="shell"><main>${main}</main></div>`;
const dock = () => `<div class="dock">${btn('search', 'magnifying-glass', t('search'), 'round')}<button class="jot" data-a="jot">${t('jot')}</button>${btn('new', 'note-pencil', t('new'), 'make round', 23)}</div>`;
const newMenu = () => layer(`<h1>${t('new')}</h1>${group(row('page', 'note-pencil', t('new')) + row('book', 'book-open', t('bk.new')))}`, { act: { page: () => shut(() => create()), book: () => shut(() => actions.book()) } });

// One click handler for the page. A button names its action in data-a.
$('#app').addEventListener('click', e => {
  const link = e.target.closest('a[href^="#/"]');
  if (link) { e.preventDefault(); return go(link.getAttribute('href')); }
  const b = e.target.closest('[data-a]');
  if (b) actions[b.dataset.a]?.(b);
});
const actions = {
  back, home: () => go('#/'), gallery: () => go('#/templates'), search: () => go('#/search'),
  today: () => today(), jot: () => { create(); ed.focus(); }, // straight to the writing
  new: () => create(), shelf: () => go('#/books'), settings: () => go('#/settings'),
  book: () => newBook(b => go('#/n/' + b.id)),
  space: () => menu(prefs.space || 'Notti', [['templates', 'squares-four', 'templates'], ['graph', 'graph', 'graph'], ['import', 'upload-simple', 'importPages']], [['settings', 'gear-six', 'settings'], ['trash', 'trash', 'trash'], ['help', 'lightbulb', 'help']]),
  privMenu: () => menu(t('private'), [['templates', 'squares-four', 'templates'], ['import', 'upload-simple', 'importPages'], ['trash', 'trash', 'trash']]),
  fold: b => { flip(prefs.closed, b.dataset.id); render(); },
  toggle: b => { flip(prefs.open, b.dataset.id); render(); },
  sub: b => create({ parent: b.dataset.id }),
  pageMenu: b => noteMenu(notes.get(b.dataset.id)),
};
function menu(title, ...groups) {
  const to = hash => () => shut(() => go(hash));
  layer(`<h1>${esc(title)}</h1>${groups.map(g => group(g.map(([k, icon, label]) => row(k, icon, t(label))).join(''))).join('')}`, {
    act: { templates: to('#/templates'), graph: () => shut(() => { freshGraph(); go('#/graph'); }), import: () => shut(() => importPick(render)), settings: to('#/settings'), trash: to('#/trash'), help: to('#/settings/help') },
  });
}
function flip(list, x) { const i = list.indexOf(x); if (i < 0) list.push(x); else list.splice(i, 1); st.savePrefs(); }
function today() {
  const day = localDay(), n = st.alive().find(x => x.day === day);
  if (n) go('#/n/' + n.id); else create({ day, title: new Intl.DateTimeFormat(lang.now, { weekday: 'long', day: 'numeric', month: 'long' }).format() });
}
function create(x = {}) {
  ed?.flush();
  const n = st.newNote(x), parent = st.live(n.parent);
  if (parent?.db) n.vals = {};
  if (prefs.tip) { prefs.tip = false; st.savePrefs(); }
  notes.set(n.id, n); // a page on its own is saved after the first change
  if (parent) {
    if (!prefs.open.includes(parent.id)) flip(prefs.open, parent.id);
    // No await: the new page must open at once, so typing is not lost. A failed save shows a message.
    st.saveNote(n).catch(() => {});
    st.addLink(parent, n.id).catch(() => {});
  }
  go('#/n/' + n.id);
  if (x.day) ed.focus(); else $('.title').focus();
}

/** In a novel, "@name" can also make a new person or place. */
function mentions(n, name) {
  const book = bookOf(n);
  if (!book || book.book.type !== 'fiction' || name.length < 2 || st.alive().some(x => titleOf(x).toLowerCase() === name.toLowerCase())) return [];
  return [['people', 'bk.newPerson', 'smiley', 'user'], ['places', 'bk.newPlace', 'globe', 'map-trifold']].map(([k, label, i, icon]) => ({
    i, a: t(label, { n: name }),
    make: () => {
      const home = st.live(book.book[k]) || book, x = st.newNote({ parent: home.id, title: name, icon });
      st.notes.set(x.id, x);
      st.saveNote(x).catch(() => {});
      st.addLink(home, x.id).catch(() => {});
      return x;
    },
  }));
}

// ---- Parts of Home. Wide screens show them beside every page.
const pageIcon = n => n.icon ? `<i class="emo">${pic(n.icon)}</i>` : ic(n.db ? 'table' : st.isBlank(n) ? 'file' : 'file-text', 21);
const listed = () => st.alive().filter(n => !st.isBlank(n) || n.starter || st.parentOf(n));
const spaceMark = () => (prefs.spaceIcon ? `<i class="emo">${pic(prefs.spaceIcon)}</i>` : '<img src="logo/symbol-ink.svg" alt="">');
const tabs = () => {
  const here = route()[0] || '';
  const tab = (a, icon, label, on) => btn(a, icon, t(label), 'tab', 23, on ? 'aria-current="page"' : '');
  return `<header class="top"><button class="space" data-a="space" aria-label="${t('workspace')}">${spaceMark()}</button>${tab('home', 'house', 'home', !here)}${tab('today', 'calendar-blank', 'today')}${tab('shelf', 'book-open', 'books', here === 'books')}</header>`;
};
function treeRow(n, seen) {
  const open = prefs.open.includes(n.id) && !seen.has(n.id), name = titleOf(n), here = route()[0] === 'n' && route()[1] === n.id;
  const kids = open ? st.childrenOf(n.id) : []; // a database shows its rows here too
  return `<li><div class="tr" data-key="${n.id}" ${here ? 'aria-current="page"' : ''}>${btn('toggle', open ? 'caret-down' : 'caret-right', t('expand', { t: name }), 'tg', 17, `data-id="${n.id}" aria-expanded="${open}"`)}<a href="#/n/${n.id}">${pageIcon(n)}<span>${esc(name)}</span></a>${btn('pageMenu', 'dots-three', t('pageOptions', { t: name }), '', 21, `data-id="${n.id}"`)}${btn('sub', 'plus', t('addInside', { t: name }), '', 19, `data-id="${n.id}"`)}</div>${kids.length ? `<ul>${kids.map(x => treeRow(x, new Set([...seen, n.id]))).join('')}</ul>` : open ? `<p class="nokid">${t('noInside')}</p>` : ''}</li>`;
}
function section(key, inner, extra = '') {
  const shut_ = prefs.closed.includes(key);
  return `<section class="sec s-${key}"><header data-key="head"><button class="st" data-a="fold" data-id="${key}" aria-expanded="${!shut_}">${t(key)}${ic(shut_ ? 'caret-right' : 'caret-down', 14)}</button>${extra}</header>${shut_ ? '' : inner}</section>`;
}
function sections() {
  const all = listed(), tree = list => `<ul class="tree">${list.map(n => treeRow(n, new Set())).join('')}</ul>`;
  const favs = all.filter(n => n.pin).sort((a, b) => a.created - b.created), roots = all.filter(n => !st.parentOf(n)).sort((a, b) => a.created - b.created);
  return (favs.length ? section('favorites', tree(favs)) : '')
    + section('private', roots.length ? tree(roots) : '', `<span class="acts">${btn('privMenu', 'dots-three', t('privOptions'), '', 21)}${btn('new', 'plus', t('addPage'), '', 19)}</span>`);
}
const TONES = Object.values(GROUPS);
const tone = id => TONES[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length]; // a page keeps its colour
const recent = n => `<a class="rc" href="#/n/${n.id}" data-id="${n.id}" data-key="${n.id}"><span class="cv">${n.cover ? art(n.cover) : ''}</span><span class="ri">${pageIcon(n)}</span><b>${esc(titleOf(n))}</b></a>`;

function homeScreen() {
  const recents = listed().filter(n => !(n.starter && n.parent)).sort((a, b) => b.updated - a.updated).slice(0, 10);
  if (!prefs.since) { prefs.since = localDay(); st.savePrefs(); }
  const late = prefs.remind && recents.length && daysBetween(prefs.backedUp || prefs.since, localDay()) >= 7;
  const nudge = late ? `<a class="row nudge" data-key="nudge" href="#/settings/files">${ic('download-simple', 20)}<span>${t('s.nudge')}</span>${ic('caret-right', 15)}</a>` : '';
  const html = parts(`<div class="scroll home">${tabs()}${nudge}${recents.length ? section('recents', `<div class="rcs">${recents.map(recent).join('')}</div>`) : ''}${sections()}</div>${dock()}`);
  st.showFiles(html);
  // Home stays in memory: coming back changes only the rows that are different.
  if (wideScreen.matches) { app.innerHTML = shell(''); $('main').append(html); }
  else {
    app.innerHTML = '';
    morph(homeMain, html);
    homeMain.getAnimations().forEach(x => x.cancel());
    homeMain.on = true;
    homeMain.classList.remove('away');
    return;
  }
  const box = $('.scroll');
  box.scrollTop = homeScroll;
  leave = () => { homeScroll = box.scrollTop; };
}
function booksScreen() {
  app.innerHTML = shell(`<div class="scroll home">${tabs()}<h1 class="hi">${t('books')}</h1>${books().length ? shelf() : ''}<div class="first"><button class="cta" data-a="book">${t('bk.new')}</button></div></div>`);
  st.showFiles($('main'));
}
// A long press on a page opens its menu. A long press on New asks: page or book.
$('#app').addEventListener('contextmenu', e => {
  if (e.target.closest('.dock .make')) { e.preventDefault(); return newMenu(); }
  const c = e.target.closest('.rc[data-id],.tr[data-key]');
  if (c) { e.preventDefault(); noteMenu(notes.get(c.dataset.id || c.dataset.key)); }
});

// ---- Covers and stickers
const art = (cover, c = '') => cover.startsWith('file:') ? `<img class="art ${c}" data-file="${esc(cover.slice(5))}" alt="">` : `<img class="art ${c}" src="art/${esc(cover.slice(4))}.webp" alt="" draggable="false">`;
const sticker = s => `<img class="stk" src="stickers/${esc(s)}.svg" alt="">`;

// ---- One page
const crumbs = n => { const out = []; for (let p = st.parentOf(n); p; p = st.parentOf(p)) out.unshift(p); return out; };
function noteScreen(n) {
  const isDb = !!n.db, isRow = !!st.live(n.parent)?.db;
  app.innerHTML = shell(`<div class="note ${isDb ? 'isdb' : ''} ${n.locked ? 'locked' : ''}"><header class="nav">${btn('back', 'caret-left', t('back'), 'bk')}<button class="crumb" data-n="path"></button><button data-n="share" aria-label="${t('share')}">${ic('export', 24)}</button><button data-n="more" aria-label="${t('more')}">${ic('dots-three', 26)}</button></header>${st.parentOf(n) ? `<nav class="path" aria-label="${t('path')}"><a href="#/">${t('home')}</a>${crumbs(n).map(x => `<a href="#/n/${x.id}">${x.icon ? esc(x.icon) + ' ' : ''}${esc(titleOf(x))}</a>`).join('')}</nav>` : ''}
<div class="scroll"><div class="cov"></div><article class="doc"><button class="pgi" data-n="icon" aria-label="${t('changeIcon')}"></button><textarea class="title" rows="1" maxlength="500" placeholder="${t('titlePh')}" aria-label="${t('titlePh')}" enterkeyhint="next">${esc(n.title)}</textarea><div class="meta"></div>${n.book ? '<div class="bkbox"></div>' : ''}${n.ch && !n.ch.part ? '<div class="chbox"></div>' : ''}${isRow ? '<div class="props"></div>' : ''}${isDb ? '<div class="dbpage"></div>' : ''}<div class="body" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${t('text')}" data-ph="${t('bodyPh')}" spellcheck="true"></div>${n.ch && !n.ch.part && !isScene(n) ? '<div class="bkbox scenes"></div>' : ''}<div class="inch"></div><div class="use"></div></article></div>
<div class="bar" role="toolbar" aria-label="${t('add')}"></div></div>`);
  if (prefs.last !== n.id) { prefs.last = n.id; st.savePrefs(); }
  $('.path')?.scrollTo(1e4, 0);
  const title = $('.title');
  title.onblur = () => { title.scrollTop = 0; };
  const size = () => { title.style.height = 'auto'; title.style.height = title.scrollHeight + 'px'; };
  let timer, later, dirty = false;
  const save = () => { clearTimeout(timer); if (dirty) { dirty = false; st.saveNote(n).catch(() => { dirty = true; }); } };
  const touch = () => { n.updated = Date.now(); n.starter = false; dirty = true; clearTimeout(timer); timer = setTimeout(save, 300); if (n.blocks.length < 500) return extra(); clearTimeout(later); later = setTimeout(extra, 1000); }; // counting a giant page at each letter is slow
  function extra() {
    const links = st.backlinks(n.id), tags = st.tagsOf(n), parent = st.parentOf(n);
    const top = parent && st.parentOf(parent), who = !n.ch && (parent?.book || top?.book && [top.book.people, top.book.places].includes(parent.id)) ? links.filter(x => x.ch) : [];
    $('.inch').innerHTML = who.length ? `<h2>${t('bk.in')}</h2>${who.map(x => `<a class="row" href="#/n/${x.id}">${ic('file-text', 20)}<span>${esc(titleOf(x))}</span></a>`).join('')}` : '';
    $('.crumb').innerHTML = `<b>${esc(titleOf(n))}</b><small>${parent ? esc(titleOf(parent)) : ic('lock-simple', 13) + t('private')}</small>`;
    $('.meta').innerHTML = tags.map(x => `<a href="#/search/${encodeURIComponent(x)}">#${esc(x)}</a>`).join('') + (links.length && !n.nolinks ? `<button data-n="links">${ic('link', 17)}${count('linked', links.length)}</button>` : '');
    starters.show(!(isDb || isRow || n.book || n.ch || n.title || !st.isBlank(n) || n.blocks.length > 1));
  }
  const starters = starterCards($('.use'));
  function look() {
    const c = $('.cov');
    c.innerHTML = n.cover ? art(n.cover) : '';
    c.classList.toggle('on', !!n.cover);
    if (n.sticker) c.insertAdjacentHTML('beforeend', sticker(n.sticker));
    c.classList.toggle('st', !!n.sticker);
    $('.pgi').innerHTML = n.icon ? pic(n.icon) : '';
    $('.pgi').hidden = !n.icon;
    $('.note').dataset.font = n.font || prefs.font; // a page's own font wins
    $('.note').classList.toggle('small', !!n.small);
    $('.note').classList.toggle('wide_', !!n.wide);
    st.showFiles(c);
    size();
  }
  const change = x => { Object.assign(n, x); look(); touch(); };
  const database = (box, id, inline = true) => databaseView(box, id, { go, inline, prefs });
  // A database page shows its views instead of a writing area.
  ed = isDb ? { flush() {}, focus() {}, load() {} } : editor($('.body'), $('.bar'), n, { changed: b => { n.blocks = b; touch(); }, mention: q => mentions(n, q), go, pickEmoji: (now, set) => pickIcon({ icon: now }, x => set(x.icon)), database, locked: n.locked });
  if (n.locked) { title.readOnly = true; $('.pgi').disabled = true; if (isRow) $('.props').inert = true; }
  if (isDb) database($('.dbpage'), n.id, false);
  if (isRow) rowProps($('.props'), n.id);
  $('.note').spellcheck = prefs.spell;
  const inBook = n.book ? n : n.ch ? bookOf(n) : null;
  if (inBook) startDay(inBook);
  if ($('.bkbox')) chapterList($('.bkbox'), n, go);
  if ($('.chbox')) chapterHead($('.chbox'), n, n.locked);
  title.oninput = () => { n.title = title.value.replace(/\n/g, ' '); size(); touch(); };
  title.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ed.focus(); } };
  $('.note').onclick = e => {
    const b = e.target.closest('[data-n]'), a = b?.dataset.n;
    if (a === 'share') share(n);
    if (a === 'more') { ed.flush(); noteMenu(n, change); }
    if (a === 'icon') pickIcon(n, change);
    if (a === 'path') showPath(n);
    if (a === 'links') layer(`<h1>${count('linked', st.backlinks(n.id).length)}</h1>${st.backlinks(n.id).map(x => row('open', 'file-text', titleOf(x), `data-id="${x.id}"`)).join('')}`, { act: { open: x => shut(() => go('#/n/' + x.dataset.id)) } });
    if (a === 'db') chooseKind(kind => { makeDatabase(n, kind); render(); });
    if (a === 'templates') go('#/templates');
    if (a === 'use') { starters.clear(); const x = fromTemplate(templateOf(b.dataset.id)); n.title = title.value = x.title; n.icon = x.icon; look(); ed.load(x.blocks); touch(); }
  };
  const hidden = () => { if (document.hidden) { ed?.flush(); save(); } };
  document.addEventListener('visibilitychange', hidden);
  saveNow = save;
  leave = () => {
    starters.stop();
    removeEventListener('resize', size);
    document.removeEventListener('visibilitychange', hidden);
    ed.flush();
    save();
    // Sync can have put a newer copy of this page in its place.
    if (notes.get(n.id) === n && !n.deleted && st.isBlank(n) && !n.starter && !st.backlinks(n.id).length && !st.alive().some(x => x.parent === n.id || x.blocks.some(b => b.n === n.id))) st.erase(n.id).catch(() => {});
  };
  look(); extra();
  if (document.fonts.status !== 'loaded') document.fonts.ready.then(() => title.isConnected && size());
  addEventListener('resize', size);
}
/** Notti's own share sheet: what to send, in which form, then Share or Save. The phone's sheet comes only to pick the app. */
const pick = { format: 'pdf', photos: true, inside: true };
function share(n) {
  ed?.flush();
  const kids = !n.db && st.childrenOf(n.id).length, hasPhotos = [n, ...st.inside(n.id)].some(x => x.blocks.some(b => b.t === 'photo'));
  const sw = (k, icon, label) => choice(`data-l="opt" data-id="${k}"`, icon, t(label), { on: pick[k], mark: 'sw' });
  const opts = () => ({ photos: pick.photos, inside: pick.inside });
  let busy = false;
  const make = async run => {
    if (busy) return;
    busy = true;
    try { await run(await shareFile(n, pick.format, opts())); } catch (e) { if (e.name !== 'AbortError') { console.error(e); toast(t('failed')); } }
    busy = false;
  };
  layer(`<h1>${t('share')}</h1><div class="sprev" data-tone="${tone(n.id)}"><span class="mini" aria-hidden="true"><span class="body">${n.db ? '' : pageHtml(n.blocks.slice(0, 6))}</span></span><b>${pageIcon(n)}<span>${esc(titleOf(n))}</span></b></div><div class="fmts" role="group" aria-label="${t('format')}">${formats().map(([k, name]) => `<button data-l="format" data-id="${k}" aria-pressed="${pick.format === k}">${name}</button>`).join('')}</div><div class="ch">${hasPhotos ? sw('photos', 'image', 'withPhotos') : ''}${kids ? sw('inside', 'file-plus', 'withInside') : ''}</div><button class="cta wide" data-l="send">${t('share')}</button><div class="two_">${row('keep', 'download-simple', t('savePhone'))}${row('copy', 'clipboard', t('copyText'))}</div>`, {
    act: {
      format: b => { pick.format = b.dataset.id; press(b); },
      opt: b => { const k = b.dataset.id; pick[k] = !pick[k]; b.setAttribute('aria-pressed', pick[k]); },
      send: () => make(f => send(f, titleOf(n))),
      keep: () => make(f => download(f.blob, f.name)),
      copy: () => navigator.clipboard.writeText(plainText(n, opts())).then(() => toast(t('copied')), () => toast(t('failed'))),
    },
  });
}
// ---- Page menu
const group = rows => `<div class="group">${rows}</div>`;
function noteMenu(n, changed) {
  // From Home there is no open editor, so save and draw the screen again.
  const apply = x => { if (changed) return changed(x); Object.assign(n, x); st.saveNote(n).then(render, () => {}); };
  const fonts = `<div class="fonts" role="radiogroup">${st.FONTS.map(f => `<button data-l="font" data-id="${f}" data-font="${f}" aria-pressed="${n.font === f}"><i>Ag</i>${t('font.' + f)}</button>`).join('')}</div>`;
  const isRow = !!st.live(n.parent)?.db;
  const sw = (k, icon, label, on) => `<button class="row" data-l="${k}" role="switch" aria-checked="${!!on}">${ic(icon, 22)}<span>${t(label)}</span><i class="sw"></i></button>`;
  const flip_ = (k, b) => { const on = !n[k]; b.setAttribute('aria-checked', k === 'nolinks' ? !on : on); apply({ [k]: on }); };
  const words = (st.plain(n).match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) || []).length;
  const open_ = (icon, label, rows) => `<details class="fold_" name="acts"><summary class="row">${ic(icon, 22)}<span>${t(label)}</span>${ic('caret-down', 15)}</summary>${rows}</details>`;
  const look = fonts + sw('small', 'text-aa', 'smallText', n.small) + sw('wide', 'arrows-down-up', 'fullWidth', n.wide) + row('icon', 'smiley', t(n.icon ? 'changeIcon' : 'addIcon')) + row('cover', 'image', t(n.cover ? 'changeCover' : 'addCover'));
  const page = (n.db ? '' : sw('locked', 'lock-simple', 'lockPage', n.locked)) + sw('nolinks', 'link', 'backlinks', !n.nolinks) + row('history', 'clock-counter-clockwise', t('history')) + row('path', 'folder', t('path')) + row('graph', 'graph', t('graph.see'));
  const send = row('share', 'export', t('share')) + row('export', 'download-simple', t('export')) + row('copy', 'clipboard', t('copyPage'));
  const tidy = row('fav', n.pin ? 'star-fill' : 'star', t(n.pin ? 'unfavorite' : 'favorite')) + (n.db ? '' : row('sub', 'file-plus', t('subPage'))) + row('move', 'arrow-elbow-up-right', t('move')) + row('dup', 'copy', t('duplicate')) + (isRow ? '' : row('asPage', 'squares-four', t('asPage'))) + (st.live(n.parent)?.db ? row('asTemplate', 'file-plus', t('asTemplate')) : '');
  layer(`<h1>${t('actions')}</h1>${group(open_('text-aa', 'm.look', look) + open_('file-text', 'm.page', page) + open_('export', 'm.send', send) + open_('folder', 'm.tidy', tidy))}${group(row('del', 'trash', t('del'), 'data-bad'))}<p class="words">${count('words', words)}</p>`, {
    act: {
      sub: () => shut(() => create({ parent: n.id })),
      font: b => { press(b); apply({ font: b.dataset.id }); },
      small: b => flip_('small', b), wide: b => flip_('wide', b), nolinks: b => flip_('nolinks', b),
      locked: () => shut(() => { apply({ locked: !n.locked }); if (changed) render(); }),
      fav: () => shut(() => apply({ pin: !n.pin })),
      share: () => shut(() => share(n)),
      copy: () => shut(async () => { ed?.flush(); try { await navigator.clipboard.writeText(st.asText(n)); toast(t('copied')); } catch { toast(t('failed')); } }),
      dup: () => shut(async () => {
        ed?.flush();
        const x = await st.duplicate(n, t('copyOf', { t: titleOf(n) })), parent = st.parentOf(x);
        if (parent) await st.addLink(parent, x.id);
        go('#/n/' + x.id);
      }),
      move: () => moveSheet(n),
      asTemplate: () => shut(() => {
        ed?.flush();
        const page = st.live(n.parent), blocks = structuredClone(n.blocks.filter(b => b.t !== 'page' && b.t !== 'db'));
        page.db.templates.push({ id: st.uid(), name: titleOf(n), title: n.title, icon: n.icon, vals: structuredClone(n.vals || {}), blocks: blocks.length ? blocks : [{ t: 'text', h: '' }] });
        st.saveNote(page).then(() => toast(t('templateSaved')), () => {});
      }),
      del: () => shut(async () => {
        ed?.flush();
        await st.trash(n);
        if (route()[0] === 'n' && !st.live(route()[1])) back(); else render();
        toast(t('deleted'), t('undo'), async () => { await st.restorePage(n); render(); });
      }),
      history: () => { ed?.flush(); historySheet(n); },
      export: () => { ed?.flush(); exportSheet(n); },
      asPage: () => shut(async () => { ed?.flush(); await st.saveTemplate(n); toast(t('templateSaved')); }),
      icon: () => pickIcon(n, apply),
      cover: () => decorate(n, apply),
      path: () => showPath(n),
      graph: () => shut(() => { freshGraph(); go('#/graph/' + n.id); }),
    },
  });
}
// ---- History and export
const stampOf = ms => `${st.dateText(ms, lang.now)}, ${new Intl.DateTimeFormat(lang.now, { timeStyle: 'short' }).format(ms)}`;
const previewOf = n => `<pre class="preview">${esc(st.asText(n)) || t('untitled')}</pre>`;
async function historySheet(n) {
  const list = await st.versions(n.id);
  layer(`<h1>${t('history')}</h1><p>${t(list.length ? 'history.d' : 'history.none')}</p>${group(list.map((v, i) => `<button class="row" data-l="see" data-id="${i}">${ic('clock-counter-clockwise', 20)}<span>${stampOf(v.at)}</span></button>`).join(''))}`, {
    act: {
      see: b => {
        const v = list[+b.dataset.id];
        layer(`<h1>${stampOf(v.at)}</h1>${previewOf({ ...n, ...v, id: n.id })}<button class="cta wide" data-l="back_">${t('restoreVersion')}</button>`, {
          act: { back_: () => shut(async () => { leave(); leave = () => {}; await st.restoreVersion(n, v); render(); toast(t('restored')); }) },
        });
      },
    },
  });
}
function exportSheet(n) {
  let done = prefs.onlyDone;
  const of = () => (n.book ? bookDoc(n, done, prefs.author) : n);
  const run = f => () => shut(() => f(of()).catch(e => { console.error(e); toast(t('failed')); }));
  layer(`<h1>${t(n.book ? 'bk.export' : 'export')}</h1>${n.book ? `<div class="ch">${choice('data-l="done"', 'check-square', t('bk.onlyDone'), { on: done, mark: 'sw' })}</div>` : ''}${group((n.book ? row('docx', 'file-text', 'Word') : '') + (n.db ? row('csv', 'table', 'CSV') : row('md', 'file-text', 'Markdown')) + row('html', 'code', 'HTML') + row('pdf', 'file', 'PDF'))}`, {
    act: { done: b => { done = !done; b.setAttribute('aria-pressed', done); }, docx: run(exportDocx), csv: run(exportCsv), md: run(exportMarkdown), html: run(exportHtml), pdf: run(exportPdf) },
  });
}

// ---- Template gallery
const inLang = pair => pair[lang.now === 'id' ? 1 : 0];
const fromTemplate = (x, extra) => st.newNote({ title: inLang(x.title), icon: x.icon, cover: 'art:' + x.art, ...(x.lines && { blocks: blocksOf(inLang(x.lines), GROUPS[x.group]) }), ...extra });
/** Makes a page from a template, or an empty page when there is no template. */
async function makePage(id, extra) {
  const x = templateOf(id), page = x ? fromTemplate(x, extra) : st.newNote(extra);
  if (x?.db) { makeDatabase(page, x.db); fillRows(page, x.rows, lang.now === 'id' ? 1 : 0); }
  await st.saveNote(page);
  return page;
}
/** Six templates for a new page: what the person uses Notti for comes first. */
const suggested = () => [...new Set([...forYou(prefs.uses), ...['shopping', 'journal', 'trip', 'class', 'recipe', 'idea'].map(templateOf)])].filter(x => x.lines).slice(0, 6);
/** "Start from" under an empty page: two templates at a time, taking turns through all of them. Leaves when the person writes. */
function starterCards(box) {
  let timer, going, at = 0;
  const OUT = 'cubic-bezier(.23,1,.32,1)';
  const stop = () => { clearInterval(timer); timer = 0; };
  const clear = () => { stop(); going?.cancel(); going = null; box.inert = false; box.textContent = ''; };
  function draw() {
    const all = [...new Set([...suggested(), ...TEMPLATES.filter(x => x.lines)])];
    const two = () => [0, 1].map(i => all[(at + i) % all.length]).map(x => built(x, `data-n="use" data-id="${x.id}"`)).join('');
    box.innerHTML = `<p>${t('use')}</p><div class="tcs two">${two()}</div><div class="ch">${choice('data-n="db"', 'table', t('db'), { mark: 'go' })}${choice('data-n="templates"', 'squares-four', t('moreTemplates'), { mark: 'go' })}</div>`;
    const row = $('.tcs', box);
    if (quiet()) return; // with "remove animations" nothing changes by itself
    timer = setInterval(() => {
      if (!row.isConnected) return stop();
      // Not under a finger or the keyboard: the card that is tapped is the card that was seen.
      if (document.hidden || row.matches(':hover:active, :focus-within') || row.dataset.held) return;
      const out = row.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-20px)' }], { duration: 260, easing: OUT, fill: 'forwards' });
      out.onfinish = () => {
        if (row.dataset.held) return out.cancel();
        at = (at + 2) % all.length;
        row.innerHTML = two();
        out.cancel();
        row.animate([{ opacity: 0, transform: 'translateX(20px)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: OUT });
      };
    }, 3600);
    row.onpointerdown = () => { row.dataset.held = 1; addEventListener('pointerup', free, { once: true }); addEventListener('pointercancel', free, { once: true }); };
    const free = () => setTimeout(() => delete row.dataset.held, 400);
  }
  return {
    stop, clear,
    show(wanted) {
      if (wanted) {
        if (going) { going.cancel(); going = null; box.inert = false; }
        if (!box.firstChild) draw(); else if (!timer && !quiet()) draw();
        return;
      }
      if (!box.firstChild || going) return;
      stop();
      if (quiet()) return clear();
      box.inert = true;
      going = box.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(16px)' }], { duration: 240, easing: OUT, fill: 'forwards' });
      going.onfinish = clear;
    },
  };
}
/** Blocks as a picture of the page: the same look as the editor, but nothing to edit. */
function pageHtml(blocks) {
  const nums = st.numbers(blocks);
  return blocks.map((b, i) => {
    const at = `class="b" data-t="${b.t}" ${b.k ? `data-k="${b.k}"` : ''} ${b.i ? `data-i="${b.i}"` : ''} ${b.done ? 'data-done="1"' : ''} ${b.t === 'callout' ? `style="--ico:${esc(picUrl(b.e || 'lightbulb'))}"` : ''} ${nums[i] ? `data-num="${nums[i]}"` : ''}`;
    if (b.t === 'hr') return `<div ${at}><hr></div>`;
    if (b.t === 'table') return `<div ${at}><div class="ts"><table class="${b.plain ? 'plain_' : ''}">${b.r.map(r => `<tr>${r.map(c => `<td>${c || '&nbsp;'}</td>`).join('')}</tr>`).join('')}</table></div></div>`;
    return st.TYPES.includes(b.t) ? `<div ${at}>${b.h || '<br>'}</div>` : '';
  }).join('');
}
const insideOf = (built, own, max) => built?.db ? sampleTable(built.db, built.rows, lang.now === 'id' ? 1 : 0) : pageHtml((built ? fromTemplate(built) : own).blocks.slice(0, max));
let only = ''; // the group on show
/** A template as a small picture of its page, with its name under it. */
const card = (id, icon, name, colour, inner, attrs = `data-t_="${esc(id)}" data-key="${esc(id)}"`) => `<button class="tc" ${attrs} data-tone="${colour}" aria-label="${esc(name)}"><span class="mini" aria-hidden="true"><span class="body">${inner}</span></span><b>${icon}<span>${esc(name)}</span></b></button>`;
const built = (x, attrs) => card(x.id, `<i class="emo">${pic(x.icon)}</i>`, inLang(x.title), GROUPS[x.group], insideOf(x, null, 5), attrs);
function templatesScreen() {
  const mine = st.ownTemplates(), you = forYou(prefs.uses).slice(0, 6), groups = Object.keys(GROUPS);
  const part = (title, cards, c = '') => `<section class="tgr"><h2>${title}</h2><div class="tcs ${c}">${cards.join('')}</div></section>`;
  const list = all => {
    const own = mine.length ? part(t('yourTemplates'), mine.map(n => card(n.id, pageIcon(n), n.tpl, tone(n.id), n.db ? '' : insideOf(null, n, 5)))) : '';
    if (only) return part(t('tg.' + only), TEMPLATES.filter(x => x.group === only).map(x => built(x)));
    return (you.length ? part(t('forYou'), you.map(x => built(x)), 'side') : '') + own + (all ? groups : groups.slice(0, 1)).map(g => part(t('tg.' + g), TEMPLATES.filter(x => x.group === g).map(x => built(x)))).join('') + (mine.length || !all ? '' : `<p class="lead">${t('noOwnTemplates')}</p>`);
  };
  const icons = { '': 'squares-four', plan: 'calendar-blank', study: 'lightbulb', work: 'table', home: 'house', travel: 'globe', journal: 'note-pencil', mine: 'star' };
  const groupName = g => t(g ? 'tg.' + g : 'all');
  const filterRow = () => choice('data-filter', icons[only] || 'squares-four', t('show_'), { now: groupName(only), mark: 'go' });
  const whole = quiet() || wideScreen.matches; // on a phone the lower groups come after the slide
  app.innerHTML = shell(`<div class="scroll plain gal"><header class="hd">${btn('back', 'caret-left', t('back'))}<h1>${t('templates')}</h1></header><div class="ch flt_">${filterRow()}</div><div class="tl__">${list(whole)}</div></div>`);
  const box = $('.tl__');
  if (!whole && !only) setTimeout(() => {
    if (!box.isConnected || only) return;
    const more = document.createElement('template'), have = box.querySelectorAll('.tgr').length;
    more.innerHTML = list(true);
    const rest = [...more.content.children].slice(have), next = () => { if (!box.isConnected || only || !rest.length) return; box.append(rest.shift()); setTimeout(next, 40); };
    next();
  }, 360);
  $('.scroll').onclick = e => {
    if (e.target.closest('[data-filter]')) {
      return pickSheet(t('show_'), ['', ...groups].map(g => [g, icons[g] || 'squares-four', groupName(g)]), only, g => {
        only = g;
        $('.flt_').innerHTML = filterRow();
        $('.tl__').innerHTML = list(true);
        $('.scroll').scrollTop = 0;
        cascade($('.tl__').querySelectorAll('.tc'), { y: 10, step: 30, ms: 240 });
      });
    }
    const id = e.target.closest('[data-t_]')?.getAttribute('data-t_'), x = templateOf(id), own = !x && notes.get(id);
    if (x || own) templateSheet(x, own);
  };
}
function templateSheet(built, own) {
  const name = built ? inLang(built.title) : own.tpl, colour = built ? GROUPS[built.group] : tone(own.id), icon = built ? built.icon : own.icon;
  layer(`<h1>${esc(name)}</h1><div class="paper" data-tone="${colour}"><div class="sheet_">${icon ? `<i class="pgi">${pic(icon)}</i>` : ''}<h2>${esc(built ? name : own.title || name)}</h2><div class="body">${own?.db ? `<p>${t('db')}</p>` : insideOf(built, own)}</div></div></div><button class="cta wide" data-l="use">${t('useTemplate')}</button>${own ? group(row('rename', 'pencil-simple-line', t('rename')) + row('kill', 'trash', t('removeItem'), 'data-bad')) : ''}`, {
    act: {
      use: () => shut(async () => go('#/n/' + (own ? await st.duplicate(own, own.title, '') : await makePage(built.id)).id)),
      rename: () => askText(t('rename'), own.tpl, v => { own.tpl = v; st.saveNote(own).then(render, () => {}); }),
      kill: () => shut(() => confirmSheet(t('delTemplate.q', { t: name }), t('delTemplate.w'), t('removeItem'), async () => { await st.trash(own); render(); toast(t('deleted'), t('undo'), async () => { await st.restorePage(own); render(); }); })),
    },
  });
}
function showPath(n) {
  const line = (x, i) => `<button class="row" data-l="open" data-id="${x.id}" style="padding-left:${14 + i * 20}px">${pageIcon(x)}<span>${esc(titleOf(x))}</span></button>`;
  layer(`<h1>${t('private')}</h1>${group([...crumbs(n), n].map(line).join(''))}`, { act: { open: b => shut(() => { if (b.dataset.id !== route()[1]) go('#/n/' + b.dataset.id); }) } });
}
function moveSheet(n) {
  const not = new Set([n.id, ...st.inside(n.id).map(x => x.id)]);
  const list = listed().filter(x => !not.has(x.id)).sort((a, b) => b.updated - a.updated);
  const to = (id, icon, label) => `<button class="row" data-l="to" data-id="${id}" aria-pressed="${(st.parentOf(n)?.id || '') === id}">${icon}<span>${esc(label)}</span></button>`;
  layer(`<h1>${t('move')}</h1>${group(to('', ic('lock-simple', 21), t('private')) + list.map(x => to(x.id, pageIcon(x), titleOf(x))).join(''))}`, {
    act: { to: b => shut(async () => { ed?.flush(); await st.move(n, b.dataset.id); render(); }) },
  });
}
function pickIcon(n, apply) {
  const now = iconName(n.icon);
  const grid = q => findIcons(q).map(x => `<button data-l="pick" data-id="${x}" aria-label="${x.replaceAll('-', ' ')}" aria-pressed="${x === now}">${pic(x)}</button>`).join('') || `<p>${t('noIcons')}</p>`;
  layer(`<h1>${t('icon')}</h1><input class="field" type="search" enterkeyhint="search" autocomplete="off" aria-label="${t('findIcon')}" placeholder="${t('findIcon')}"><div class="emos">${grid('')}</div>${n.icon ? `<button class="lnk" data-l="none">${t('removeIcon')}</button>` : ''}`, {
    act: { pick: b => shut(() => apply({ icon: b.dataset.id })), none: () => shut(() => apply({ icon: '' })) },
    ready: box => { $('input', box).oninput = e => { $('.emos', box).innerHTML = grid(e.target.value); }; },
  });
}
const covers = now => `<h2>${t('cover')}</h2><div class="rw"><button class="no" data-l="cover" data-id="" aria-pressed="${!now}" aria-label="${t('none')}">${ic('x', 22)}</button>${st.ARTS.map(a => `<button data-l="cover" data-id="art:${a}" aria-pressed="${now === 'art:' + a}" aria-label="${t('cover')}: ${a}">${art('art:' + a)}</button>`).join('')}<button class="no" data-l="own" aria-pressed="${now.startsWith('file:')}" aria-label="${t('ownPhoto')}">${ic('image', 24)}</button></div>`;
const stickers = now => `<h2>${t('sticker')}</h2><div class="rw"><button class="no" data-l="stick" data-id="" aria-pressed="${!now}" aria-label="${t('none')}">${ic('x', 22)}</button>${st.STICKERS.map(s => `<button class="no" data-l="stick" data-id="${s}" aria-pressed="${now === s}" aria-label="${t('sticker')}: ${s}"><img src="stickers/${s}.svg" alt=""></button>`).join('')}</div>`;
const press = b => b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
const ownCover = run => pickFile('image/*', async f => { try { run('file:' + await st.saveFile(await shrink(f))); } catch (e) { console.error(e); toast(t('badPhoto')); } });
function decorate(n, apply) {
  let { cover, sticker: s } = n;
  layer(`<h1>${t(n.cover ? 'changeCover' : 'addCover')}</h1>${covers(cover)}${stickers(s)}<button class="cta wide" data-l="close">${t('done')}</button>`, {
    act: { cover: b => { cover = b.dataset.id; press(b); }, stick: b => { s = b.dataset.id; press(b); }, own: b => ownCover(c => { cover = c; press(b); }) },
    closed: () => { if (cover !== n.cover || s !== n.sticker) apply({ cover, sticker: s }); },
  });
}

// ---- Search
const find = { q: '', titles: false, newest: false };
function searchScreen(tag) {
  if (tag) find.q = tag;
  app.innerHTML = shell(`<div class="scroll sr" aria-live="polite"></div><div class="sf"><div class="sfi">${ic('magnifying-glass', 22)}<input type="text" inputmode="search" enterkeyhint="search" value="${esc(find.q)}" placeholder="${t('s.ph')}" aria-label="${t('s.ph')}" autocomplete="off"><button class="flt" aria-label="${t('s.filter')}">${ic('funnel-simple', 22)}</button></div><button class="clr" data-a="back" aria-label="${t('s.clear')}">${ic('x', 22)}</button></div>`);
  const input = $('.sf input'), out = $('.sr');
  let stop = () => {};
  const where = n => { const p = st.parentOf(n); return t('s.in', { t: p ? titleOf(p) : t('private') }); };
  const line = (n, words) => `<li><a href="#/n/${n.id}"><span class="th">${pageIcon(n)}</span><span><b>${esc(titleOf(n))}</b><small>${words}</small></span></a></li>`;
  const mark = h => esc(h.before) + (h.hit ? `<mark>${esc(h.hit)}</mark>` : '') + esc(h.after);
  const list = (head, rows) => rows.length ? `${head ? `<h2>${head}</h2>` : ''}<ul class="hits">${rows.join('')}</ul>` : '';
  function age(ms) {
    const d = localDay(new Date(ms));
    return d === localDay() ? 'today' : d === localDay(new Date(Date.now() - 864e5)) ? 'yesterday' : Date.now() - ms < 7 * 864e5 ? 'week' : 'older';
  }
  function draw() {
    const q = find.q = input.value, titled = n => titleOf(n).toLowerCase().includes(q.trim().toLowerCase());
    $('.flt').setAttribute('aria-pressed', find.titles || find.newest);
    let html = `<h1>${t('search')}</h1>`;
    const lists = [];
    if (!q.trim()) {
      const all = listed().sort((a, b) => b.updated - a.updated).slice(0, 50);
      for (const k of ['today', 'yesterday', 'week', 'older']) html += list(t(k), all.filter(n => age(n.updated) === k).map(n => line(n, esc(where(n)))));
    } else {
      let hits = st.search(q).map(h => [notes.get(h.id), h]).filter(([n]) => n && (!find.titles || titled(n)));
      if (find.newest) hits.sort((a, b) => b[0].updated - a[0].updated);
      html += hits.length ? list('', [cut(lists, hits, ([n, h]) => line(n, `${mark(h) || esc(where(n))}`), 61, { tag: 'li', first: 14 })]) : `<div class="calm"><p>${esc(t('s.none', { q }))}</p><button class="cta mk">${esc(t('makePage', { q: q.trim() }))}</button></div>`;
    }
    out.innerHTML = html;
    out.querySelector('.mk')?.addEventListener('click', () => create({ title: q.trim() }));
    stop();
    stop = follow(out, lists);
  }
  $('.flt').onclick = () => {
    const opt = (k, label) => `<button class="row" data-l="${k}" role="switch" aria-checked="${find[k]}">${ic(k === 'titles' ? 'text-t' : 'arrows-down-up', 22)}<span>${label}</span><i class="sw"></i></button>`;
    const set = k => b => { find[k] = !find[k]; b.setAttribute('aria-checked', find[k]); draw(); };
    layer(`<h1>${t('s.filter')}</h1>${group(opt('titles', t('s.titles')) + opt('newest', t('s.newest')))}`, { act: { titles: set('titles'), newest: set('newest') } });
  };
  // Fast typing: one search for a few letters, not one for each letter.
  let wait = 0;
  input.oninput = () => { find.q = input.value; clearTimeout(wait); wait = setTimeout(() => { if (input.isConnected) draw(); }, 110); };
  input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
  draw();
  input.focus();
}

// ---- Graph
function graphScreen(id, all) {
  const head = `<header class="hd">${btn('back', 'caret-left', t('back'))}<h1>${t('graph')}</h1>`;
  if (!listed().length) { app.innerHTML = shell(`<div class="scroll plain">${head}</header><div class="calm"><p>${t('graph.empty')}</p></div></div>`); return; }
  app.innerHTML = shell('<div class="graph"></div>');
  // The two views change places, so Back leaves the graph.
  leave = openGraph($('.graph'), { id, all, head, go, again: render, show: x => { history.replaceState(history.state, '', `#/graph/${id}${x ? '/all' : ''}`); render(); } });
}

// ---- Trash
function trashScreen() {
  // A page that went to Trash with its parent shows as part of the parent.
  const list = [...notes.values()].filter(n => n.deleted && notes.get(n.parent)?.deleted !== n.deleted).sort((a, b) => b.deleted - a.deleted);
  const columns = st.alive().flatMap(n => (n.db?.gone || []).map(p => ({ n, p })));
  app.innerHTML = shell(`<div class="scroll plain"><header class="hd">${btn('back', 'caret-left', t('back'))}<h1>${t('trash')}</h1></header>${columns.length ? `<h2 class="sub_">${t('cols')}</h2><div class="group">${columns.map(c => `<button class="row" data-col="${c.p.id}" data-of="${c.n.id}">${ic('table', 20)}<span>${esc(c.p.name)} · ${esc(titleOf(c.n))}</span></button>`).join('')}</div>` : ''}${list.length ? `<p class="lead">${t('trash.sub')}</p>` : columns.length ? '' : `<div class="calm"><p>${t('trash.empty')}</p></div>`}${list.length ? `<ul class="hits">${list.map(n => `<li><button class="tr1" data-id="${n.id}"><span class="th">${pageIcon(n)}</span><span><b>${esc(titleOf(n))}</b><small>${esc(st.plain(n).slice(0, 80))}</small></span><time>${when(n.deleted)}</time></button></li>`).join('')}</ul>` : ''}</div>`);
  $('.scroll').onclick = e => {
    const col = e.target.closest('[data-col]');
    if (col) {
      const page = notes.get(col.dataset.of), i = page.db.gone.findIndex(p => p.id === col.dataset.col), p = page.db.gone[i];
      const out = () => { page.db.gone.splice(i, 1); page.updated = Date.now(); };
      return layer(`<h1>${esc(p.name)}</h1>${group(row('restore', 'arrow-counter-clockwise', t('restore')) + row('kill', 'trash', t('forever'), 'data-bad'))}`, {
        act: {
          restore: () => shut(async () => { out(); page.db.props.push(p); await st.saveNote(page); render(); toast(t('restored')); }),
          kill: () => shut(() => holdSheet(t('forever.q2'), t('forever.w2'), t('forever'), async () => {
            out();
            for (const r of st.childrenOf(page.id)) if (r.vals && p.id in r.vals) { delete r.vals[p.id]; await st.saveNote(r); }
            await st.saveNote(page); render();
          })),
        },
      });
    }
    const n = notes.get(e.target.closest('.tr1')?.dataset.id);
    if (n) layer(`<h1>${esc(titleOf(n))}</h1>${group(row('restore', 'arrow-counter-clockwise', t('restore')) + row('kill', 'trash', t('forever'), 'data-bad'))}`, {
      act: {
        restore: () => shut(async () => {
          // Its parent can still be in Trash, so it goes to the top level then.
          await st.restorePage(n);
          if (n.parent && !st.live(n.parent)) await st.move(n, ''); else if (st.parentOf(n)) await st.addLink(st.parentOf(n), n.id);
          render(); toast(t('restored'));
        }),
        kill: () => shut(() => holdSheet(t('forever.q'), t('forever.w'), t('forever'), async () => { await st.eraseTree(n); render(); })),
      },
    });
  };
}

// ---- Settings: a short list of topics. Each one opens its own page; a wide screen shows both side by side.
wideScreen.onchange = () => { if (!route()[0] && prefs.intro) render(); if (route()[0] === 'settings' && !$('#layer').classList.contains('on')) render(); };
const THEME_NAMES = { system: 'automatic', light: 'light', dark: 'dark' };
const STEPS = ['s', 'm', 'l'];
function settingsScreen(id) {
  const wide = wideScreen.matches, names = { en: 'English', id: 'Indonesia' };
  const block = (title, body) => `<section class="blk">${title ? `<h2>${t(title)}</h2>` : ''}<div class="box_">${body}</div></section>`;
  const line = (k, control, about = '') => `<div class="set"><span><b>${t(k)}</b>${about ? `<small>${t(about)}</small>` : ''}</span>${control}</div>`;
  const PICK_ICON = { system: 'phone', light: 'lightbulb', dark: 'circle-half', s: 'text-t', m: 'text-aa', l: 'text-h', en: 'globe', id: 'globe' };
  const pick = (k, now, options) => `<div class="ch" role="group" aria-label="${t(k)}">${options.map(([v, label]) => choice(`data-s="pick" data-k="${k}" data-id="${v}"`, PICK_ICON[v] || 'calendar-blank', label, { on: v === now })).join('')}</div>`;
  const tall = (k, control) => `<div class="set tall"><b>${t(k)}</b>${control}</div>`;
  const button = (a, i, k, about = '') => `<button class="row big" data-s="${a}">${ic(i, 22)}<span><b>${t(k)}</b>${about ? `<small>${t(about)}</small>` : ''}</span></button>`;
  const text = (k, label) => `<input class="in_" data-k="${k}" maxlength="40" value="${esc(prefs[k])}" aria-label="${t(label)}" placeholder="${t(label)}">`;
  const face = prefs.photo ? `<img data-file="${esc(prefs.photo)}" alt="">` : prefs.name ? `<b>${esc([...prefs.name][0].toUpperCase())}</b>` : ic('user', 22);
  const sw = (k, icon, label) => choice(`data-s="flip" data-k="${k}"`, icon, t(label), { on: prefs[k], mark: 'sw' });
  const steps = (k, label, words) => `<div class="set tall"><b>${t(label)}</b><div class="gline"><input type="range" min="0" max="2" step="1" data-k="${k}" data-r value="${STEPS.indexOf(prefs[k])}" aria-label="${t(label)}" aria-valuetext="${t(words[STEPS.indexOf(prefs[k])])}"><output>${t(words[STEPS.indexOf(prefs[k])])}</output></div></div>`;
  const pages = {
    write: ['s.write', () => block('s.newBook', `${kindRows('data-s="kind"', prefs.kind)}${lengthPick('data-s="nogoal"', prefs.goal)}`)
      + block('s.typing', `<div class="ch">${sw('spell', 'check', 's.spell')}</div>`)
      + block('s.page', tall('s.font', `<div class="ch" role="group" aria-label="${t('s.font')}">${st.FONTS.map(f => choice(`data-s="pick" data-k="font" data-id="${f}"`, 'text-aa', t('font.' + f), { on: f === prefs.font })).join('')}</div>`) + steps('width', 's.width', ['s.narrow', 'size.m', 's.wide']) + steps('lead', 's.lead', ['graph.tight', 'size.m', 'graph.loose']))],
    out: ['export', () => block('', `<div class="set who">${text('author', 's.author')}</div>`)
      + block('s.paper', `<div class="ch" role="group" aria-label="${t('s.paper')}">${[['a4', 'A4'], ['letter', 'Letter']].map(([v, label]) => choice(`data-s="pick" data-k="paper" data-id="${v}"`, 'file', label, { on: v === prefs.paper })).join('')}</div>`)
      + block('', `<div class="ch">${sw('onlyDone', 'check-square', 'bk.onlyDone')}</div>`)],
    you: ['account', () => block('', `<div class="set who"><button class="face" data-s="photo" aria-label="${t('photoPick')}">${face}</button>${text('name', 'yourName')}</div>${prefs.photo ? `<button class="row" data-s="nophoto">${ic('x', 20)}<span>${t('photoDrop')}</span></button>` : ''}`) + block('syncH', `<div class="acct">${accountHtml()}</div>`)],
    look: ['appearance', () => `<div class="pv" aria-hidden="true"><b>${esc(greeting(prefs.name))}</b><div class="body">${pageHtml([{ t: 'todo', h: t('q.a'), done: true }, { t: 'todo', h: t('q.b') }])}</div><em>${t('new')}</em></div>` + block('', tall('theme', pick('theme', prefs.theme, Object.entries(THEME_NAMES).map(([k, v]) => [k, t(v)]))) + tall('accent', swatches('data-s="accent"')) + tall('textSize', pick('textSize', prefs.textSize, ['s', 'm', 'l'].map(x => [x, t('size.' + x)]))))],
    lang: ['langDates', () => block('', tall('language', pick('language', lang.now, Object.entries(names)))) + block('dates', line('dateStyle', `<select data-k="dateStyle" aria-label="${t('dateStyle')}">${[['auto', t('automatic')], ['dmy', '31/12/2026'], ['mdy', '12/31/2026'], ['ymd', '2026-12-31']].map(([v, label]) => `<option value="${v}" ${v === prefs.dates ? 'selected' : ''}>${label}</option>`).join('')}</select>`) + tall('weekStart', pick('weekStart', String(prefs.week), [['0', t('sunday')], ['1', t('monday')]])))],
    start: ['startSpace', () => block('startPage', `<div class="opn_">${[['home', 'house'], ['today', 'calendar-blank'], ['last', 'clock-counter-clockwise']].map(([k, i]) => `<button class="row big" data-s="pick" data-k="startPage" data-id="${k}" aria-pressed="${prefs.start === k}">${ic(i, 22)}<span><b>${t('start.' + k)}</b><small>${t('open.' + k)}</small></span><i class="tk">${ic('check', 15)}</i></button>`).join('')}</div>`) + block('spaceH', `<div class="set who"><button class="face" data-s="spaceIcon" aria-label="${t('changeIcon')}">${spaceMark()}</button>${text('space', 'spaceName')}</div>`)],
    files: ['backupFiles', () => block('backupH', button('backup', 'download-simple', 'backup', 'backup.d') + button('restoreB', 'upload-simple', 'restoreB', 'restoreB.d')) + block('transfer', button('import', 'upload-simple', 'importPages', 'importPages.d') + button('exportAll', 'download-simple', 'exportAll', 'exportAll.d')) + block('', `<div class="ch">${sw('remind', 'clock-counter-clockwise', 's.remind')}</div><p class="say">${prefs.backedUp ? t('s.last', { d: st.dateText(Date.parse(prefs.backedUp + 'T00:00Z'), lang.now, true) }) : t('s.never')}</p>`) + block('keepH', `<div class="ch">${sw('keep', 'folder', 'keep')}</div>${keep.canPick() ? button('folder', 'folder-plus', 'keepPick') : ''}<p class="say keepSay">${t(window.Android ? 'keep.android' : keep.canPick() ? 'keep.web' : 'keep.none')}</p>`) + `<p class="lead use2"></p>`],
    help: ['help', () => block('', button('howto', 'lightbulb', 'howto') + button('news', 'star', 'news') + button('intro', 'arrow-counter-clockwise', 'intro'))],
    privacy: ['privacyLic', () => block('privacy', `<p class="say">${t('privacyText')}</p>${window.Android?.readText ? `<p class="say">${t('privacyOcr')}</p>` : ''}`) + block('offline', `<p class="say">${t('offlineAll')}</p>`) + block('licencesH', `<p class="say">${t('licences')}</p>`)],
  };
  const open = Object.hasOwn(pages, id) ? id : wide ? 'you' : '';
  const link = (k, i, title, now = '') => `<button class="row" data-s="${k === 'trash' ? 'trash' : 'open'}" data-id="${k}" ${open === k ? 'aria-current="page"' : ''}>${ic(i, 22)}<span>${t(title)}</span><small>${esc(now)}</small>${ic('caret-right', 15)}</button>`;
  const binned = [...notes.values()].filter(n => n.deleted && notes.get(n.parent)?.deleted !== n.deleted).length;
  const list = () => `<section class="blk"><div class="box_"><button class="row me" data-s="open" data-id="you" ${open === 'you' ? 'aria-current="page"' : ''}><i class="face">${face}</i><span><b>${esc(prefs.name || t('yourName'))}</b><small>${esc(sync.status.email || t('syncOff'))}</small></span>${ic('caret-right', 15)}</button></div></section>`
    + block('books', link('write', 'pencil-simple-line', 's.write') + link('out', 'export', 'export'))
    + block('personalise', link('look', 'palette', 'appearance', `${t(THEME_NAMES[prefs.theme])}, ${t('a.' + (prefs.accent || 'ink'))}`) + link('lang', 'globe', 'langDates', names[lang.now]) + link('start', 'house', 'startSpace', t('start.' + prefs.start)))
    + block('yourData', link('files', 'download-simple', 'backupFiles') + link('trash', 'trash', 'trash', binned || ''))
    + block('about', link('help', 'lightbulb', 'help') + link('privacy', 'lock-simple', 'privacyLic'))
    + `<section class="blk"><div class="box_"><button class="row" data-s="erase" data-bad>${ic('trash', 22)}<span>${t('erase')}</span></button></div></section>`;
  const head = title => `<header class="hd">${btn('back', 'caret-left', t('back'))}<h1>${t(title)}</h1></header>`;
  const page = () => `<div class="part">${pages[open][1]()}</div>`;
  const at = $('.settings') && settingsScreen.at === open ? [...document.querySelectorAll('.settings, .settings .col')].map(x => x.scrollTop) : [];
  settingsScreen.at = open;
  app.innerHTML = shell(wide ? `<div class="plain settings two"><div class="col">${head('settings')}${list()}</div><div class="col"><h1>${t(pages[open][0])}</h1>${page()}</div></div>` : `<div class="scroll plain settings">${open ? head(pages[open][0]) + page() : head('settings') + list()}</div>`);
  st.showFiles(app);
  const none = $('.settings .len') && wireLength($('.settings'), v => { prefs.goal = v; st.savePrefs(); });
  document.querySelectorAll('.settings, .settings .col').forEach((x, i) => { x.scrollTop = at[i] || 0; });
  if (open === 'files' && keep.canPick()) keep.folderName().then(async f => { if (!f) return; await keep.save(); const p = $('.keepSay'); if (p) p.textContent = t(keep.status.ask ? 'keep.ask' : 'keep.in', { f }); });
  if (open === 'files') st.usage().then(s => { const p = $('.use2'); if (p) p.textContent = t('usage', { n: st.alive().length, s: new Intl.NumberFormat(lang.now, { maximumFractionDigits: 1 }).format(s / 1e6) }); });
  const stash = () => st.savePrefs(), root = $('.settings');
  root.oninput = e => {
    const el = e.target, { k } = el.dataset;
    if (k === 'name' || k === 'space' || k === 'author') { prefs[k] = el.value.trim(); stash(); }
    if ('r' in el.dataset) {
      prefs[k] = STEPS[el.value];
      const word = t((k === 'width' ? ['s.narrow', 'size.m', 's.wide'] : ['graph.tight', 'size.m', 'graph.loose'])[el.value]);
      el.setAttribute('aria-valuetext', word); el.nextElementSibling.textContent = word;
      paint(); stash();
    }
  };
  root.onchange = e => {
    const { k } = e.target.dataset;
    if (k === 'dateStyle') { prefs.dates = e.target.value; stash(); }
    // The name also shows beside the page. Wait, so a tap that ends the typing still reaches its button.
    if (k === 'space' || k === 'name') setTimeout(() => { if (wide && root.isConnected && !$('#layer').classList.contains('on')) render(); }, 200);
  };
  const info = (title, lines) => layer(`<h1>${t(title)}</h1><ul class="info">${lines.map(k => `<li>${t(k)}</li>`).join('')}</ul>`);
  root.onclick = e => {
    const b = e.target.closest('[data-s]'), a = b?.dataset.s, v = b?.dataset.id;
    accountClick(a);
    if (a === 'open') {
      if (!wide) return go('#/settings/' + v);
      history.replaceState(history.state, '', '#/settings/' + v); // beside the list, Back leaves Settings
      render();
      cascade($('.part').children, { y: 8, step: 30, ms: 220 });
    }
    if (a === 'pick') {
      const { k } = b.dataset;
      if (['theme', 'textSize', 'font', 'paper'].includes(k)) prefs[k] = v;
      if (k === 'startPage') prefs.start = v;
      if (k === 'weekStart') prefs.week = +v;
      if (k === 'language') setLang(prefs.lang = v);
      press(b); paint(); stash();
      if (k === 'language' || wide) render();
    }
    if (a === 'flip') { const { k } = b.dataset; prefs[k] = !prefs[k]; b.setAttribute('aria-pressed', prefs[k]); stash(); }
    if (a === 'kind') { prefs.kind = v; press(b); stash(); }
    if (a === 'nogoal') none();
    if (a === 'accent') { prefs.accent = v; press(b); paint(); stash(); if (wide) render(); }
    if (a === 'photo') ownCover(c => { prefs.photo = c.slice(5); stash(); render(); });
    if (a === 'nophoto') { prefs.photo = ''; stash(); render(); }
    if (a === 'spaceIcon') pickIcon({ icon: prefs.spaceIcon }, x => { prefs.spaceIcon = x.icon; stash(); render(); });
    if (a === 'trash') go('#/trash');
    if (a === 'howto') info('howto', ['how.1', 'how.2', 'how.3', 'how.4', 'how.5']);
    if (a === 'news') info('news', ['news.1', 'news.2', 'news.3', 'news.4', 'news.5']);
    if (a === 'folder') keep.pickFolder().then(ok => { render(); if (ok) toast(t('backupSaved')); }, e => { if (e.name !== 'AbortError') toast(t('failed')); });
    if (a === 'backup') saveBackup();
    if (a === 'import') importPick(render);
    if (a === 'exportAll') exportAll().catch(e => { console.error(e); toast(t('failed')); });
    if (a === 'restoreB') pickFile(window.Android ? '*/*' : '.json,application/json', async f => { try { const n = await st.restore(await f.text()); toast(n < 0 ? t('backupBad') : count('backupIn', n)); } catch (x) { console.error(x); toast(t('failed')); } });
    if (a === 'intro') { prefs.intro = false; prefs.ob = null; history.replaceState({ n: 0, i: 0 }, '', '#/'); render(); }
    if (a === 'erase') typeSheet(t('erase.q'), t('erase.w'), t('erase.word'), t('erase.y'), async () => {
      // A copy first. Without one, a backup is offered, and the pages stay until there is one.
      if (!await keep.save()) { if (st.alive().length) { await saveBackup(); if (window.Android) return toast(t('erase.first')); } }
      await sync.signOut(); await st.eraseAll(); await keep.newSeries(); go('#/', true); toast(t('erased'));
    });
  };
}
const backedUp = () => { prefs.backedUp = localDay(); st.savePrefs(); if (route()[1] === 'files') render(); };
window.backupDone = ok => { if (ok) backedUp(); toast(t(ok ? 'backupSaved' : 'failed')); }; // called by the Android app
window.fileSaved = ok => toast(t(ok ? 'fileSaved' : 'failed'));
async function saveBackup() {
  const name = `notti-${localDay()}.json`;
  try {
    if (window.Android) {
      Android.backupStart();
      await st.backup(s => { for (let i = 0; i < s.length; i += 5e5) if (!Android.backupPart(s.slice(i, i + 5e5))) throw Error('no space'); });
      return Android.backupSave(name);
    }
    const parts = [];
    await st.backup(s => { parts.push(s); });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(parts, { type: 'application/json' })), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
    backedUp();
    toast(t('backupSaved'));
  } catch (e) { console.error(e); toast(t('failed')); }
}

// ---- After the introduction: Home builds itself from the answers, one part at a time
function welcome() {
  const d = depth();
  const show = async () => {
    await seedStarters();
    render();
    const box = $('.home');
    if (!box || !listed().length) return; // another screen already, or a blank start: nothing to announce
    cascade([...box.querySelectorAll('.top,[data-key]')].filter(x => x.offsetWidth), { y: 18, step: 40, wait: 300 });
  };
  if (!d) return show();
  welcome.then = show;
  history.go(-d);
}

// ---- The first pages. Their ids are fixed, so two devices that sync make one set, not two.
async function seedStarters() {
  if (!prefs.intro || prefs.starters) return;
  prefs.starters = true;
  const at = lang.now === 'id' ? 1 : 0, now = Date.now();
  // A page that was touched is not a starter any more; an untouched one gives way to the synced copy.
  const make = (id, order, x) => st.notes.has(id) ? null : st.newNote({ id, starter: true, created: now + order, updated: now - order, ...x });
  const welcomePage = make('start-welcome', 0, { title: t('start.welcome'), icon: 'hand-waving', blocks: blocksOf(STARTER_LINES[at], 'blue') });
  const todo = make('start-todo', 1, {});
  const blank = make('start-page', 2, {});
  if (todo) {
    makeDatabase(todo, 'tasks');
    Object.assign(todo, { title: t('start.todo'), icon: 'check-circle' });
    const status = todo.db.props.find(p => p.type === 'status');
    await Promise.all(STARTER_TASKS.map((name, i) => {
      const r = st.newNote({ id: `start-todo-${i}`, parent: todo.id, title: name[at], vals: { [status.id]: status.options[0].id }, starter: true, created: now - 100 + i, updated: now - 100 + i });
      return st.saveNote(r);
    }));
  }
  await Promise.all([welcomePage, todo, blank].filter(Boolean).map(n => st.saveNote(n)));
  await st.savePrefs();
}

// ---- Sync
sync.hooks.before = () => {
  if ($('#layer').classList.contains('on')) return false; // not under an open sheet
  ed?.flush();
  saveNow();
  return true;
};
sync.hooks.after = ids => {
  const [page, id] = route();
  if ($('#layer').classList.contains('on') || page === 'search' || page === 'settings' || !prefs.intro) return;
  // Only draw again what can have changed, so the cursor stays where it is.
  if (page !== 'n' || ids.includes(id) || ids.some(x => notes.get(x)?.parent === id)) render();
};
sync.hooks.changed = () => { const box = $('.acct'); if (box) box.innerHTML = accountHtml(); };

// ---- Splash: the logo, still. A touch skips it.
async function splash(fresh) {
  const box = $('#splash');
  if (!box) return;
  if (!fresh || quiet()) return box.remove();
  await new Promise(ok => { const id = setTimeout(ok, 500); box.addEventListener('pointerdown', () => { clearTimeout(id); ok(); }, { once: true }); });
  splash.end = () => {
    box.style.pointerEvents = 'none';
    box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
    cascade(document.querySelector('.ow') ? document.querySelectorAll('.lgx,.ot1 h1,.ot1 p,.yb .cta') : [$('main')], { y: 0 });
    setTimeout(() => box.remove(), 200);
  };
}

// ---- Start
st.events.failed = () => toast(t('noSave'));
// In a function: older WebViews cannot wait at the top of a file.
(async () => { try {
  setLang(navigator.language.slice(0, 2));
  await Promise.all([st.load(), loadIcons()]);
  if (prefs.lang) setLang(prefs.lang);
  await sync.load();
  keep.load();
  if (!window.Android && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.search === '?sw')) navigator.serviceWorker.register('sw.js').catch(() => {});
  paint();
  const fresh = !location.hash; // a new start, not a reload of one screen
  await splash(fresh);
  await seedStarters();
  history.replaceState({ n: 0, i: prefs.ob?.step }, '', location.hash || '#/');
  render();
  if (fresh && prefs.intro && prefs.start === 'last' && st.live(prefs.last)) go('#/n/' + prefs.last);
  if (fresh && prefs.intro && prefs.start === 'today') today();
  splash.end?.();
  // Back from Google or GitHub: now, or later while the Android app is open.
  window.authReturn = () => resume(() => go('#/settings/you'));
  authReturn();
} catch (e) {
  console.error(e);
  $('#splash')?.remove();
  app.innerHTML = `<p class="none">${t('failed')}</p>`;
} })();
// The first date text of a session loads the date data of the phone (slow), so it is done while nothing happens.
(window.requestIdleCallback || setTimeout)(() => { st.dateText(Date.now(), lang.now, true); }, { timeout: 3000 });
