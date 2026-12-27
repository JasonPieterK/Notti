// Database rules: filter, sort, group, totals, formulas. Run: node app/db.test.mjs
import assert from 'node:assert/strict';
import * as D from './web/db.js';

const status = { id: 's', name: 'Status', type: 'status', options: [{ id: 'a', name: 'Todo' }, { id: 'b', name: 'Done' }] };
const db = { props: [status, { id: 'n', name: 'Price', type: 'number' }, { id: 'd', name: 'Due', type: 'date' }, { id: 'f', name: 'Cost', type: 'formula', expr: 'prop("Price") * 2' }, { id: 'loop', name: 'Loop', type: 'formula', expr: 'prop("Loop") + 1' }] };
const rows = [['b', 'b', 5, '2026-01-02'], ['a', 'a', 20, '2026-03-01'], ['c', undefined, undefined, undefined]].map(([title, s, n, d], i) => ({ id: title, title, created: i, updated: i, vals: { s, n, d: d && { s: d } } }));
const ctx = { db, get: id => rows.find(r => r.id === id) || null, titleOf: r => r.title };
const ids = (view, q) => D.shownRows(rows, { filters: [], sort: [], ...view }, ctx, q).map(r => r.id).join('');

assert.equal(ids({ sort: [{ p: 'n', dir: 'up' }] }), 'bac');
assert.equal(ids({ sort: [{ p: 'n', dir: 'down' }] }), 'abc', 'empty values stay last');
assert.equal(ids({ sort: [{ p: 's', dir: 'up' }] }), 'abc', 'choices sort in list order');
assert.equal(ids({ filters: [{ p: 'n', op: 'gt', v: '6' }] }), 'a');
assert.equal(ids({ filters: [{ p: 'n', op: 'gt', v: '' }] }), 'bac', 'a filter with no value yet hides nothing');
assert.equal(ids({ filters: [{ p: 's', op: 'none', v: '' }] }), 'c');
assert.equal(ids({ filters: [{ p: 'd', op: 'before', v: '2026-02-01' }] }), 'b');
assert.equal(ids({ any: true, filters: [{ p: 'n', op: 'eq', v: '5' }, { p: 's', op: 'is', v: 'a' }] }), 'ba');
assert.equal(ids({}, 'done'), 'b', 'search reads choice names');
assert.deepEqual(D.groups(rows, status, ctx).map(g => [g.key, g.rows.length]), [['a', 1], ['b', 1], ['', 1]]);
const p = D.propOf(db, 'n');
assert.deepEqual(['count', 'values', 'empty', 'sum', 'avg', 'min', 'max', 'pct'].map(f => D.total(rows, p, f, ctx)), [3, 2, 1, 25, 12.5, 5, 20, '67%']);
assert.equal(D.total(rows, D.propOf(db, 'd'), 'max', ctx), '2026-03-01');
assert.equal(D.value(rows[0], D.propOf(db, 'f'), ctx), 10);
assert.ok(D.value(rows[0], D.propOf(db, 'loop'), ctx) !== undefined, 'a formula that reads itself ends');

const run = src => D.formula(src, name => ({ A: 3, B: 'hi', D: '2026-01-10' })[name]);
assert.equal(run('if(prop("A") > 2 and not false, concat(upper(prop("B")), "!"), "no")'), 'HI!');
assert.equal(run('(1 + 2) * prop("A") - 4 / 2'), 7);
assert.equal(run('1 / 0'), '');
assert.equal(D.formula('prop("x") * 2', () => ''), '', 'no value, no result');
assert.equal(run('dateBetween(dateAdd(prop("D"), 5), prop("D"))'), 5);
for (const bad of ['alert(1)', 'constructor("x")', '1 +', '(1', 'prop', '1 2', `${'('.repeat(80)}1${')'.repeat(80)}`]) assert.throws(() => run(bad), bad);

// Two databases: a relation and a rollup over it.
const orders = { props: [{ id: 'r', name: 'Items', type: 'relation', db: 'shop' }, { id: 't', name: 'Total', type: 'rollup', rel: 'r', of: 'n', fn: 'sum' }] };
const all = new Map([['shop', { id: 'shop', db }], ...rows.map(r => [r.id, r])]);
const order = { id: 'o', title: 'o', vals: { r: ['a', 'b', 'gone'] } };
const octx = { db: orders, get: id => all.get(id) || null, titleOf: r => r.title };
assert.equal(D.textOf(order, orders.props[0], octx), 'a, b');
assert.equal(D.value(order, orders.props[1], octx), 25);

let made = [];
assert.equal(D.convert('12,500', { type: 'number' }), 12500);
assert.deepEqual(D.convert('x, y', { type: 'multi' }, n => { made.push(n); return n; }), ['x', 'y']);
console.log('database rules ok');
