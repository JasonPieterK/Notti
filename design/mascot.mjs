// Draws the mascot mockup. Run: node design/mascot.mjs  (writes mascot.html and mascot.png beside it)
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const BODY = 'M44 24H124A104 104 0 0 1 228 128V212A20 20 0 0 1 208 232H176A20 20 0 0 1 156 212V188A28 28 0 0 0 100 188V212A20 20 0 0 1 80 232H48A20 20 0 0 1 28 212V40A16 16 0 0 1 44 24Z';
const eye = (x, y = 100, w = 31, h = 56) => `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${w / 2}"/>`;
const star = (x, y, r = 15) => `<path class="star" d="M${x} ${y - r}Q${x + 3} ${y - 3} ${x + r} ${y}Q${x + 3} ${y + 3} ${x} ${y + r}Q${x - 3} ${y + 3} ${x - r} ${y}Q${x - 3} ${y - 3} ${x} ${y - r}Z"/>`;
const curve = x => `<path d="M${x - 15} 108Q${x} 76 ${x + 15} 108" fill="none" stroke="var(--eye)" stroke-width="13" stroke-linecap="round"/>`;
const EYES = {
  normal: eye(126) + eye(178),
  blink: eye(126, 104, 33, 9) + eye(178, 104, 33, 9),
  twinkle: eye(126) + eye(178) + `<g fill="var(--fur)">${star(126, 90)}${star(178, 90)}</g>`,
  look: eye(140, 108) + eye(192, 108),
  happy: curve(126) + curve(178),
  sleepy: [126, 178].map(x => `<path d="M${x - 16} 100H${x + 16}V106A16 16 0 0 1 ${x - 16} 106Z"/>`).join(''),
  curious: eye(126, 104, 27, 46) + eye(178, 96, 40, 72),
};
const mascot = (mood = 'normal', size = 96, cls = '') => `<svg class="m ${cls}" width="${size}" height="${size}" viewBox="0 0 256 256" aria-hidden="true"><path fill="var(--fur)" d="${BODY}"/><g class="eyes" fill="var(--eye)">${EYES[mood]}</g></svg>`;

const phone = (title, inner, dark) => `<figure><div class="phone ${dark ? 'dark' : ''}">${inner}</div><figcaption>${title}</figcaption></figure>`;
const screens = dark => [
  phone('Welcome: looks at the button', `<h3>Write it down.<br>Find it later.</h3><div class="mid">${mascot('look', 120)}</div><div class="btn">Get started</div>`, dark),
  phone('First note saved: hops, twinkles', `<h3>Weekly shopping</h3><p>Eggs and shallots</p><div class="mid">${mascot('twinkle', 112, 'hop')}<small>Saved. Your first page.</small></div>`, dark),
  phone('No pages yet: peeks', `<h3>Home</h3><p>No pages yet.</p><div class="peek">${mascot('look', 150)}</div><div class="btn">New page</div>`, dark),
  phone('Search finds nothing', `<div class="field">tokio</div><div class="mid">${mascot('curious', 110)}<small>Nothing called “tokio”.</small></div>`, dark),
  phone('Trash is empty', `<h3>Trash</h3><div class="mid">${mascot('sleepy', 110)}<small>Nothing deleted.</small></div>`, dark),
].join('');
const moods = [['normal', 'Normal'], ['blink', 'Blink'], ['twinkle', 'Twinkle'], ['look', 'Look'], ['happy', 'Happy'], ['sleepy', 'Sleepy'], ['curious', 'Curious']];

const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Notti mascot mockup</title>
<style>
:root{--paper:#fff;--ink:#111;--soft:#666;--line:#e6e6e6;--fur:#111;--eye:#fff}
.dark{--paper:#000;--ink:#f2f2f2;--soft:#a6a6a6;--line:#2a2a2a;--fur:#f2f2f2;--eye:#000}
*{box-sizing:border-box;margin:0}body{font:15px/1.45 system-ui,sans-serif;background:#f4f4f4;color:#111;padding:28px}
h1{font-size:22px}h2{font-size:14px;color:#666;margin:28px 0 12px}h3{font-size:21px;line-height:1.15;letter-spacing:-.02em}
.row{display:flex;flex-wrap:wrap;gap:16px}figure{text-align:center}figcaption{font-size:13px;color:#555;margin-top:8px;max-width:200px}
.tile{width:132px;height:132px;border-radius:14px;background:var(--paper);display:grid;place-items:center;border:1px solid var(--line)}
.phone{width:200px;height:380px;border-radius:24px;border:1px solid var(--line);background:var(--paper);color:var(--ink);padding:22px 16px;display:flex;flex-direction:column;gap:10px;text-align:left;overflow:hidden;position:relative}
.phone p,.phone small{color:var(--soft);font-size:13px}.mid{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center}
.btn{background:var(--ink);color:var(--paper);border-radius:10px;text-align:center;padding:11px;font-weight:600;font-size:14px;margin-top:auto;position:relative}
.field{border:1px solid var(--line);border-radius:10px;padding:9px 12px}.peek{position:absolute;bottom:14px;right:10px;transform:rotate(-8deg)}
.live .eyes{transform-origin:128px 100px;animation:blink 4.6s infinite}
@keyframes blink{0%,94%,100%{transform:scaleY(1)}96.5%{transform:scaleY(.12)}}
.live .star{transform-box:fill-box;transform-origin:center;animation:twinkle 2.4s ease-in-out infinite}
@keyframes twinkle{0%,45%,100%{transform:scale(0) rotate(0)}65%{transform:scale(1.15) rotate(45deg)}85%{transform:scale(0) rotate(90deg)}}
.hop{animation:hop 2.4s cubic-bezier(.23,1,.32,1) infinite}
@keyframes hop{0%,50%,80%,100%{transform:translateY(0)}65%{transform:translateY(-16px)}}
@media(prefers-reduced-motion:reduce){.live .eyes,.live .star,.hop{animation:none}}
</style>
<h1>Notti, the mascot</h1>
<h2>Moving preview: blink and twinkle</h2>
<div class="row"><figure><div class="tile live">${mascot('normal', 96)}</div><figcaption>Blink, every 4.6 s</figcaption></figure><figure><div class="tile live">${mascot('twinkle', 96)}</div><figcaption>Twinkle, good moments only</figcaption></figure><figure><div class="tile dark live">${mascot('twinkle', 96, 'hop')}</div><figcaption>Hop, dark mode</figcaption></figure></div>
<h2>Eyes: light</h2><div class="row">${moods.map(([k, n]) => `<figure><div class="tile">${mascot(k)}</div><figcaption>${n}</figcaption></figure>`).join('')}</div>
<h2>Eyes: dark</h2><div class="row">${moods.map(([k, n]) => `<figure><div class="tile dark">${mascot(k)}</div><figcaption>${n}</figcaption></figure>`).join('')}</div>
<h2>In the app</h2><div class="row">${screens(false)}</div><h2></h2><div class="row">${screens(true)}</div>`;

const here = new URL('.', import.meta.url).pathname;
writeFileSync(here + 'mascot.html', html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1150, height: 900 }, reducedMotion: 'reduce', deviceScaleFactor: 2 });
await page.setContent(html);
await page.screenshot({ path: here + 'mascot.png', fullPage: true });
await browser.close();
