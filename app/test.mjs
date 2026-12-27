// Checks the app in a phone-size browser. Run: node app/test.mjs [folder for screenshots]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('./web/', import.meta.url), shots = process.argv[2];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html';
  try { const b = await readFile(new URL(p, root)); r.writeHead(200, { 'content-type': types[extname(p)] }).end(b); } catch { r.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, locale: 'en-US', permissions: ['microphone'] });
ctx.setDefaultTimeout(6000);
const p = await ctx.newPage(), problems = [];
p.on('pageerror', e => problems.push(e.stack)); p.on('console', m => m.type() === 'error' && problems.push(m.text()));
const shot = async n => { await p.waitForTimeout(450); if (shots) await p.screenshot({ path: `${shots}/${n}.png` }); };
const tap = name => p.getByRole('button', { name, exact: true }).click();
const back = async () => { await p.goBack(); await p.waitForTimeout(150); };
const tool = name => p.locator('.bar').getByRole('button', { name, exact: true }).click();
const body = () => p.locator('.body > .b').evaluateAll(l => l.map(b => [b.dataset.t, b.innerText.trim()]));
const step = async (name, f) => { try { await f(); console.log('ok  ', name); } catch (e) { if (shots) await p.screenshot({ path: `${shots}/FAIL.png` }); console.error('FAIL', name); console.error(e.message, problems.join('\n')); throw e; } };

try {
  await step('introduction', async () => {
    await p.goto(url);
    await shot('01-welcome');
    await tap('Indonesia'); await p.getByText('Catat sekarang.').waitFor(); await tap('English');
    await tap('Get started'); await tap('Shopping'); await tap('Trips'); await shot('02-topics');
    await tap('Add 2 starter notes');
    await p.locator('.wr').fill('Eggs and <b>shallots</b>');
    await p.goBack(); await p.getByText('What will you write?').waitFor(); await tap('Add 2 starter notes');
    assert.equal(await p.locator('.wr').inputValue(), 'Eggs and <b>shallots</b>');
    await p.locator('.wr').fill('Eggs and shallots for Sunday'); await shot('03-first-note');
    await p.waitForTimeout(100); await p.reload(); // a closed app keeps the text
    assert.equal(await p.locator('.wr').inputValue(), 'Eggs and shallots for Sunday');
    await tap('Save note'); await tap('Cover: shopping'); await tap('Sticker: egg'); await shot('04-decorate'); await tap('Done');
    await p.locator('.card').nth(2).waitFor(); assert.equal(await p.locator('.card').count(), 3);
    await shot('05-home');
  });
  await step('editor', async () => {
    await tap('New note'); await shot('06-new');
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
    await tool('Add to this note'); await shot('08-add'); await p.locator('.sheet').getByText('Table').click();
    await p.waitForTimeout(150); await p.keyboard.type('Hotel'); await p.keyboard.press('Tab');
    await tool('Drawing');
    const b = await p.locator('.pad').boundingBox();
    for (const [x, y, u, v] of [[60, 60, 250, 120], [250, 60, 60, 160]]) { await p.mouse.move(b.x + x, b.y + y); await p.mouse.down(); await p.mouse.move(b.x + u, b.y + v, { steps: 8 }); await p.mouse.up(); }
    await shot('09-draw'); await p.locator('.full .done').click();
    await p.locator('.drawing path').nth(1).waitFor({ state: 'attached' });
    const chooser = p.waitForEvent('filechooser'); await tool('Photo');
    await (await chooser).setFiles(new URL('art/cat.webp', root).pathname);
    await p.locator('.b[data-t=photo] img[src^=blob]').waitFor();
    await tool('Add to this note'); await p.locator('.sheet').getByText('Voice recording').click();
    await p.waitForTimeout(900); await tap('Stop and save'); await p.locator('audio[src^=blob]').waitFor();
    await shot('10-note'); await p.locator('.note .scroll').evaluate(e => e.scrollTo(0, 0)); await shot('10-note-top');
  });
  await step('saved after reload', async () => {
    await p.waitForTimeout(500); const before = await body();
    await p.reload(); await p.locator('audio[src^=blob]').waitFor();
    assert.deepEqual(await body(), before); assert.ok(before.length > 9);
    assert.ok((await body()).some(([t, x]) => t === 'table' && x.includes('Hotel')));
  });
  await step('search and backlinks', async () => {
    await p.goto(url + '#/'); await p.reload(); await tap('Search');
    await p.keyboard.type('find my note about tokio'); await p.locator('.best').getByText('Japan plan').waitFor(); await shot('11-search');
    await tap('Clear search'); await p.keyboard.type('eggs'); await p.locator('.best').click();
    await tap('1 note links here'); await p.locator('.sheet .row').click();
    assert.equal(await p.locator('.title').inputValue(), 'Japan plan');
    await back(); await back(); await back(); assert.equal(await p.locator('.home').count(), 1);
  });
  await step('folder, menu, delete, undo, restore', async () => {
    await tap('Menu and filter'); await shot('12-menu'); await p.locator('.sheet').getByText('New folder').click();
    await p.locator('.field').fill('Travel'); await tap('Save'); await p.getByText('No notes here yet.').waitFor();
    await tap('New note'); await p.keyboard.type('Packing'); await back(); assert.equal(await p.locator('.card').count(), 1);
    await p.locator('.card').click({ button: 'right' }); await shot('13-note-menu'); await p.locator('.sheet').getByText('Delete').click();
    await p.locator('#toast button').click(); await p.locator('.card').waitFor();
    await p.locator('.card').click({ button: 'right' }); await p.locator('.sheet').getByText('Delete').click(); await p.getByText('No notes here yet.').waitFor();
    await back(); await tap('Menu and filter'); await p.locator('.sheet').getByText('Recently deleted').click(); await shot('14-trash');
    await p.locator('.tr1').click(); await p.locator('.sheet').getByText('Restore').click(); await p.getByText('No deleted notes.').waitFor();
    await back();
  });
  await step('an empty note is not kept', async () => { const n = await p.locator('.card').count(); await tap('New note'); await back(); assert.equal(await p.locator('.card').count(), n); });
  await step('starter from a new note', async () => { await tap('New note'); await tap('Recipes'); assert.equal((await body())[0][1], 'What you need'); await tool('Undo'); await back(); });
  await step('backup, erase, restore', async () => {
    const n = await p.locator('.card').count();
    await tap('Menu and filter'); await p.locator('.sheet').getByText('Settings').click(); await shot('15-settings');
    const [d] = await Promise.all([p.waitForEvent('download'), p.getByText('Save a backup', { exact: true }).click()]); const file = await d.path();
    await p.getByRole('tab', { name: 'Advanced' }).click(); await shot('16-advanced');
    await p.getByText('Delete all notes', { exact: true }).click(); await tap('Delete everything'); await p.getByText('Write your first note').waitFor(); await shot('17-empty');
    await p.goto(url + '#/settings'); await p.reload();
    // A backup from a stranger must not run code.
    const evil = JSON.parse(await readFile(file)); evil.notes.push({ id: 'evil', title: '<img src=x onerror=alert(1)>', updated: 1, cover: 'art:"><script>', blocks: [{ t: 'text', h: '<img src=x onerror=alert(1)><b onclick=alert(1)>hi</b>' }, { t: 'draw', d: { s: [{ k: 'pen', c: '"><script>', p: [1, 2, 'x', 4] }] } }] });
    const c = p.waitForEvent('filechooser'); await p.getByText('Restore a backup', { exact: true }).click();
    await (await c).setFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(evil)) });
    await p.getByText(/notes restored/).waitFor(); await p.goto(url + '#/n/evil'); await p.reload();
    assert.equal(await p.locator('.body').evaluate(e => e.querySelector('.b').innerHTML), '<b>hi</b>');
    await p.goto(url + '#/'); await p.reload(); assert.equal(await p.locator('.card').count(), n + 1);
    await p.locator('.card', { hasText: 'Japan plan' }).click(); await p.locator('.b[data-t=photo] img[src^=blob]').waitFor(); await p.locator('audio[src^=blob]').waitFor();
  });
  await step('wide screen and Indonesian', async () => {
    await p.setViewportSize({ width: 1280, height: 800 }); await shot('18-wide');
    await p.goto(url + '#/settings'); await tap('Indonesia'); await p.setViewportSize({ width: 390, height: 800 }); await shot('19-indonesian');
  });
  assert.deepEqual(problems, []);
  console.log('all good');
} finally { await browser.close(); server.close(); }
