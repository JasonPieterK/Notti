// Writes the copy of web/ that goes into the APK: the same app in JavaScript and styles that WebView 69 can read.
import { build, transform } from 'esbuild';
import { cp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const from = fileURLToPath(new URL('./web/', import.meta.url)), to = fileURLToPath(new URL('./android/app/build/web/', import.meta.url));
await rm(to, { recursive: true, force: true });
await cp(from, to, { recursive: true });
const target = 'chrome69';
await build({ entryPoints: (await readdir(from)).filter(f => f.endsWith('.js')).map(f => from + f), outdir: to, format: 'esm', target, charset: 'utf8', allowOverwrite: true, logLevel: 'warning' });
await cp(fileURLToPath(new URL('./old/old.js', import.meta.url)), to + 'old.js');

let { code: css } = await transform(await readFile(from + 'style.css', 'utf8'), { loader: 'css', target });
// min(), max() and clamp() are new: a plain value goes first, and newer phones use the line after it.
const plain = value => {
  for (let i; (i = value.search(/(?<![a-z-])(min|max|clamp)\(/)) >= 0;) {
    const name = /^[a-z]+/.exec(value.slice(i))[0], args = [''];
    let deep = 0, at = i + name.length + 1;
    for (; deep || value[at] !== ')'; at++) {
      const c = value[at];
      if (c === '(') deep++; else if (c === ')') deep--;
      if (c === ',' && !deep) args.push(''); else args[args.length - 1] += c;
    }
    const pick = name === 'clamp' ? args[1] : name === 'min' ? args.find(a => a.includes('calc(')) || args[0] : args[0];
    const sum = /^[^(]*[\d\w%] [-+*\/] /.test(pick.trim()) ? `calc(${pick.trim()})` : pick.trim();
    value = value.slice(0, i) + sum + value.slice(at + 1);
  }
  return value;
};
css = css.replace(/^(\s*)([\w-]+):\s*([^;{}]*(?<![a-z-])(?:min|max|clamp)\([^;{}]*?)(\s*!important)?;$/gm, (all, space, prop, value, important = '') => `${space}${prop}: ${plain(value)}${important};\n${all}`);

const extra = [];
// :is() is new: each choice gets its own selector.
const spread = s => { const m = /:is\(([^()]*)\)/.exec(s); return m ? m[1].split(',').flatMap(x => spread(s.slice(0, m.index) + x.trim() + s.slice(m.index + m[0].length))) : [s]; };
css = css.replace(/(^|[{}])(\s*)([^{}@]*:is\([^{}]*?)\s*\{/g, (all, before, space, list) => `${before}${space}${list.split(/,(?![^()]*\))/).flatMap(x => spread(x.trim())).join(',')} {`);
// Before WebView 83 a button cannot be a grid, so the icon in it is centred with flex.
for (const [, selector, body] of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
  if (!/display:\s*grid/.test(body) || !/place-items:\s*center/.test(body)) continue;
  extra.push(`${selector.trim().split(',').map(s => `.nogap ${s.trim()}`).join(',')}{display:flex;flex-direction:column;align-items:center;justify-content:center}`);
}
// Space between flex items, as margins.
for (const [, selector, body] of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
  const gap = /(?:^|;)\s*gap:\s*([^;]+)/.exec(body);
  if (!gap || /display:\s*(inline-)?grid/.test(body)) continue;
  const [row, column = row] = gap[1].trim().split(/\s+/), down = /flex-direction:\s*column/.test(body);
  extra.push(`${selector.trim().split(',').map(s => `.nogap ${s.trim()}>*+*`).join(',')}{${down ? `margin-top:${row}` : `margin-left:${column}`}}`);
}
// Soft background colours: written out, because color-mix is new.
const soft = [];
for (const [, root, body] of css.matchAll(/(:root(?:\[[^\]]*\])?)\s*\{([^{}]*--tint:[^{}]*)\}/g)) {
  const alpha = Math.round(parseFloat(/--tint:\s*([\d.]+)%/.exec(body)[1]) * 2.55).toString(16).padStart(2, '0');
  soft.push(`${root}{${[...body.matchAll(/--(\w+):\s*(#[0-9a-fA-F]{6})/g)].map(([, n, hex]) => `--soft-${n}:${hex}${alpha}`).join(';')}}`);
}
const names = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
extra.push(`@supports not (color:color-mix(in srgb,red 50%,transparent)){${soft.join('')}${names.map(n => `[data-k=bg-${n}]{background:var(--soft-${n})!important}`).join('')}}`);
// Old WebViews draw tightened headings with the words run together.
extra.push('.nogap *{letter-spacing:normal!important}', '.nogap .row>span{flex:1 1 auto;min-width:6.5em}', '.nogap .due input{flex:0 0 auto;min-width:9.5em}', '.nogap .row>small{flex:0 1 auto;min-width:0;text-align:right}', '.nogap .acc button{height:44px}', '.nogap [hidden]{display:none!important}', '@media(max-width:899px){.nogap .home .tab{display:none}}');
await writeFile(to + 'style.css', `${css}\n${extra.join('\n')}\n`);

const page = await readFile(from + 'index.html', 'utf8');
await writeFile(to + 'index.html', page.replace('<script type="module"', '<script src="old.js"></script>\n<script type="module"'));
