// Checks import and export rules. Run: node app/transfer.test.mjs
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import * as T from './web/transfer.js';

// Markdown in and out
const md = '# Trip\n\nPack **light** <b>x</b>\n\n- [x] Passport\n    - Copy\n\n1. One\n\n> Wise\n\n```\n<a>\n```\n\n| A | B\\|C |\n| --- | --- |\n| 1 | 2 |\n\n---\n\n<aside>\n💡 Tip\n</aside>\n\n[site](https://example.com)\n\n[bad](javascript:alert(1))\n';
const doc = T.fromMarkdown(md);
assert.equal(doc.title, 'Trip');
assert.deepEqual(doc.blocks.map(b => b.t), ['text', 'todo', 'ul', 'ol', 'quote', 'code', 'table', 'hr', 'callout', 'web', 'text']);
assert.equal(doc.blocks[0].h, 'Pack <b>light</b> &#60;b&#62;x&#60;/b&#62;', 'HTML in a file stays as words');
assert.equal(doc.blocks[2].i, 1);
assert.deepEqual(doc.blocks[6].r, [['A', 'B|C'], ['1', '2']]);
assert.equal(doc.blocks[10].h, 'bad', 'a script link is only words');
const again = T.fromMarkdown(T.toMarkdown({ blocks: doc.blocks }, { get: () => null, titleOf: () => 'Trip' }));
assert.deepEqual(again.blocks.map(b => b.t), doc.blocks.map(b => b.t), 'export and import keep the block kinds');

// CSV
assert.deepEqual(T.parseCsv('\uFEFFa,"b,""c""\nd"\r\n1,2\r\n\r\n'), [['a', 'b,"c"\nd'], ['1', '2']]);
assert.equal(T.writeCsv([['=1+1', '-5', 'a,b', '@x']]), '\'=1+1,-5,"a,b",\'@x\r\n', 'a spreadsheet must not run a cell');
let n = 0;
const uid = () => 'i' + ++n;
const csv = 'Name,Price,Done,Due,Status,Tags,Site,Note\nA,"1,200",Yes,"October 3, 2026",Open,"x, y",https://a.example,hello there\nB,5,No,2026-10-04 → 2026-10-06,Open,x,,something else\nC,,No,,Shut,y,,third thing';
const { page, rows } = T.csvToDb('Jobs', csv, uid);
assert.deepEqual(page.db.props.map(p => p.type), ['number', 'checkbox', 'date', 'select', 'multi', 'url', 'text']);
const val = (r, name) => rows[r].vals[page.db.props.find(p => p.name === name).id];
assert.equal(val(0, 'Price'), 1200);
assert.deepEqual(val(0, 'Due'), { s: '2026-10-03' });
assert.deepEqual(val(1, 'Due'), { s: '2026-10-04', e: '2026-10-06' });
assert.equal(val(1, 'Done'), undefined);
assert.equal(val(0, 'Tags').length, 2);

// Zip
const bytes = s => new TextEncoder().encode(s);
const join = parts => new Uint8Array(Buffer.concat(parts.map(p => Buffer.from(p))));
const made = join(T.zip([{ name: 'é/a.md', bytes: 'hi' }, { name: 'b.bin', bytes: new Uint8Array([1, 2, 3]) }]));
assert.deepEqual((await T.unzip(made)).map(f => [f.name, f.bytes.length]), [['é/a.md', 2], ['b.bin', 3]]);
assert.deepEqual((await T.unzip(join(T.zip([{ name: 'Part-1.zip', bytes: made }])))).map(f => f.name), ['é/a.md', 'b.bin'], 'Notion zips inside a zip');
await assert.rejects(T.unzip(made, { bytes: 4, files: 9 }), /too big/);
await assert.rejects(T.unzip(bytes('not a zip at all, just words here')), /not a zip/);
// A compressed entry that unpacks larger than the limit is stopped while unpacking.
const raw = deflateRawSync(Buffer.alloc(5e6));
const deflated = Buffer.from(join(T.zip([{ name: 'big', bytes: new Uint8Array(raw) }])));
deflated.writeUInt16LE(8, 8); deflated.writeUInt16LE(8, deflated.indexOf(Buffer.from([80, 75, 1, 2])) + 10);
assert.equal((await T.unzip(new Uint8Array(deflated)))[0].bytes.length, 5e6);
await assert.rejects(T.unzip(new Uint8Array(deflated), { bytes: 1e6, files: 9 }), /too big/);

// A Notion export: ids in names, sub-pages in folders, a database with row pages, a picture.
const id = ' 0123456789abcdef0123456789abcdef';
const file = (name, text) => ({ name, bytes: bytes(text) });
const kept = [];
const pages = await T.importFiles([
  file(`Home${id}.md`, `# Home\n\n![p](Home/p.png)\n\n[Plan](Home/Plan%20${id.trim()}.md)\n`),
  file('Home/p.png', 'png'),
  file(`Home/Plan${id}.md`, '# Plan\n\ntext\n'),
  file(`Home/Jobs${id}.csv`, 'Name,Price\nA,1\n'),
  file(`Home/Jobs${id}_all.csv`, 'Name,Price\nA,1\nB,2\n'),
  file(`Home/Jobs${id}/A${id}.md`, '# A\n\nPrice: 1\n\nrow words\n'),
], { uid, keep: async (b, type) => { kept.push(type); return 'f1'; } });
const by = t => pages.find(p => p.title === t);
assert.deepEqual(pages.map(p => p.title).sort(), ['A', 'B', 'Home', 'Jobs', 'Plan']);
assert.deepEqual(by('Home').blocks.map(b => b.t), ['photo', 'page', 'db']);
assert.equal(by('Home').blocks[1].n, by('Plan').id);
assert.equal(by('Jobs').parent, by('Home').id);
assert.equal(by('A').parent, by('Jobs').id);
assert.deepEqual(by('A').blocks.map(b => b.h), ['row words'], 'the property lines are in the table already');
assert.deepEqual(kept, ['image/png']);
console.log('import and export rules ok');
