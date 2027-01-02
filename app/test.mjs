// Checks the app in a phone-size browser. Run: node app/test.mjs [folder for screenshots, or ""] [part: 1 or 2]
// The two parts do not need each other, so they can run at the same time.
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import * as T from './web/transfer.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('./web/', import.meta.url), shots = process.argv[2], part = +process.argv[3] || 0;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html';
  try { const b = await readFile(new URL(p, root)); r.writeHead(200, { 'content-type': types[extname(p)] }).end(b); } catch { r.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
// A profile on disk, like a person has. Chromium 153 stops when a page in a private window reads a kept folder from its database.
const profile = await mkdtemp(join(tmpdir(), 'notti-'));
const browser = await chromium.launch(); // for the second person
const ctx = await chromium.launchPersistentContext(profile, { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, locale: 'en-US', permissions: ['microphone'], reducedMotion: 'reduce' }); // movement has its own test, motion.test.mjs
ctx.setDefaultTimeout(6000);
const p = await ctx.newPage(), problems = [];
p.on('pageerror', e => problems.push(e.stack)); p.on('console', m => m.type() === 'error' && problems.push(m.text()));
p.on('crash', () => problems.push('the page crashed')); ctx.on('close', () => problems.push('the browser stopped'));
const shot = async n => { await p.waitForTimeout(shots ? 450 : 100); if (shots) await p.screenshot({ path: `${shots}/${n}.png` }); };
const tap = name => p.getByRole('button', { name, exact: true }).click();
const filter = async name => { await p.locator('[data-filter]').click(); await p.locator('.sheet .pk', { hasText: name }).click(); await p.waitForTimeout(400); };
const back = async () => { await p.goBack(); await p.waitForTimeout(150); };
const tool = async name => {
  const b = p.locator('.bar').getByRole('button', { name, exact: true });
  if (!await b.isVisible()) await p.locator('.bar [data-e=more]').click();
  await b.click();
};
const inMenu = async name => {
  const x = p.locator('.sheet').getByText(name, { exact: true });
  await p.locator('.sheet').first().waitFor();
  if (!await x.isVisible()) await p.locator('.sheet details', { has: p.getByText(name, { exact: true }) }).locator('summary').click();
  await x.click();
};
const body = () => p.locator('.body > .b').evaluateAll(l => l.map(b => [b.dataset.t, b.innerText.trim()]));
let now = 1;
const step = async (name, f) => { if (part && part !== now) return; try { await f(); console.log('ok  ', name); } catch (e) { if (shots) await p.screenshot({ path: `${shots}/FAIL.png` }).catch(() => {}); console.error('FAIL', name); console.error(e.message, problems.join('\n')); throw e; } };

try {
  await step('introduction', async () => {
    await p.goto(url);
    await shot('01-welcome');
    const say = async v => { await p.locator('.lang').click(); await p.locator('.sheet .pk', { hasText: v }).click(); await p.waitForTimeout(500); };
    await say('Indonesia'); await p.getByText('Catat sekarang.').waitFor(); await say('English');
await tap('Get started');
    await p.locator('.nm').fill('Mia <b>'); await shot('02-name'); await tap('Continue');
    for (const id of ['book', 'todo', 'system', 'home']) { assert.ok(await p.locator('.ft .cta').isDisabled()); await p.locator(`.pick[data-id=${id}]`).click(); await tap('Continue'); }
    await p.locator('.bt').fill('The Salt <Road>'); await p.locator('.intro [data-id=nonfiction]').click(); await p.locator('.intro [data-id=fiction]').click(); await shot('02-book'); await tap('Continue');
    await p.getByRole('slider', { name: 'Length goal' }).fill('90000'); await p.locator('.len output', { hasText: '90,000 words' }).waitFor(); await p.goBack(); await p.getByText('What are you writing?').waitFor(); assert.equal(await p.locator('.bt').inputValue(), 'The Salt <Road>');
    await tap('Continue'); await p.reload(); await p.getByText('How long will it be?').waitFor(); await shot('02-length'); // a closed app keeps the answers
    await tap('Create book'); await p.locator('.home .tr a', { hasText: 'Welcome to Notti' }).waitFor();
    await shot('05-home'); await p.locator('.home [data-a=shelf]').click(); await p.locator('.bkc b', { hasText: 'The Salt <Road>' }).waitFor(); await shot('05-books'); await p.locator('#screen [data-a=home]').click();
    for (const name of ['The Salt <Road>', 'Chapter 1', 'Welcome to Notti', 'To Do List', 'New page']) await p.locator('.home .s-private .tr a', { hasText: name }).waitFor();
  });
  await step('book: chapters, order, status', async () => {
    const names = () => p.locator('.chl b').allInnerTexts();
    await p.locator('.home [data-a=shelf]').click(); await p.locator('.bkc a').first().click(); await p.locator('.chl li').first().waitFor(); await shot('05-book');
    for (let i = 0; i < 2; i++) await p.locator('.bkbox [data-add=ch]').click();
    await p.locator('.bkbox [data-add=ch]').click(); assert.deepEqual(await names(), ['Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 4']);
    await p.getByRole('button', { name: 'Move Chapter 4' }).press('ArrowUp'); assert.deepEqual(await names(), ['Chapter 1', 'Chapter 2', 'Chapter 4', 'Chapter 3']);
    const a = await p.locator('.grip').nth(3).boundingBox(), z = await p.locator('.grip').first().boundingBox();
    await p.mouse.move(a.x + 20, a.y + 20); await p.mouse.down(); await p.mouse.move(z.x + 20, z.y + 4, { steps: 8 }); await p.mouse.up();
    assert.deepEqual(await names(), ['Chapter 3', 'Chapter 1', 'Chapter 2', 'Chapter 4']);
    await p.locator('.chl a').first().click(); await p.locator('.chbox').waitFor();
    await p.locator('[data-status]').click(); await p.locator('.sheet .pk', { hasText: 'Draft' }).click(); await p.waitForTimeout(400); await p.locator('.chbox .sum').fill('Ana <leaves> home'); await p.locator('.body .b').first().click(); await p.keyboard.type('The road was white with salt');
    await shot('05-chapter'); await p.waitForTimeout(900); await p.reload(); await p.locator('.chbox').waitFor();
    assert.equal(await p.locator('.chbox .sum').inputValue(), 'Ana <leaves> home'); assert.match(await p.locator('[data-status] em').innerText(), /^Draft$/);
    await back(); await p.locator('.chl li').first().waitFor(); assert.deepEqual(await names(), ['Chapter 3', 'Chapter 1', 'Chapter 2', 'Chapter 4']);
    assert.match(await p.locator('.bkh small').first().innerText(), /^6 of 90,000 words$/); assert.match(await p.locator('.chl li').first().innerText(), /Ana <leaves> home[\s\S]*Draft/);
    await back(); await p.locator('.bkc .go', { hasText: 'Chapter 3' }).waitFor();
    await p.locator('.bkc > a').first().click(); await p.locator('.bkh').waitFor();
    // words a day
    const inTen = new Date(Date.now() + 9 * 864e5).toLocaleDateString('en-CA');
    await p.locator('.due input').fill(inTen); assert.match(await p.locator('.bkh').innerText(), /6 of 9,000 words today · 10 days left/);
    // parts and cards
    await p.locator('.bkbox [data-add=part]').click(); await p.getByRole('button', { name: 'Move Part 1' }).press('ArrowUp');
    assert.deepEqual(await names(), ['Chapter 3', 'Chapter 1', 'Chapter 2', 'PART 1', 'Chapter 4']);
    await p.locator('[data-view]').click(); await p.locator('.sheet .pk', { hasText: 'Cards' }).click(); await p.locator('.chl.cards').waitFor(); await p.waitForTimeout(400); await shot('05-cards');
    const c = await p.locator('.cards .grip').nth(1).boundingBox(), d = await p.locator('.cards .grip').first().boundingBox();
    await p.mouse.move(c.x + 20, c.y + 20); await p.mouse.down(); await p.mouse.move(d.x + 20, d.y + 20, { steps: 8 }); await p.mouse.up();
    assert.deepEqual((await names()).slice(0, 2), ['Chapter 1', 'Chapter 3']);
    // a scene, with a new person named from the text
    await p.locator('.cards a', { hasText: 'Chapter 3' }).click(); await p.locator('.scenes [data-add=ch]').click(); await p.locator('.scenes a').click(); await p.locator('.chbox').waitFor();
    await p.locator('.body .b').first().click(); await p.keyboard.type('Then came @Ana'); await p.locator('.menu button', { hasText: 'New person: Ana' }).click(); await p.keyboard.type('home.'); await p.waitForTimeout(900);
    await p.locator('.body a[data-note]').click(); await p.locator('.inch a', { hasText: 'Scene 1' }).waitFor(); await shot('05-person');
    // the whole book, in order
    const doc = await p.evaluate(async () => { const st = await import('./store.js'), bk = await import('./book.js'), dx = await import('./docx.js'); const b = bk.books()[0]; return { words: bk.bookDoc(b).blocks.map(x => x.h), done: bk.bookDoc(b, true).blocks.length, xml: await new Blob(dx.docx(bk.bookDoc(b).blocks)).text() }; });
    const at = x => doc.words.findIndex(h => h?.includes(x));
    assert.ok(at('The road was white') > 0 && at('Then came') > at('The road was white') && !doc.words.join().includes('leaves'), JSON.stringify(doc.words));
    assert.ok(doc.xml.includes('word/document.xml') && doc.xml.includes('The Salt &lt;Road&gt;') && doc.xml.includes('Then came') && doc.xml.includes('>Ana<'));
    await p.goto(url + '#/n/' + await p.evaluate(async () => (await import('./book.js')).books()[0].id)); await p.locator('.bkh').waitFor();
    await p.locator('[data-n=more]').click(); await inMenu('Export'); await p.waitForTimeout(500);
    const [file] = await Promise.all([p.waitForEvent('download'), p.locator('.sheet [data-l=docx]').click()]); assert.equal(file.suggestedFilename(), 'The Salt Road.docx'); await file.saveAs((shots || '/tmp') + '/book.docx');
    await p.goto(url + '#/'); await p.locator('.home').waitFor();
    // the note the later steps search for and link to
    await p.locator('.dock').getByRole('button', { name: 'New page' }).click(); await p.keyboard.type('Eggs and shallots for Sunday'); await p.waitForTimeout(500); await back(); await p.locator('.home').waitFor();
  });
  await step('editor', async () => {
    await p.locator('.dock').getByRole('button', { name: 'New page' }).click(); await shot('06-new');
    assert.equal(await p.locator('.title').evaluate(e => e === document.activeElement), true);
    await p.keyboard.type('Japan plan'); await p.keyboard.press('Enter');
    await p.keyboard.type('Ten days #travel'); await p.keyboard.press('Enter');
    await p.keyboard.type('/to-do'); await shot('07-slash'); await p.locator('.menu button').first().click();
    await p.keyboard.type('Land at Haneda'); await p.keyboard.press('Enter'); await p.keyboard.type('Train to Asakusa');
    await p.keyboard.press('Enter'); await p.keyboard.press('Enter');
    await p.keyboard.type('- socks'); await p.keyboard.press('Enter'); await p.keyboard.press('Backspace');
    await p.keyboard.type('# Day 1'); await p.keyboard.press('Enter'); await p.keyboard.type('Tokyo ');
    assert.deepEqual(await body(), [['text', 'Ten days #travel'], ['todo', 'Land at Haneda'], ['todo', 'Train to Asakusa'], ['ul', 'socks'], ['h', 'Day 1'], ['text', 'Tokyo']]);
    const box = await p.locator('.b[data-t=todo]').first().boundingBox();
    await p.mouse.click(box.x + 12, box.y + 16);
    assert.equal(await p.locator('.b[data-done]').count(), 1);
    await tool('Undo'); assert.equal(await p.locator('.b[data-done]').count(), 0);
    await tool('Redo'); assert.equal(await p.locator('.b[data-done]').count(), 1);
  });
  await step('link, table, drawing, photo, voice', async () => {
    await p.locator('.b').last().click(); await p.keyboard.press('End');
    await p.keyboard.type('see [[eggs'); await p.locator('.menu button').first().click();
    await tool('Add to this note'); await shot('08-add'); await p.locator('.sheet').getByText('Table', { exact: true }).first().click();
    await p.waitForTimeout(150); await p.keyboard.type('Hotel'); await p.keyboard.press('Tab');
    await tool('Drawing');
    const b = await p.locator('.pad').boundingBox();
    for (const [x, y, u, v] of [[60, 60, 250, 120], [250, 60, 60, 160]]) { await p.mouse.move(b.x + x, b.y + y); await p.mouse.down(); await p.mouse.move(b.x + u, b.y + v, { steps: 8 }); await p.mouse.up(); }
    await shot('09-draw'); await p.locator('.full .done').click();
    await p.locator('.drawing path').nth(1).waitFor({ state: 'attached' });
    const chooser = p.waitForEvent('filechooser'); await tool('Photo');
    await (await chooser).setFiles(new URL('art/cat.webp', root).pathname);
    await p.locator('.b[data-t=photo] img[src^=blob]').waitFor();
    await tool('Add to this note'); await p.locator('.sheet').getByText('Voice recording', { exact: true }).first().click();
    await p.waitForTimeout(900); await tap('Stop and save'); await p.locator('audio[src^=blob]').waitFor();
    await shot('10-note'); await p.locator('.note .scroll').evaluate(e => e.scrollTo(0, 0)); await shot('10-note-top');
  });
  await step('saved after reload', async () => {
    await p.waitForTimeout(500); const before = await body();
    await p.reload(); await p.locator('audio[src^=blob]').waitFor();
    assert.deepEqual(await body(), before); assert.ok(before.length > 9);
    assert.ok((await body()).some(([t, x]) => t === 'table' && x.includes('Hotel')));
  });
  const make = () => p.locator('.dock').getByRole('button', { name: 'New page' }).click();
  const home = async () => { await p.waitForTimeout(400); await p.goto(url + '#/'); await p.reload(); await p.locator('.home').waitFor(); };
  const rows = () => p.locator('.home .tr a span').allInnerTexts();
  const menu = async (title, item) => { await p.locator('.tr', { has: p.locator('a', { hasText: title }) }).first().locator('a').dispatchEvent('contextmenu'); await inMenu(item); };
  const settings = async page => { await tap('Workspace menu'); await p.locator('.sheet').getByText('Settings').click(); await p.locator('.settings .me').waitFor(); if (page) await topic(page); };
  const topic = name => p.locator('.settings .row', { has: p.getByText(name, { exact: true }) }).click();
  await step('search and backlinks', async () => {
    await home(); await p.locator('.dock [data-a=search]').click();
    await p.getByRole('heading', { name: 'Today' }).waitFor(); await p.keyboard.type('find my note about tokio'); await p.locator('.hits').getByText('Japan plan').waitFor(); await shot('11-search');
    await p.locator('.sf input').fill('eggs'); await p.locator('.hits a b', { hasText: 'Eggs and' }).click();
    await tap('1 note links here'); await p.locator('.sheet .row').click();
    assert.equal(await p.locator('.title').inputValue(), 'Japan plan');
    await p.locator('.meta a', { hasText: '#travel' }).click(); assert.equal(await p.locator('.sf input').inputValue(), 'travel');
    await tap('Close search'); assert.equal(await p.locator('.title').inputValue(), 'Japan plan');
    await back(); await back(); await back(); assert.equal(await p.locator('.home').count(), 1);
  });
  await step('sub-pages, move, favorite', async () => {
    await make(); await p.keyboard.type('Travel'); await home();
    await menu('Travel', 'Sub-page'); await p.locator('.title').waitFor(); await p.keyboard.type('Packing'); await home();
    assert.ok((await rows()).includes('Packing')); await shot('12-tree');
    await p.locator('.home .tr a', { hasText: 'Travel' }).click(); await p.locator('.body .pg', { hasText: 'Packing' }).waitFor();
    await home(); await menu('Japan plan', 'Move to'); await p.locator('.sheet').getByText('Travel').click(); await p.waitForTimeout(300);
    await tap('Show pages inside Travel'); await tap('Show pages inside Travel'); assert.ok((await rows()).includes('Japan plan'));
    await menu('Travel', 'Add to Favorites'); await p.locator('.home .s-favorites').waitFor();
  });
  await step('icon, font, duplicate', async () => {
    await home(); await p.locator('.home .s-private .tr a', { hasText: 'Travel' }).click(); await tap('More'); await shot('13-actions');
    await inMenu('Add icon'); await p.locator('.sheet input').fill('kereta'); await p.locator('.sheet [data-id=train]').click(); await p.locator('.pgi .pic').waitFor();
    await tap('More'); await p.locator('.sheet summary', { hasText: 'Look' }).click(); await p.locator('.fonts').getByText('Serif').click(); await tap('Close');
    assert.equal(await p.locator('.note').getAttribute('data-font'), 'serif'); await shot('13-page');
    await tap('More'); await inMenu('Duplicate'); await p.waitForFunction(() => document.querySelector('.title')?.value === 'Travel (copy)');
    assert.equal(await p.locator('.body .pg').count(), 2);
    await home(); assert.equal(await p.locator('.home .s-private .tree > li', { hasText: 'Travel (copy)' }).count(), 1);
  });
  await step('trash takes sub-pages, undo, restore', async () => {
    const before = await rows();
    await menu('Travel', 'Move to Trash');
    await p.waitForTimeout(300); assert.ok(!(await rows()).includes('Packing'));
    await p.locator('#toast button').click(); await p.waitForTimeout(300); assert.deepEqual(await rows(), before);
    await menu('Travel', 'Move to Trash');
    await tap('Workspace menu'); await p.locator('.sheet').getByText('Trash').click(); await shot('14-trash');
    assert.equal(await p.locator('.tr1').count(), 1);
    await p.locator('.tr1').click(); await p.locator('.sheet').getByText('Restore').click(); await p.getByText('Trash is empty.').waitFor();
    await home(); assert.ok((await rows()).includes('Travel'));
  });
  await step('an empty page is not kept', async () => {
    const n = (await rows()).length; await make(); await back(); assert.equal((await rows()).length, n);
  });
  await step('starter from a new page', async () => { await make(); assert.equal(await p.locator('.use .tc').count(), 2); await p.locator('.use .tc', { hasText: 'Shopping list' }).click(); assert.equal((await body())[0][1], 'Fruit and vegetables'); await tool('Undo'); await back(); });
  await step('folders from version 0.1 become pages', async () => {
    await home();
    await p.evaluate(() => new Promise(ok => {
      indexedDB.open('notti').onsuccess = e => {
        const tx = e.target.result.transaction(['notes', 'kv'], 'readwrite');
        tx.objectStore('notes').put({ id: 'oldnote', title: 'Old note', blocks: [{ t: 'text', h: 'kept' }], folder: 'oldfolder', cover: '', sticker: '', parent: '', pin: false, day: '', starter: false, created: 1, updated: 1, deleted: 0 }, 'oldnote');
        const get = tx.objectStore('kv').get('prefs');
        get.onsuccess = () => tx.objectStore('kv').put({ ...get.result, folders: [{ id: 'oldfolder', name: 'Old folder' }] }, 'prefs');
        tx.oncomplete = () => { e.target.result.close(); ok(); };
      };
    }));
    await p.reload(); await tap('Show pages inside Old folder'); assert.ok((await rows()).includes('Old note'));
    await p.locator('.home .tr a', { hasText: 'Old folder' }).click(); await p.locator('.body .pg', { hasText: 'Old note' }).waitFor();
  });
  await step('backup, erase, restore', async () => {
    await home(); const n = await p.locator('.home .s-private .tree > li').count();
    await settings(); await shot('15-settings'); await topic('Backup and files'); await shot('15-files');
    const [d] = await Promise.all([p.waitForEvent('download'), p.getByText('Save a backup', { exact: true }).click()]); const file = await d.path();
    await back(); await p.getByText('Delete all pages', { exact: true }).click(); await p.locator('.sheet input').fill('DELETE'); await tap('Delete everything'); await p.locator('.home .top').waitFor(); assert.equal(await p.locator('.home .tr').count(), 0); await shot('17-empty');
    await settings('Backup and files');
    // A backup from a stranger must not run code.
    const evil = JSON.parse(await readFile(file)); evil.notes.push({ id: 'evil', title: '<img src=x onerror=alert(1)>', updated: 1, icon: '<img src=x>', font: '"><script>', cover: 'art:"><script>', blocks: [{ t: 'text', h: '<img src=x onerror=alert(1)><b onclick=alert(1)>hi</b>' }, { t: 'draw', d: { s: [{ k: 'pen', c: '"><script>', p: [1, 2, 'x', 4] }] } }] });
    const c = p.waitForEvent('filechooser'); await p.getByText('Restore a backup', { exact: true }).click();
    await (await c).setFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(evil)) });
    await p.getByText(/pages restored/).waitFor(); await p.goto(url + '#/n/evil'); await p.reload();
    assert.equal(await p.locator('.body').evaluate(e => e.querySelector('.b').innerHTML), '<b>hi</b>');
    assert.equal(await p.locator('.pgi').textContent(), '');
    await home(); assert.equal(await p.locator('.home .s-private .tree > li').count(), n + 1);
    await p.locator('.rc', { hasText: 'Japan plan' }).or(p.locator('.home .tr a', { hasText: 'Japan plan' })).first().click().catch(async () => { await tap('Show pages inside Travel'); await p.locator('.home .tr a', { hasText: 'Japan plan' }).click(); });
    await p.locator('.b[data-t=photo] img[src^=blob]').waitFor(); await p.locator('audio[src^=blob]').waitFor();
  });
  const fresh = async () => { await p.goto(url + '#/'); await p.reload(); await p.locator('.home').waitFor(); await make(); await p.locator('.title').waitFor(); await p.locator('.body > .b').first().click(); };
  const type = s => p.keyboard.type(s);
  const enter = () => p.keyboard.press('Enter');
  const blocks = () => p.locator('.body > .b').evaluateAll(l => l.map(b => [b.dataset.t, +b.dataset.i || 0, b.innerText.trim()]));
  const sheet = name => p.locator('.sheet').getByText(name, { exact: true }).click();
  const slash = async (q, name) => { await type('/' + q); await p.locator('.menu button', { has: p.locator('b', { hasText: new RegExp(`^${name}$`) }) }).click(); };
  now = 2;
  if (part === 2) { await p.goto(url); await tap('Get started'); await tap('Skip'); await p.locator('.home .top').waitFor(); }
  await step('headings, toggles, indent', async () => {
    await p.setViewportSize({ width: 390, height: 800 }); await fresh();
    await type('# One'); await enter(); await type('## Two'); await enter(); await type('> Fold me'); await enter();
    await type('inside'); await enter(); await type('also inside'); await enter(); await enter(); await type('outside');
    assert.deepEqual(await blocks(), [['h', 0, 'One'], ['h2', 0, 'Two'], ['toggle', 0, 'Fold me'], ['text', 1, 'inside'], ['text', 1, 'also inside'], ['text', 0, 'outside']]);
    const at = await p.locator('.b[data-t=toggle]').boundingBox();
    await p.mouse.click(at.x + 10, at.y + 12);
    assert.equal(await p.locator('.b.hid').count(), 2);
    await p.locator('.b', { hasText: 'Fold me' }).click(); await p.keyboard.press('End'); await enter(); await type('next toggle');
    // The new toggle comes after the hidden lines, which stay with the first one.
    assert.deepEqual((await blocks()).slice(2), [['toggle', 0, 'Fold me'], ['text', 1, 'inside'], ['text', 1, 'also inside'], ['toggle', 0, 'next toggle'], ['text', 0, 'outside']]);
    assert.equal(await p.locator('.b.hid').count(), 2);
    await tool('Indent'); assert.equal((await blocks())[5][1], 1);
    assert.equal(await p.locator('.b.hid').count(), 0, 'indenting into a closed toggle opens it');
    await tool('Outdent'); await tool('Move up');
    assert.deepEqual((await blocks()).map(b => b[2]), ['One', 'Two', 'next toggle', 'Fold me', 'inside', 'also inside', 'outside']);
    await tool('Move down'); await tool('Block actions'); await shot('30-block-menu'); await sheet('Duplicate');
    assert.equal(await p.locator('.body > .b', { hasText: 'next toggle' }).count(), 2);
    await tool('Block actions'); await sheet('Remove'); await p.waitForTimeout(150);
    await tool('Block actions'); await sheet('Turn into'); await sheet('Callout');
    await tool('Block actions'); await sheet('Colour'); await shot('31-colours'); await p.locator('.sheet').getByText('Blue background').click(); await p.waitForTimeout(400);
    await p.reload(); await p.locator('.b[data-t=callout][data-k=bg-blue]').waitFor();
    // With the keyboard closed, a hold opens the block menu.
    await p.locator('.b', { hasText: 'also inside' }).or(p.locator('.b', { hasText: 'One' })).first().click({ button: 'right' });
    await p.locator('.sheet h1').waitFor(); await tap('Close');
  });
  await step('mention, code, equation, contents, web link, table', async () => {
    await fresh();
    await slash('table of', 'Table of contents'); await type('# Alpha'); await enter();
    await type('see @tomor'); await p.locator('.menu button').first().click(); await p.locator('.body time').waitFor();
    assert.equal(await p.locator('.toc button').innerText(), 'Alpha');
    await enter(); await type('```'); await type('a < b'); await enter(); await type('  <b>x</b>');
    assert.equal(await p.locator('.code pre').innerText(), 'a < b\n  <b>x</b>');
    await p.locator('.body > .b').last().click(); await slash('equa', 'Equation'); await p.locator('.sheet .field').fill('E=mc^2'); await tap('Save');
    await p.locator('.eq .katex').waitFor();
    await p.locator('.body > .b').last().click(); await slash('web', 'Web link'); await p.locator('.sheet .field').fill('javascript:alert(1)'); await tap('Save');
    await p.getByText('Check what you typed.').waitFor(); await p.locator('.sheet .field').fill('example.com/a'); await tap('Save');
    await p.locator('.box small', { hasText: 'https://example.com/a' }).waitFor();
    await p.locator('.body > .b').last().click(); await slash('table', 'Table');
    await p.locator('td').first().click(); await type('A'); await p.locator('[data-t=table] .opt').click(); await sheet('Insert column right');
    assert.equal(await p.locator('tr').first().locator('td').count(), 3);
    await p.locator('[data-t=table] .opt').click(); await sheet('Header row on or off'); await p.locator('table.plain_').waitFor();
    await p.locator('.note .scroll').evaluate(e => e.scrollTo(0, 0)); await shot('32-blocks');
  });
  await step('video and file, kept in a backup', async () => {
    await p.locator('.body > .b').last().click();
    let chooser = p.waitForEvent('filechooser'); await slash('file', 'File');
    await (await chooser).setFiles({ name: 'page.html', mimeType: 'text/html', buffer: Buffer.from('<script>alert(1)</script>') });
    await p.locator('.box b', { hasText: 'page.html' }).waitFor();
    const [d] = await Promise.all([p.waitForEvent('download'), p.locator('.box', { hasText: 'page.html' }).click()]);
    assert.equal(d.suggestedFilename(), 'page.html');
    await p.locator('.body > .b').last().click(); chooser = p.waitForEvent('filechooser'); await slash('video', 'Video');
    await (await chooser).setFiles({ name: 'v.webm', mimeType: 'video/webm', buffer: Buffer.alloc(64) });
    await p.locator('video[src^=blob]').waitFor();
    await p.locator('[data-t=video] .opt').click(); await sheet('Caption'); await p.locator('.sheet .field').fill('My clip'); await tap('Save');
    await p.waitForTimeout(500); const before = await blocks(); await p.reload(); await p.locator('video[src^=blob]').waitFor();
    assert.deepEqual(await blocks(), before); assert.equal(await p.locator('.cap').inputValue(), 'My clip');
    await home(); await settings('Backup and files');
    const [b] = await Promise.all([p.waitForEvent('download'), p.getByText('Save a backup', { exact: true }).click()]);
    const file = JSON.parse(await readFile(await b.path()));
    assert.ok(Object.values(file.files).some(v => v.startsWith('data:application/octet-stream;')));
    assert.ok(!Object.values(file.files).some(v => v.startsWith('data:text/')));
  });
  const db = p.locator('.dbpage, .b[data-t=db]').first();
  const view = async name => { await db.locator('[data-d=views]').click(); await p.locator('.sheet .pk').getByText(name, { exact: true }).click(); await p.waitForTimeout(400); };
  const names = () => db.locator('.dt .rn span').allInnerTexts();
  const cell = (row, prop) => db.locator('.dt tbody tr', { has: p.locator('.rn', { hasText: row }) }).getByRole('button', { name: new RegExp(`^${prop}:`) });
  const addRow = async title => { await db.locator('.vbar .nw').click(); await p.locator('.props .pr_').first().waitFor(); await p.locator('.title').fill(title); await p.waitForTimeout(400); await back(); await db.locator('.vbar').waitFor(); };
  await step('database: table, rows, properties', async () => {
    await p.setViewportSize({ width: 390, height: 800 }); await p.goto(url + '#/'); await p.reload(); await make(); await tap('Database'); await sheet('Tasks');
    await db.locator('.dt').waitFor(); assert.equal(await p.locator('.title').inputValue(), 'Tasks');
    await addRow('Write plan'); await addRow('Buy milk');
    assert.deepEqual(await names(), ['Write plan', 'Buy milk']);
    await db.locator('tbody .tag', { hasText: 'Not started' }).first().waitFor();
    await cell('Write plan', 'Status').click(); await sheet('Done');
    await cell('Buy milk', 'Priority').click(); await sheet('High'); await db.locator('.tag', { hasText: 'High' }).waitFor();
    await db.locator('[data-d=addProp]').click(); await p.locator('.sheet .field').fill('Price'); await sheet('Number');
    await cell('Write plan', 'Price').click(); await p.locator('.sheet .field').fill('5'); await tap('Save');
    await cell('Buy milk', 'Price').click(); await p.locator('.sheet .field').fill('20'); await tap('Save');
    await db.locator('tfoot [data-d=calc]').last().click(); await sheet('Sum');
    await db.locator('tfoot', { hasText: '25' }).waitFor();
    await db.locator('[data-d=addProp]').click(); await p.locator('.sheet .field').fill('Double'); await sheet('Formula');
    await p.locator('.sheet .field').fill('prop("Price") *'); await tap('Save'); await p.getByText('Check what you typed.').waitFor();
    await p.locator('.sheet .field').fill('prop("Price") * 2'); await tap('Save');
    await db.locator('.dt', { hasText: '40' }).waitFor();
    // A change of type and back loses no value.
    for (const kind of ['Checkbox', 'Number']) { await db.locator('th', { hasText: 'Price' }).locator('button').click(); await p.locator('.sheet .row', { hasText: 'Type:' }).click(); await sheet(kind); await p.waitForTimeout(150); }
    await cell('Buy milk', 'Price').filter({ hasText: '20' }).waitFor();
    await shot('40-table');
  });
  await step('database: sort, filter, search, views', async () => {
    await db.locator('th', { hasText: 'Price' }).locator('button').click(); await sheet('Sort descending');
    await p.waitForTimeout(150); assert.deepEqual(await names(), ['Buy milk', 'Write plan']);
    await tap('Filter'); await p.locator('.sheet [data-l=more]').click();
    await p.locator('.frow select[name=p]').selectOption({ label: 'Price' }); await p.locator('.frow select[name=op]').selectOption('gt'); await p.locator('.frow input[name=v]').fill('10'); await p.locator('.frow input[name=v]').blur();
    await tap('Close'); await p.waitForTimeout(150); assert.deepEqual(await names(), ['Buy milk']);
    await tap('Filter'); await p.locator('.frow [data-l=drop]').click(); await tap('Close'); await p.waitForTimeout(150);
    await db.locator('[data-d=find]').click(); await db.locator('.vq').fill('plan'); assert.deepEqual(await names(), ['Write plan']); await db.locator('[data-d=find]').click();
    await view('Board'); await db.locator('.bv section', { hasText: 'Done' }).locator('.rcard', { hasText: 'Write plan' }).waitFor(); await shot('41-board');
    await db.locator('.bv section', { hasText: 'In progress' }).locator('.add').click(); await p.locator('.props').waitFor(); await p.locator('.title').fill('Call Ana');
    await p.locator('.pv_', { hasText: 'In progress' }).waitFor();
    await p.locator('.pv_[aria-label^="Due date"]').click(); await p.locator('.sheet [name=s]').fill(new Date().toISOString().slice(0, 10)); await tap('Save'); await p.waitForTimeout(400); await shot('42-row');
    await back(); await view('Calendar'); await db.locator('.day .ev', { hasText: 'Call Ana' }).waitFor(); await shot('43-calendar');
    await db.locator('[data-d=views]').click(); await p.locator('.sheet .pk', { hasText: 'Add view' }).click(); await p.waitForTimeout(400); await sheet('Timeline'); await db.locator('.bar_', { hasText: 'Call Ana' }).first().waitFor(); await shot('44-timeline');
    await db.locator('[data-d=views]').click(); await p.locator('.sheet .pk', { hasText: 'Add view' }).click(); await p.waitForTimeout(400); await sheet('List'); assert.equal(await db.locator('.lv li').count(), 3);
    await db.locator('[data-d=views]').click(); await p.locator('.sheet .pk', { hasText: 'Add view' }).click(); await p.waitForTimeout(400); await sheet('Gallery'); assert.equal(await db.locator('.rcard').count(), 3); await shot('45-gallery');
  });
  await step('database: templates, inline, relation and rollup, saved', async () => {
    await view('Table'); await db.locator('.rn', { hasText: 'Buy milk' }).click(); await p.locator('.props').waitFor(); await tap('More'); await inMenu('Save as template'); await p.getByText('Template saved').waitFor(); await back();
    await db.locator('[data-d=tpl]').click(); await p.locator('.sheet [data-l=use]').click(); await p.locator('.props').waitFor(); assert.equal(await p.locator('.title').inputValue(), 'Buy milk'); await p.locator('.pv_', { hasText: 'High' }).waitFor(); await back();
    await p.reload(); await db.locator('.dt').waitFor(); assert.equal((await names()).length, 4);
    await home(); assert.ok(!(await rows()).includes('Call Ana'), 'rows stay out of the page tree');
    await make(); await type('Trip'); await enter(); await slash('database', 'Database'); await sheet('Empty table'); await db.locator('.dt').waitFor();
    await addRow('Hotel'); assert.deepEqual(await names(), ['Hotel']);
    await db.locator('[data-d=addProp]').click(); await p.locator('.sheet .field').fill('Jobs'); await sheet('Relation'); await sheet('Tasks');
    await cell('Hotel', 'Jobs').click(); await sheet('Write plan'); await p.locator('.sheet .row', { hasText: 'Buy milk' }).first().click(); await tap('Close'); await p.waitForTimeout(150);
    await db.locator('[data-d=addProp]').click(); await p.locator('.sheet .field').fill('Cost'); await sheet('Rollup');
    await p.locator('.sheet [name=of]').selectOption({ label: 'Price' }); await p.locator('.sheet [name=fn]').selectOption('sum'); await tap('Save');
    await db.locator('tbody', { hasText: '25' }).waitFor(); await shot('46-inline');
    await p.waitForTimeout(400); await p.reload(); await db.locator('tbody', { hasText: '25' }).waitFor();
    await tap('More'); await inMenu('Duplicate'); await p.waitForFunction(() => document.querySelector('.title')?.value === 'Trip (copy)'); await db.locator('.rn', { hasText: 'Hotel' }).waitFor();
  });
  await step('database: backup keeps it, bad backup parts are dropped', async () => {
    await home(); await settings('Language and dates'); await tap('Monday'); await back(); await topic('Backup and files');
    const [d] = await Promise.all([p.waitForEvent('download'), p.getByText('Save a backup', { exact: true }).click()]); const file = JSON.parse(await readFile(await d.path()));
    const tasks = file.notes.find(n => n.db && n.title === 'Tasks' && !n.deleted);
    assert.ok(tasks.db.props.length > 3 && tasks.db.templates.length === 1);
    file.notes.push({ id: 'evildb', title: 'Evil', updated: 1, blocks: [], db: { props: [{ id: 'constructor', name: 'x', type: 'text' }, { id: 'p1', name: '<img src=x onerror=alert(1)>', type: 'select', options: [{ id: 'o1', name: '<b>', colour: '"><script>' }] }], views: [{ id: 'v1', name: '<img src=x onerror=alert(1)>', type: 'table', sort: [{ p: '"><' }], calc: { p1: 'nope' } }] } });
    file.notes.push({ id: 'evilrow', title: 'row', parent: 'evildb', updated: 1, blocks: [], vals: { p1: 'o1', other: { f: '"><' } } });
    await p.goBack(); await home(); await settings('Backup and files'); const c = p.waitForEvent('filechooser'); await p.getByText('Restore a backup', { exact: true }).click();
    await (await c).setFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
    await p.getByText(/restored/).waitFor(); await p.goto(url + '#/n/evildb'); await p.reload(); await p.locator('.dbpage .rn', { hasText: 'row' }).waitFor();
    assert.equal(await p.locator('.dbpage th').count(), 3); assert.equal(await p.locator('.dbpage img, .dbpage script').count(), 0);
  });
  const grab = async f => { const [d] = await Promise.all([p.waitForEvent('download'), f()]); return { name: d.suggestedFilename(), bytes: new Uint8Array(await readFile(await d.path())) }; };
  const text = f => new TextDecoder().decode(f.bytes);
  const side = async name => { await tap('Workspace menu'); await sheet(name); };
  const pick = name => p.locator('.tcs:not(.side) .tc', { hasText: name }).first().click();
  const action = async name => { await tap('More'); await inMenu(name); };
  await step('templates: gallery and your own', async () => {
    await home(); await side('Templates'); await p.getByText('To make your own').waitFor(); await shot('50-templates');
    await filter('Work'); assert.equal(await p.locator('.tc').count(), 4); await shot('50-work'); await pick('Tasks'); await shot('51-database'); await tap('Close'); await filter('All');
    await pick('Class notes'); await shot('51-template'); await tap('Use template'); await p.locator('.note .body .b[data-t=table]').waitFor();
    assert.equal(await p.locator('.title').inputValue(), 'Class notes');
    await action('Save as page template'); await p.getByText('Template saved').waitFor();
    await home(); assert.equal((await rows()).filter(x => x === 'Class notes').length, 1, 'a template is not a page in the tree');
    await side('Templates'); await pick('Reading list'); await tap('Use template'); await p.locator('.dbpage').waitFor(); assert.equal(await p.locator('.dbpage .rn', { hasText: 'The Little Prince' }).count(), 0, 'a template holds no sample rows');
    await home(); await side('Templates'); await pick('Class notes'); await tap('Rename');
    await p.locator('.sheet .field').fill('Lecture'); await p.keyboard.press('Enter'); await pick('Lecture');
    await tap('Use template'); await p.locator('.note .body .b[data-t=table]').waitFor();
    await home(); await side('Templates'); await pick('Lecture'); await tap('Remove'); await tap('Remove'); await p.getByText('To make your own').waitFor();
  });
  await step('page history', async () => {
    await home(); await make(); await p.locator('.title').fill('Diary'); await p.locator('.body > .b').first().click(); await p.keyboard.insertText('first words'); await p.waitForTimeout(700);
    await p.keyboard.insertText(' and more'); await p.waitForTimeout(700);
    await action('Page history'); await shot('52-history'); await p.locator('.sheet [data-l=see]').last().click(); await p.locator('.preview').waitFor(); await tap('Restore this version');
    await p.getByText('Restored').waitFor(); assert.ok(!(await p.locator('.body').innerText()).includes('and more'));
    await p.reload(); await p.locator('.body').waitFor(); assert.ok(!(await p.locator('.body').innerText()).includes('and more'));
    await action('Page history'); await p.locator('.sheet [data-l=see]').nth(1).waitFor(); // the page before the restore is a version too
    await p.locator('.sheet [data-l=see]').first().click(); await p.locator('.preview', { hasText: 'and more' }).waitFor(); await back(); await back();
  });
  const zipped = T.zip([
    { name: 'Office 0123456789abcdef0123456789abcdef.md', bytes: '# Office\n\n## Rules\n\n- [x] Badge\n\n![c](Office/cat.webp)\n' },
    { name: 'Office/cat.webp', bytes: new Uint8Array(await readFile(new URL('art/cat.webp', root))) },
    { name: 'Office/Desks 0123456789abcdef0123456789abcdef.csv', bytes: 'Name,Floor,Free\nWindow desk,2,Yes\n"<img src=x onerror=alert(1)>",3,No\n' },
  ]);
  await step('import and export', async () => {
    await home(); const chooser = p.waitForEvent('filechooser'); await side('Import');
    await (await chooser).setFiles({ name: 'Export.zip', mimeType: 'application/zip', buffer: Buffer.concat(zipped.map(x => Buffer.from(x))) });
    await p.getByText('4 pages imported').waitFor();
    await p.locator('.home .tr a', { hasText: 'Office' }).click(); await p.locator('.b[data-t=photo] img[src^=blob]').waitFor(); await p.locator('.b[data-t=db] .dt .rn', { hasText: 'Window desk' }).waitFor();
    assert.equal(await p.locator('.dt img').count(), 0); await shot('53-imported');
    await action('Export'); await shot('54-export');
    const md = await grab(() => sheet('Markdown')); assert.equal(md.name, 'Office.zip');
    const inside = await T.unzip(md.bytes); assert.equal(inside.length, 2);
    assert.match(text(inside.find(f => f.name === 'Office.md')), /## Rules[\s\S]*- \[x\] Badge[\s\S]*files\//);
    await action('Export'); const html = text(await grab(() => sheet('HTML'))); assert.match(html, /<h3>Rules<\/h3>/); assert.match(html, /data:image\/webp;base64,/); assert.ok(!html.includes('<img src=x'));
    await p.evaluate(() => { window.print = () => { window.printed = document.querySelector('#print').innerText; }; });
    await action('Export'); await sheet('PDF'); await p.waitForFunction(() => window.printed?.includes('Window desk'));
    await p.locator('.b[data-t=db] .rn', { hasText: 'Window desk' }).waitFor();
    await home(); await settings('Backup and files'); const all = await grab(() => p.getByText('Export everything', { exact: true }).click()); assert.match(all.name, /^notti-export-.*\.zip$/);
    const files = await T.unzip(all.bytes), names = files.map(f => f.name);
    assert.ok(names.includes('Office.md') && names.includes('Office/Desks.csv'), names.join());
    assert.match(text(files.find(f => f.name === 'Office/Desks.csv')), /Name,Floor,Free\r\nWindow desk,2,Yes/);
  });
  await step('pages inside pages', async () => {
    await home(); await make(); await p.locator('.title').fill('Trip book'); await p.locator('.body > .b').first().click();
    await type('Luggage'); await enter(); await type('Socks'); await enter(); await type('Ticket number');
    // "Socks" goes under "Luggage", then the line becomes a page with it inside.
    await p.locator('.b', { hasText: 'Socks' }).click(); await tool('Indent'); await p.locator('.b', { hasText: 'Luggage' }).click(); await tool('Block actions'); await sheet('Turn into'); await sheet('Page');
    await p.locator('.body .pg', { hasText: 'Luggage' }).click(); await p.locator('.path', { hasText: 'Trip book' }).waitFor();
    assert.equal(await p.locator('.title').inputValue(), 'Luggage'); assert.deepEqual((await body()).filter(b => b[1]), [['text', 'Socks']]);
    await tool('Sub-page'); await p.waitForFunction(() => document.querySelector('.title')?.value === ''); await type('Bag'); await p.waitForTimeout(400);
    assert.equal(await p.locator('.path a').count(), 3); await shot('60-subpage');
    await p.locator('.path a', { hasText: 'Trip book' }).click(); await p.locator('.body .pg', { hasText: 'Luggage' }).waitFor();
    await p.locator('.b', { hasText: 'Ticket number' }).click(); await tool('Block actions'); await sheet('Move to'); await sheet('Luggage'); await p.getByText('Moved to Luggage').waitFor();
    assert.ok(!(await p.locator('.body').innerText()).includes('Ticket'));
    await p.locator('.body .pg', { hasText: 'Luggage' }).click(); await p.locator('.body .b', { hasText: 'Ticket number' }).waitFor();
    await p.waitForTimeout(400); await p.reload(); await p.locator('.body .b', { hasText: 'Ticket number' }).waitFor();
  });
  await step('page look and lock', async () => {
    await action('Small text'); await p.locator('.note.small').waitFor(); await back();
    await action('Lock page'); await p.locator('.note.locked').waitFor();
    assert.equal(await p.locator('.body').getAttribute('contenteditable'), 'false'); assert.ok(await p.locator('.title').evaluate(e => e.readOnly)); assert.ok(await p.locator('.bar').isHidden());
    await p.reload(); await p.locator('.note.locked.small').waitFor();
    await tap('More'); assert.match(await p.locator('.sheet .words').innerText(), /word/); assert.equal(await p.locator('.wc').count(), 0); await shot('61-page-menu'); await inMenu('Lock page'); await p.locator('.note:not(.locked) .body[contenteditable=true]').waitFor();
  });
  await step('settings', async () => {
    await home(); await settings(); await p.locator('.settings .me').click(); await p.getByLabel('Your name').fill('Sam'); await back(); await p.locator('.me b', { hasText: 'Sam' }).first().waitFor();
    await topic('Start screen'); await p.getByLabel('Workspace name').fill('Home office'); await p.getByLabel('Workspace name').blur();
    const at = async (page, name) => { await topic(page); await p.locator('.part').getByRole('button', { name }).click(); await back(); };
    await p.locator('.part').getByRole('button', { name: /^Last page/ }).click(); await shot('62-start'); await back();
    await topic('Language and dates'); await p.getByLabel('Date format', { exact: true }).selectOption('ymd'); await shot('62-lang'); await back();
    await topic('Appearance'); await tap('Leaf green'); assert.equal(await p.locator('html').getAttribute('data-accent'), 'leaf'); await tap('Large'); await shot('62-look'); await back(); await p.getByText('Automatic, Leaf green').waitFor(); await shot('62-settings');
    assert.equal(await p.locator('html').getAttribute('data-size'), 'l');
    await p.locator('.settings .me').click(); const photo = p.waitForEvent('filechooser'); await tap('Choose your photo'); await (await photo).setFiles(new URL('art/cat.webp', root).pathname); await p.locator('.face img[src^=blob]').waitFor();
    await p.reload(); await p.locator('.face img[src^=blob]').waitFor();
    await shot('62-you'); await back(); await topic('Help'); await p.getByText('How to use Notti').click(); await p.locator('.info li').nth(4).waitFor(); await back();
    await home(); await tap('Workspace menu'); await p.locator('.sheet h1', { hasText: 'Home office' }).waitFor(); await tap('Close'); await shot('63-home');
    await p.locator('.home .tree a', { hasText: 'Trip book' }).click(); await p.waitForTimeout(400);
    await p.goto(url); await p.locator('.title').waitFor(); assert.equal(await p.locator('.title').inputValue(), 'Trip book');
    await home(); await settings(); await p.locator('.me b', { hasText: 'Sam' }).waitFor();
    await at('Start screen', /^Home/); await at('Appearance', 'Normal'); await topic('Language and dates'); await p.getByLabel('Date format', { exact: true }).selectOption('auto');
  });
  await step('dark theme', async () => {
    await home(); await settings('Appearance'); await tap('Dark'); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark'); await shot('20-dark-settings');
    await home(); await shot('21-dark-home'); await p.locator('.home .tr a').first().click(); await shot('22-dark-page'); await tap('More'); await shot('23-dark-actions');
  });
  await step('wide screen and Indonesian', async () => {
    await p.setViewportSize({ width: 1280, height: 800 }); await shot('18-wide');
    await tap('Close'); await p.goto(url + '#/settings'); await p.locator('.two .col').nth(1).waitFor(); await shot('18-settings'); await topic('Language and dates'); await shot('18-settings-2'); await tap('Indonesia'); await p.locator('.two h1', { hasText: 'Bahasa dan tanggal' }).waitFor(); await p.setViewportSize({ width: 390, height: 800 }); await shot('19-indonesian');
  });
  await step('safe delete and the copy outside the app', async () => {
    await p.addInitScript(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('picked', { create: true }); });
    await p.setViewportSize({ width: 390, height: 800 });
    await p.goto(url + '#/settings/files'); await p.reload(); await p.locator('[data-s=folder]').click(); await p.locator('.keepSay', { hasText: 'picked' }).waitFor();
    const files = () => p.evaluate(async () => { const out = {}; const walk = async (d, at) => { for await (const [n, h] of d.entries()) if (h.kind === 'file') out[at + n] = await (await h.getFile()).text(); else await walk(h, at + n + '/'); }; await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('picked'), ''); return out; });
    const copy = () => p.evaluate(async () => (await import('./keep.js')).save());
    await p.evaluate(async () => { const st = await import('./store.js'); const a = st.newNote({ id: 'kp', title: 'Keep me', blocks: [{ t: 'h', h: 'Head' }, { t: 'todo', h: '<b>bold</b> task' }] }); await st.saveNote(a); await st.saveNote(st.newNote({ id: 'kc', title: 'Inside', parent: 'kp', blocks: [{ t: 'text', h: 'child words' }] })); });
    assert.equal(await copy(), true);
    let all = await files(); const name = end => Object.keys(all).find(k => k.endsWith(end));
    assert.match(all[name('/Keep me.md')], /## ?Head|# Head/); assert.match(all[name('/Keep me.md')], /- \[ \] \*\*bold\*\* task/);
    assert.match(all[name('/Keep me/Inside.md')], /child words/); assert.ok(Object.keys(all).some(k => /^notti-\d{4}-\d\d-\d\d-\w{4}\.json$/.test(k)), Object.keys(all).join());
    // an edit made outside stays; the app writes beside it
    const path = name('/Keep me.md');
    await p.evaluate(async path => { let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('picked'); const parts = path.split('/'), n = parts.pop(); for (const x of parts) d = await d.getDirectoryHandle(x); const w = await (await d.getFileHandle(n)).createWritable(); await w.write('my own words'); await w.close(); }, path);
    await p.evaluate(async () => { const st = await import('./store.js'); const n = st.notes.get('kp'); n.blocks.push({ t: 'text', h: 'more' }); await st.saveNote(n); });
    await copy(); all = await files(); assert.equal(all[path], 'my own words'); assert.match(all[name('/Keep me (Notti).md')], /more/);
    // a deleted page keeps its file, and Trash keeps the page however old
    await p.evaluate(async () => { const st = await import('./store.js'); await st.trash(st.notes.get('kp')); for (const id of ['kp', 'kc']) { const n = st.notes.get(id); n.deleted = 1000; await st.saveNote(n); } });
    await copy(); await p.reload(); await p.locator('#app').waitFor(); await p.waitForTimeout(800); all = await files(); assert.ok(name('/Keep me/Inside.md'));
    await p.goto(url + '#/trash'); await p.reload(); await p.locator('.tr1', { hasText: 'Keep me' }).click(); await p.locator('.sheet [data-l=kill]').click();
    const hold = p.locator('.hold'); await hold.waitFor(); await p.waitForTimeout(500);
    await hold.click(); await p.waitForTimeout(300); assert.ok(await hold.isVisible(), 'a tap does nothing');
    await hold.click({ delay: 2300 }); await p.locator('.tr1', { hasText: 'Keep me' }).waitFor({ state: 'detached' });
    // erase all asks for the word
    await p.goto(url + '#/settings'); await p.reload(); await p.locator('[data-s=erase]').click(); const yes = p.locator('.sheet [data-l=yes]'); await yes.waitFor();
    assert.equal(await yes.isDisabled(), true); await p.locator('.sheet input').fill((await p.locator('.sheet input').getAttribute('placeholder')).split(' ').pop().toLowerCase()); assert.equal(await yes.isDisabled(), false); await p.locator('.sheet [data-l=close]').last().click(); await p.waitForTimeout(400);
    await p.goto(url); await p.reload(); await p.locator('.home').waitFor();
  });
  await step('a new start can bring the notes back', async () => {
    const all = await p.evaluate(async () => { const out = []; for await (const [n, h] of (await (await navigator.storage.getDirectory()).getDirectoryHandle('picked')).entries()) if (n.endsWith('.json')) out.push(await (await h.getFile()).text()); return out[0]; });
    const q = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage(); await q.goto(url);
    const [pick] = await Promise.all([q.waitForEvent('filechooser'), q.getByRole('button', { name: 'Bring back my notes' }).click()]);
    await pick.setFiles({ name: 'copy.json', mimeType: 'application/json', buffer: Buffer.from(all) });
    await q.locator('.home').waitFor(); await q.waitForFunction(async () => (await import('./store.js')).notes.has('kc')); await q.context().close();
  });
  await step('settings: writing and export', async () => {
    await p.setViewportSize({ width: 390, height: 800 }); await p.evaluate(async () => { const st = await import('./store.js'); st.prefs.lang = 'en'; await st.savePrefs(); }); await p.goto(url + '#/settings/write'); await p.reload(); await p.locator('.settings .len').waitFor();
    await p.locator('.settings [data-k=kind], .settings [data-id=nonfiction]').first().click();
    await p.getByRole('slider', { name: 'Length goal' }).fill('30000'); await p.getByRole('slider', { name: 'Line width' }).fill('0'); await p.getByRole('slider', { name: 'Line spacing' }).fill('2');
    await p.locator('.settings .pk', { hasText: 'Serif' }).first().click(); await shot('63-writing');
    await p.goto(url + '#/settings/out'); await p.reload(); await p.locator('input[data-k=author]').fill('Mia Writer'); await p.locator('.settings .pk', { hasText: 'Letter' }).click(); await p.waitForTimeout(400); await shot('64-export');
    await p.reload(); await p.locator('input[data-k=author]').waitFor(); assert.equal(await p.locator('input[data-k=author]').inputValue(), 'Mia Writer');
    assert.deepEqual(await p.evaluate(async () => { const { prefs } = await import('./store.js'); return [prefs.kind, prefs.goal, prefs.width, prefs.lead, prefs.font, prefs.paper, document.documentElement.dataset.width]; }), ['nonfiction', 30000, 's', 'l', 'serif', 'letter', 's']);
    // a week without a backup: Home says so
    await p.evaluate(async () => { const st = await import('./store.js'); st.prefs.since = '2000-01-01'; st.prefs.backedUp = ''; await st.savePrefs(); });
    await p.goto(url); await p.reload(); await p.locator('.nudge[data-key=nudge]').waitFor(); await shot('65-nudge'); await p.locator('.nudge[data-key=nudge]').click(); await p.getByText('No backup yet').waitFor();
    await p.evaluate(async () => { const st = await import('./store.js'); Object.assign(st.prefs, { font: '', width: 'm', lead: 'm' }); await st.savePrefs(); });
    await p.goto(url); await p.reload();
  });
  assert.deepEqual(problems, []);
  console.log('all good');
} finally { await ctx.close(); await browser.close(); server.close(); await rm(profile, { recursive: true, force: true }); }
