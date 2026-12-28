// Checks the movement: splash, slides, lists, to-dos, sheets. Run: node app/motion.test.mjs [folder for screenshots]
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
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, locale: 'en-US' });
ctx.setDefaultTimeout(5000);
const p = await ctx.newPage(), problems = [];
p.on('pageerror', e => problems.push(e.stack)); p.on('console', m => m.type() === 'error' && problems.push(m.text()));
const shot = async n => { if (shots) await p.screenshot({ path: `${shots}/${n}.png` }); };
const tap = name => p.locator('#app,#layer').getByRole('button', { name, exact: true }).click();
const ghosts = () => p.locator('.ghost').count();
/** Clicks and counts, in the same moment, what moves. */
const moving = sel => p.evaluate(s => { const b = document.querySelector(s); b.click(); return { all: document.getAnimations().filter(a => !(a instanceof CSSTransition) && !(a instanceof CSSAnimation)).length, ghosts: document.querySelectorAll('.ghost').length }; }, sel);
const step = async (name, f) => { try { await f(); console.log('ok  ', name); } catch (e) { await shot('FAIL-motion'); console.error('FAIL', name); console.error(e.message, problems.join('\n')); throw e; } };
try {
  await step('splash: awake, then walks to Welcome', async () => {
    await p.goto(url, { waitUntil: 'commit' }); await p.locator('#splash .look').waitFor({ state: 'attached' }); await p.waitForTimeout(550); await shot('m1-splash');
    await p.locator('#splash').waitFor({ state: 'detached' }); await p.waitForTimeout(300); await shot('m2-welcome');
    // The eyes follow a finger, and a touch makes it hop.
    await p.mouse.move(20, 780); await p.waitForTimeout(300);
    assert.match(await p.locator('.yb .look').getAttribute('style'), /translate\(-\d/);
    assert.ok((await p.evaluate(() => { const m = document.querySelector('.yb .masc'); m.dispatchEvent(new MouseEvent('click', { bubbles: true })); return m.getAnimations().length; })) > 0);
  });
  await step('introduction and Home builds itself', async () => {
    await tap('Get started'); await p.locator('.nm').fill('Mia'); await tap('Continue'); await tap('Study'); await tap('Continue'); await tap('Biology'); await tap('Continue'); await tap('Tomato'); await p.waitForTimeout(350); await shot('m3-look'); await tap('Continue'); await tap('Continue'); await p.locator('.wr').fill('Call Ana'); await tap('Save note');
    await p.locator('.born').waitFor(); await p.waitForTimeout(550); await shot('m4-born-half'); await p.waitForTimeout(1300); await shot('m5-born');
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('.home [data-key]')].filter(x => x.offsetWidth && getComputedStyle(x).opacity !== '1').length), 0);
  });
  await step('pages slide, both ways', async () => {
    const m = await moving('.phone .tr a'); assert.ok(m.all >= 2 && m.ghosts === 0, JSON.stringify(m)); // Home itself moves, no copy await p.waitForTimeout(120); await shot('m6-forward'); await p.waitForTimeout(300); assert.equal(await ghosts(), 0);
    await p.evaluate(() => history.back()); await p.locator('.ghost').waitFor({ state: 'attached' }); await p.waitForTimeout(60); await shot('m7-back'); await p.waitForTimeout(350); assert.equal(await ghosts(), 0); await p.locator('.home').waitFor();
  });
  await step('list rows glide', async () => {
    const m = await moving('.phone .tr .tg'); assert.ok(m.all >= 2 && m.ghosts >= 1, JSON.stringify(m)); await p.waitForTimeout(300); assert.equal(await ghosts(), 0);
    const o = await moving('.phone .tr .tg'); assert.ok(o.all >= 2);
  });
  await step('a long page: leaving or typing during the slide loses nothing', async () => {
    await p.evaluate(async () => { const st = await import('./store.js'); await st.saveNote(st.newNote({ id: 'long', title: 'Long', blocks: Array.from({ length: 80 }, (_, i) => ({ t: 'text', h: 'Line ' + i })) })); });
    const go = () => p.evaluate(() => { const a = document.createElement('a'); a.href = '#/n/long'; document.querySelector('#app').append(a); a.click(); a.remove(); });
    const has = () => p.evaluate(async () => { const b = (await import('./store.js')).notes.get('long').blocks; return [b.length, b[1].h, b[79].h].join(); });
    await go(); assert.ok(await p.locator('.body .b').count() < 80); await p.evaluate(() => history.back()); await p.waitForTimeout(800); assert.equal(await has(), '80,Line 1,Line 79');
    await go(); await p.locator('.body .b').nth(1).click(); await p.keyboard.press('End'); await p.keyboard.type(' new'); await p.evaluate(() => history.back()); await p.waitForTimeout(800); assert.equal(await has(), '80,Line 1 new,Line 79');
  });
  await step('sheet closes with a slide and with a pull', async () => {
    await tap('Workspace menu'); await p.waitForTimeout(400);
    const pull = async (by, ms) => { const c = await ctx.newCDPSession(p), y = 500; const send = (type, at) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 200, y: at }] }); const top = (await p.locator('.sheet').boundingBox()).y + 20; await send('touchStart', top); for (let i = 1; i <= 8; i++) { await send('touchMove', top + by * i / 8); await p.waitForTimeout(ms / 8); } await send('touchEnd'); };
    await pull(20, 300); await p.waitForTimeout(350); assert.equal(await p.locator('#layer .sheet').count(), 1, 'a small pull springs back');
    await pull(260, 160); await p.locator('#layer .sheet').waitFor({ state: 'detached' }); await p.waitForTimeout(300); assert.equal(await ghosts(), 0);
  });
  await step('to-do and toggle', async () => {
    await p.locator('.dock').getByRole('button', { name: 'New page' }).click(); await p.keyboard.type('List'); await p.keyboard.press('Enter');
    await p.keyboard.type('[] A long to-do that needs more than one line on a phone'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.keyboard.type('> Fold'); await p.keyboard.press('Enter'); await p.keyboard.type('inside'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.keyboard.type('after');
    assert.equal(await p.evaluate(() => document.getAnimations().filter(a => a.effect.target.closest?.('.body')).length), 0, 'typing moves nothing');
    const b = await p.locator('.b[data-t=todo]').boundingBox(); await p.mouse.click(b.x + 11, b.y + 16); await p.waitForTimeout(130); await shot('m8-tick'); assert.ok(await p.locator('.strikes i').count() >= 2);
    await p.waitForTimeout(500); assert.equal(await p.locator('.strikes').count(), 0); assert.equal(await p.locator('.b[data-done]').count(), 1); await shot('m9-ticked');
    const f = await p.locator('.b[data-t=toggle]').boundingBox(); await p.mouse.click(f.x + 11, f.y + 16); assert.equal(await p.locator('.b.hid').count(), 1);
    await p.waitForTimeout(400); await p.reload(); await p.locator('.b[data-done]').waitFor(); // the page itself is saved clean
    assert.equal(await p.locator('.body .strikes, .body .ticking').count(), 0);
  });
  await step('opens with the splash, a touch skips it', async () => {
    await p.goto('about:blank'); const at = Date.now(); await p.goto(url, { waitUntil: 'commit' }); await p.locator('#splash .look').waitFor({ state: 'attached' }); await p.mouse.click(200, 400); await p.waitForTimeout(80); await p.mouse.click(200, 400); await p.locator('.home').waitFor(); await p.locator('#splash').waitFor({ state: 'detached' }); console.log('     open after a skip:', Date.now() - at, 'ms');
  });
  assert.deepEqual(problems, []);
  console.log('movement ok');
} finally { await browser.close(); server.close(); }
