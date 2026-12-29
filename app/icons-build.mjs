// Writes web/iconset.js from Phosphor (MIT, see web/LICENSE-Phosphor.txt): the icons a person can give a page.
// Run: node app/icons-build.mjs <folder of the unpacked @phosphor-icons/core package>
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL(process.argv[2] + '/', `file://${process.cwd()}/`);
const { icons } = await import(new URL('dist/index.mjs', root));
const all = {};
for (const i of icons) {
  const d = /<path d="([^"]*)"/.exec(readFileSync(new URL(`assets/bold/${i.name}-bold.svg`, root), 'utf8'))[1];
  all[i.name] = [d, [...new Set([...i.name.split('-'), ...i.tags, ...i.categories.join(' ').split(' ')])].filter(w => !w.startsWith('*') && w !== '&').join(' ').toLowerCase()];
}
writeFileSync(new URL('./web/iconset.js', import.meta.url), `// Made by app/icons-build.mjs. Name: [shape, search words].\nexport default ${JSON.stringify(all)};\n`);
console.log(icons.length, 'icons');
