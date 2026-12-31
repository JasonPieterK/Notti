// Checks Text from photo with a stand-in for the Android reader. Run: node ocr.test.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname } from 'node:path';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('./web/', import.meta.url);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html';
  try { const b = await readFile(new URL(p, root)); r.writeHead(200, { 'content-type': types[extname(p)] }).end(b); } catch { r.writeHead(404).end(); }
}).listen(0);
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox', '--no-zygote'] } : {});
const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, locale: 'en-US', reducedMotion: 'reduce' });
// Only what the page calls on the way to the reader. `found` is what the phone would read.
await ctx.addInitScript(() => {
  window.found = 'Milk 2\n\n<b>Eggs</b> & bread';
  window.Android = new Proxy({
    systemDark: () => false, keepList: () => '[]', keepRead: () => null, keepPart: () => true, keepSave: () => true,
    readText: (picture, id) => { window.sent = picture.slice(0, 8); setTimeout(() => textRead(id, window.found), 50); },
  }, { get: (o, k) => o[k] || (() => {}) });
});
const p = await ctx.newPage(), problems = [];
p.setDefaultTimeout(6000);
p.on('pageerror', e => problems.push(e.stack)); p.on('console', m => m.type() === 'error' && problems.push(m.text()));
const tap = name => p.getByRole('button', { name, exact: true }).click();
const pick = async () => {
  await p.locator('.bar').getByRole('button', { name: 'Add to this note', exact: true }).click();
  await p.locator('.sheet [data-l=all]').click();
  const chooser = p.waitForEvent('filechooser');
  await p.locator('.sheet').getByText('Text from photo', { exact: true }).click();
  await (await chooser).setFiles(new URL('art/cat.webp', root).pathname);
};
const body = () => p.locator('.body > .b').evaluateAll(l => l.map(b => b.innerText.trim()).filter(Boolean));
try {
  await p.goto(`http://localhost:${server.address().port}/`);
  await tap('Get started');
  await tap('Skip');
  await p.locator('.home .top').waitFor();
  await p.goto(p.url().split('#')[0] + '#/'); await p.reload();
  await p.locator('.dock').getByRole('button', { name: 'New page' }).click(); // a new, empty page
  await p.locator('.title').waitFor();
  await pick();
  const field = p.locator('.sheet textarea');
  await field.waitFor();
  assert.equal(await p.locator('#toast.on').count(), 0); // "Reading the photo" goes when the words arrive
  assert.equal(await field.inputValue(), 'Milk 2\n\n<b>Eggs</b> & bread');
  assert.ok(await p.evaluate(() => window.sent.length === 8));
  await field.fill('Milk 3\n\n<b>Eggs</b> & bread');
  await p.locator('.sheet .cta').click();
  await p.locator('.sheet').waitFor({ state: 'detached' });
  assert.deepEqual(await body(), ['Milk 3', '<b>Eggs</b> & bread']);
  await p.evaluate(() => { window.found = ''; });
  await pick();
  await p.getByText('No text found in the photo.').waitFor();
  assert.deepEqual(problems, []);
  console.log('ok   text from photo');
} finally {
  await browser.close();
  server.close();
}
