// The note body: one editable area. Each child is a block: text, list item, table, photo, drawing and so on.
import { t } from './i18n.js';
import { esc, clean, TYPES, titleOf, notes, live, alive, saveFile, showFiles, newNote, saveNote } from './store.js';
import { $, ic, layer, shut, toast, pickFile } from './ui.js';
import { drawing, openDrawing } from './draw.js';

const isText = el => el && TYPES.includes(el.dataset.t);
const isEmpty = el => !el.textContent.replace(/\u200b/g, '').trim() && !el.querySelector('a');

function make(b) {
  const el = document.createElement('div');
  el.className = 'b';
  el.dataset.t = b.t;
  if (TYPES.includes(b.t)) {
    el.innerHTML = b.h || '<br>';
    if (b.done) el.dataset.done = '1';
    mark(el);
    return el;
  }
  el.contentEditable = 'false';
  el.data = b;
  const more = `<button class="opt" data-e="options" aria-label="${t('options')}">${ic('dots-three-vertical', 20)}</button>`;
  if (b.t === 'hr') el.innerHTML = '<hr>' + more;
  if (b.t === 'photo') el.innerHTML = `<img data-file="${esc(b.f)}" alt="${t('photo')}">` + more;
  if (b.t === 'audio') el.innerHTML = `<audio controls controlslist="nodownload noplaybackrate" data-file="${esc(b.f)}"></audio>` + more;
  // A new recording does not know its own length until the player looks for the end.
  if (b.t === 'audio') el.firstChild.addEventListener('loadedmetadata', e => { const a = e.target; if (a.duration === Infinity) { a.currentTime = 1e9; a.addEventListener('seeked', () => { a.currentTime = 0; }, { once: true }); } });
  if (b.t === 'draw') el.innerHTML = `<button class="dr" data-e="draw" aria-label="${t('edit')}">${drawing(b.d)}</button>` + more;
  if (b.t === 'page') {
    const n = live(b.n);
    el.classList.toggle('gone', !n); // kept, so the page comes back after Restore
    el.innerHTML = `<button class="pg" data-note="${esc(b.n)}">${n?.icon ? `<i>${esc(n.icon)}</i>` : ic('file-text', 22)}<span>${esc(titleOf(n))}</span></button>` + more;
  }
  if (b.t === 'table') el.innerHTML = `<div class="ts"><table>${b.r.map(r => `<tr>${r.map(c => `<td contenteditable="true">${c || '<br>'}</td>`).join('')}</tr>`).join('')}</table></div>` + more;
  return el;
}
/** Screen readers hear a to-do as a checkbox. */
function mark(el) {
  if (el.dataset.t === 'todo') { el.setAttribute('role', 'checkbox'); el.setAttribute('aria-checked', !!el.dataset.done); }
  else { el.removeAttribute('role'); el.removeAttribute('aria-checked'); delete el.dataset.done; }
}
const html = el => clean(el.innerHTML).replace(/(<br>)+$/, '');
function read(el) {
  if (isText(el)) return { t: el.dataset.t, h: html(el), ...(el.dataset.done && { done: true }) };
  if (el.data?.t === 'table') return { t: 'table', r: [...el.querySelectorAll('tr')].map(r => [...r.cells].map(html)) };
  return el.data;
}

export function editor(root, bar, note, { changed, go }) {
  const blocks = () => [...root.children].map(read).filter(Boolean);
  let past = [], future = [], shown = '', last = null, busy = false, pop = null;

  function show(list) {
    root.replaceChildren(...list.map(make));
    tidy();
    showFiles(root);
  }
  function tidy() {
    for (const n of [...root.childNodes]) {
      if (n.nodeType === 1 && n.classList.contains('b') && (isText(n) || n.data)) continue;
      // The browser can leave loose text or a plain box after a big delete.
      const b = make({ t: 'text', h: clean(n.nodeType === 1 ? n.innerHTML : n.data || '') });
      n.replaceWith(b);
      if (document.activeElement === root) caret(b, true);
    }
    if (!isText(root.lastElementChild)) root.append(make({ t: 'text' }));
    root.querySelectorAll('.b [style]').forEach(x => !x.closest('.drawing') && x.removeAttribute('style'));
    root.classList.toggle('blank', root.children.length === 1 && root.firstElementChild.dataset.t === 'text' && isEmpty(root.firstElementChild));
  }
  function save() {
    const now = JSON.stringify(blocks());
    if (now === shown) return;
    past.push(shown);
    if (past.length > 100) past.shift();
    future = [];
    shown = now;
    changed(JSON.parse(now));
    buttons();
    if (pop) drawMenu(); // the page can move when a tag shows up
  }
  let timer;
  const soon = () => { clearTimeout(timer); timer = setTimeout(save, 350); };
  const flush = () => { clearTimeout(timer); save(); };
  function step(from, to) {
    flush();
    if (!from.length) return;
    to.push(shown);
    shown = from.pop();
    show(JSON.parse(shown));
    changed(JSON.parse(shown));
    buttons();
  }
  const undo = () => step(past, future), redo = () => step(future, past);

  // ---- Caret
  function caret(el, end) {
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(!end);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
    last = el;
  }
  const block = () => {
    const a = getSelection().anchorNode, el = (a?.nodeType === 1 ? a : a?.parentElement)?.closest('.b');
    return el && root.contains(el) ? el : null;
  };
  const cell = () => { const a = getSelection().anchorNode; return (a?.nodeType === 1 ? a : a?.parentElement)?.closest('td'); };
  const target = () => (last?.isConnected ? last : root.lastElementChild);

  // ---- Changes
  function turn(el, type) {
    if (!isText(el)) return;
    el.dataset.t = type;
    mark(el);
    tidy(); soon(); buttons();
  }
  function insert(b, focus) {
    const at = target(), el = make(b);
    if (at.dataset.t === 'text' && isEmpty(at)) at.replaceWith(el); else at.after(el);
    if (!isText(el.nextElementSibling)) el.after(make({ t: 'text' }));
    last = el.nextElementSibling;
    tidy(); showFiles(el); flush();
    if (focus) { const c = isText(el) ? el : el.querySelector('td') || last; (c.closest('td') || root).focus({ preventScroll: true }); caret(c); }
    el.scrollIntoView({ block: 'nearest' });
  }
  function tick(el) {
    if (el.dataset.done) delete el.dataset.done; else el.dataset.done = '1';
    mark(el); flush();
  }
  const add = {
    text: () => put('text'), h: () => put('h'), todo: () => put('todo'), ul: () => put('ul'), ol: () => put('ol'), quote: () => put('quote'),
    hr: () => insert({ t: 'hr' }, true),
    table: () => insert({ t: 'table', r: [['', ''], ['', ''], ['', '']] }, true),
    draw: () => { const b = { t: 'draw', d: { s: [] } }; insert(b); sketch([...root.children].find(x => x.data === b)); },
    photo: () => pickFile('image/*', async f => { try { insert({ t: 'photo', f: await saveFile(await shrink(f)) }); } catch (e) { console.error(e); toast(t('badPhoto')); } }),
    audio: record,
    page: async () => { const n = newNote({ parent: note.id }); await saveNote(n); insert({ t: 'page', n: n.id }); go('#/n/' + n.id); $('.title').focus(); },
    link: () => { root.focus({ preventScroll: true }); if (!block()) caret(target(), true); document.execCommand('insertText', false, '[['); typed(); },
  };
  function put(type) {
    const el = target();
    root.focus({ preventScroll: true });
    if (isText(el) && isEmpty(el)) { turn(el, type); caret(el, true); } else insert({ t: type }, true);
  }
  function sketch(el) {
    flush();
    const b = el.data, before = shown;
    layer('', {
      full: true,
      ready: box => openDrawing(box, b.d, note.title || t('draw'), () => { shown = JSON.stringify(blocks()); changed(JSON.parse(shown)); }, () => shut()),
      closed: () => { if (!el.isConnected) return; if (shown !== before) { past.push(before); future = []; } if (b.d.s.length) { el.replaceWith(make(b)); } else el.remove(); tidy(); flush(); buttons(); },
    });
  }
  async function record() {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return toast(t('noMic')); }
    const rec = new MediaRecorder(stream), parts = [], start = Date.now();
    rec.ondataavailable = e => parts.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach(x => x.stop());
      if (parts.some(p => p.size)) insert({ t: 'audio', f: await saveFile(new Blob(parts, { type: rec.mimeType })) });
    };
    let clock;
    layer(`<h1>${t('recording')}</h1><p class="clock" role="timer">0:00</p><button class="cta wide" data-l="close">${ic('stop', 22)}${t('stop')}</button>`, {
      ready: box => { rec.start(); clock = setInterval(() => { const s = (Date.now() - start) / 1000 | 0; $('.clock', box).textContent = `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; }, 500); },
      closed: () => { clearInterval(clock); if (rec.state !== 'inactive') rec.stop(); },
    });
  }
  function options(el) {
    const b = el.data, isTable = b.t === 'table';
    const change = f => () => shut(() => { const x = read(el); f(x.r); el.replaceWith(make(x)); tidy(); flush(); });
    const button = (a, i, k) => `<button class="row" data-l="${a}">${ic(i, 22)}<span>${t(k)}</span></button>`;
    layer(`<h1>${t(b.t)}</h1>${b.t === 'draw' ? button('edit', 'pencil-simple-line', 'edit') : ''}${isTable ? button('row', 'plus', 'addRow') + button('col', 'plus', 'addCol') + (el.querySelectorAll('tr').length > 1 ? button('rowx', 'minus', 'delRow') : '') + (el.querySelector('tr').cells.length > 1 ? button('colx', 'minus', 'delCol') : '') : ''}${button('del', 'trash', 'removeItem')}`, {
      act: {
        edit: () => shut(() => sketch(el)),
        row: change(r => r.push(r[0].map(() => ''))), col: change(r => r.forEach(x => x.push(''))),
        rowx: change(r => r.pop()), colx: change(r => r.forEach(x => x.pop())),
        del: () => shut(() => { flush(); el.remove(); tidy(); flush(); toast(t('removed'), t('undo'), undo); }),
      },
    });
  }

  // ---- The small menu: "/" adds something, "[[" links a note
  const items = [['text', 'text-t'], ['h', 'text-h'], ['todo', 'check-square'], ['ul', 'list-bullets'], ['ol', 'list-numbers'], ['table', 'table'], ['draw', 'pencil-simple-line'], ['photo', 'image'], ['audio', 'microphone'], ['page', 'file-plus'], ['link', 'link'], ['quote', 'quotes'], ['hr', 'minus']];
  const menu = document.createElement('div');
  menu.className = 'menu';
  menu.hidden = true;
  menu.setAttribute('role', 'listbox');
  root.after(menu);
  menu.onmousedown = e => e.preventDefault();
  menu.onclick = e => { const b = e.target.closest('button'); if (b) choose(+b.dataset.i); };
  function typed() {
    const s = getSelection(), n = s.anchorNode;
    pop = null;
    if (s.isCollapsed && n?.nodeType === 3 && isText(block())) {
      const before = n.data.slice(0, s.anchorOffset), slash = /(?:^|\s)\/([\p{L} -]{0,16})$/u.exec(before), link = /\[\[([^\]\[]{0,40})$/.exec(before);
      const has = (x, q) => x.toLowerCase().includes(q.toLowerCase());
      if (link) pop = { n, from: before.length - link[1].length - 2, list: alive().filter(x => x.id !== note.id && has(titleOf(x), link[1])).sort((a, b) => b.updated - a.updated).slice(0, 8).map(x => ({ i: 'file-text', a: titleOf(x), run: () => linkTo(x) })) };
      else if (slash) pop = { n, from: before.length - slash[1].length - 1, list: items.filter(([k]) => has(t(k), slash[1])).map(([k, i]) => ({ i, a: t(k), b: t(k + '.d'), run: add[k] })) };
      if (slash && !link && !pop.list.length) pop = null;
    }
    if (pop) { pop.on = 0; drawMenu(); } else menu.hidden = true;
  }
  function drawMenu() {
    menu.innerHTML = pop.list.map((x, i) => `<button role="option" aria-selected="${i === pop.on}" data-i="${i}">${ic(x.i, 22)}<b>${esc(x.a)}</b>${x.b ? `<span>${esc(x.b)}</span>` : ''}</button>`).join('') || `<p>${t('noMatch')}</p>`;
    menu.hidden = false;
    const r = getSelection().getRangeAt(0).getBoundingClientRect(), foot = innerHeight - bar.offsetHeight;
    const under = foot - r.bottom - 16, over = r.top - 70, down = under >= Math.min(260, over);
    menu.style.maxHeight = Math.min(340, down ? under : over) + 'px';
    menu.style.left = Math.max(12, Math.min(r.left - 12, innerWidth - menu.offsetWidth - 12)) + 'px';
    menu.style.top = down ? r.bottom + 8 + 'px' : r.top - 8 - menu.offsetHeight + 'px';
    menu.children[pop.on]?.scrollIntoView({ block: 'nearest' });
  }
  function choose(i) {
    const p = pop, x = p.list[i];
    pop = null;
    menu.hidden = true;
    if (!x) return;
    const s = getSelection(), end = s.anchorNode === p.n ? s.anchorOffset : p.n.length;
    s.setBaseAndExtent(p.n, p.from, p.n, end);
    busy = true;
    document.execCommand('delete');
    busy = false;
    last = block() || last;
    x.run();
  }
  function linkTo(n) {
    const a = document.createElement('a'), after = document.createTextNode('\u00a0'), r = getSelection().getRangeAt(0);
    a.dataset.note = n.id;
    a.contentEditable = 'false';
    a.textContent = titleOf(n);
    r.insertNode(after);
    r.insertNode(a);
    getSelection().collapse(after, 1);
    flush();
  }

  // ---- Tools above the keyboard
  const tool = (a, i, k) => `<button data-e="${a}" aria-label="${t(k)}">${ic(i, 24)}</button>`;
  bar.innerHTML = tool('add', 'plus', 'add') + tool('style', 'text-aa', 'style') + tool('todo', 'check-square', 'todo') + tool('photo', 'image', 'photo') + tool('draw', 'pencil-simple-line', 'draw') + tool('undo', 'arrow-u-up-left', 'undo') + tool('redo', 'arrow-u-up-right', 'redo');
  function buttons() {
    $('[data-e=undo]', bar).disabled = !past.length;
    $('[data-e=redo]', bar).disabled = !future.length;
    $('[data-e=todo]', bar).setAttribute('aria-pressed', target()?.dataset.t === 'todo');
  }
  bar.onmousedown = e => e.preventDefault(); // keeps the keyboard open
  const formats = [['bold', 'text-b'], ['italic', 'text-italic'], ['underline', 'text-underline'], ['strike', 'text-strikethrough'], ['mark', 'highlighter-circle']];
  function format(k) {
    if (k !== 'mark') return document.execCommand({ bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikeThrough' }[k]);
    const s = getSelection();
    if (s.isCollapsed) return;
    const a = s.anchorNode, m = (a.nodeType === 1 ? a : a.parentElement).closest('mark');
    if (m) m.replaceWith(...m.childNodes);
    else if (block() && block().contains(s.focusNode)) { const r = s.getRangeAt(0), x = document.createElement('mark'); x.append(r.extractContents()); r.insertNode(x); s.selectAllChildren(x); }
    soon();
  }
  function sheetAdd() {
    layer(`<h1>${t('add')}</h1><div class="grid2">${items.map(([k, i]) => `<button class="row" data-l="${k}">${ic(i, 22)}<span>${t(k)}</span></button>`).join('')}</div>`, { act: Object.fromEntries(items.map(([k]) => [k, () => shut(add[k])])) });
  }
  function sheetStyle() {
    const s = getSelection(), r = s.rangeCount && root.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null, now = target()?.dataset.t;
    const back = f => () => shut(() => { root.focus({ preventScroll: true }); if (r) { s.removeAllRanges(); s.addRange(r); } f(); });
    layer(`<h1>${t('style')}</h1>${r && !r.collapsed ? `<div class="fmt">${formats.map(([k, i]) => `<button data-l="${k}" aria-label="${t(k)}">${ic(i, 22)}</button>`).join('')}</div>` : ''}<div class="grid2">${items.filter(([k]) => TYPES.includes(k)).map(([k, i]) => `<button class="row" data-l="${k}" aria-pressed="${k === now}">${ic(i, 22)}<span>${t(k)}</span></button>`).join('')}</div>`, {
      act: { ...Object.fromEntries(TYPES.map(k => [k, back(() => turn(target(), k))])), ...Object.fromEntries(formats.map(([k]) => [k, back(() => format(k))])) },
    });
  }
  bar.onclick = e => {
    const a = e.target.closest('button')?.dataset.e;
    if (a === 'add') sheetAdd();
    if (a === 'style') sheetStyle();
    if (a === 'todo') { const el = target(); if (isText(el)) turn(el, el.dataset.t === 'todo' ? 'text' : 'todo'); else add.todo(); }
    if (a === 'photo' || a === 'draw') add[a]();
    if (a === 'undo') undo();
    if (a === 'redo') redo();
  };

  // ---- Typing
  root.addEventListener('beforeinput', e => {
    const b = block();
    if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { e.preventDefault(); return e.inputType === 'historyUndo' ? undo() : redo(); }
    if (busy || !b) return;
    if (cell()) { if (e.inputType === 'insertParagraph') { e.preventDefault(); document.execCommand('insertLineBreak'); } return; }
    // Enter on an empty list item, or Backspace at its start, makes plain text again.
    const s = getSelection(), plainAgain = isText(b) && b.dataset.t !== 'text' && s.isCollapsed;
    if (plainAgain && e.inputType === 'insertParagraph' && isEmpty(b)) { e.preventDefault(); turn(b, 'text'); }
    if (plainAgain && e.inputType === 'deleteContentBackward') {
      const r = s.getRangeAt(0).cloneRange();
      r.setStart(b, 0);
      if (!r.toString()) { e.preventDefault(); turn(b, 'text'); }
    }
  });
  root.addEventListener('input', e => {
    if (busy) return;
    const b = block();
    if (e.inputType === 'insertParagraph' && isText(b)) {
      delete b.dataset.done;
      if (b.dataset.t === 'h' || b.dataset.t === 'quote') b.dataset.t = 'text';
      mark(b);
    }
    // "- ", "1. ", "[] ", "# " and "> " also work, for people who know them.
    const m = b?.dataset.t === 'text' && e.data === ' ' && /^(#{1,3}|-|\*|1\.|\[ ?\]|>)[ \u00a0]/.exec(b.textContent), s = getSelection();
    if (m && s.anchorNode.nodeType === 3 && s.anchorOffset === m[0].length) {
      s.anchorNode.deleteData(0, m[0].length);
      if (!b.childNodes.length || isEmpty(b)) b.innerHTML = '<br>';
      turn(b, { '-': 'ul', '*': 'ul', '1.': 'ol', '>': 'quote' }[m[1]] || (m[1][0] === '#' ? 'h' : 'todo'));
      caret(b);
    }
    tidy(); typed(); soon();
  });
  root.addEventListener('paste', e => {
    e.preventDefault();
    const lines = e.clipboardData.getData('text/plain').replace(/\r/g, '').split('\n');
    if (cell()) return document.execCommand('insertText', false, lines.join(' '));
    document.execCommand('insertText', false, lines[0]);
    const el = block();
    if (lines.length > 1 && el) {
      const more = lines.slice(1).map(h => make({ t: isText(el) && el.dataset.t !== 'h' ? el.dataset.t : 'text', h: esc(h) }));
      el.after(...more);
      caret(more.at(-1), true);
      more.at(-1).scrollIntoView({ block: 'nearest' });
    }
    tidy(); flush();
  });
  root.addEventListener('drop', e => e.preventDefault());
  root.addEventListener('keydown', e => {
    if (pop && !menu.hidden) {
      const n = pop.list.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pop.on = (pop.on + (e.key === 'ArrowDown' ? 1 : n - 1)) % (n || 1); return drawMenu(); }
      if (e.key === 'Enter' && n) { e.preventDefault(); return choose(pop.on); }
      if (e.key === 'Escape') { pop = null; menu.hidden = true; }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && block()?.dataset.t === 'todo') { e.preventDefault(); tick(block()); }
  });
  // The tick box is the space on the left of a to-do. No keyboard opens when you tap it.
  const box = e => { const b = e.target.closest?.('.b[data-t=todo]'); return b && e.clientX - b.getBoundingClientRect().left < 40 ? b : null; };
  root.addEventListener('mousedown', e => { if (box(e) || e.target.closest('[data-note],[data-e]')) e.preventDefault(); });
  root.addEventListener('click', e => {
    const b = box(e), link = e.target.closest('[data-note]'), act = e.target.closest('[data-e]')?.dataset.e;
    if (b) return tick(b);
    if (link) { const n = notes.get(link.dataset.note); return n && !n.deleted ? go('#/n/' + n.id) : toast(t('noMatch')); }
    if (act === 'draw') sketch(e.target.closest('.b'));
    if (act === 'options') { last = e.target.closest('.b'); options(last); }
  });
  const moved = () => {
    if (!root.isConnected) return document.removeEventListener('selectionchange', moved);
    const b = block();
    if (b && b !== last) { last = b; buttons(); }
    if (pop && getSelection().anchorNode !== pop.n) { pop = null; menu.hidden = true; }
  };
  document.addEventListener('selectionchange', moved);
  root.addEventListener('blur', () => { menu.hidden = true; pop = null; });

  document.execCommand('defaultParagraphSeparator', false, 'div');
  document.execCommand('styleWithCSS', false, false);
  show(note.blocks);
  shown = JSON.stringify(blocks());
  buttons();
  return { flush, focus: () => { root.focus(); caret(root.firstElementChild); }, load: list => { show(list); flush(); } };
}

/** Makes a photo small enough to keep, and drops its hidden location data. */
export async function shrink(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 2000 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.max(1, img.width * k); c.height = Math.max(1, img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(Error('empty picture')), 'image/webp', .85));
}
