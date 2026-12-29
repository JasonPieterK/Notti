// Measures pictures per second on every screen, on a phone-size browser with the processor slowed down.
// Run: node app/speed.test.mjs [times slower, 8] [part 1|2|3, or 0 for all]. Run it alone: other work on the computer changes the numbers.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('./web/', import.meta.url), slow = +process.argv[2] || 8, part = +process.argv[3] || 0, MIN = slow > 4 ? 40 : 55; // a screen shows 60 at most
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html';
  try { const b = await readFile(new URL(p, root)); r.writeHead(200, { 'content-type': types[extname(p)] }).end(b); } catch { r.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2.625, hasTouch: true, isMobile: true, locale: 'en-US' });
ctx.setDefaultTimeout(5000);
const p = await ctx.newPage(), problems = [];
p.on('pageerror', e => problems.push(e.stack)); p.on('console', m => m.type() === 'error' && problems.push(m.text()));
const tap = name => p.locator('#app,#layer').getByRole('button', { name, exact: true }).first().click();
const rows = [];
/** Does something, then counts pictures for `ms`. The first gap is the wait after the touch; the rest is the movement. */
const measure = async (name, act, ms = 700) => {
  await p.waitForTimeout(350);
  await p.evaluate(() => { const s = window.speed = { at: [], live: [], on: true }; const f = t => { s.at.push(performance.now()); s.live.push(document.getAnimations().some(a => a.playState === 'running' && a.currentTime > 0 && a.effect.getTiming().iterations !== Infinity)); if (s.on) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await p.waitForTimeout(60);
  await act(); await p.waitForTimeout(ms);
  const { at, live } = await p.evaluate(() => { speed.on = false; return speed; });
  const gaps = at.slice(1).map((x, i) => x - at[i]), worst = Math.max(...gaps), i = gaps.indexOf(worst);
  const rest = gaps.filter((_, k) => k !== i), fps = 1000 * gaps.length / (at.at(-1) - at[0]), moving = 1000 * rest.length / rest.reduce((a, b) => a + b, 0);
  // Smooth: the longest wait between two pictures while something moves on the screen.
  const jump = Math.max(0, ...gaps.filter((_, k) => live[k] && live[k + 1]));
  if (process.env.GAPS) console.log('     ' + gaps.map((g, k) => (g > 22 ? Math.round(g) + (live[k] && live[k + 1] ? '*' : '') : live[k + 1] ? '-' : '.')).join(' '));
  rows.push({ name, fps, moving, worst, jump });
  console.log(`${fps < MIN ? 'SLOW' : 'ok  '} ${name.padEnd(34)} ${fps.toFixed(0).padStart(3)} fps   moving ${moving.toFixed(0).padStart(3)}   longest ${worst.toFixed(0).padStart(4)} ms   in movement ${jump.toFixed(0).padStart(4)} ms`);
};
const cdp = await ctx.newCDPSession(p), touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
const swipe = async (dx, dy, from = [200, 500], n = 30) => { await touch('touchStart', from); for (let i = 1; i <= n; i++) { await touch('touchMove', [from[0] + dx * i / n, from[1] + dy * i / n]); await p.waitForTimeout(8); } await touch('touchEnd'); };
const slower = x => cdp.send('Emulation.setCPUThrottlingRate', { rate: x });
const open = async h => { await slower(1); await p.goto(url + '#/' + h); await p.reload(); await p.waitForTimeout(700); await p.locator('#splash').waitFor({ state: 'detached' }); await slower(slow); };
const click = sel => p.evaluate(s => document.querySelector(s).click(), sel); // no waiting, so the count starts at the touch
const text = (sel, x) => p.evaluate(([s, x]) => [...document.querySelectorAll(s)].find(e => e.innerText.trim() === x || e.getAttribute('aria-label') === x).click(), [sel, x]);
const PARTS = {
  1: async () => {
    await open(''); await measure('Home: scroll', () => swipe(0, -400)); await p.evaluate(() => { document.querySelector('#home .scroll').scrollTop = 0; }); await measure('Home: fold a page', () => click('.phone .tr .tg')); await measure('Home: open a page', () => text('.phone .tr a', '📄\nLong page').catch(() => click('.phone .tr a')));
    await measure('Page: back', () => p.evaluate(() => history.back()));
    await open('n/long'); await measure('Page: scroll', () => swipe(0, -400)); await measure('Page: menu', () => text('.nav button', 'More')); await measure('Page: menu closes', () => p.evaluate(() => history.back()));
    await p.locator('.body .b').nth(3).click(); await measure('Page: typing', () => p.keyboard.type('some words to test the speed', { delay: 40 }), 200);
    await measure('Page: tick a to-do', async () => { const b = await p.locator('.b[data-t=todo]').nth(1).boundingBox(); await p.touchscreen.tap(b.x + 11, b.y + 14); });
    await open(''); await measure('New page', () => click('.dock .make')); await open(''); await measure('Workspace menu', () => click('.phone .space'));
    await open('inbox'); await measure('Inbox to Home', () => click('#rail [data-a=home]'));
  },
  2: async () => {
    await open('n/db'); await measure('Database: scroll', () => swipe(0, -400)); await measure('Database: scroll sideways', () => swipe(-250, 0, [320, 500]));
    for (const v of ['Board', 'Calendar', 'Table']) await measure('Database: ' + v, async () => { await click('[data-d=views]'); await p.waitForTimeout(350); await text('.sheet .pk', v); }, 1200);
    // Long lists build their rows on the way down: every row must be there at the end, in each view.
    await slower(1);
    for (const v of ['Table', 'Board']) {
      await click('[data-d=views]'); await p.waitForTimeout(350); await text('.sheet .pk', v); await p.waitForTimeout(350);
      for (let i = 0; i < 4; i++) { await p.waitForTimeout(350); await p.evaluate(() => { document.querySelector('.scroll').scrollTop = 1e6; }); }
      await p.waitForTimeout(200);
      assert.deepEqual(await p.evaluate(() => [document.querySelectorAll('.vbody [data-d=row]').length, document.querySelectorAll('.rest').length]), [200, 0], v + ' shows all rows at its end');
    }
    await open(''); await measure('Open the database', () => p.evaluate(() => { const a = document.createElement('a'); a.href = '#/n/db'; document.querySelector('#app').append(a); a.click(); }));
    await open(''); await measure('Templates: open', () => p.evaluate(() => { const a = document.createElement('a'); a.href = '#/templates'; document.querySelector('#app').append(a); a.click(); }));
    await measure('Templates: scroll', () => swipe(0, -400)); await measure('Templates: filter list', () => click('[data-filter]')); await measure('Templates: filter', () => click('.sheet [data-id=work]'));
    await open('search'); await measure('Search: typing', () => p.locator('.sf input').pressSequentially('page 1', { delay: 60 }), 400); await measure('Search: scroll', () => swipe(0, -400));
    await open(''); await measure('Settings: open', () => p.evaluate(() => { const a = document.createElement('a'); a.href = '#/settings'; document.querySelector('#app').append(a); a.click(); }));
    await measure('Settings: Appearance', () => click('.settings [data-id=look]')); await measure('Settings: dark', () => text('.ch .pk', 'Dark')); await measure('Settings: back', () => p.evaluate(() => history.back()));
    await open('trash'); await measure('Trash: scroll', () => swipe(0, -300));
  },
  3: async () => {
    await open(''); await measure('Graph: opens and settles', () => p.evaluate(() => { const a = document.createElement('a'); a.href = '#/graph'; document.querySelector('#app').append(a); a.click(); }), 2500);
    await measure('Graph: move', () => swipe(-120, -200)); await measure('Graph: pinch', async () => { await touch('touchStart', [170, 400], [220, 400]); for (let i = 1; i <= 30; i++) { await touch('touchMove', [170 - i * 4, 400], [220 + i * 4, 400]); await p.waitForTimeout(8); } await touch('touchEnd'); });
    await open('graph'); const s = await p.evaluate(() => { const c = document.querySelector('.gbox canvas'), r = c.getBoundingClientRect(), x = c.spot('p0'); return [x.x + r.left, x.y + r.top]; });
    await measure('Graph: drag a dot', () => swipe(60, 80, s)); await measure('Graph: choose a page', () => p.touchscreen.tap(...s)); await measure('Graph: options', () => click('[data-g=opts]')); await measure('Graph: hide names', () => click('[data-k=names]')); await measure('Graph: space', () => p.locator('[data-r=space]').fill('2'), 1500);
    await open('n/p1'); await measure('Graph: around a page', () => p.evaluate(() => { const a = document.createElement('a'); a.href = '#/graph/p1'; document.querySelector('#app').append(a); a.click(); }), 1500);
    // The first minutes: splash, Welcome, the questions
    await p.evaluate(async () => { const st = await import('./store.js'); st.prefs.intro = false; st.prefs.ob = null; await st.savePrefs(); });
    await p.goto('about:blank'); await p.goto(url, { waitUntil: 'commit' }); await p.locator('#splash .eyes').waitFor({ state: 'attached' }); await measure('Splash', async () => {}, 900);
    await p.locator('#splash').waitFor({ state: 'detached' }); await measure('Welcome', () => p.mouse.move(20, 700), 900); await measure('Introduction: next', () => text('button', 'Get started')); await p.locator('.nm').fill('Mia'); await measure('Introduction: book', () => text('button', 'Continue'));
    for (const id of ['book', 'todo', 'system', 'home']) { await p.locator(`.pick[data-id=${id}]`).click(); await p.locator('.ft .cta').click(); } await p.locator('.bt').fill('Salt'); await measure('Introduction: length', () => text('button', 'Continue'));
    await measure('Home builds itself', () => text('button', 'Create book'), 1800);
  },
};
try {
  await p.goto(url); await tap('Get started'); await tap('Skip'); await p.locator('.home .hi').waitFor();
  // A person who uses Notti a lot: 200 pages, a long page, a database with 200 rows.
  await p.evaluate(async () => {
    const st = await import('./store.js'), { makeDatabase, newRow } = await import('./dbview.js'), all = [], covers = ['trip', 'plant', 'cat', 'rain', 'recipe', 'study', 'idea', 'shopping'];
    const page = x => { const n = st.newNote({ blocks: [{ t: 'text', h: '' }], ...x }); all.push(st.saveNote(n)); return n; };
    for (let i = 0; i < 200; i++) page({ id: 'p' + i, title: 'Page ' + i, icon: ['📄', '🌱', '', '📚'][i % 4], cover: i % 5 ? '' : 'art:' + covers[i / 5 % 8], parent: i > 40 ? 'p' + (i % 40) : '', blocks: [{ t: 'text', h: `Some words about page ${i} ${i ? `<a data-note="p${Math.floor(i / 3)}">x</a>` : ''}` }, ...(i <= 40 ? [...Array(199 - 40)].map((_, k) => k + 41).filter(k => k % 40 === i).map(k => ({ t: 'page', n: 'p' + k })) : []), { t: 'text', h: '' }] });
    const T = ['h', 'text', 'todo', 'ul', 'callout', 'text', 'ol', 'todo'];
    page({ id: 'long', title: 'Long page', icon: '📄', cover: 'art:trip', blocks: [...Array(200)].map((_, i) => ({ t: T[i % 8], h: `Line ${i} with enough words to fill more than one row on a phone screen` })) });
    const db = page({ id: 'db', title: 'Big database', icon: '✅' }); makeDatabase(db, 'tasks'); const by = k => db.db.props.find(q => q.type === k), day = k => new Date(Date.now() + k * 864e5).toISOString().slice(0, 10);
    for (let i = 0; i < 200; i++) { const r = newRow(db, { title: 'Task ' + i, vals: { [by('status').id]: by('status').options[i % 3].id, [by('date').id]: { s: day(i % 30 - 10) } } }); all.push(st.saveNote(r)); }
    all.push(st.saveNote(db)); for (let i = 0; i < 60; i++) page({ title: 'Old ' + i, deleted: Date.now() });
    st.prefs.open = ['p1', 'p2']; await Promise.all(all); await st.savePrefs();
  });
  for (const k of [1, 2, 3]) if (!part || part === k) await PARTS[k]();
  const bad = rows.filter(r => r.fps < MIN);
  console.log(`longest wait in movement ${Math.max(...rows.map(r => r.jump)).toFixed(0)} ms`);
  console.log(bad.length ? `${bad.length} of ${rows.length} under ${MIN} fps` : `all ${rows.length} at ${MIN} fps or more, processor ${slow} times slower`);
  assert.deepEqual(problems, []); assert.equal(bad.length, 0);
} finally { await browser.close(); server.close(); }
