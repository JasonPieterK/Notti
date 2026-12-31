// Getting pages out of Notti and into it. The formats themselves are in transfer.js.
import { t, count } from './i18n.js';
import * as st from './store.js';
import { $, toast, pickFile, download } from './ui.js';
import * as D from './db.js';
import { docx } from './docx.js';
import { toMarkdown, dbToCsv, importFiles, zip, unzip } from './transfer.js';

const { esc, live, titleOf } = st;
const fileName = name => name.replace(/[\/\\:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '').slice(0, 80) || 'page';
const ctxOf = page => ({ db: page.db, get: live, titleOf });
const EXT = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' };
const filesIn = n => n.blocks.filter(b => b.f).map(b => [b.f, b.t === 'file' ? b.name : '']);
/** Reads the files of a page and gives each a name that is used once. */
async function collect(list, taken, assets) {
  for (const [id, name] of list) {
    if (assets.has(id)) continue;
    const blob = await st.getFile(id);
    if (!blob) continue;
    const want = fileName(name || `file.${EXT[blob.type.split(';')[0]] || 'bin'}`), dot = want.lastIndexOf('.');
    let free = want;
    for (let n = 2; taken.has(free.toLowerCase()); n++) free = dot > 0 ? `${want.slice(0, dot)} ${n}${want.slice(dot)}` : `${want} ${n}`;
    taken.add(free.toLowerCase());
    assets.set(id, { name: free, bytes: new Uint8Array(await blob.arrayBuffer()), blob });
  }
}
const markdown = (n, assets, up = '') => toMarkdown(n, { get: live, titleOf, asset: id => (assets.has(id) ? `${up}files/${assets.get(id).name}` : '') });
const save = (parts, name, type) => download(new Blob(parts, { type }), name);

/** Pages as one Markdown file, or a zip when they hold files. */
export async function markdownOf(list) {
  const assets = new Map(), taken = new Set();
  for (const n of list) await collect(filesIn(n), taken, assets);
  const text = list.map(n => markdown(n, assets)).join('\n\n---\n\n');
  if (!assets.size) return { blob: new Blob([text], { type: 'text/markdown' }), type: 'text/markdown', ext: 'md' };
  const name = `${fileName(titleOf(list[0]))}.md`;
  return { blob: new Blob(zip([{ name, bytes: text }, ...[...assets.values()].map(a => ({ name: `files/${a.name}`, bytes: a.bytes }))]), { type: 'application/zip' }), type: 'application/zip', ext: 'zip' };
}
export async function exportMarkdown(n) {
  if (n.whole) n = { ...n, blocks: n.blocks.slice(1) }; // the title is written from the page's name
  const x = await markdownOf([n]);
  await download(x.blob, `${fileName(titleOf(n))}.${x.ext}`);
}
export const exportDocx = n => save(docx(n.blocks, st.prefs.paper), `${fileName(titleOf(n))}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
export const exportCsv = n => save(['\ufeff', dbToCsv(n, st.childrenOf(n.id), ctxOf(n))], `${fileName(titleOf(n))}.csv`, 'text/csv');

/** Every page as Markdown, every database as CSV, in folders like the page tree. */
export async function exportAll() {
  const out = [], assets = new Map(), taken = new Set(), used = new Set();
  const add = async (n, dir, seen) => {
    if (seen.has(n.id)) return;
    seen.add(n.id);
    let base = dir + fileName(titleOf(n));
    for (let k = 2; used.has(base.toLowerCase()); k++) base = `${dir}${fileName(titleOf(n))} ${k}`;
    used.add(base.toLowerCase());
    await collect(filesIn(n), taken, assets);
    const up = '../'.repeat(base.split('/').length - 1);
    out.push(n.db ? { name: `${base}.csv`, bytes: dbToCsv(n, st.childrenOf(n.id), ctxOf(n)) } : { name: `${base}.md`, bytes: markdown(n, assets, up) });
    for (const child of st.childrenOf(n.id)) await add(child, `${base}/`, seen);
  };
  used.add('files');
  const seen = new Set();
  for (const n of st.alive().filter(n => !st.parentOf(n) && (!st.isBlank(n) || n.starter))) await add(n, '', seen);
  for (const a of assets.values()) out.push({ name: `files/${a.name}`, bytes: a.bytes });
  // shortcut: the whole zip is built in memory; stream it if people keep many large videos
  await save(zip(out), `notti-export-${D.day(new Date())}.zip`, 'application/zip');
}

// ---- A page as a web document, for HTML export and PDF
const dataUrl = blob => new Promise((ok, no) => { const r = new FileReader; r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
const tableHtml = rows => `<table>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
const dbHtml = n => { const ctx = ctxOf(n); return tableHtml([['Name', ...n.db.props.map(p => p.name)].map(x => `<b>${esc(x)}</b>`), ...st.childrenOf(n.id).map(r => [titleOf(r), ...n.db.props.map(p => D.textOf(r, p, ctx))].map(esc))]); };
export async function bodyHtml(n) {
  const assets = new Map();
  await collect(filesIn(n), new Set(), assets);
  const url = async id => (assets.has(id) ? dataUrl(assets.get(id).blob) : '');
  const out = n.whole ? [] : [`<h1>${esc(titleOf(n))}</h1>`];
  if (n.db) out.push(dbHtml(n));
  let num = 0;
  for (const b of n.db ? [] : n.blocks) {
    num = b.t === 'ol' ? num + 1 : 0;
    const look = [b.i && `margin-left:${b.i * 24}px`, b.br && 'break-before:page'].filter(Boolean).join(';'), at = look ? ` style="${look}"` : '', tag = (name, inner) => `<${name}${at}>${inner}</${name}>`;
    const head = { h: 'h2', th: 'h2', h2: 'h3', th2: 'h3', h3: 'h4', th3: 'h4' }[b.t];
    if (b.t === 'title') out.push(tag('h1', b.h));
    else if (b.t === 'author') out.push(tag('p', b.h));
    else if (head) out.push(tag(head, b.h));
    else if (b.t === 'quote') out.push(tag('blockquote', b.h));
    else if (b.t === 'code' || b.t === 'eq') out.push(tag('pre', esc(b.s)));
    else if (b.t === 'table') out.push(tableHtml(b.r));
    else if (b.t === 'hr') out.push('<hr>');
    else if (b.t === 'photo') out.push(tag('figure', `<img src="${await url(b.f)}" alt="">${b.cap ? `<figcaption>${esc(b.cap)}</figcaption>` : ''}`));
    else if (b.t === 'web') out.push(tag('p', `<a href="${esc(b.u)}">${esc(b.cap || b.u)}</a>`));
    else if (b.t === 'draw') out.push('');
    else if (b.t === 'db') out.push(live(b.n)?.db ? `<h3>${esc(titleOf(live(b.n)))}</h3>${dbHtml(live(b.n))}` : '');
    else if (b.t === 'page') out.push(live(b.n) ? tag('p', esc(titleOf(live(b.n)))) : '');
    else if (b.f) out.push(tag('p', `<a download="${esc(assets.get(b.f)?.name || 'file')}" href="${await url(b.f)}">${esc(b.name || assets.get(b.f)?.name || '')}</a>`));
    else if (b.h !== undefined) out.push(tag('p', ({ todo: b.done ? '☑ ' : '☐ ', ul: '• ', ol: num + '. ', toggle: '▸ ', callout: '' }[b.t] || '') + b.h));
  }
  return out.join('\n');
}
const PAGE_CSS = 'body{font:16px/1.5 system-ui,sans-serif;max-width:720px;margin:32px auto;padding:0 16px}img{max-width:100%}table{border-collapse:collapse}td{border:1px solid #ccc;padding:4px 8px;vertical-align:top}pre{background:#f4f4f2;padding:12px;white-space:pre-wrap}blockquote{border-left:3px solid #000;margin-left:0;padding-left:12px}figure{margin:0}';
export async function exportHtml(n) {
  await save([`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titleOf(n))}</title><style>${PAGE_CSS}</style></head><body>\n${await bodyHtml(n)}\n</body></html>`], `${fileName(titleOf(n))}.html`, 'text/html');
}
export async function exportPdf(n) {
  let box = $('#print');
  if (!box) document.body.append(box = Object.assign(document.createElement('div'), { id: 'print' }));
  box.innerHTML = `<style>@page{size:${st.prefs.paper === 'letter' ? 'letter' : 'A4'}}</style>${await bodyHtml(n)}`;
  await Promise.all([...box.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
  if (window.Android) Android.print(titleOf(n)); else window.print();
}

// ---- Import
const MAX_IMPORT = 80e6;
export function importPick(done) {
  pickFile(window.Android ? '*/*' : '.md,.markdown,.txt,.csv,.zip', async f => {
    try {
      if (f.size > MAX_IMPORT || !/\.(md|markdown|txt|csv|zip)$/i.test(f.name)) return toast(t('importBad'));
      const bytes = new Uint8Array(await f.arrayBuffer());
      const files = /\.zip$/i.test(f.name) ? await unzip(bytes) : [{ name: f.name, bytes }];
      const raw = await importFiles(files, { uid: st.uid, keep: (b, type) => st.saveFile(new Blob([b], { type })) });
      let n = 0;
      for (const [i, x] of raw.entries()) {
        // The same checks as for a backup: nothing from a file gets in unchecked.
        const page = st.fixNote({ ...x, updated: Date.now() - raw.length + i });
        if (page) { await st.saveNote(page); n++; }
      }
      toast(n ? count('imported', n) : t('importBad'));
      done();
    } catch (e) { console.error(e); toast(t('importBad')); }
  });
}
