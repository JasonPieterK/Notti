// Import and export: Markdown, CSV, HTML and zip. No screen code, so Node can test it.
// Imported pages are raw: the app passes each one through fixNote() before it keeps it.
import * as D from './db.js';

const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const unescapeHtml = s => s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|nbsp);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(+('0' + e.slice(1))) : { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' }[e.toLowerCase()]));
const MAX_BYTES = 200e6, MAX_FILES = 5000;

// ---- Text inside a line
/** Block HTML (only the few tags Notti keeps) as Markdown. */
export const htmlToMd = h => unescapeHtml((h || '').replace(/<br>/g, '\n').replace(/<\/?b>/g, '**').replace(/<\/?i>/g, '*').replace(/<\/?s>/g, '~~').replace(/<\/?mark>/g, '==').replace(/<[^>]*>/g, ''));
/** Markdown words as safe block HTML. */
export function mdInline(text) {
  return esc(text)
    .replace(/!?\[([^\]]*)\]\(([^()\s]*(?:\([^()\s]*\))?[^()\s]*)\)/g, (_, label, url) => (/^https?:/i.test(url) && label !== url ? `${label} (${url})` : label || url))
    .replace(/\*\*(?=\S)(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*\w])\*(?=\S)([^*]+?)\*(?!\w)/g, '$1<i>$2</i>').replace(/~~(?=\S)(.+?)~~/g, '<s>$1</s>').replace(/==(?=\S)(.+?)==/g, '<mark>$1</mark>').replace(/`([^`]+)`/g, '$1');
}

// ---- Markdown to blocks
const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };
/**
 * `link(path)` turns a path inside the import into a block: a photo, a file or a page card. It returns null when unknown.
 */
export function fromMarkdown(md, link = () => null) {
  const lines = md.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n'), blocks = [];
  let title = '', aside = false;
  const head = lines.findIndex(l => l.trim());
  if (/^# /.test(lines[head] || '')) { title = lines[head].slice(2).trim(); lines.splice(0, head + 1); }
  for (let k = 0; k < lines.length; k++) {
    const raw = lines[k].replace(/\t/g, '    '), line = raw.trim(), i = Math.min(6, Math.floor((raw.length - raw.trimStart().length) / (/^ {4}/.test(raw) ? 4 : 2)));
    const add = b => blocks.push(i ? { ...b, i } : b);
    let m;
    if (!line) continue;
    if (line === '<aside>') { aside = true; continue; }
    if (line === '</aside>') { aside = false; continue; }
    if (line.startsWith('```')) {
      const code = [];
      while (++k < lines.length && !lines[k].trim().startsWith('```')) code.push(lines[k]);
      add({ t: 'code', s: code.join('\n') });
    } else if (line === '$$') {
      const eq = [];
      while (++k < lines.length && lines[k].trim() !== '$$') eq.push(lines[k]);
      add({ t: 'eq', s: eq.join('\n').trim() });
    } else if (line.startsWith('|') && /^\|[\s:|-]+\|$/.test(lines[k + 1]?.trim() || '')) {
      const rows = [], cells = l => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => mdInline(c.trim().replace(/\\\|/g, '|')));
      rows.push(cells(line));
      for (k += 2; k < lines.length && lines[k].trim().startsWith('|'); k++) rows.push(cells(lines[k]));
      k--;
      add({ t: 'table', r: rows });
    } else if (/^(-{3,}|\*{3,})$/.test(line)) add({ t: 'hr' });
    else if ((m = /^!?\[([^\]]*)\]\((.+)\)$/.exec(line)) && line.split('](').length === 2) {
      const found = !/^[a-z]+:/i.test(m[2]) && link(decode(m[2]));
      if (found) add(found);
      else if (/^https?:/i.test(m[2])) add({ t: 'web', u: m[2], cap: m[1] === m[2] ? '' : m[1] });
      else add({ t: 'text', h: mdInline(m[1] || m[2]) });
    } else if (aside) {
      // Notion writes a callout as <aside>, with its icon first.
      const last = blocks.at(-1);
      if (last?.open) last.h += '<br>' + mdInline(line);
      else { const e = /^(\p{Extended_Pictographic}\uFE0F?)\s*/u.exec(line); add({ t: 'callout', h: mdInline(e ? line.slice(e[0].length) : line), ...(e && { e: e[1] }), open: true }); }
      continue;
    } else if ((m = /^(#{1,6}) (.*)$/.exec(line))) add({ t: ['h', 'h2', 'h3'][Math.min(m[1].length, 3) - 1], h: mdInline(m[2]) });
    else if ((m = /^[-*+] \[([ xX])\] ?(.*)$/.exec(line))) add({ t: 'todo', h: mdInline(m[2]), ...(m[1] !== ' ' && { done: true }) });
    else if ((m = /^\[([ xX])\] ?(.*)$/.exec(line))) add({ t: 'todo', h: mdInline(m[2]), ...(m[1] !== ' ' && { done: true }) });
    else if ((m = /^[-*+] (.*)$/.exec(line))) add({ t: 'ul', h: mdInline(m[1]) });
    else if ((m = /^\d+\. (.*)$/.exec(line))) add({ t: 'ol', h: mdInline(m[1]) });
    else if ((m = /^> ?(.*)$/.exec(line))) add({ t: 'quote', h: mdInline(m[1]) });
    else add({ t: 'text', h: mdInline(line) });
    if (blocks.at(-1)) delete blocks.at(-1).open;
  }
  blocks.forEach(b => delete b.open);
  return { title, blocks };
}

// ---- Blocks to Markdown
/** `get(id)` -> page, `titleOf(page)`, `asset(fileId, name)` -> path to write in the link. */
export function toMarkdown(n, { get, titleOf, asset = (_, name) => name }) {
  const nums = [];
  const out = n.blocks.map(b => {
    const i = b.i || 0;
    nums.length = i + 1;
    nums[i] = b.t === 'ol' ? (nums[i] || 0) + 1 : 0;
    const pad = '    '.repeat(i), text = () => htmlToMd(b.h).replace(/\n/g, '\n' + pad);
    const make = {
      h: () => '# ' + text(), h2: () => '## ' + text(), h3: () => '### ' + text(), th: () => '# ' + text(), th2: () => '## ' + text(), th3: () => '### ' + text(),
      todo: () => `- [${b.done ? 'x' : ' '}] ${text()}`, ul: () => '- ' + text(), toggle: () => '- ' + text(), ol: () => `${nums[i]}. ${text()}`, quote: () => '> ' + text().replace(/\n/g, '\n> '),
      callout: () => `<aside>\n${b.e || '💡'} ${text()}\n</aside>`, text,
      hr: () => '---', code: () => '```\n' + b.s + '\n```', eq: () => '$$\n' + b.s + '\n$$',
      table: () => b.r.map((r, at) => `| ${r.map(c => htmlToMd(c).replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ')} |` + (at ? '' : `\n|${' --- |'.repeat(r.length)}`)).join('\n'),
      photo: () => `![${b.cap || ''}](${encodeURI(asset(b.f, 'photo'))})`, video: () => `[${b.cap || 'video'}](${encodeURI(asset(b.f, 'video'))})`, audio: () => `[audio](${encodeURI(asset(b.f, 'audio'))})`,
      file: () => `[${b.name}](${encodeURI(asset(b.f, b.name))})`, web: () => `[${b.cap || b.u}](${b.u})`,
      page: () => (get(b.n) ? titleOf(get(b.n)) : ''), db: () => (get(b.n) ? titleOf(get(b.n)) : ''),
    };
    const s = make[b.t]?.();
    return s ? pad + s : s;
  }).filter(s => s !== undefined);
  return `# ${titleOf(n)}\n\n${out.join('\n\n')}\n`;
}

// ---- CSV
export function parseCsv(text) {
  const rows = [[]];
  let cell = '', quoted = false;
  const s = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else cell += c;
  }
  rows.at(-1).push(cell);
  return rows.filter(r => r.some(x => x !== ''));
}
// A cell that starts like a formula gets a quote mark, so a spreadsheet shows it and does not run it.
const csvCell = v => { const s = String(v).replace(/^(?=[=+\-@\t\r])(?!-?\d)/, "'"); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const writeCsv = rows => rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
export function dbToCsv(page, rows, ctx) {
  return writeCsv([['Name', ...page.db.props.map(p => p.name)], ...rows.map(r => [ctx.titleOf(r), ...page.db.props.map(p => (p.type === 'checkbox' ? (D.value(r, p, ctx) ? 'Yes' : 'No') : D.textOf(r, p, ctx)))])]);
}

// ---- CSV to a database
const COLOURS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
function readDate(s) {
  const part = x => { if (/^\d{4}-\d\d-\d\d/.test(x)) return x.slice(0, 10); if (!/[a-z]{3}|\d\/\d/i.test(x) || !/\d{4}/.test(x)) return ''; const t = Date.parse(x.replace(/\([^)]*\)/g, '')); return Number.isNaN(t) ? '' : D.day(new Date(t)); };
  const [a, b] = s.split(/\s*→\s*/), from = part(a), to = b && part(b);
  return from && (b ? to && { s: from, e: to } : { s: from });
}
/** Guesses what each column holds. Words that fit no other kind stay as text. */
function column(name, values, uid) {
  const filled = values.filter(v => v !== ''), all = f => filled.length && filled.every(f), id = uid();
  const choice = (type, lists) => {
    const names = [...new Set(lists.flat())], options = names.map((n, i) => ({ id: uid(), name: n, colour: COLOURS[i % COLOURS.length] }));
    const find = n => options[names.indexOf(n)].id;
    return { prop: { id, name, type, options }, val: v => (type === 'multi' ? v.split(', ').filter(Boolean).map(find) : v ? find(v) : undefined) };
  };
  const plain = (type, val) => ({ prop: { id, name, type }, val });
  if (all(v => /^(yes|no)$/i.test(v))) return plain('checkbox', v => /^yes$/i.test(v) || undefined);
  if (all(v => /^-?\d+(\.\d+)?$/.test(v.replace(/,(?=\d{3}\b)/g, '')))) return plain('number', v => (v ? +v.replace(/,/g, '') : undefined));
  if (all(readDate)) return plain('date', v => readDate(v) || undefined);
  if (all(v => /^https?:\/\/\S+$/i.test(v))) return plain('url', v => v || undefined);
  if (all(v => /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(v))) return plain('email', v => v || undefined);
  const parts = filled.map(v => v.split(', ')), flat = parts.flat(), short = flat.every(x => x.length <= 30);
  const repeats = new Set(flat).size <= Math.max(1, Math.min(20, flat.length * 0.7)) && flat.length >= 3;
  if (short && parts.some(p => p.length > 1) && (repeats || /tags?|label/i.test(name))) return choice('multi', parts);
  if (short && filled.every(v => !v.includes(', ')) && (repeats || /^(status|priority|select|category|type)$/i.test(name))) return choice('select', filled.map(v => [v]));
  return plain('text', v => v || undefined);
}
/** Makes a database page and its row pages from CSV text. */
export function csvToDb(title, text, uid) {
  const [header = [], ...rows] = parseCsv(text).slice(0, MAX_FILES);
  const nameAt = Math.max(0, header.findIndex(h => h.trim().toLowerCase() === 'name'));
  const cols = header.map((h, i) => (i === nameAt ? null : column(h.trim().slice(0, 60) || `Column ${i + 1}`, rows.map(r => (r[i] || '').trim()), uid))).map((c, i) => c && { ...c, at: i }).filter(Boolean).slice(0, 100);
  const view = { id: uid(), name: 'Table', type: 'table', filters: [], sort: [], hidden: [], calc: {} };
  const page = { id: uid(), title, blocks: [], db: { props: cols.map(c => c.prop), views: [view], view: view.id, templates: [] } };
  const start = Date.now() - rows.length;
  return {
    page,
    rows: rows.map((r, i) => ({ id: uid(), title: (r[nameAt] || '').trim(), parent: page.id, blocks: [], created: start + i, vals: Object.fromEntries(cols.flatMap(c => { const v = c.val((r[c.at] || '').trim()); return v === undefined ? [] : [[c.prop.id, v]]; })) })),
  };
}

// ---- Import files and Notion exports
const IMAGE = /\.(png|jpe?g|gif|webp|heic|bmp)$/i, MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', bmp: 'image/bmp' };
const stem = path => path.slice(path.lastIndexOf('/') + 1).replace(/\.(md|markdown|txt|csv)$/i, '');
const clean = name => name.replace(/_all$/, '').replace(/ [0-9a-f]{32}$/i, '').trim();
const folder = path => path.slice(0, path.lastIndexOf('/') + 1);
const join = (base, rel) => rel.split('/').reduce((at, p) => (p === '..' ? at.slice(0, -1) : p === '.' || !p ? at : [...at, p]), base.split('/').filter(Boolean)).join('/');
const read = bytes => new TextDecoder().decode(bytes);
/**
 * `files` = [{name: path, bytes}]. A Notion export keeps the pages inside "X" in a folder named like X.
 * `uid()` makes ids and `keep(bytes, type)` stores a file and returns its id. Returns raw pages.
 */
export async function importFiles(files, { uid, keep }) {
  const byPath = new Map(files.map(f => [f.name, f])), out = [], now = Date.now();
  // Notion also writes "X_all.csv", which has every row. Use that one.
  const docs = files.filter(f => /\.(md|markdown|txt|csv)$/i.test(f.name) && !(/\.csv$/i.test(f.name) && byPath.has(f.name.replace(/\.csv$/i, '_all.csv'))));
  const ids = new Map(docs.map(f => [f.name, uid()]));
  // The folder of a page is its file name without the ending. Notion sometimes drops the long id from folders.
  const dirs = new Map();
  for (const f of docs) for (const name of [stem(f.name), clean(stem(f.name)), stem(f.name).replace(/_all$/, '')]) dirs.set(folder(f.name) + name, f.name);
  const parentOf = path => { for (let dir = folder(path).slice(0, -1); dir; dir = dir.slice(0, Math.max(0, dir.lastIndexOf('/')))) { const p = dirs.get(dir); if (p && p !== path) return p; } return ''; };
  const rowOf = new Map(); // "database path\nrow title" -> the row
  const csvFirst = [...docs].sort((a, b) => /\.csv$/i.test(b.name) - /\.csv$/i.test(a.name) || a.name.split('/').length - b.name.split('/').length);
  const kept = new Map();
  const store = async (path, type) => { if (!kept.has(path)) kept.set(path, await keep(byPath.get(path).bytes, type)); return kept.get(path); };
  let order = 0;
  for (const f of csvFirst) {
    const up = parentOf(f.name), parent = up ? ids.get(up) : '', base = { parent, created: now + order++ };
    if (/\.csv$/i.test(f.name)) {
      const { page, rows } = csvToDb(clean(stem(f.name)), read(f.bytes), uid);
      const id = ids.get(f.name);
      out.push({ ...page, ...base, id }, ...rows.map(r => ({ ...r, parent: id })));
      for (const r of rows) rowOf.set(`${f.name}\n${r.title}`, out.find(x => x.id === r.id));
      continue;
    }
    const found = [], md = read(f.bytes);
    // Files are stored first, because the Markdown reader cannot wait.
    for (const m of md.matchAll(/\]\((.+?)\)\s*$/gm)) {
      const path = join(folder(f.name), decode(m[1]));
      if (byPath.has(path) && !ids.has(path)) found.push([path, await store(path, IMAGE.test(path) ? MIME[path.split('.').pop().toLowerCase()] : 'application/octet-stream')]);
    }
    const stored = new Map(found);
    const doc = fromMarkdown(md, rel => {
      const path = join(folder(f.name), rel);
      if (ids.has(path)) return { t: 'page', n: ids.get(path) };
      if (!stored.has(path)) return null;
      return IMAGE.test(path) ? { t: 'photo', f: stored.get(path) } : { t: 'file', f: stored.get(path), name: stem(path), size: byPath.get(path).bytes.length };
    });
    const title = doc.title || clean(stem(f.name)), row = up && /\.csv$/i.test(up) && rowOf.get(`${up}\n${title}`);
    if (row) {
      // A row page starts with its properties as "Name: value" lines, which the table already has.
      const db = out.find(x => x.id === parent).db, names = new Set(db.props.map(p => p.name));
      while (doc.blocks[0]?.t === 'text' && names.has(unescapeHtml(doc.blocks[0].h.split(':')[0]))) doc.blocks.shift();
      row.blocks = doc.blocks;
      ids.set(f.name, row.id);
      continue;
    }
    out.push({ ...base, id: ids.get(f.name), title, blocks: doc.blocks });
  }
  // A page card for each page inside a page that the text did not already link.
  for (const x of out) {
    const up = x.parent && out.find(p => p.id === x.parent);
    if (up && !up.db && !up.blocks.some(b => b.n === x.id)) up.blocks.push({ t: x.db ? 'db' : 'page', n: x.id });
  }
  return out;
}

// ---- Zip
let table;
function crc32(b) {
  table ||= Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  let c = ~0;
  for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}
/** A zip without compression: photos and recordings are compressed already. Returns the parts of the file. */
export function zip(files) {
  const out = [], index = [];
  let at = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), data = typeof f.bytes === 'string' ? new TextEncoder().encode(f.bytes) : f.bytes, crc = crc32(data);
    const head = (sig, size, fill) => { const v = new DataView(new ArrayBuffer(size)); v.setUint32(0, sig, true); fill((o, x) => v.setUint16(o, x, true), (o, x) => v.setUint32(o, x, true)); return new Uint8Array(v.buffer); };
    out.push(head(0x04034b50, 30, (s, l) => { s(4, 20); s(6, 0x800); l(14, crc); l(18, data.length); l(22, data.length); s(26, name.length); }), name, data);
    index.push(head(0x02014b50, 46, (s, l) => { s(4, 20); s(6, 20); s(8, 0x800); l(16, crc); l(20, data.length); l(24, data.length); s(28, name.length); l(42, at); }), name);
    at += 30 + name.length + data.length;
  }
  const size = index.reduce((n, x) => n + x.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return [...out, ...index, new Uint8Array(end.buffer)];
}
/** The files in a zip, also in zips inside it (Notion splits big exports). Stops on a zip that is too large. */
export async function unzip(bytes, left = { bytes: MAX_BYTES, files: MAX_FILES }, depth = 0) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = [];
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw Error('not a zip');
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    const method = v.getUint16(at + 10, true), packed = v.getUint32(at + 20, true), nameLen = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
    const name = read(bytes.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    if (name.endsWith('/')) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    let data = bytes.subarray(start, start + packed);
    if (method === 8) {
      // Count while unpacking: the sizes written in a zip can lie.
      const parts = [], reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      let size = 0;
      for (let step = await reader.read(); !step.done; step = await reader.read()) {
        size += step.value.length;
        if (size > left.bytes) { reader.cancel(); throw Error('too big'); }
        parts.push(step.value);
      }
      data = new Uint8Array(await new Blob(parts).arrayBuffer());
    } else if (method !== 0) throw Error('unknown zip method');
    left.bytes -= data.length;
    if (left.bytes < 0 || --left.files < 0) throw Error('too big');
    if (/\.zip$/i.test(name) && depth < 2) out.push(...await unzip(data, left, depth + 1));
    else out.push({ name, bytes: data });
  }
  return out;
}
