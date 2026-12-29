// Databases on screen: the views, the sheets that change them, and the property list on a row's page.
import { pic } from './icons.js';
import { cut, follow } from './long.js';
import { t, lang } from './i18n.js';
import * as st from './store.js';
import { $, ic, layer, shut, toast, row as line, choice, pickSheet, confirmSheet, pickFile, download, openLink } from './ui.js';
import { morph, parts } from './morph.js';
import { fadeIn, marks, glide } from './motion.js';
import * as D from './db.js';

const { esc, titleOf, uid, live } = st;
const ctxOf = page => ({ db: page.db, get: live, titleOf });
const rowsOf = page => st.childrenOf(page.id);
const viewOf = page => page.db.views.find(v => v.id === page.db.view) || page.db.views[0];
const save = page => { page.updated = Date.now(); st.saveNote(page).catch(() => {}); };
const TYPE_ICON = { title: 'text-t', text: 'text-t', number: 'hash', select: 'caret-circle-down', multi: 'list-bullets', status: 'circle-half', date: 'calendar-blank', checkbox: 'check-square', url: 'link', email: 'at', phone: 'phone', file: 'paperclip', relation: 'arrow-elbow-up-right', rollup: 'magnifying-glass', formula: 'math-operations', created: 'clock-counter-clockwise', edited: 'clock-counter-clockwise' };
const VIEW_ICON = { table: 'table', list: 'list-bullets', board: 'kanban', gallery: 'squares-four', calendar: 'calendar-blank', timeline: 'chart-bar-horizontal' };
const propName = p => p.id === 'title' ? t('nameCol') : p.name;
const dayName = s => st.dateText(Date.parse(s + 'T00:00Z'), lang.now, true);

// ---- New databases
const option = (name, colour = st.COLOURS[name.length % st.COLOURS.length]) => ({ id: uid(), name, colour });
const prop = (type, name, extra = {}) => ({ id: uid(), name, type, ...(['select', 'multi', 'status'].includes(type) && { options: [] }), ...extra });
const statusProp = () => prop('status', t('pt.status'), { options: [option(t('st.todo'), 'gray'), option(t('st.doing'), 'blue'), option(t('st.done'), 'green')] });
const view = (type, extra = {}) => ({ id: uid(), name: t('vt.' + type), type, filters: [], sort: [], hidden: [], calc: {}, ...extra });
export const KINDS = ['empty', 'tasks', 'projects', 'reading'];
export function build(kind) {
  const status = statusProp(), pick = (...names) => names.map(n => option(t(n)));
  const props = {
    empty: () => [prop('multi', t('tags'))],
    tasks: () => [status, prop('date', t('due')), prop('select', t('priority'), { options: pick('high', 'medium', 'low') })],
    projects: () => [status, prop('date', t('dates')), prop('select', t('priority'), { options: pick('high', 'medium', 'low') }), prop('text', t('notesCol'))],
    reading: () => [status, prop('text', t('author')), prop('select', t('rating'), { options: ['★★★', '★★', '★'].map(n => option(n, 'yellow')) }), prop('url', t('pt.url'))],
  }[kind]();
  const dated = props.find(p => p.type === 'date');
  const views = [view('table')];
  if (kind === 'tasks' || kind === 'projects') views.push(view('board', { group: status.id }), view(kind === 'tasks' ? 'calendar' : 'timeline', { date: dated.id }));
  if (kind === 'reading') views.push(view('gallery'));
  return { props, views, view: views[0].id, templates: [] };
}
export function makeDatabase(page, kind) {
  page.db = build(kind);
  page.title ||= kind === 'empty' ? t('db') : t('kind.' + kind);
  save(page);
}
/** A database with example rows: [[English, Indonesian], status, choice]. The numbers are places in the lists of options. */
export function fillRows(page, rows, at) {
  const of = type => page.db.props.find(p => p.type === type), status = of('status'), pick = of('select');
  rows.forEach(([name, s, c], i) => {
    const r = newRow(page, { title: name[at], vals: { [status.id]: status.options[s].id, ...(c !== undefined && { [pick.id]: pick.options[c].id }) } });
    r.created = r.updated = page.created - 100 + i; // examples stay behind the person's own pages in Recents
    st.saveNote(r).catch(() => {});
  });
}
/** The same as a picture, for the template gallery. */
export function sampleTable(kind, rows, at) {
  const { props } = build(kind), status = props.find(p => p.type === 'status'), pick = props.find(p => p.type === 'select'), tag = o => o ? `<span class="tag" data-k="bg-${o.colour}">${esc(o.name)}</span>` : '';
  return `<div class="ts"><table><tr><td>${t('nameCol')}</td><td>${esc(status.name)}</td><td>${esc(pick.name)}</td></tr>${rows.map(([name, s, c]) => `<tr><td>${esc(name[at])}</td><td>${tag(status.options[s])}</td><td>${tag(pick.options[c])}</td></tr>`).join('')}</table></div>`;
}
export function chooseKind(run) {
  layer(`<h1>${t('newDb')}</h1><div class="group">${KINDS.map(k => line(k, k === 'empty' ? 'table' : 'squares-four', t('kind.' + k))).join('')}</div>`, { act: Object.fromEntries(KINDS.map(k => [k, () => shut(() => run(k))])) });
}

export function newRow(page, { vals = {}, title = '', template } = {}) {
  const x = template ? structuredClone(template) : {};
  // A new row starts at the first status, so boards have somewhere to show it.
  const first = Object.fromEntries(page.db.props.filter(p => p.type === 'status' && p.options[0]).map(p => [p.id, p.options[0].id]));
  const row = st.newNote({ parent: page.id, title: title || x.title || '', vals: { ...first, ...x.vals, ...vals }, ...(x.blocks && { blocks: x.blocks }), icon: x.icon || '' });
  st.saveNote(row).catch(() => {});
  return row;
}
/** A new row fits the view it was made in: its group, and filters such as "Status is Done". */
function fitting(page, extra) {
  const vals = {};
  for (const f of viewOf(page).any ? [] : viewOf(page).filters) {
    const p = D.propOf(page.db, f.p);
    if (p && f.v && f.op === 'is' && ['select', 'status', 'text'].includes(p.type)) vals[p.id] = f.v;
    if (p && f.v && f.op === 'has' && p.type === 'multi') vals[p.id] = [f.v];
    if (p && f.op === 'on' && p.type === 'checkbox') vals[p.id] = true;
  }
  return { ...vals, ...extra };
}
function groupValue(p, key) {
  if (!key) return {};
  if (p.type === 'select' || p.type === 'status') return { [p.id]: key };
  if (p.type === 'multi') return { [p.id]: [key] };
  return p.type === 'checkbox' && key === 'on' ? { [p.id]: true } : {};
}

// ---- One value
const chip = (name, colour) => `<span class="tag" data-k="bg-${esc(colour || 'gray')}">${esc(name)}</span>`;
export function show(page, r, p) {
  const ctx = ctxOf(page), v = D.value(r, p, ctx);
  if (p.type === 'checkbox') return `<i class="ck ${v ? 'on' : ''}">${v ? ic('check', 14) : ''}</i>`;
  if (p.type === 'select' || p.type === 'status') { const o = p.options.find(o => o.id === v); return o ? chip(o.name, o.colour) : ''; }
  if (p.type === 'multi') return v.map(id => p.options.find(o => o.id === id)).map(o => chip(o.name, o.colour)).join('');
  if (p.type === 'relation') return v.map(id => chip(titleOf(live(id)), 'gray')).join('');
  if (v?.s) return esc(v.e && v.e !== v.s ? `${dayName(v.s)} → ${dayName(v.e)}` : dayName(v.s));
  return esc(D.textOf(r, p, ctx));
}
const touchRow = (r, p, v) => {
  r.vals ||= {};
  if (v === undefined || v === '' || v === false || (Array.isArray(v) && !v.length)) delete r.vals[p.id]; else r.vals[p.id] = v;
  r.updated = Date.now();
  st.saveNote(r).catch(() => {});
};

/** Changes one value of one row. `done` runs after each change. */
export function editValue(page, r, p, done) {
  if (D.AUTO.includes(p.type)) return toast(t('autoValue'));
  const now = D.value(r, p, ctxOf(page));
  const set = v => { touchRow(r, p, v); done(); };
  if (p.type === 'checkbox') return set(!now);
  const head = `<h1>${esc(p.name)}</h1>`, ok = `<button class="cta wide" data-l="ok">${t('save')}</button>`, clear = `<button class="lnk" data-l="clear">${t('clear')}</button>`;
  if (p.type === 'select' || p.type === 'status' || p.type === 'multi') {
    const many = p.type === 'multi', chosen = () => D.value(r, p, ctxOf(page));
    const list = () => p.options.map(o => `<button class="row" data-l="pick" data-id="${o.id}" aria-pressed="${many ? chosen().includes(o.id) : chosen() === o.id}">${chip(o.name, o.colour)}</button>`).join('');
    const pick = id => {
      if (!many) return shut(() => set(id));
      const all = chosen();
      set(all.includes(id) ? all.filter(x => x !== id) : [...all, id]);
      $('#layer .opts').innerHTML = list();
    };
    return layer(`${head}<div class="opts">${list()}</div><input class="field" maxlength="60" placeholder="${t('newOption')}" aria-label="${t('newOption')}" enterkeyhint="done">${many ? '' : clear}`, {
      act: { pick: b => pick(b.dataset.id), clear: () => shut(() => set(undefined)) },
      ready: box => {
        const i = $('.field', box);
        i.onkeydown = e => {
          const name = i.value.trim();
          if (e.key !== 'Enter' || !name) return;
          const o = p.options.find(o => o.name === name) || p.options[p.options.push(option(name)) - 1];
          save(page); i.value = ''; pick(o.id);
        };
      },
    });
  }
  if (p.type === 'relation') {
    const target = live(p.db);
    if (!target?.db) return toast(t('noTarget'));
    const list = () => rowsOf(target).map(x => `<button class="row" data-l="pick" data-id="${x.id}" aria-pressed="${D.value(r, p, ctxOf(page)).includes(x.id)}">${ic('file-text', 20)}<span>${esc(titleOf(x))}</span></button>`).join('') || `<p>${t('noRows')}</p>`;
    return layer(`${head}<div class="opts">${list()}</div>`, { act: { pick: b => { const all = D.value(r, p, ctxOf(page)), id = b.dataset.id; set(all.includes(id) ? all.filter(x => x !== id) : [...all, id]); $('#layer .opts').innerHTML = list(); } } });
  }
  if (p.type === 'date') {
    return layer(`${head}<label class="lab">${t('startDate')}<input class="field" type="date" name="s" value="${esc(now?.s || '')}"></label><label class="lab">${t('endDate')}<input class="field" type="date" name="e" value="${esc(now?.e || '')}"></label>${ok}${clear}`, {
      act: {
        ok: () => { const s = $('#layer [name=s]').value, e = $('#layer [name=e]').value; if (!s) return toast(t('badInput')); shut(() => set({ s, ...(e > s && { e }) })); },
        clear: () => shut(() => set(undefined)),
      },
    });
  }
  if (p.type === 'file') {
    return layer(`${head}<div class="group">${line('pick', 'paperclip', t('pickFile'))}${now ? line('get', 'download-simple', now.name) : ''}</div>${now ? clear : ''}`, {
      act: {
        pick: () => pickFile('*/*', async f => {
          if (f.size > 50e6) return toast(t('tooBig'));
          try { const id = await st.saveFile(new Blob([f], { type: 'application/octet-stream' })); shut(() => set({ f: id, name: f.name.slice(0, 200), size: f.size })); } catch (e) { console.error(e); toast(t('failed')); }
        }),
        get: async () => { try { const b = await st.getFile(now.f); if (b) await download(b, now.name); } catch (e) { console.error(e); toast(t('failed')); } },
        clear: () => shut(() => set(undefined)),
      },
    });
  }
  const kind = { number: 'number', url: 'url', email: 'email', phone: 'tel' }[p.type] || 'text';
  const done_ = () => {
    const raw = $('#layer .field').value.trim();
    if (p.type === 'number' && raw !== '' && !Number.isFinite(+raw)) return toast(t('badInput'));
    shut(() => set(raw === '' ? undefined : p.type === 'number' ? +raw : raw.slice(0, 5000)));
  };
  layer(`${head}<input class="field" type="${kind}" ${kind === 'number' ? 'step="any"' : 'maxlength="5000"'} value="${esc(now ?? '')}" aria-label="${esc(p.name)}" enterkeyhint="done">${ok}${p.type === 'url' && st.webAddress(now) ? `<button class="lnk" data-l="open">${t('openLink')}</button>` : ''}`, {
    act: { ok: done_, open: () => openLink(st.webAddress(now)) },
    ready: box => { const i = $('.field', box); i.focus(); i.onkeydown = e => e.key === 'Enter' && done_(); },
  });
}

// ---- Small forms
function ask(title, value, run, { area, check = x => x.trim(), help = '' } = {}) {
  const ok = () => { const v = check($('#layer .field').value); if (v === null || v === '') return toast(t('badInput')); shut(() => run(v)); };
  layer(`<h1>${esc(title)}</h1>${help ? `<p>${esc(help)}</p>` : ''}${area ? `<textarea class="field" rows="4" maxlength="2000" spellcheck="false" aria-label="${esc(title)}">${esc(value)}</textarea>` : `<input class="field" maxlength="100" value="${esc(value)}" aria-label="${esc(title)}" enterkeyhint="done">`}<button class="cta wide" data-l="ok">${t('save')}</button>`, {
    act: { ok }, ready: b => { const i = $('.field', b); i.focus(); if (!area) i.onkeydown = e => e.key === 'Enter' && ok(); },
  });
}
const choose = (title, list, now, run) => layer(`<h1>${esc(title)}</h1><div class="group">${list.map(([id, icon, name], n) => `<button class="row" data-l="pick" data-n_="${n}" aria-pressed="${id === now}">${ic(icon, 22)}<span>${esc(name)}</span></button>`).join('')}</div>`, { act: { pick: b => shut(() => run(list[+b.getAttribute('data-n_')][0])) } });
const select = (name, list, now, label) => `<select name="${name}" aria-label="${esc(label)}">${list.map(([v, x]) => `<option value="${esc(v)}" ${v === now ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
const databases = () => st.alive().filter(n => n.db).map(n => [n.id, 'table', titleOf(n)]);

// ---- Properties
function setUp(page, p, done) {
  const after = () => { save(page); done(); };
  if (p.type === 'relation') return choose(t('linkTo'), databases(), p.db, id => { p.db = id; after(); });
  if (p.type === 'formula') {
    const check = src => { try { D.formula(src, () => 1); return src.trim(); } catch { return null; } };
    return ask(t('pt.formula'), p.expr || '', src => { p.expr = src; after(); }, { area: true, check, help: t('formulaHelp') });
  }
  if (p.type === 'rollup') {
    const rels = page.db.props.filter(x => x.type === 'relation');
    if (!rels.length) return toast(t('needRelation'));
    const targets = rel => { const x = live(rels.find(r => r.id === rel)?.db); return [['title', t('nameCol')], ...(x?.db?.props || []).map(q => [q.id, q.name])]; };
    const rel = p.rel || rels[0].id;
    return layer(`<h1>${t('pt.rollup')}</h1><label class="lab">${t('pt.relation')}${select('rel', rels.map(r => [r.id, r.name]), rel, t('pt.relation'))}</label><label class="lab">${t('property')}${select('of', targets(rel), p.of, t('property'))}</label><label class="lab">${t('totalFn')}${select('fn', D.CALCS.map(c => [c, c ? t('calc.' + c) : t('calc.show')]), p.fn || '', t('totalFn'))}</label><button class="cta wide" data-l="ok">${t('save')}</button>`, {
      act: { ok: () => { const get = n => $(`#layer [name=${n}]`).value; const next = { rel: get('rel'), of: get('of'), fn: get('fn') }; shut(() => { Object.assign(p, next); after(); }); } },
      ready: box => { $('[name=rel]', box).onchange = e => { $('[name=of]', box).outerHTML = select('of', targets(e.target.value), '', t('property')); }; },
    });
  }
  done();
}
function changeType(page, p, type) {
  const rows = rowsOf(page), words = rows.map(r => D.textOf(r, p, ctxOf(page)));
  // Options stay with the property, so a change of type and back loses nothing.
  const next = { id: p.id, name: p.name, type, ...((p.options || ['select', 'multi', 'status'].includes(type)) && { options: p.options || [] }) };
  if (type === 'status' && !next.options.length) next.options = statusProp().options;
  const make = name => (next.options.find(o => o.name === name) || next.options[next.options.push(option(name)) - 1]).id;
  page.db.props[page.db.props.indexOf(p)] = next;
  // A value that cannot change type is kept as it is. It shows again if the type changes back.
  rows.forEach((r, i) => { const v = D.convert(words[i], next, make); if (v !== undefined) touchRow(r, next, v); });
  // Old filter rules do not fit the new type.
  for (const v of page.db.views) v.filters = v.filters.filter(f => f.p !== p.id);
  return next;
}
function optionsSheet(page, p, done) {
  const rows = () => p.options.map(o => `<div class="orow" data-o="${o.id}"><input class="field" name="name" maxlength="60" value="${esc(o.name)}" aria-label="${t('optionName')}">${select('colour', st.COLOURS.map(c => [c, t('c.' + c)]), o.colour, t('colourT'))}<button data-l="drop" data-id="${o.id}" aria-label="${t('removeItem')}">${ic('trash', 20)}</button></div>`).join('');
  layer(`<h1>${t('options')}</h1><div class="opts">${rows()}</div><button class="row" data-l="more">${ic('plus', 20)}<span>${t('newOption')}</span></button>`, {
    act: {
      more: () => { p.options.push(option(t('newOption'))); save(page); done(); $('#layer .opts').innerHTML = rows(); },
      drop: b => {
        const at = p.options.findIndex(o => o.id === b.dataset.id), [o] = p.options.splice(at, 1);
        const show = () => { save(page); done(); const box = $('#layer .opts'); if (box) box.innerHTML = rows(); };
        show();
        toast(t('deleted'), t('undo'), () => { p.options.splice(at, 0, o); show(); });
      },
    },
    ready: box => {
      $('.opts', box).onchange = e => {
        const o = p.options.find(o => o.id === e.target.closest('[data-o]').dataset.o), v = e.target.value.trim();
        if (v) o[e.target.name] = v;
        save(page); done();
      };
    },
  });
}
export function addProperty(page, done) {
  layer(`<h1>${t('addProp')}</h1><input class="field" maxlength="60" placeholder="${t('propName')}" aria-label="${t('propName')}"><div class="grid2">${D.PROP_TYPES.map(k => `<button class="row" data-l="${k}">${ic(TYPE_ICON[k], 20)}<span>${t('pt.' + k)}</span></button>`).join('')}</div>`, {
    act: Object.fromEntries(D.PROP_TYPES.map(k => [k, () => {
      const name = $('#layer .field').value.trim() || t('pt.' + k), taken = x => x === 'Name' || page.db.props.some(p => p.name === x);
      let free = name;
      for (let n = 2; taken(free); n++) free = `${name} ${n}`;
      const p = k === 'status' ? { ...statusProp(), name: free } : prop(k, free);
      shut(() => { page.db.props.push(p); save(page); setUp(page, p, done); });
    }])),
  });
}
export function propertySheet(page, p, done) {
  const v = viewOf(page), own = p.id !== 'title', i = page.db.props.indexOf(p);
  const after = () => { save(page); done(); };
  const b = (a, icon, label) => line(a, icon, label);
  layer(`<h1>${esc(propName(p))}</h1>
${own ? `<div class="group">${b('rename', 'pencil-simple-line', t('rename'))}${b('type', 'arrows-down-up', `${t('type')}: ${t('pt.' + p.type)}`)}${['select', 'multi', 'status'].includes(p.type) ? b('options', 'list-bullets', t('options')) : ''}${['relation', 'rollup', 'formula'].includes(p.type) ? b('setup', 'gear-six', t('setUp')) : ''}</div>` : ''}
<div class="group">${b('asc', 'arrow-up', t('sortAsc'))}${b('desc', 'arrow-down', t('sortDesc'))}${b('filter', 'funnel-simple', t('filterBy'))}</div>
${own ? `<div class="group">${b('hide', 'minus', t('hideProp'))}${i > 0 ? b('left', 'caret-left', t('moveLeft')) : ''}${i < page.db.props.length - 1 ? b('right', 'caret-right', t('moveRight')) : ''}${b('del', 'trash', t('delProp'))}</div>` : ''}`, {
    act: {
      rename: () => ask(t('rename'), p.name, name => { p.name = name.slice(0, 60); after(); }),
      type: () => choose(t('type'), D.PROP_TYPES.map(k => [k, TYPE_ICON[k], t('pt.' + k)]), p.type, k => { if (k === p.type) return; const next = changeType(page, p, k); save(page); setUp(page, next, done); }),
      options: () => optionsSheet(page, p, done),
      setup: () => setUp(page, p, done),
      asc: () => shut(() => { v.sort = [{ p: p.id, dir: 'up' }]; after(); }),
      desc: () => shut(() => { v.sort = [{ p: p.id, dir: 'down' }]; after(); }),
      filter: () => { v.filters.push({ p: p.id, op: D.opsFor(p.type)[0], v: '' }); save(page); filterSheet(page, done); },
      hide: () => shut(() => { v.hidden.push(p.id); after(); }),
      left: () => shut(() => { page.db.props.splice(i - 1, 0, ...page.db.props.splice(i, 1)); after(); }),
      right: () => shut(() => { page.db.props.splice(i + 1, 0, ...page.db.props.splice(i, 1)); after(); }),
      del: () => shut(() => {
        (page.db.gone ||= []).push(...page.db.props.splice(i, 1)); // kept, with its values, until it is deleted in Trash
        after();
        toast(t('deleted'), t('undo'), () => { page.db.gone.pop(); page.db.props.splice(i, 0, p); after(); });
      }),
    },
  });
}

// ---- Filter and sort
function listSheet(title, page, done, { key, make, html, extra = '' }) {
  const v = viewOf(page);
  const body = () => v[key].map((x, i) => `<div class="frow" data-i_="${i}">${html(x)}<button data-l="drop" data-id="${i}" aria-label="${t('removeItem')}">${ic('trash', 20)}</button></div>`).join('') || `<p>${t('noneSet')}</p>`;
  const draw = () => { $('#layer .opts').innerHTML = body(); };
  const after = () => { save(page); done(); };
  layer(`<h1>${esc(title)}</h1>${extra}<div class="opts">${body()}</div><button class="row" data-l="more">${ic('plus', 20)}<span>${t('addRule')}</span></button>`, {
    act: {
      more: () => { v[key].push(make()); after(); draw(); },
      drop: b => { v[key].splice(+b.dataset.id, 1); after(); draw(); },
    },
    ready: box => {
      box.onchange = e => {
        if (e.target.name === 'any') { v.any = e.target.value === 'any'; return after(); }
        const x = v[key][+e.target.closest('.frow').getAttribute('data-i_')];
        x[e.target.name] = e.target.value;
        if (e.target.name === 'p' && key === 'filters') Object.assign(x, { op: D.opsFor(D.propOf(page.db, x.p).type)[0], v: '' });
        if (e.target.name === 'op' && !D.needsValue(x.op)) x.v = '';
        after();
        if (e.target.name !== 'v') draw();
      };
    },
  });
}
const allProps = page => [D.propOf(page.db, 'title'), ...page.db.props];
function filterSheet(page, done) {
  const props = () => allProps(page).map(p => [p.id, propName(p)]);
  const input = x => {
    const p = D.propOf(page.db, x.p), fam = D.familyOf(p.type);
    if (!D.needsValue(x.op)) return '';
    if (fam === 'option') return select('v', [['', t('any')], ...p.options.map(o => [o.id, o.name])], x.v, t('valueT'));
    if (p.type === 'multi') return select('v', [['', t('any')], ...p.options.map(o => [o.id, o.name])], x.v, t('valueT'));
    if (p.type === 'relation') return select('v', [['', t('any')], ...(live(p.db) ? rowsOf(live(p.db)).map(r => [r.id, titleOf(r)]) : [])], x.v, t('valueT'));
    return `<input class="field" name="v" type="${fam === 'number' ? 'number' : fam === 'date' ? 'date' : 'text'}" maxlength="200" value="${esc(x.v)}" aria-label="${t('valueT')}">`;
  };
  listSheet(t('filter'), page, done, {
    key: 'filters', make: () => ({ p: 'title', op: 'has', v: '' }),
    extra: select('any', [['all', t('matchAll')], ['any', t('matchAny')]], viewOf(page).any ? 'any' : 'all', t('filter')),
    html: x => { const p = D.propOf(page.db, x.p); return p ? `${select('p', props(), x.p, t('property'))}${select('op', D.opsFor(p.type).map(o => [o, t('op.' + o)]), x.op, t('rule'))}${input(x)}` : ''; },
  });
}
function sortSheet(page, done) {
  listSheet(t('sort'), page, done, {
    key: 'sort', make: () => ({ p: 'title', dir: 'up' }),
    html: x => select('p', allProps(page).map(p => [p.id, propName(p)]), x.p, t('property')) + select('dir', [['up', t('sortAsc')], ['down', t('sortDesc')]], x.dir, t('sort')),
  });
}

// ---- Views
function addView(page, done) {
  choose(t('addView'), D.VIEW_TYPES.map(k => [k, VIEW_ICON[k], t('vt.' + k)]), '', k => { const v = view(k); page.db.views.push(v); page.db.view = v.id; setType(page, v, k); save(page); done(); });
}
/** A board needs a choice to group by, and a calendar needs a date. Make one when there is none. */
function setType(page, v, type) {
  v.type = type;
  if (type === 'board' && !D.propOf(page.db, v.group)) v.group = (page.db.props.find(p => ['status', 'select', 'multi', 'checkbox'].includes(p.type)) || page.db.props[page.db.props.push(statusProp()) - 1]).id;
  if ((type === 'calendar' || type === 'timeline') && !D.propOf(page.db, v.date)) v.date = (page.db.props.find(p => ['date', 'created', 'edited'].includes(p.type)) || page.db.props[page.db.props.push(prop('date', t('pt.date'))) - 1]).id;
}
function viewMenu(page, done) {
  const v = viewOf(page), after = () => { save(page); done(); };
  const groupable = page.db.props.filter(p => !['file', 'created', 'edited'].includes(p.type));
  const dates = page.db.props.filter(p => ['date', 'created', 'edited'].includes(p.type));
  const shown = () => page.db.props.map(p => `<button class="row" data-l="toggle" data-id="${p.id}" role="switch" aria-checked="${!v.hidden.includes(p.id)}">${ic(TYPE_ICON[p.type], 20)}<span>${esc(p.name)}</span><i class="sw"></i></button>`).join('');
  layer(`<h1>${esc(v.name)}</h1><div class="group">${line('rename', 'pencil-simple-line', t('rename'))}${line('layout', VIEW_ICON[v.type], `${t('layout')}: ${t('vt.' + v.type)}`)}
${['table', 'list', 'gallery', 'board'].includes(v.type) ? line('group', 'list-dashes', `${t('groupBy')}: ${D.propOf(page.db, v.group)?.name || t('none')}`) : ''}${v.type === 'calendar' || v.type === 'timeline' ? line('date', 'calendar-blank', `${t('dateProp')}: ${D.propOf(page.db, v.date)?.name || t('none')}`) : ''}</div>
<h2>${t('properties')}</h2><div class="group opts">${shown()}</div><div class="group">${line('dup', 'copy', t('dupView'))}${page.db.views.length > 1 ? line('del', 'trash', t('delView')) : ''}</div>`, {
    act: {
      rename: () => ask(t('rename'), v.name, name => { v.name = name.slice(0, 60); after(); }),
      layout: () => choose(t('layout'), D.VIEW_TYPES.map(k => [k, VIEW_ICON[k], t('vt.' + k)]), v.type, k => { setType(page, v, k); after(); }),
      group: () => choose(t('groupBy'), [...(v.type === 'board' ? [] : [['', 'x', t('none')]]), ...groupable.map(p => [p.id, TYPE_ICON[p.type], p.name])], v.group || '', id => { v.group = id; after(); }),
      date: () => choose(t('dateProp'), dates.map(p => [p.id, TYPE_ICON[p.type], p.name]), v.date, id => { v.date = id; after(); }),
      toggle: b => { const id = b.dataset.id; v.hidden = v.hidden.includes(id) ? v.hidden.filter(x => x !== id) : [...v.hidden, id]; after(); $('#layer .opts').innerHTML = shown(); },
      dup: () => shut(() => { const copy = { ...structuredClone(v), id: uid(), name: t('copyOf', { t: v.name }) }; page.db.views.push(copy); page.db.view = copy.id; after(); }),
      del: () => shut(() => { page.db.views = page.db.views.filter(x => x !== v); page.db.view = page.db.views[0].id; after(); }),
    },
  });
}

// ---- The database on a page
const months = new Map(); // view id -> the month a calendar shows, kept while the app is open
export function databaseView(box, pageId, { go, inline = false, prefs }) {
  let stop = null, search = '', searching = false;
  const open = id => go('#/n/' + id);
  const draw = () => {
    if (!box.isConnected) return;
    const before = marks(box);
    put();
    glide(box, before);
  };
  const put = () => {
    const page = live(pageId);
    if (!page?.db) { box.innerHTML = ''; return; }
    const v = viewOf(page), ctx = ctxOf(page), rows = D.shownRows(rowsOf(page), v, ctx, search);
    const props = page.db.props.filter(p => !v.hidden.includes(p.id));
    const btn = (d, icon, label, extra = '') => `<button data-d="${d}" aria-label="${esc(label)}" ${extra}>${ic(icon, 20)}</button>`;
    const scroll = [...box.querySelectorAll('.tw,.bv,.tl_')].map(x => x.scrollLeft);
    const html = parts(`${inline ? `<button class="dbname" data-d="open">${page.icon ? `<i class="emo">${pic(page.icon)}</i>` : ic('table', 20)}<span>${esc(titleOf(page))}</span></button>` : ''}
<div class="ch vpick">${choice('data-d="views"', VIEW_ICON[v.type], t('bk.view'), { now: v.name, mark: 'go' })}</div>
<div class="vbar">${btn('filter', 'funnel-simple', t('filter'), `aria-pressed="${!!v.filters.length}"`)}${btn('sort', 'arrows-down-up', t('sort'), `aria-pressed="${!!v.sort.length}"`)}${btn('find', 'magnifying-glass', t('search'), `aria-pressed="${searching}"`)}${btn('menu', 'dots-three', t('viewOptions'))}<span></span><button class="nw" data-d="new">${t('newRow')}</button>${btn('tpl', 'caret-down', t('templates'))}</div>
${searching ? `<input class="field vq" type="search" value="${esc(search)}" placeholder="${t('search')}" aria-label="${t('search')}">` : ''}<div class="vbody" data-own></div>`);
    // The tabs and the buttons stay; only the rows are built again.
    const was = box.dataset.view;
    box.dataset.view = v.id;
    morph(box, html);
    body(page, v, ctx, rows, props);
    if (was && was !== v.id) fadeIn($('.vbody', box));
    box.querySelectorAll('.tw,.bv,.tl_').forEach((x, i) => { if (scroll[i]) x.scrollLeft = scroll[i]; });
    const q = $('.vq', box);
    if (q) q.oninput = () => { search = q.value; body(page, v, ctx, D.shownRows(rowsOf(page), v, ctx, search), props); };
  };
  const name = r => `${r.icon ? `<i class="emo">${pic(r.icon)}</i>` : ic('file-text', 18)}<span>${esc(titleOf(r))}</span>`;
  const facts = (page, r, props) => props.map(p => { const x = show(page, r, p); return x && p.type !== 'checkbox' ? `<small>${x}</small>` : p.type === 'checkbox' ? `<small>${show(page, r, p)} ${esc(p.name)}</small>` : ''; }).join('');
  function body(page, v, ctx, rows, props) {
    const lists = [], at = $('.vbody', box), by = D.propOf(page.db, v.group);
    const parts = by && v.type !== 'calendar' && v.type !== 'timeline' ? D.groups(rows, by, ctx).filter(g => g.rows.length || (v.type === 'board' && g.key)) : [{ key: '', rows }];
    const title = g => `<span class="gh">${g.colour ? chip(g.name, g.colour) : `<b>${esc(g.name || t('noGroup', { t: by.name }))}</b>`}<em>${g.rows.length}</em></span>`;
    const more = g => `<button class="row add" data-d="new" data-g="${esc(g.key)}">${ic('plus', 16)}<span>${t('newRow')}</span></button>`;
    const card = r => `<button class="rcard" data-key="${r.id}" data-d="row" data-r="${r.id}">${v.type === 'gallery' && r.cover ? `<span class="cv">${r.cover.startsWith('art:') ? `<img src="art/${esc(r.cover.slice(4))}.webp" alt="">` : r.cover.startsWith('file:') ? `<img data-file="${esc(r.cover.slice(5))}" alt="">` : ''}</span>` : ''}<b>${name(r)}</b>${facts(page, r, props.filter(p => p.id !== v.group || v.type !== 'board'))}</button>`;
    if (v.type === 'table') {
      const head = `<tr>${[D.propOf(page.db, 'title'), ...props].map(p => `<th><button data-d="prop" data-p="${p.id}">${ic(TYPE_ICON[p.type], 16)}<span>${esc(propName(p))}</span></button></th>`).join('')}<th>${`<button data-d="addProp" aria-label="${t('addProp')}">${ic('plus', 18)}</button>`}</th></tr>`;
      const tr = r => `<tr data-key="${r.id}"><td><button class="rn" data-d="row" data-r="${r.id}">${name(r)}</button></td>${props.map(p => `<td><button data-d="cell" data-r="${r.id}" data-p="${p.id}" aria-label="${esc(p.name)}: ${esc(D.textOf(r, p, ctx))}">${show(page, r, p)}</button></td>`).join('')}<td></td></tr>`;
      // Rows that come later must not change the width of a column: an unseen row holds the longest text of each.
      const longest = text => rows.reduce((a, r) => { const n = text(r).length; return n > a[1] ? [r, n] : a; }, [rows[0], -1])[0];
      const sizer = () => `<tbody class="sizer" aria-hidden="true"><tr><td><span class="rn">${name(longest(titleOf))}</span></td>${props.map(p => `<td><span>${show(page, longest(r => D.textOf(r, p, ctx)), p)}</span></td>`).join('')}<td></td></tr></tbody>`;
      const foot = `<tr>${[D.propOf(page.db, 'title'), ...props].map(p => { const fn = v.calc[p.id]; return `<td><button data-d="calc" data-p="${p.id}">${fn ? `<small>${t('calc.' + fn)}</small> ${esc(D.total(rows, p, fn, ctx))}` : `<small class="hint_">${t('totalFn')}</small>`}</button></td>`; }).join('')}<td></td></tr>`;
      at.innerHTML = `<div class="tw"><table class="dt"><thead>${head}</thead>${parts.map(g => `<tbody>${by ? `<tr class="grow"><td colspan="${props.length + 2}">${title(g)}</td></tr>` : ''}${cut(lists, g.rows, tr, 57, { tag: 'tr', first: 10, key: v.id })}</tbody>`).join('')}${lists.length ? sizer() : ''}<tfoot>${foot}</tfoot></table></div>${more({ key: '' })}`;
    } else if (v.type === 'list') {
      at.innerHTML = parts.map(g => `${by ? title(g) : ''}<ul class="lv">${cut(lists, g.rows, r => `<li data-key="${r.id}"><button data-d="row" data-r="${r.id}"><b>${name(r)}</b>${facts(page, r, props)}</button></li>`, 52, { tag: 'li', key: v.id })}</ul>${more(g)}`).join('');
    } else if (v.type === 'gallery') {
      at.innerHTML = parts.map(g => `${by ? title(g) : ''}<div class="gv">${cut(lists, g.rows, card, 60, { key: v.id })}</div>${more(g)}`).join('');
      st.showFiles(at);
    } else if (v.type === 'board') {
      at.innerHTML = by ? `<div class="bv">${parts.map(g => `<section>${title(g)}${cut(lists, g.rows, r => `<div class="bc">${card(r)}<button class="mv" data-d="moveCard" data-r="${r.id}" aria-label="${t('move')}: ${esc(titleOf(r))}">${ic('dots-three', 18)}</button></div>`, 82, { first: 7, key: v.id })}${more(g)}</section>`).join('')}</div>` : `<p class="none">${t('needGroup')}</p>`;
    } else if (v.type === 'calendar') calendar(at, page, v, ctx, rows);
    else timeline(at, page, v, ctx, rows);
    stop?.();
    stop = follow(at, lists, () => { if (v.type === 'gallery') st.showFiles(at); }, !!stop);
  }
  function calendar(at, page, v, ctx, rows) {
    const p = D.propOf(page.db, v.date);
    if (!p) { at.innerHTML = `<p class="none">${t('needDate')}</p>`; return; }
    const now = new Date(), [y, m] = months.get(v.id) || [now.getFullYear(), now.getMonth()];
    const first = D.day(new Date(y, m, 1)), week = prefs.week || 0, lead = (new Date(y, m, 1).getDay() - week + 7) % 7;
    const count = Math.ceil((lead + new Date(y, m + 1, 0).getDate()) / 7) * 7, today = D.day(now);
    const dated = rows.map(r => [r, D.value(r, p, ctx)]).filter(x => x[1]);
    const cells = Array.from({ length: count }, (_, i) => {
      const s = D.addDays(first, i - lead), here = dated.filter(([, d]) => d.s <= s && s <= (d.e || d.s));
      return `<div class="day ${s.slice(0, 7) === first.slice(0, 7) ? '' : 'out'} ${s === today ? 'now' : ''}"><button class="dn" data-d="newOn" data-id="${s}" aria-label="${t('newOn', { t: dayName(s) })}">${+s.slice(8)}</button>${here.map(([r]) => `<button class="ev" data-d="row" data-r="${r.id}">${esc(titleOf(r))}</button>`).join('')}</div>`;
    }).join('');
    const names = Array.from({ length: 7 }, (_, i) => `<b>${new Intl.DateTimeFormat(lang.now, { weekday: 'narrow', timeZone: 'UTC' }).format(Date.UTC(2023, 0, 1 + week + i))}</b>`).join('');
    at.innerHTML = `<div class="mh"><b>${new Intl.DateTimeFormat(lang.now, { month: 'long', year: 'numeric' }).format(new Date(y, m, 1))}</b><button data-d="month" data-id="-1" aria-label="${t('prevMonth')}">${ic('caret-left', 18)}</button><button data-d="month" data-id="0">${t('today')}</button><button data-d="month" data-id="1" aria-label="${t('nextMonth')}">${ic('caret-right', 18)}</button></div><div class="cal">${names}${cells}</div>`;
  }
  function timeline(at, page, v, ctx, rows) {
    const p = D.propOf(page.db, v.date);
    if (!p) { at.innerHTML = `<p class="none">${t('needDate')}</p>`; return; }
    const dated = rows.map(r => [r, D.value(r, p, ctx)]), have = dated.filter(x => x[1]).map(x => x[1]);
    const today = D.day(new Date()), from = D.addDays([today, ...have.map(d => d.s)].sort()[0], -3);
    // shortcut: a fixed limit of 400 days on screen; add paging if people plan further than that
    const days = Math.min(400, D.daysBetween(from, [today, ...have.map(d => d.e || d.s)].sort().at(-1)) + 14), W = 34;
    const head = Array.from({ length: days }, (_, i) => { const s = D.addDays(from, i); return `<i class="${s === today ? 'now' : ''}">${+s.slice(8) === 1 || !i ? st.dateWriter(lang.now, { month: 'short', timeZone: 'UTC' }).format(Date.parse(s)) + ' ' : ''}${+s.slice(8)}</i>`; }).join('');
    at.innerHTML = `<div class="tl_"><div class="tlg" style="width:${days * W}px"><div class="tlh">${head}</div>${dated.map(([r, d]) => `<div class="tlr">${d ? `<button class="bar_" data-d="row" data-r="${r.id}" style="left:${D.daysBetween(from, d.s) * W}px;min-width:${(D.daysBetween(d.s, d.e || d.s) + 1) * W}px"><i style="width:${(D.daysBetween(d.s, d.e || d.s) + 1) * W}px"></i>${esc(titleOf(r))}</button>` : `<button class="bar_ none_" data-d="cell" data-r="${r.id}" data-p="${p.id}">${esc(titleOf(r))}: ${t('noDate')}</button>`}</div>`).join('')}</div></div><button class="row add" data-d="new">${ic('plus', 16)}<span>${t('newRow')}</span></button>`;
  }
  function act(b) {
    const page = live(pageId);
    if (!page?.db) return;
    const v = viewOf(page), d = b.dataset.d, r = b.dataset.r && live(b.dataset.r), p = b.dataset.p && D.propOf(page.db, b.dataset.p);
    const add = (extra, template) => open(newRow(page, { vals: fitting(page, extra), template }).id);
    if (d === 'open') open(pageId);
    if (d === 'views') pickSheet(t('bk.view'), [...page.db.views.map(x => [x.id, VIEW_ICON[x.type], x.name]), ['+', 'plus', t('addView')]], v.id, id => { if (id === '+') return addView(page, draw); page.db.view = id; save(page); put(); });
    if (d === 'filter') filterSheet(page, draw);
    if (d === 'sort') sortSheet(page, draw);
    if (d === 'find') { searching = !searching; if (!searching) search = ''; draw(); $('.vq', box)?.focus(); }
    if (d === 'menu') viewMenu(page, draw);
    if (d === 'new') add(b.dataset.g !== undefined && D.propOf(page.db, v.group) ? groupValue(D.propOf(page.db, v.group), b.dataset.g) : {});
    if (d === 'newOn') { const q = D.propOf(page.db, v.date); add(q?.type === 'date' ? { [q.id]: { s: b.dataset.id } } : {}); }
    if (d === 'tpl') {
      layer(`<h1>${t('templates')}</h1><div class="opts">${page.db.templates.map((x, i) => `<div class="frow"><button class="row" data-l="use" data-id="${i}">${ic('file-text', 20)}<span>${esc(x.name)}</span></button><button data-l="drop" data-id="${i}" aria-label="${t('removeItem')}">${ic('trash', 20)}</button></div>`).join('') || `<p>${t('noTemplates')}</p>`}</div>`, {
        act: { use: x => shut(() => add({}, page.db.templates[+x.dataset.id])), drop: x => {
          const at = +x.dataset.id, [gone] = page.db.templates.splice(at, 1);
          save(page); shut();
          toast(t('deleted'), t('undo'), () => { page.db.templates.splice(at, 0, gone); save(page); });
        } },
      });
    }
    if (d === 'row' && r) open(r.id);
    if (d === 'cell' && r && p) editValue(page, r, p, draw);
    if (d === 'prop') propertySheet(page, p, draw);
    if (d === 'addProp') addProperty(page, draw);
    if (d === 'calc') {
      const nums = ['number', 'formula', 'rollup'].includes(p.type), list = D.CALCS.filter(c => !['sum', 'avg', 'min', 'max', 'checked'].includes(c) || (c === 'checked' ? p.type === 'checkbox' : nums || (p.type === 'date' && (c === 'min' || c === 'max'))));
      choose(t('totalFn'), list.map(c => [c, c ? 'hash' : 'x', c ? t('calc.' + c) : t('none')]), v.calc[p.id] || '', fn => { if (fn) v.calc[p.id] = fn; else delete v.calc[p.id]; save(page); draw(); });
    }
    if (d === 'moveCard' && r) {
      const by = D.propOf(page.db, v.group);
      if (by.type !== 'select' && by.type !== 'status') return editValue(page, r, by, draw);
      choose(t('move'), by.options.map(o => [o.id, 'circle-half', o.name]), D.value(r, by, ctxOf(page)), id => { touchRow(r, by, id); draw(); });
    }
    if (d === 'month') { const now = new Date(), [y, m] = months.get(v.id) || [now.getFullYear(), now.getMonth()], step = +b.dataset.id, x = new Date(y, m + step, 1); months.set(v.id, step ? [x.getFullYear(), x.getMonth()] : [now.getFullYear(), now.getMonth()]); draw(); }
  }
  // Inside a note, the editor must not treat taps and typing here as writing.
  for (const type of ['click', 'mousedown', 'pointerdown', 'input', 'beforeinput', 'keydown', 'paste', 'contextmenu']) {
    box.addEventListener(type, e => {
      e.stopPropagation();
      const b = type === 'click' && e.target.closest('[data-d]');
      if (b) act(b);
    });
  }
  queueMicrotask(draw); // the box may not be on the page yet
}

// ---- The properties on a row's page
export function rowProps(box, rowId) {
  const draw = () => {
    const r = live(rowId), page = r && live(r.parent);
    if (!box.isConnected || !page?.db) return;
    box.innerHTML = `${page.db.props.map(p => `<div class="pr_"><button class="pn" data-d="prop" data-p="${p.id}">${ic(TYPE_ICON[p.type], 16)}<span>${esc(p.name)}</span></button><button class="pv_" data-d="cell" data-p="${p.id}" aria-label="${esc(p.name)}: ${esc(D.textOf(r, p, ctxOf(page)))}">${show(page, r, p) || `<em>${t('emptyValue')}</em>`}</button></div>`).join('')}<button class="row add" data-d="addProp">${ic('plus', 16)}<span>${t('addProp')}</span></button>`;
  };
  box.onclick = e => {
    const b = e.target.closest('[data-d]'), r = live(rowId), page = r && live(r.parent);
    if (!b || !page?.db) return;
    const p = b.dataset.p && D.propOf(page.db, b.dataset.p);
    if (b.dataset.d === 'cell') editValue(page, r, p, draw);
    if (b.dataset.d === 'prop') propertySheet(page, p, draw);
    if (b.dataset.d === 'addProp') addProperty(page, draw);
  };
  queueMicrotask(draw);
}
