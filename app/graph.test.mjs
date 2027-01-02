// Checks the graph: lines, touch, one page, options, many pages. Run: node app/graph.test.mjs [folder for screenshots]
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
const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, locale: 'en-US', deviceScaleFactor: 2 });
ctx.setDefaultTimeout(5000);
const p = await ctx.newPage(), problems = [];
p.on('pageerror', e => problems.push(e.stack)); p.on('console', m => m.type() === 'error' && problems.push(m.text()));
const shot = async n => { if (shots) await p.screenshot({ path: `${shots}/${n}.png` }); };
const tap = name => p.locator('#app,#layer').getByRole('button', { name, exact: true }).click();
const step = async (name, f) => { try { await f(); console.log('ok  ', name); } catch (e) { await shot('FAIL-graph').catch(() => {}); console.error('FAIL', name); console.error(e.message, problems.join('\n')); throw e; } };
const calm = async () => { // the dots settle, then stop: at most 6 seconds
  await p.waitForTimeout(1800);
  for (let i = 0, was; i < 10; i++) { const now = await picture(); if (now === was) return; was = now; await p.waitForTimeout(400); }
};
const spot = id => p.evaluate(x => { const c = document.querySelector('#app .gbox canvas'), r = c.getBoundingClientRect(), s = c.spot(x); return s && { x: s.x + r.left, y: s.y + r.top }; }, id);
const touch = async id => { const s = await spot(id); await p.touchscreen.tap(s.x, s.y); await p.waitForTimeout(250); };
const label = () => p.locator('#app .gbox canvas').getAttribute('aria-label');
const picture = () => p.evaluate(() => { let n = 0; for (const c of document.querySelector('#app .gbox canvas').toDataURL()) n = (n * 31 + c.charCodeAt(0)) | 0; return n; }); // a short number for what is drawn
try {
  await step('an empty graph says what it is for', async () => {
    await p.goto(url); await tap('Get started'); await tap('Skip'); await p.locator('.home .top').waitFor(); await p.waitForTimeout(500);
    await p.evaluate(async () => { const st = await import('./store.js'); for (const n of [...st.notes.values()]) await st.erase(n.id); }); // without the starter pages
    await p.reload(); await tap('Workspace menu'); await p.locator('.sheet').getByText('Graph', { exact: true }).click(); await p.getByText('Your pages show here as dots').waitFor(); await p.waitForTimeout(400); await shot('g0-empty');
  });
  await step('pages and lines', async () => {
    await p.evaluate(async () => {
      const st = await import('./store.js'), { makeDatabase, newRow } = await import('./dbview.js');
      const to = id => `<a data-note="${id}" contenteditable="false">${id}</a>`;
      const page = (id, title, icon, parent = '', links = [], kids = []) => st.saveNote(st.newNote({ id, title, icon, parent, blocks: [{ t: 'text', h: 'See ' + links.map(to).join(' ') }, ...kids.map(n => ({ t: 'page', n })), { t: 'text', h: '' }] }));
      await page('work', 'Work', '💼', '', [], ['tasks', 'meet', 'team']); await page('meet', 'Monday meeting', '💬', 'work', ['tasks', 'team', 'ideas']); await page('team', 'Team', '👋', 'work');
      await page('study', 'Study', '📚', '', [], ['bio', 'chem', 'exam']); await page('bio', 'Biology', '🧬', 'study', ['chem', 'exam']); await page('chem', 'Chemistry', '🧪', 'study', ['exam']); await page('exam', 'Exam plan', '📝', 'study', ['week']);
      await page('home', 'Home', '🏠', '', [], ['recipe', 'shop']); await page('recipe', 'Nasi goreng', '🍳', 'home', ['shop']); await page('shop', 'Weekly shopping', '🛒', 'home', ['week']);
      await page('week', 'Weekly plan', '🗓️', '', ['trip', 'meet']); await page('trip', 'Kyoto in April', '✈️', '', ['pack', 'money']); await page('pack', 'Packing list', '🧳', '', ['shop']); await page('money', 'Money', '💰'); await page('ideas', 'Ideas', '', '', ['trip']); await page('alone', 'A page <b> with a very long name that has no end', '');
      const db = st.newNote({ id: 'tasks', title: 'Launch tasks', icon: '✅', parent: 'work' }); makeDatabase(db, 'tasks');
      db.db.props.push({ id: 'rel', name: 'Trip', type: 'relation', db: 'trip' });
      for (const title of ['Write the email', 'Call the printer', 'Book the venue']) { const r = newRow(db, { title, vals: { rel: ['money'] } }); st.saveNote(r); }
      await st.saveNote(db); await new Promise(r => setTimeout(r, 300));
    });
    await p.goto(url + '#/graph'); await p.reload(); await p.locator('#app .gbox canvas').waitFor();
    assert.equal(await label(), '17 pages, 23 connections');
    await calm(); await shot('g1-all');
    const a = await picture(); await p.waitForTimeout(300); assert.equal(await picture(), a, 'the graph stops moving');
  });
  await step('a tap lights the links, a second tap opens, Back finds the same graph', async () => {
    await touch('trip'); await p.locator('#app .gcard b', { hasText: 'Kyoto in April' }).waitFor(); await p.getByText('4 connections', { exact: true }).waitFor(); await p.waitForTimeout(400); await shot('g2-chosen');
    const was = await spot('trip'); await touch('trip'); await p.locator('#app .title').waitFor(); assert.equal(await p.locator('#app .title').inputValue(), 'Kyoto in April');
    await p.goBack(); await p.locator('#app .gcard b', { hasText: 'Kyoto' }).waitFor(); await p.waitForTimeout(400); const now = await spot('trip'); assert.ok(Math.hypot(now.x - was.x, now.y - was.y) < 2);
    await p.locator('#app .gcard').getByText('Open').click(); await p.locator('#app .title').waitFor(); await p.goBack(); await p.waitForTimeout(400);
  });
  await step('drag a dot, move the graph, pinch, show everything', async () => {
    const cdp = await ctx.newCDPSession(p), send = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    let s = await spot('alone'); await send('touchStart', [s.x, s.y]); for (let i = 1; i < 9; i++) await send('touchMove', [s.x + (200 - s.x) * i / 8, s.y + (400 - s.y) * i / 8]);
    await p.waitForTimeout(100); const now = await spot('alone'); assert.ok(Math.hypot(now.x - 200, now.y - 400) < 12, 'the dot follows the finger'); await send('touchEnd');
    await calm();
    const wide = async () => { const a = await spot('trip'), b = await spot('bio'); return Math.hypot(a.x - b.x, a.y - b.y); }, before = await wide();
    await send('touchStart', [170, 300], [220, 300]); for (let i = 1; i < 9; i++) await send('touchMove', [170 - i * 10, 300], [220 + i * 10, 300]); await p.waitForTimeout(100); await send('touchEnd');
    const ratio = await wide() / before; assert.ok(ratio > 3 && ratio < 5, 'two fingers zoom: ' + ratio);
    assert.equal(await p.locator('#app .gbox').count(), 1); await p.waitForTimeout(200); await shot('g3-zoom');
    await tap('Show everything'); await p.waitForTimeout(200);
    for (const id of ['trip', 'bio', 'alone', 'shop']) { const x = await spot(id); assert.ok(x.x > 0 && x.x < 390 && x.y > 60 && x.y < 800, id); }
  });
  const chipOn = name => p.locator('#layer .gsheet').getByRole('button', { name, exact: true });
  const flip = name => chipOn(name).click();
  await step('options: each one changes the picture, and stays', async () => {
    await p.locator('#app .gbox canvas').click({ position: { x: 5, y: 5 } }); await p.mouse.move(200, 300); await p.mouse.wheel(0, -300); await p.waitForTimeout(200); const mine = await spot('trip'); await tap('Graph options'); await p.waitForTimeout(700); await shot('o1-sheet');
    const low = (await p.locator('.gsheet').boundingBox()).y; let free = 0; for (const id of ['work', 'meet', 'team', 'week', 'trip', 'bio', 'exam', 'shop', 'tasks']) { const s = await spot(id); free += s.y > 64 && s.y < low && s.x > 0 && s.x < 390; } assert.ok(free >= 4, 'pages in view above the sheet: ' + free);
    await p.goBack(); await p.waitForTimeout(800); const again = await spot('trip'); assert.ok(Math.hypot(again.x - mine.x, again.y - mine.y) < 2, 'your own zoom comes back'); await tap('Graph options'); await p.waitForTimeout(700);
    for (const name of ['Icons', 'Names', 'Circles', 'Links', 'Pages inside']) {
      const was = await picture(); assert.equal(await chipOn(name).getAttribute('aria-pressed'), 'true');
      await flip(name); await p.waitForTimeout(700); assert.notEqual(await picture(), was, name); assert.equal(await chipOn(name).getAttribute('aria-pressed'), 'false');
      await flip(name); await p.waitForTimeout(700); assert.equal(await picture(), was, name + ' comes back');
    }
    for (const [group, name] of [['Dot size', 'Large'], ['Name size', 'Large'], ['Colour', 'By group'], ['Space', 'Wide']]) { const was = await picture(); if (name === 'By group') await p.getByRole('group', { name: group }).getByRole('button', { name }).click(); else await p.getByRole('slider', { name: group }).fill('2'); await p.waitForTimeout(150); assert.notEqual(await picture(), was, group); }
    await flip('Database rows'); assert.equal(await label(), '20 pages, 29 connections'); await flip('Pages with no links'); assert.equal(await label(), '19 pages, 29 connections'); await calm(); await shot('o2-changed');
    await p.goBack(); await p.waitForTimeout(400); await p.reload(); await p.locator('#app .gbox').waitFor(); assert.equal(await label(), '19 pages, 29 connections'); await calm(); await shot('o3-kept');
    await tap('Graph options'); await flip('Reset'); assert.equal(await label(), '17 pages, 23 connections'); assert.equal(await chipOn('Database rows').getAttribute('aria-pressed'), 'false');
    for (const [file, ...names] of [['o4-names', 'Icons', 'Circles'], ['o5-icons', 'Icons', 'Names'], ['o6-bare', 'Icons']]) { for (const x of names) await flip(x); await p.goBack(); await calm(); await touch('trip'); await p.locator('#app .gcard b', { hasText: 'Kyoto' }).waitFor(); await p.waitForTimeout(400); await shot(file); await p.locator('#app .gbox canvas').click({ position: { x: 5, y: 5 } }); await tap('Graph options'); }
    await flip('Reset'); await p.getByRole('group', { name: 'Colour' }).getByRole('button', { name: 'By group' }).click(); await p.goBack(); await calm(); await shot('o7-groups'); await tap('Graph options'); await flip('Reset'); await p.goBack(); await p.waitForTimeout(400);
  });
  await step('around one page, from its menu', async () => {
    await p.goto(url + '#/n/trip'); await p.locator('#app .title').waitFor(); await tap('More'); await p.locator('.sheet summary', { hasText: 'Page' }).click(); await p.locator('.sheet').getByText('Show in graph').click(); await p.locator('#app .gbox').waitFor();
    assert.equal(await label(), '5 pages, 4 connections'); await calm(); await shot('g5-one');
    await p.locator('.gchips .pk').click(); assert.equal(await label(), '17 pages, 23 connections'); await calm(); await shot('g6-one-all');
    await p.goBack(); await p.locator('#app .title').waitFor(); assert.equal(await p.locator('#app .title').inputValue(), 'Kyoto in April');
  });
  await step('keyboard and screen reader list', async () => {
    await p.goto(url + '#/graph'); await p.locator('#app .glist button').first().waitFor({ state: 'attached' }); assert.equal(await p.locator('#app .glist button').count(), 17);
    await p.locator('#app .glist button', { hasText: 'Biology' }).focus(); await p.locator('#app .gcard b', { hasText: 'Biology' }).waitFor(); await p.keyboard.press('Enter'); await p.locator('#app .title').waitFor(); assert.equal(await p.locator('#app .title').inputValue(), 'Biology');
  });
  await step('dark, a colour, a wide screen, Indonesian', async () => {
    const set = x => p.evaluate(async x => { const st = await import('./store.js'); Object.assign(st.prefs, x); await st.savePrefs(); }, x);
    await set({ theme: 'dark' }); await p.goto(url + '#/graph/trip/all'); await p.reload(); await p.locator('#app .gbox').waitFor(); await tap('Graph options'); await p.getByRole('group', { name: 'Colour' }).getByRole('button', { name: 'By group' }).click(); await p.goBack(); await calm(); await shot('g7-dark');
    await set({ theme: 'light', accent: 'egg', lang: 'id' }); await p.setViewportSize({ width: 320, height: 640 }); await p.reload(); await p.locator('#app .gbox').waitFor(); await calm(); await shot('g8-small'); await tap('Opsi grafik'); await p.waitForTimeout(400); await shot('o9-small'); await p.goBack(); await p.waitForTimeout(400);
    await set({ accent: '', lang: 'en' }); await p.setViewportSize({ width: 1280, height: 800 }); await p.reload(); await p.locator('#app .gbox').waitFor(); await calm(); await shot('g9-wide'); await tap('Graph options'); await p.getByRole('group', { name: 'Colour' }).getByRole('button', { name: 'By group' }).click(); await p.waitForTimeout(400); await shot('o8-wide'); await p.goBack();
  });
  await step('600 pages stay quick', async () => {
    await p.setViewportSize({ width: 390, height: 800 });
    await p.evaluate(async () => { const st = await import('./store.js'); for (let i = 0; i < 600; i++) st.notes.set('x' + i, st.newNote({ id: 'x' + i, title: 'Page ' + i, icon: i % 3 ? '' : '🌱', blocks: [{ t: 'text', h: i ? `<a data-note="x${Math.floor(i / 4)}">a</a>` : '' }] })); location.hash = '#/graph'; });
    await p.locator('#app .gbox').waitFor(); assert.match(await label(), /^617 pages/);
    const ms = await p.evaluate(() => new Promise(r => { let n = 0; const s = performance.now(), f = () => ++n < 40 ? requestAnimationFrame(f) : r((performance.now() - s) / 40); requestAnimationFrame(f); }));
    console.log('     ms for each picture:', Math.round(ms)); assert.ok(ms < 60, 'too slow: ' + ms); await calm(); await p.waitForTimeout(2500); await shot('g10-many');
  });
  assert.deepEqual(problems, []);
  console.log('graph ok');
} finally { await browser.close(); server.close(); }
