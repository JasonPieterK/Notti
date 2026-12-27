import { t, count, lang, setLang, topics, template } from './i18n.js';
import * as st from './store.js';
import { $, ic, layer, shut, closedByBack, toast, row, confirmSheet, askText, localDay, when, pickFile, quiet } from './ui.js';
import { editor, shrink } from './editor.js';
import { drawing } from './draw.js';

const { esc, notes, prefs, titleOf } = st;
const app = $('#app');
let ed = null, leave = () => {}, homeScroll = 0;

// ---- Moving between screens
const route = () => location.hash.slice(2).split('/');
const depth = () => history.state?.n || 0; // how many screens Back can go
export function go(hash, replace) {
  history[replace ? 'replaceState' : 'pushState']({ n: depth() + !replace }, '', hash);
  render();
}
/** Back to the screen before, or Home when there is none. */
const back = () => depth() ? history.back() : go('#/', true);
addEventListener('popstate', e => {
  if (closedByBack()) return;
  if (prefs.ob) prefs.ob.step = e.state?.i || 0;
  render();
});

function render() {
  leave();
  leave = () => {};
  ed = null;
  const [page, id] = route();
  if (!prefs.intro) return intro();
  if (page === 'n' && notes.has(id) && !notes.get(id).deleted) return noteScreen(notes.get(id));
  if (page === 'search') return searchScreen();
  if (page === 'settings') return settingsScreen(id);
  if (page === 'trash') return trashScreen();
  homeScreen(page, decodeURIComponent(id || ''));
}
const btn = (a, icon, label, c = '', size = 22) => `<button class="${c}" data-a="${a}" aria-label="${esc(label)}">${ic(icon, size)}</button>`;
const shell = main => `<div class="shell"><aside>${menuHtml('a')}</aside><main>${main}</main></div>`;

// One click handler for the page. A button names its action in data-a.
app.addEventListener('click', e => {
  const link = e.target.closest('a[href^="#/"]');
  if (link) { e.preventDefault(); return go(link.getAttribute('href')); }
  const b = e.target.closest('[data-a]');
  if (b) actions[b.dataset.a]?.(b);
});
const actions = {
  back, home: () => go('#/'), search: () => go('#/search'), settings: () => go('#/settings'), trash: () => go('#/trash'),
  menu: () => layer(menuHtml('l', true), { act: Object.fromEntries(['home', 'today', 'search', 'settings', 'trash', 'newFolder', 'folder', 'tag', 'sort'].map(k => [k, b => k === 'sort' ? actions.sort(b) : shut(() => actions[k](b))])) }),
  new: () => { const [p, id] = route(); create({ folder: p === 'folder' ? id : '' }); },
  today: () => { const day = localDay(), n = st.alive().find(x => x.day === day); n ? go('#/n/' + n.id) : create({ day, title: new Intl.DateTimeFormat(lang.now, { weekday: 'long', day: 'numeric', month: 'long' }).format() }); },
  folder: b => go('#/folder/' + b.dataset.id), tag: b => go('#/tag/' + encodeURIComponent(b.dataset.id)),
  newFolder: () => askText(t('newFolder'), '', name => { const f = { id: st.uid(), name }; prefs.folders.push(f); st.savePrefs(); go('#/folder/' + f.id); }),
  sort: b => { prefs.sort = b.dataset.id; st.savePrefs(); shut(render); },
  folderMenu: () => {
    const f = prefs.folders.find(x => x.id === route()[1]);
    layer(`<h1>${esc(f.name)}</h1>${row('ren', 'pencil-simple-line', t('rename'))}${row('del', 'trash', t('deleteFolder'))}`, {
      act: {
        ren: () => shut(() => askText(t('rename'), f.name, v => { f.name = v; st.savePrefs(); render(); })),
        del: () => shut(async () => {
          prefs.folders = prefs.folders.filter(x => x !== f);
          st.savePrefs();
          for (const n of notes.values()) if (n.folder === f.id) await st.saveNote({ ...n, folder: '' });
          go('#/', true);
          toast(t('folderGone'));
        }),
      },
    });
  },
  tip: () => { prefs.tip = false; st.savePrefs(); $('.hint')?.remove(); },
};
function create(x) {
  const n = st.newNote(x);
  if (prefs.tip) { prefs.tip = false; st.savePrefs(); }
  notes.set(n.id, n); // saved after the first change
  go('#/n/' + n.id);
  if (x.day) ed.focus(); else $('.title').focus();
}

function menuHtml(a, sheet) {
  const [page, id] = route(), here = decodeURIComponent(id || '');
  const line = (act, icon, label, on, extra = '', n = '') => `<button class="row" data-${a}="${act}" ${extra} ${on ? 'aria-current="page"' : ''}>${ic(icon, 21)}<span>${esc(label)}</span>${n !== '' ? `<small>${n}</small>` : ''}</button>`;
  const all = st.alive(), tags = [...new Set(all.flatMap(st.tagsOf))].sort((x, y) => x.localeCompare(y));
  return `${sheet ? `<h1>Notti</h1>` : `<img class="logo" src="logo/logo-ink.svg" alt="Notti">`}
<nav>${line('home', 'squares-four', t('allNotes'), !page)}${line('today', 'calendar-blank', t('today'), page === 'n' && notes.get(id)?.day === localDay())}${line('search', 'magnifying-glass', t('search'), page === 'search')}</nav>
<h2>${t('folders')}</h2><nav>${prefs.folders.map(f => line('folder', 'folder', f.name, page === 'folder' && here === f.id, `data-id="${esc(f.id)}"`, all.filter(n => n.folder === f.id).length)).join('')}${line('newFolder', 'folder-plus', t('newFolder'))}</nav>
${tags.length ? `<h2>${t('tags')}</h2><div class="chips">${tags.map(x => `<button data-${a}="tag" data-id="${esc(x)}" ${page === 'tag' && here === x ? 'aria-current="page"' : ''}>#${esc(x)}</button>`).join('')}</div>` : ''}
${sheet ? `<h2>${t('sort')}</h2><div class="chips">${['updated', 'created', 'title'].map(x => `<button data-l="sort" data-id="${x}" aria-pressed="${prefs.sort === x}">${t(x)}</button>`).join('')}</div>` : ''}
<nav class="foot">${line('trash', 'trash', t('trash'), page === 'trash')}${line('settings', 'gear-six', t('settings'), page === 'settings')}</nav>`;
}

// ---- Cards
const art = (cover, c = '') => cover.startsWith('file:') ? `<img class="art ${c}" data-file="${esc(cover.slice(5))}" alt="">` : `<img class="art ${c}" src="art/${esc(cover.slice(4))}.webp" alt="" draggable="false">`;
const sticker = s => `<img class="stk" src="stickers/${esc(s)}.svg" alt="">`;
const tickHtml = b => `<li class="${b.done ? 'd' : ''}"><i>${b.done ? ic('check', 13) : ''}</i><span>${esc(st.textOf(b.h))}</span></li>`;
function card(n) {
  const pic = n.cover ? art(n.cover) : '', photo = !pic && n.blocks.find(b => b.t === 'photo' || b.t === 'draw');
  const todos = n.blocks.filter(b => b.t === 'todo' && st.textOf(b.h).trim()).slice(0, 4), title = titleOf(n);
  let words = st.plain(n);
  if (!n.title.trim()) words = words.split('\n').slice(1).join('\n');
  const full = n.cover === 'art:rain';
  const body = full || pic || photo ? '' : todos.length ? `<ul class="ck">${todos.map(tickHtml).join('')}</ul>` : words ? `<p>${esc(words.slice(0, 160))}</p>` : '';
  const picture = pic || (photo ? photo.t === 'photo' ? art('file:' + photo.f) : `<div class="art line">${drawing(photo.d)}</div>` : '');
  const weight = 90 + Math.ceil(title.length / 14) * 22 + (full ? 150 : picture ? 140 : todos.length ? todos.length * 26 : Math.ceil(Math.min(words.length, 160) / 22) * 20);
  return { weight, html: `<a class="card ${full ? 'fullc' : ''}" href="#/n/${n.id}" data-id="${n.id}">${full ? picture : ''}<div class="ct"><time>${n.pin ? ic('push-pin', 13) : ''}${n.starter ? t('starter') : when(n.updated)}</time><h3>${esc(title)}</h3>${body}</div>${full ? '' : picture ? `<div class="pic">${picture}</div>` : ''}${n.sticker ? sticker(n.sticker) : ''}</a>` };
}
const sorts = { updated: (a, b) => b.updated - a.updated, created: (a, b) => b.created - a.created, title: (a, b) => titleOf(a).localeCompare(titleOf(b), lang.now) };
const columns = () => innerWidth < 600 ? 2 : innerWidth < 1150 ? 3 : 4;
function wall(list) {
  const cols = Array.from({ length: columns() }, (_, i) => ({ h: i % 2 ? 60 : 0, html: '' }));
  for (const n of list) { const c = card(n), to = cols.reduce((a, b) => b.h < a.h ? b : a); to.html += c.html; to.h += c.weight; }
  return `<div class="cols">${cols.map(c => `<div>${c.html}</div>`).join('')}</div>`;
}

// ---- Home, folder and tag
function homeScreen(page, id) {
  const folder = page === 'folder' && prefs.folders.find(f => f.id === id), tag = page === 'tag' && id;
  let list = st.alive().filter(n => !st.isBlank(n) || n.starter);
  if (folder) list = list.filter(n => n.folder === id);
  else if (tag) list = list.filter(n => st.tagsOf(n).includes(tag));
  else list = list.filter(n => !st.parentOf(n)); // pages inside a note show in that note
  list.sort(sorts[prefs.sort] || sorts.updated).sort((a, b) => b.pin - a.pin);
  const name = folder ? folder.name : tag ? '#' + tag : '';
  const empty = name ? `<p class="none">${t('f.empty')}</p>` : `<div class="em"><h1>${t('e.title')}</h1><p>${t('e.sub')}</p><button class="cta" data-a="new">${ic('note-pencil', 22)}${t('new')}</button></div><img class="big" src="logo/face.svg" alt="">`;
  app.innerHTML = shell(`<div class="scroll home">${name ? `<header class="hd">${btn('home', 'caret-left', t('home'))}<h1>${esc(name)}</h1>${folder ? btn('folderMenu', 'dots-three-vertical', t('options')) : ''}</header>` : ''}${list.length ? wall(list) : empty}</div>
${btn('menu', 'funnel-simple', t('menu'), 'fab tr')}${btn('search', 'magnifying-glass', t('search'), 'fab bl', 26)}${btn('new', 'note-pencil', t('new'), 'fab ink br', 26)}
${prefs.tip && list.length ? `<div class="hint"><span>${t('hint')}</span>${btn('tip', 'x', t('closeTip'), '', 14)}</div>` : ''}`);
  st.showFiles(app);
  const box = $('.scroll');
  if (!name) { box.scrollTop = homeScroll; leave = () => { homeScroll = box.scrollTop; }; }
}
let shownColumns = columns();
addEventListener('resize', () => { const c = columns(); if (c !== shownColumns) { shownColumns = c; if ($('.home', app)) render(); } });
// A long press on a card opens its menu.
app.addEventListener('contextmenu', e => { const c = e.target.closest('.card[data-id]'); if (c) { e.preventDefault(); noteMenu(notes.get(c.dataset.id)); } });

// ---- One note
function noteScreen(n) {
  const parent = st.parentOf(n), folder = prefs.folders.find(f => f.id === n.folder);
  app.innerHTML = shell(`<div class="note"><header class="nav"><button class="bk" data-a="back">${ic('caret-left')}<span>${esc(parent ? titleOf(parent) : folder ? folder.name : t('home'))}</span></button><span class="nr"><button class="done sh" data-n="share">${ic('share-network', 18)}${t('share')}</button><button data-n="more" aria-label="${t('more')}">${ic('dots-three-vertical', 24)}</button></span></header>
<div class="scroll"><div class="cov"></div><article class="doc"><textarea class="title" rows="1" maxlength="500" placeholder="${t('titlePh')}" aria-label="${t('titlePh')}" enterkeyhint="next">${esc(n.title)}</textarea><div class="meta"></div><div class="body" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${t('text')}" data-ph="${t('bodyPh')}" spellcheck="true"></div><div class="use"></div></article></div>
<div class="bar" role="toolbar" aria-label="${t('add')}"></div></div>`);
  const title = $('.title'), size = () => { title.style.height = 'auto'; title.style.height = title.scrollHeight + 'px'; };
  let timer, dirty = false;
  const save = () => { clearTimeout(timer); if (dirty) { dirty = false; st.saveNote(n).catch(() => { dirty = true; }); } };
  const touch = () => { n.updated = Date.now(); n.starter = false; dirty = true; clearTimeout(timer); timer = setTimeout(save, 300); extra(); };
  function extra() {
    const links = st.backlinks(n.id), tags = st.tagsOf(n);
    $('.meta').innerHTML = tags.map(x => `<a href="#/tag/${encodeURIComponent(x)}">#${esc(x)}</a>`).join('') + (links.length ? `<button data-n="links">${ic('link', 17)}${count('linked', links.length)}</button>` : '');
    $('.use').innerHTML = n.title || !st.isBlank(n) || n.blocks.length > 1 ? '' : `<p>${t('use')}</p><div class="chips">${topics.map(x => `<button data-n="use" data-id="${x}">${t(x)}</button>`).join('')}</div>`;
  }
  function look() {
    const c = $('.cov');
    c.innerHTML = n.cover ? art(n.cover) : '';
    c.classList.toggle('on', !!n.cover);
    if (n.sticker) c.insertAdjacentHTML('beforeend', sticker(n.sticker));
    c.classList.toggle('st', !!n.sticker);
    st.showFiles(c);
  }
  ed = editor($('.body'), $('.bar'), n, { changed: b => { n.blocks = b; touch(); }, go });
  title.oninput = () => { n.title = title.value.replace(/\n/g, ' '); size(); touch(); };
  title.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ed.focus(); } };
  $('.note').onclick = e => {
    const b = e.target.closest('[data-n]'), a = b?.dataset.n;
    if (a === 'share') share(n);
    if (a === 'more') { ed.flush(); noteMenu(n, () => { look(); touch(); }); }
    if (a === 'links') layer(`<h1>${count('linked', st.backlinks(n.id).length)}</h1>${st.backlinks(n.id).map(x => row('open', 'file-text', titleOf(x), `data-id="${x.id}"`)).join('')}`, { act: { open: x => shut(() => go('#/n/' + x.dataset.id)) } });
    if (a === 'use') { const x = template(b.dataset.id); n.title = title.value = x.title; size(); ed.load(x.blocks); touch(); }
  };
  const hidden = () => { if (document.hidden) { ed?.flush(); save(); } };
  document.addEventListener('visibilitychange', hidden);
  leave = () => {
    removeEventListener('resize', size);
    document.removeEventListener('visibilitychange', hidden);
    ed.flush();
    save();
    if (st.isBlank(n) && !n.starter && !st.backlinks(n.id).length && !st.alive().some(x => x.parent === n.id || x.blocks.some(b => b.n === n.id))) st.erase(n.id).catch(() => {});
  };
  look(); extra(); size();
  document.fonts.ready.then(() => title.isConnected && size());
  addEventListener('resize', size);
}
async function share(n) {
  ed?.flush();
  const text = st.asText(n);
  if (window.Android) return Android.share(titleOf(n), text);
  try { if (navigator.share) await navigator.share({ title: titleOf(n), text }); else { await navigator.clipboard.writeText(text); toast(t('copied')); } } catch (e) { if (e.name !== 'AbortError') toast(t('failed')); }
}
function noteMenu(n, changed) {
  // From a card there is no open editor, so save and draw the page again.
  const apply = x => { Object.assign(n, x); if (changed) changed(); else st.saveNote(n).then(render, () => {}); };
  layer(`<h1>${esc(titleOf(n))}</h1>${row('pin', 'push-pin', t(n.pin ? 'unpin' : 'pin'))}${row('look', 'smiley-sticker', t('decorate'))}${row('move', 'folder', t('move'))}${row('share', 'share-network', t('share'))}${row('copy', 'copy', t('copyNote'))}${row('del', 'trash', t('del'))}`, {
    act: {
      pin: () => shut(() => apply({ pin: !n.pin })),
      look: () => decorate(n, apply),
      move: () => layer(`<h1>${t('move')}</h1>${row('to', 'x', t('noFolder'), `data-id="" aria-pressed="${!n.folder}"`)}${prefs.folders.map(f => row('to', 'folder', f.name, `data-id="${esc(f.id)}" aria-pressed="${f.id === n.folder}"`)).join('')}${row('add', 'folder-plus', t('newFolder'))}`, {
        act: { to: b => shut(() => apply({ folder: b.dataset.id })), add: () => shut(() => askText(t('newFolder'), '', name => { const f = { id: st.uid(), name }; prefs.folders.push(f); st.savePrefs(); apply({ folder: f.id }); })) },
      }),
      share: () => shut(() => share(n)),
      copy: () => shut(async () => { const x = st.newNote({ ...structuredClone(n), id: st.uid(), title: t('copyOf', { t: titleOf(n) }), created: Date.now(), updated: Date.now(), day: '', pin: false, starter: false }); await st.saveNote(x); go('#/n/' + x.id); }),
      del: () => shut(async () => {
        ed?.flush();
        n.deleted = Date.now();
        await st.saveNote(n);
        if (route()[1] === n.id) back(); else render();
        toast(t('deleted'), t('undo'), async () => { n.deleted = 0; await st.saveNote(n); render(); });
      }),
    },
  });
}
const covers = now => `<h2>${t('cover')}</h2><div class="rw"><button class="no" data-l="cover" data-id="" aria-pressed="${!now}" aria-label="${t('none')}">${ic('x', 22)}</button>${st.ARTS.map(a => `<button data-l="cover" data-id="art:${a}" aria-pressed="${now === 'art:' + a}" aria-label="${t('cover')}: ${a}">${art('art:' + a)}</button>`).join('')}<button class="no" data-l="own" aria-pressed="${now.startsWith('file:')}" aria-label="${t('ownPhoto')}">${ic('image', 24)}</button></div>`;
const stickers = now => `<h2>${t('sticker')}</h2><div class="rw"><button class="no" data-l="stick" data-id="" aria-pressed="${!now}" aria-label="${t('none')}">${ic('x', 22)}</button>${st.STICKERS.map(s => `<button class="no" data-l="stick" data-id="${s}" aria-pressed="${now === s}" aria-label="${t('sticker')}: ${s}"><img src="stickers/${s}.svg" alt=""></button>`).join('')}</div>`;
const press = b => b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
const ownCover = run => pickFile('image/*', async f => { try { run('file:' + await st.saveFile(await shrink(f))); } catch (e) { console.error(e); toast(t('badPhoto')); } });
function decorate(n, apply) {
  let { cover, sticker: s } = n;
  layer(`<h1>${t('decorate')}</h1>${covers(cover)}${stickers(s)}<button class="cta wide" data-l="close">${t('done')}</button>`, {
    act: { cover: b => { cover = b.dataset.id; press(b); }, stick: b => { s = b.dataset.id; press(b); }, own: b => ownCover(c => { cover = c; press(b); }) },
    closed: () => { if (cover !== n.cover || s !== n.sticker) apply({ cover, sticker: s }); },
  });
}

// ---- Search
let lastSearch = '';
function searchScreen() {
  app.innerHTML = shell(`<div class="scroll sr" aria-live="polite"></div><div class="sf">${btn('back', 'caret-left', t('back'))}<input type="text" inputmode="search" enterkeyhint="search" value="${esc(lastSearch)}" placeholder="${t('s.ph')}" aria-label="${t('s.ph')}" autocomplete="off"><button class="clr" aria-label="${t('s.clear')}">${ic('x', 16)}</button></div>`);
  const input = $('.sf input'), out = $('.sr');
  const icon = n => n.blocks.some(b => b.t === 'audio') ? 'microphone' : n.blocks.some(b => b.t === 'table') ? 'table' : n.blocks.some(b => b.t === 'todo') ? 'check-square' : 'file-text';
  const line = (n, words) => `<li><a href="#/n/${n.id}"><span class="th">${n.cover ? art(n.cover) : ic(icon(n), 24)}</span><span><b>${esc(titleOf(n))}</b><small>${words}</small></span><time>${when(n.updated)}</time></a></li>`;
  const mark = h => esc(h.before) + (h.hit ? `<mark>${esc(h.hit)}</mark>` : '') + esc(h.after);
  function draw() {
    const q = lastSearch = input.value;
    $('.clr').hidden = !q;
    const hits = q.trim() ? st.search(q).map(h => [notes.get(h.id), h]).filter(([n]) => n) : [];
    if (!q.trim()) {
      const list = st.alive().filter(n => !st.isBlank(n)).sort(sorts.updated).slice(0, 8);
      out.innerHTML = list.length ? `<h2>${t('s.recent')}</h2><ul class="hits">${list.map(n => line(n, esc(st.plain(n).slice(0, 80)))).join('')}</ul>` : '';
    } else if (!hits.length) out.innerHTML = `<p class="none">${esc(t('s.none', { q }))}</p>`;
    else {
      const [[n, h], ...rest] = hits;
      out.innerHTML = `<h2>${t('s.best')}</h2><a class="card best" href="#/n/${n.id}">${n.cover ? `<div class="pic">${art(n.cover)}</div>` : ''}<div class="ct"><h3>${esc(titleOf(n))}</h3><p>${mark(h)}</p><time>${when(n.updated)}</time></div></a>${rest.length ? `<h2>${t('s.also')}</h2><ul class="hits">${rest.map(([x, y]) => line(x, mark(y))).join('')}</ul>` : ''}`;
    }
    st.showFiles(out);
  }
  input.oninput = draw;
  input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
  $('.clr').onclick = () => { input.value = ''; draw(); input.focus(); };
  draw();
  input.focus();
}

// ---- Recently deleted
function trashScreen() {
  const list = [...notes.values()].filter(n => n.deleted).sort((a, b) => b.deleted - a.deleted);
  app.innerHTML = shell(`<div class="scroll plain"><header class="hd">${btn('back', 'caret-left', t('back'))}<h1>${t('trash')}</h1></header><p class="lead">${list.length ? t('trash.sub') : t('trash.empty')}</p>${list.length ? `<ul class="hits">${list.map(n => `<li><button class="tr1" data-id="${n.id}"><span class="th">${ic('file-text', 24)}</span><span><b>${esc(titleOf(n))}</b><small>${esc(st.plain(n).slice(0, 80))}</small></span><time>${when(n.deleted)}</time></button></li>`).join('')}</ul>` : ''}</div>`);
  $('.scroll').onclick = e => {
    const n = notes.get(e.target.closest('.tr1')?.dataset.id);
    if (n) layer(`<h1>${esc(titleOf(n))}</h1>${row('restore', 'arrow-counter-clockwise', t('restore'))}${row('kill', 'trash', t('forever'))}`, {
      act: {
        restore: () => shut(async () => { n.deleted = 0; await st.saveNote(n); render(); toast(t('restored')); }),
        kill: () => shut(() => confirmSheet(t('forever.q'), t('forever.w'), t('forever'), async () => { await st.erase(n.id); render(); })),
      },
    });
  };
}

// ---- Settings
function settingsScreen(tab) {
  const adv = tab === 'advanced', big = (a, i, k) => `<button class="row big" data-s="${a}">${ic(i, 24)}<span><b>${t(k)}</b><small>${t(k + '.d')}</small></span></button>`;
  app.innerHTML = shell(`<div class="scroll plain"><header class="hd">${btn('back', 'caret-left', t('back'))}<h1>${t('settings')}</h1></header>
<div class="seg" role="tablist"><button role="tab" aria-selected="${!adv}" data-s="general">${t('general')}</button><button role="tab" aria-selected="${adv}" data-s="advanced">${t('advanced')}</button></div>
${adv ? `<div class="box"><button class="row" data-s="intro">${ic('arrow-counter-clockwise', 24)}<span>${t('intro')}</span></button>${big('erase', 'trash', 'erase')}</div><p class="lead use2"></p><p class="lead">${t('licences')}</p>`
    : `<h2>${t('language')}</h2><div class="lang wide">${langHtml('data-s="lang"')}</div><h2>${t('onDevice')}</h2><p class="lead">${t('backupKeep')}</p><div class="box">${big('backup', 'download-simple', 'backup')}${big('restoreB', 'upload-simple', 'restoreB')}</div>`}</div>`);
  if (adv) st.usage().then(s => { const p = $('.use2'); if (p) p.textContent = t('usage', { n: st.alive().length, s: new Intl.NumberFormat(lang.now, { maximumFractionDigits: 1 }).format(s / 1e6) }); });
  $('.scroll').onclick = e => {
    const b = e.target.closest('[data-s]'), a = b?.dataset.s;
    if (a === 'general') go('#/settings', true);
    if (a === 'advanced') go('#/settings/advanced', true);
    if (a === 'lang') { setLang(prefs.lang = b.dataset.id); st.savePrefs(); render(); }
    if (a === 'backup') saveBackup();
    if (a === 'restoreB') pickFile(window.Android ? '*/*' : '.json,application/json', async f => { try { const n = await st.restore(await f.text()); toast(n < 0 ? t('backupBad') : count('backupIn', n)); } catch (x) { console.error(x); toast(t('failed')); } });
    if (a === 'intro') { prefs.intro = false; prefs.ob = null; history.replaceState({ n: 0, i: 0 }, '', '#/'); render(); }
    if (a === 'erase') confirmSheet(t('erase.q'), t('erase.w'), t('erase.y'), async () => { await st.eraseAll(); go('#/', true); toast(t('erased')); });
  };
}
const langHtml = a => [['en', 'English'], ['id', 'Indonesia']].map(([k, v]) => `<button ${a} data-id="${k}" lang="${k}" aria-pressed="${lang.now === k}">${v}</button>`).join('');
window.backupDone = ok => toast(t(ok ? 'backupSaved' : 'failed')); // called by the Android app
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
    toast(t('backupSaved'));
  } catch (e) { console.error(e); toast(t('failed')); }
}

// ---- Introduction. The plan is in docs/onboarding.md.
function intro() {
  const o = prefs.ob ||= { step: 0, picks: [], text: '', cover: '', sticker: '' };
  const keep = () => st.savePrefs();
  const to = n => {
    const d = depth(), fwd = n > o.step;
    if (!fwd && d) return history.back();
    o.step = n;
    history[fwd ? 'pushState' : 'replaceState']({ n: fwd ? d + 1 : 0, i: n }, '');
    keep(); intro();
  };
  const top = n => `<header class="ot"><button data-i="back" aria-label="${t('back')}">${ic('caret-left', 22)}</button><div class="pr" role="img" aria-label="${t('step', { n })}">${[1, 2, 3].map(k => `<i class="${k <= n ? 'f' : ''}"></i>`).join('')}</div><button data-i="skip">${t('skip')}</button></header>`;
  const add = () => o.picks.length ? count('g.add', o.picks.length) : t('next');
  const pages = [
    () => `<div class="ow"><section><header class="lgx"><img class="logo" src="logo/logo-ink.svg" alt="Notti"><div class="lang">${langHtml('data-i="lang"')}</div></header><div class="ot1"><h1>${esc(t('w.title')).replace('\n', '<br>')}</h1><p>${t('w.sub')}</p></div></section><div class="yb"><img src="logo/symbol-ink.svg" alt=""><button class="cta wide inkb" data-i="next">${t('start')}</button></div></div>`,
    () => `${top(1)}<div class="scroll"><div class="oh"><h1>${t('g.title')}</h1><p>${t('g.sub')}</p></div><div class="gs">${topics.map(x => `<button class="gl" data-i="pick" data-id="${x}" aria-pressed="${o.picks.includes(x)}"><span class="pic">${art('art:' + (x === 'journal' ? 'rain' : x))}</span><b>${t(x)}</b><i class="tk">${ic('check', 15)}</i></button>`).join('')}</div></div><div class="ft"><button class="cta wide" data-i="next">${add()}</button></div>`,
    () => `${top(2)}<div class="scroll"><div class="oh"><h1>${t('q.title')}</h1></div><textarea class="wr" maxlength="500" placeholder="${t('q.ph')}" aria-label="${t('q.title')}">${esc(o.text)}</textarea><div class="chips try"><span>${t('q.try')}</span>${['q.a', 'q.b'].map(k => `<button data-i="try">${t(k)}</button>`).join('')}</div></div><div class="ft r"><button class="cta" data-i="next" ${o.text.trim() ? '' : 'disabled'}>${t('q.save')}</button></div>`,
    () => `${top(3)}<div class="scroll"><div class="oh"><h1>${t('m.title')}</h1><p>${t('m.sub')}</p></div><div class="pv">${preview()}</div>${covers(o.cover).replaceAll('data-l', 'data-i')}${stickers(o.sticker).replaceAll('data-l', 'data-i')}</div><div class="ft"><button class="cta wide" data-i="next">${t('done')}</button></div>`,
  ];
  const preview = () => card(st.newNote({ title: o.text, cover: o.cover, sticker: o.sticker })).html.replace('<a ', '<div ').replace('</a>', '</div>');
  const look = () => { $('.pv').innerHTML = preview(); st.showFiles($('.pv')); keep(); };
  app.innerHTML = `<div class="intro s${o.step}">${pages[o.step]()}</div>`;
  st.showFiles(app);
  const wr = $('.wr');
  if (wr) { wr.oninput = () => { o.text = wr.value; $('[data-i=next]').disabled = !o.text.trim(); keep(); }; wr.focus(); }
  async function finish() {
    const now = Date.now();
    for (const [i, x] of o.picks.entries()) await st.saveNote(st.newNote({ ...template(x), cover: x === 'shopping' ? '' : 'art:' + (x === 'journal' ? 'rain' : x), starter: true, created: now - 1000 - i, updated: now - 1000 - i }));
    if (o.text.trim()) {
      const [title, ...rest] = o.text.trim().split('\n');
      await st.saveNote(st.newNote({ title, blocks: (rest.length ? rest : ['']).map(l => ({ t: 'text', h: esc(l) })), cover: o.cover, sticker: o.sticker }));
    }
    prefs.intro = prefs.tip = true;
    prefs.ob = null;
    await st.savePrefs();
    if (depth()) history.go(-depth()); else render();
  }
  $('.intro').onclick = e => {
    const b = e.target.closest('[data-i]'), a = b?.dataset.i;
    if (a === 'lang') { setLang(prefs.lang = b.dataset.id); intro(); keep(); }
    if (a === 'back') to(o.step - 1);
    if (a === 'next') o.step === 3 ? (b.disabled = true, finish()) : to(o.step + 1);
    if (a === 'skip') { b.disabled = true; finish(); }
    if (a === 'pick') { const x = b.dataset.id; o.picks = o.picks.includes(x) ? o.picks.filter(y => y !== x) : [...o.picks, x]; b.setAttribute('aria-pressed', o.picks.includes(x)); $('.ft .cta').textContent = add(); keep(); }
    if (a === 'try') { wr.value = o.text = b.textContent; $('[data-i=next]').disabled = false; keep(); }
    if (a === 'cover') { o.cover = b.dataset.id; press(b); look(); }
    if (a === 'stick') { o.sticker = b.dataset.id; press(b); look(); }
    if (a === 'own') ownCover(c => { o.cover = c; press(b); look(); });
  };
}

// ---- Start
st.events.failed = () => toast(t('noSave'));
try {
  setLang(navigator.language.slice(0, 2));
  await st.load();
  if (prefs.lang) setLang(prefs.lang);
  history.replaceState({ n: 0, i: prefs.ob?.step }, '', location.hash || '#/');
  render();
} catch (e) {
  console.error(e);
  app.innerHTML = `<p class="none">${t('failed')}</p>`;
}
