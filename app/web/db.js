// Database rules: what a property holds, filter, sort, group, totals and formulas. No screen code, so Node can test it.
// A database is a page with `db`. Each row is a page inside it with `vals`. The name column is the page title.
export const PROP_TYPES = ['text', 'number', 'select', 'multi', 'status', 'date', 'checkbox', 'url', 'email', 'phone', 'file', 'relation', 'rollup', 'formula', 'created', 'edited'];
export const VIEW_TYPES = ['table', 'list', 'board', 'gallery', 'calendar', 'timeline'];
export const CALCS = ['', 'count', 'values', 'unique', 'empty', 'filled', 'sum', 'avg', 'min', 'max', 'checked', 'pct'];
/** Nobody types these values. */
export const AUTO = ['created', 'edited', 'rollup', 'formula'];

export const day = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const utc = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const addDays = (s, n) => new Date(utc(s) + n * 864e5).toISOString().slice(0, 10);
const isDate = x => typeof x === 'string' && /^\d{4}-\d\d-\d\d/.test(x);
const round = n => Math.round(n * 1e6) / 1e6;
const isEmpty = v => v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && !v.length);

export const propOf = (db, id) => id === 'title' ? { id: 'title', type: 'title', name: '' } : db.props.find(p => p.id === id);
const optionName = (p, id) => p.options?.find(o => o.id === id)?.name || '';

/**
 * The value of one property of one row, ready to compare: a string, number, true, list or {s, e} date.
 * `ctx` = { db, get(id) -> page or null, titleOf(page) }.
 */
export function value(row, p, ctx, depth = 0) {
  if (!p || depth > 6) return undefined; // a loop of formulas or rollups ends here
  if (p.type === 'title') return ctx.titleOf(row);
  if (p.type === 'created' || p.type === 'edited') return { s: day(new Date(p.type === 'created' ? row.created : row.updated)) };
  if (p.type === 'relation') return (Array.isArray(row.vals?.[p.id]) ? row.vals[p.id] : []).filter(id => ctx.get(id));
  if (p.type === 'rollup') return rollup(row, p, ctx, depth);
  if (p.type === 'formula') { try { return formula(p.expr || '', name => plain(row, ctx.db.props.find(x => x.name === name) || (name === 'Name' ? propOf(ctx.db, 'title') : null), ctx, depth + 1)); } catch { return '⚠'; } }
  const v = row.vals?.[p.id];
  // Old values of another type show as nothing, not as garbage.
  if (p.type === 'number') return typeof v === 'number' ? v : undefined;
  if (p.type === 'checkbox') return v === true;
  if (p.type === 'multi') return Array.isArray(v) ? v.filter(id => optionName(p, id)) : [];
  if (p.type === 'select' || p.type === 'status') return optionName(p, v) ? v : undefined;
  if (p.type === 'date') return isDate(v?.s) ? v : undefined;
  if (p.type === 'file') return v?.f ? v : undefined;
  return typeof v === 'string' ? v : undefined;
}
/** The value as words. */
export function textOf(row, p, ctx, depth = 0) {
  const v = value(row, p, ctx, depth);
  if (v === undefined || !p) return '';
  if (p.type === 'select' || p.type === 'status') return optionName(p, v);
  if (p.type === 'multi') return v.map(id => optionName(p, id)).join(', ');
  if (p.type === 'relation') return v.map(id => ctx.titleOf(ctx.get(id))).join(', ');
  if (p.type === 'checkbox') return v ? '✓' : '';
  if (p.type === 'file') return v.name;
  if (v?.s) return v.e && v.e !== v.s ? `${v.s} → ${v.e}` : v.s;
  if (Array.isArray(v)) return v.join(', ');
  return String(v);
}
/** For formulas: numbers and yes/no stay as they are, a date is its first day, the rest is words. */
function plain(row, p, ctx, depth) {
  if (!p) return '';
  const v = value(row, p, ctx, depth);
  if (p.type === 'number' || p.type === 'checkbox') return v ?? '';
  if (p.type === 'date' || p.type === 'created' || p.type === 'edited') return v?.s || '';
  if (p.type === 'formula' || p.type === 'rollup') return typeof v === 'number' || typeof v === 'boolean' ? v : textOf(row, p, ctx, depth);
  return textOf(row, p, ctx, depth);
}
function rollup(row, p, ctx, depth) {
  const rel = ctx.db.props.find(x => x.id === p.rel && x.type === 'relation'), target = rel && ctx.get(rel.db);
  if (!target?.db) return undefined;
  const sub = { ...ctx, db: target.db }, of = propOf(target.db, p.of || 'title');
  const rows = value(row, rel, ctx, depth + 1).map(id => ctx.get(id));
  if (!p.fn) return rows.map(r => textOf(r, of, sub, depth + 1)).filter(Boolean).join(', ');
  return total(rows, of, p.fn, sub, depth + 1);
}

// ---- Totals under a column, also used by rollups
export function total(rows, p, fn, ctx, depth = 0) {
  const all = rows.map(r => value(r, p, ctx, depth)), filled = all.filter(v => !isEmpty(v));
  if (fn === 'count') return rows.length;
  if (fn === 'values') return filled.reduce((n, v) => n + (Array.isArray(v) ? v.length : 1), 0);
  if (fn === 'unique') return new Set(rows.flatMap(r => textOf(r, p, ctx, depth).split(', ')).filter(Boolean)).size;
  if (fn === 'empty') return rows.length - filled.length;
  if (fn === 'filled') return filled.length;
  if (fn === 'checked') return all.filter(v => v === true).length;
  if (fn === 'pct') return rows.length ? `${Math.round(filled.length / rows.length * 100)}%` : '0%';
  const dates = filled.filter(v => v?.s);
  if (dates.length && (fn === 'min' || fn === 'max')) { const list = dates.map(v => v.s).sort(); return fn === 'min' ? list[0] : list.at(-1); }
  const nums = filled.map(Number).filter(Number.isFinite);
  if (!nums.length) return '';
  const sum = nums.reduce((a, b) => a + b, 0);
  return round(fn === 'sum' ? sum : fn === 'avg' ? sum / nums.length : fn === 'min' ? Math.min(...nums) : Math.max(...nums));
}

// ---- Filter
const FAMILY = { title: 'text', text: 'text', url: 'text', email: 'text', phone: 'text', file: 'text', formula: 'text', rollup: 'text', number: 'number', select: 'option', status: 'option', multi: 'list', relation: 'list', date: 'date', created: 'date', edited: 'date', checkbox: 'check' };
export const OPS = {
  text: ['has', 'hasNot', 'is', 'none', 'some'], number: ['eq', 'ne', 'gt', 'lt', 'ge', 'le', 'none', 'some'], option: ['is', 'isNot', 'none', 'some'],
  list: ['has', 'hasNot', 'none', 'some'], date: ['is', 'before', 'after', 'week', 'none', 'some'], check: ['on', 'off'],
};
export const opsFor = type => OPS[FAMILY[type]];
export const familyOf = type => FAMILY[type];
/** Does this filter still need a value from the person? */
export const needsValue = op => !['none', 'some', 'week', 'on', 'off'].includes(op);
function passes(row, f, ctx) {
  const p = propOf(ctx.db, f.p);
  if (!p) return true;
  const v = value(row, p, ctx), fam = FAMILY[p.type], want = f.v ?? '';
  if (f.op === 'none') return isEmpty(v);
  if (f.op === 'some') return !isEmpty(v);
  if (f.op === 'on') return v === true;
  if (f.op === 'off') return v !== true;
  if (f.op === 'week') { const d = v ? daysBetween(day(new Date()), v.s) : 99; return d > -7 && d < 7; }
  if (needsValue(f.op) && want === '') return true; // not filled in yet
  if (fam === 'number') { const n = +want; return v !== undefined && { eq: v === n, ne: v !== n, gt: v > n, lt: v < n, ge: v >= n, le: v <= n }[f.op]; }
  if (fam === 'option') return f.op === 'is' ? v === want : v !== want;
  if (fam === 'list') return (v || []).includes(want) === (f.op === 'has');
  if (fam === 'date') return !!v && (f.op === 'before' ? v.s < want : f.op === 'after' ? (v.e || v.s) > want : v.s <= want && want <= (v.e || v.s));
  const a = textOf(row, p, ctx).toLowerCase(), b = String(want).toLowerCase();
  return f.op === 'is' ? a === b : a.includes(b) === (f.op === 'has');
}

// ---- Sort and group
function order(a, b, p, ctx) {
  const x = value(a, p, ctx), y = value(b, p, ctx);
  if (isEmpty(x) || isEmpty(y)) return isEmpty(x) - isEmpty(y); // empty ones last, both ways
  if (typeof x === 'number' && typeof y === 'number') return x - y;
  // Choices sort in the order of the list, not by letter.
  if (p.type === 'select' || p.type === 'status') return p.options.findIndex(o => o.id === x) - p.options.findIndex(o => o.id === y);
  return textOf(a, p, ctx).localeCompare(textOf(b, p, ctx), undefined, { numeric: true, sensitivity: 'base' });
}
/** The rows a view shows: filtered, searched and sorted. */
export function shownRows(rows, view, ctx, search = '') {
  const q = search.trim().toLowerCase(), filters = view.filters || [];
  let out = rows.filter(r => !filters.length || filters[view.any ? 'some' : 'every'](f => passes(r, f, ctx)));
  if (q) out = out.filter(r => [propOf(ctx.db, 'title'), ...ctx.db.props].some(p => textOf(r, p, ctx).toLowerCase().includes(q)));
  return out.sort((a, b) => {
    for (const s of view.sort || []) {
      const p = propOf(ctx.db, s.p);
      if (!p) continue;
      const d = order(a, b, p, ctx), blank = isEmpty(value(a, p, ctx)) || isEmpty(value(b, p, ctx));
      if (d) return s.dir === 'down' && !blank ? -d : d;
    }
    return a.created - b.created;
  });
}
/** Rows in groups. A row with several choices shows in each. `key` '' is the group for no value. */
export function groups(rows, p, ctx) {
  const fixed = p.type === 'select' || p.type === 'status' || p.type === 'multi' ? p.options.map(o => ({ key: o.id, name: o.name, colour: o.colour, rows: [] }))
    : p.type === 'checkbox' ? [{ key: 'off', name: '☐', rows: [] }, { key: 'on', name: '☑', rows: [] }] : [];
  const none = { key: '', name: '', rows: [] }, map = new Map(fixed.map(g => [g.key, g]));
  for (const r of rows) {
    const v = value(r, p, ctx);
    let keys = p.type === 'multi' ? v : p.type === 'checkbox' ? [v ? 'on' : 'off'] : p.type === 'select' || p.type === 'status' ? (v ? [v] : []) : [textOf(r, p, ctx)].filter(Boolean);
    if (!keys.length) { none.rows.push(r); continue; }
    for (const k of keys) { if (!map.has(k)) map.set(k, { key: k, name: k, rows: [] }); map.get(k).rows.push(r); }
  }
  return [...map.values(), none];
}

// ---- Formulas: a small language, read by hand. Nothing is run as code.
const FN = {
  if: (c, a, b = '') => (c ? a : b), concat: (...a) => a.join(''), length: a => String(a).length,
  upper: a => String(a).toUpperCase(), lower: a => String(a).toLowerCase(), contains: (a, b) => String(a).toLowerCase().includes(String(b).toLowerCase()),
  round: (a, d = 0) => Math.round(a * 10 ** d) / 10 ** d, floor: a => Math.floor(a), ceil: a => Math.ceil(a), abs: a => Math.abs(a),
  min: (...a) => Math.min(...a), max: (...a) => Math.max(...a), empty: a => a === '' || a === false || a === undefined,
  today: () => day(new Date()), dateBetween: (a, b) => (isDate(a) && isDate(b) ? daysBetween(b, a) : ''), dateAdd: (d, n) => (isDate(d) ? addDays(d, +n) : ''),
};
/** Maths with an empty value stays empty, not zero. */
const both = f => (a, b) => (a === '' || b === '' ? '' : f(a, b));
const LEVELS = [['or'], ['and'], ['==', '!=', '>=', '<=', '>', '<'], ['+', '-'], ['*', '/', '%']];
const APPLY = {
  or: (a, b) => !!(a || b), and: (a, b) => !!(a && b), '==': (a, b) => a === b, '!=': (a, b) => a !== b, '>': (a, b) => a > b, '<': (a, b) => a < b, '>=': (a, b) => a >= b, '<=': (a, b) => a <= b,
  '+': (a, b) => (typeof a === 'number' && typeof b === 'number' ? a + b : `${a}${b}`), '-': both((a, b) => a - b), '*': both((a, b) => a * b), '/': both((a, b) => (+b ? a / b : '')), '%': both((a, b) => (+b ? a % b : '')),
};
export function formula(src, prop) {
  if (src.length > 2000) throw Error('too long');
  const words = src.match(/"(?:[^"\\]|\\.)*"|\d+(?:\.\d+)?|[A-Za-z_]\w*|==|!=|>=|<=|[-+*/%()<>,]|\S/g) || [];
  let i = 0, deep = 0;
  const need = w => { if (words[i++] !== w) throw Error('expected ' + w); };
  // Both sides of "if" are read either way, so reading stays simple. Nothing in the language has side effects.
  function read(level) {
    if (level === LEVELS.length) return one();
    let a = read(level + 1);
    while (LEVELS[level].includes(words[i])) { const op = words[i++]; a = APPLY[op](a, read(level + 1)); }
    return a;
  }
  function one() {
    if (++deep > 50) throw Error('too deep');
    const w = words[i++];
    let out;
    if (w === '(') { out = read(0); need(')'); }
    else if (w === '-') out = -one();
    else if (w === 'not') out = !one();
    else if (w?.[0] === '"') out = w.slice(1, -1).replace(/\\(.)/g, '$1');
    else if (/^\d/.test(w)) out = +w;
    else if (w === 'true' || w === 'false') out = w === 'true';
    else if (w === 'prop' || Object.hasOwn(FN, w)) {
      need('(');
      const args = [];
      while (words[i] !== ')') { args.push(read(0)); if (words[i] !== ')') need(','); }
      i++;
      out = w === 'prop' ? prop(String(args[0])) : FN[w](...args);
    } else throw Error('unknown ' + w);
    deep--;
    return out;
  }
  if (!words.length) return '';
  const out = read(0);
  if (i < words.length) throw Error('extra ' + words[i]);
  return typeof out === 'number' ? (Number.isFinite(out) ? round(out) : '') : typeof out === 'string' ? out.slice(0, 1000) : out;
}

/** A value to keep when a property changes type, from the words it showed before. */
export function convert(words, p, makeOption) {
  if (!words) return undefined;
  if (p.type === 'number') { const n = Number(words.replace(/[, ]/g, '')); return Number.isFinite(n) ? n : undefined; }
  if (p.type === 'checkbox') return /^(✓|true|yes|1)$/i.test(words) || undefined;
  if (p.type === 'date') { const m = words.match(/\d{4}-\d\d-\d\d/g); return m ? { s: m[0], ...(m[1] && { e: m[1] }) } : undefined; }
  if (p.type === 'select' || p.type === 'status') return makeOption(words.split(', ')[0]);
  if (p.type === 'multi') return words.split(', ').map(makeOption);
  return ['text', 'url', 'email', 'phone'].includes(p.type) ? words : undefined;
}
