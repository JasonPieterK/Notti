// Sharing one page: a PDF, a Word file, Markdown, plain text or a picture.
import * as st from './store.js';
import { t } from './i18n.js';
import * as D from './db.js';
import { docx } from './docx.js';
import { markdownOf } from './export.js';

const { esc, live, titleOf } = st;
export const fileName = name => name.replace(/[\/\\:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '').slice(0, 80) || 'page';
const TYPES = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', md: 'text/markdown', txt: 'text/plain', png: 'image/png' };

/** The page, and the pages inside it when asked, each with the blocks to send. A database is sent as its table. */
function collect(n, { photos, inside }) {
  const out = [], seen = new Set();
  const add = p => {
    if (seen.has(p.id)) return;
    seen.add(p.id);
    let blocks = p.whole ? p.blocks.slice(1) : p.blocks;
    if (p.db) {
      const ctx = { db: p.db, get: live, titleOf };
      blocks = [{ t: 'table', r: [['Name', ...p.db.props.map(x => x.name)], ...st.childrenOf(p.id).map(r => [titleOf(r), ...p.db.props.map(x => D.textOf(r, x, ctx))])].map(row => row.map(c => esc(String(c)))) }];
    }
    out.push({ ...p, blocks: photos ? blocks : blocks.filter(b => b.t !== 'photo') });
    if (inside && !p.db) st.childrenOf(p.id).forEach(add);
  };
  add(n);
  return out;
}
export const plainText = (n, opts) => collect(n, opts).map(p => st.asText(p)).join('\n\n\n');

const picture = async id => {
  const blob = await st.getFile(id);
  if (!blob) return null;
  const url = URL.createObjectURL(blob), img = new Image();
  try { img.src = url; await img.decode(); return img; } catch { return null; } finally { URL.revokeObjectURL(url); }
};
const canvasBlob = (canvas, type, q) => new Promise((ok, no) => canvas.toBlob(b => (b ? ok(b) : no(Error('no picture'))), type, q));

async function wordFile(list) {
  const blocks = [];
  for (const [i, p] of list.entries()) {
    blocks.push({ t: 'title', h: esc(titleOf(p)), br: i > 0 });
    for (const b of p.blocks) {
      if (b.t !== 'photo') { blocks.push(b); continue; }
      // Word cannot read every kind of picture the phone keeps, so each goes in as JPEG.
      const img = await picture(b.f);
      if (!img) continue;
      const k = Math.min(1, 1600 / img.naturalWidth), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      blocks.push({ ...b, img: { bytes: new Uint8Array(await (await canvasBlob(c, 'image/jpeg', .88)).arrayBuffer()), w: c.width, h: c.height } });
    }
  }
  return new Blob(docx(blocks, st.prefs.paper), { type: TYPES.docx });
}

// ---- The picture and the PDF are drawn by hand: no library, and the same on every phone.
const W = 1080, EDGE = 72, LINE = 1.5;
/** The words of a block with their looks. */
function runs(html) {
  const out = [];
  const walk = (node, look) => node.childNodes.forEach(c => {
    if (c.nodeType === 3) out.push({ s: c.data, ...look });
    else if (c.nodeName === 'BR') out.push({ s: '\n' });
    else walk(c, { ...look, ...({ B: { b: 1 }, I: { i: 1 }, U: { u: 1 }, S: { st: 1 } }[c.nodeName]) });
  });
  walk(new DOMParser().parseFromString(`<body>${html || ''}`, 'text/html').body, {});
  return out;
}
const fontOf = (r, size, bold, mono) => `${r.i ? 'italic ' : ''}${r.b || bold ? 700 : 400} ${size}px ${mono ? 'monospace' : 'Rubik, sans-serif'}`;
/** Breaks words into lines no wider than `width`. */
function wrap(g, list, width, size, bold, mono) {
  const lines = [[]];
  let x = 0;
  const next = () => { lines.push([]); x = 0; };
  for (const r of list) {
    g.font = fontOf(r, size, bold, mono);
    for (const part of r.s.split(/(\n|[^\S\n]+)/)) {
      if (!part) continue;
      if (part === '\n') { next(); continue; }
      let word = part, w = g.measureText(word).width;
      if (x + w > width && x) { next(); if (!word.trim()) continue; }
      while (w > width) { // a long address has no spaces
        let n = word.length - 1;
        while (n > 1 && g.measureText(word.slice(0, n)).width > width) n--;
        lines.at(-1).push({ ...r, s: word.slice(0, n), x: 0, w: g.measureText(word.slice(0, n)).width });
        next(); word = word.slice(n); w = g.measureText(word).width;
      }
      lines.at(-1).push({ ...r, s: word, x, w });
      x += w;
    }
  }
  return lines;
}
/** The pages as rows to paint: each has a height and a painter. */
async function rows(list) {
  const out = [], g = document.createElement('canvas').getContext('2d');
  const gap = h => out.push({ h, paint() {} });
  const text = (html, { size = 34, bold, mono, indent = 0, mark = '', color = '#111', bar, plain } = {}) => {
    const left = EDGE + indent + (mark ? 52 : 0), h = Math.round(size * LINE);
    wrap(g, plain === undefined ? runs(html) : [{ s: plain }], W - EDGE - left, size, bold, mono).forEach((line, i) => out.push({ h, paint(c, y) {
      c.fillStyle = color; c.textBaseline = 'middle';
      if (bar) c.fillRect(EDGE + indent - 24, y, 6, h);
      if (mark && !i) { c.font = fontOf({}, size); c.fillText(mark, EDGE + indent, y + h / 2); }
      for (const r of line) {
        c.font = fontOf(r, size, bold, mono); c.fillText(r.s, left + r.x, y + h / 2);
        if (r.u) c.fillRect(left + r.x, y + h / 2 + size * .55, r.w, 2);
        if (r.st) c.fillRect(left + r.x, y + h / 2, r.w, 2);
      }
    } }));
  };
  for (const [at, p] of list.entries()) {
    if (at) { gap(48); out.push({ h: 2, paint(c, y) { c.fillStyle = '#E6E6E6'; c.fillRect(EDGE, y, W - 2 * EDGE, 2); } }); gap(48); }
    text('', { size: 60, bold: true, plain: titleOf(p) });
    gap(28);
    let num = 0;
    for (const b of p.blocks) {
      num = b.t === 'ol' ? num + 1 : 0;
      const indent = (b.i || 0) * 40, head = { h: 48, th: 48, h2: 42, th2: 42, h3: 38, th3: 38 }[b.t];
      if (head) { gap(20); text(b.h, { size: head, bold: true, indent }); }
      else if (b.t === 'quote') text(b.h, { indent: indent + 30, bar: true });
      else if (b.t === 'code' || b.t === 'eq') text('', { size: 28, mono: true, indent, plain: b.s });
      else if (b.t === 'hr') out.push({ h: 40, paint(c, y) { c.fillStyle = '#E6E6E6'; c.fillRect(EDGE, y + 19, W - 2 * EDGE, 2); } });
      else if (b.t === 'table') {
        const cols = Math.max(1, ...b.r.map(r => r.length)), cw = (W - 2 * EDGE) / cols, size = cols > 4 ? 22 : 28, lh = Math.round(size * LINE);
        b.r.forEach(r => {
          const cells = r.map(c => wrap(g, runs(c), Math.max(20, cw - 20), size)), h = Math.max(1, ...cells.map(c => c.length)) * lh + 20;
          out.push({ h, paint(c, y) {
            c.strokeStyle = '#D0D0D0'; c.lineWidth = 2; c.fillStyle = '#111'; c.textBaseline = 'middle';
            cells.forEach((lines, k) => {
              c.strokeRect(EDGE + k * cw, y, cw, h);
              lines.forEach((line, i) => line.forEach(w => { c.font = fontOf(w, size); c.fillText(w.s, EDGE + k * cw + 10 + w.x, y + 10 + i * lh + lh / 2); }));
            });
          } });
        });
      } else if (b.t === 'photo') {
        const img = await picture(b.f);
        if (!img) continue;
        const k = Math.min((W - 2 * EDGE) / img.naturalWidth, 1200 / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
        gap(12);
        out.push({ h, paint(c, y) { c.drawImage(img, EDGE, y, w, h); } });
        if (b.cap) text('', { size: 26, color: '#5F5F5F', plain: b.cap });
      } else if (b.t === 'db') { if (live(b.n)) text('', { plain: titleOf(live(b.n)) }); }
      else if (b.t === 'page') { if (live(b.n)) text('', { indent, mark: '›', plain: titleOf(live(b.n)) }); }
      else if (b.t === 'web') text('', { indent, plain: b.cap ? `${b.cap}  ${b.u}` : b.u });
      else if (b.h !== undefined) text(b.h, { indent, mark: { todo: b.done ? '☑' : '☐', ul: '•', ol: num + '.', toggle: '▸' }[b.t] || '' });
      else if (b.name || b.cap) text('', { indent, color: '#5F5F5F', plain: b.name || b.cap });
      else continue;
      gap(14);
    }
  }
  return out;
}
function sheet(height) {
  const c = document.createElement('canvas');
  c.width = W; c.height = height;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, height);
  return [c, g];
}
async function imageFile(list) {
  const all = await rows(list);
  // shortcut: one picture stops at 16000 pixels (about ten screens), the most a phone draws safely; PDF holds the rest
  const [c, g] = sheet(Math.min(16000, Math.ceil(all.reduce((a, r) => a + r.h, 2 * EDGE))));
  let y = EDGE;
  for (const r of all) { if (y >= c.height) break; r.paint(g, y); y += r.h; }
  return canvasBlob(c, 'image/png');
}
/** A PDF with one JPEG on each sheet. */
async function pdfFile(list) {
  const [pw, ph] = st.prefs.paper === 'letter' ? [612, 792] : [595, 842], height = Math.round(W * ph / pw), all = await rows(list), jpegs = [];
  let c, g, y = height;
  const flush = async () => { if (c) jpegs.push(new Uint8Array(await (await canvasBlob(c, 'image/jpeg', .9)).arrayBuffer())); };
  for (const r of all) {
    if (y + r.h > height - EDGE && y > EDGE) { await flush(); [c, g] = sheet(height); y = EDGE; }
    r.paint(g, y); y += r.h;
  }
  await flush();
  const enc = new TextEncoder(), parts = [], offsets = [];
  let size = 0;
  const put = x => { const bytes = typeof x === 'string' ? enc.encode(x) : x; parts.push(bytes); size += bytes.length; };
  const obj = (id, ...body) => { offsets[id] = size; put(`${id} 0 obj\n`); body.forEach(put); put('\nendobj\n'); };
  put('%PDF-1.4\n');
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, `<</Type/Pages/Count ${jpegs.length}/Kids[${jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
  jpegs.forEach((jpg, i) => {
    const id = 3 + i * 3, draw = `q ${pw} 0 0 ${ph} 0 0 cm /I Do Q`;
    obj(id, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pw} ${ph}]/Resources<</XObject<</I ${id + 2} 0 R>>>>/Contents ${id + 1} 0 R>>`);
    obj(id + 1, `<</Length ${draw.length}>>\nstream\n${draw}\nendstream`);
    obj(id + 2, `<</Type/XObject/Subtype/Image/Width ${W}/Height ${height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`, jpg, '\nendstream');
  });
  const start = size;
  put(`xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${offsets.length}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`);
  return new Blob(parts, { type: TYPES.pdf });
}

/** The file to send: { blob, name, type }. */
export async function shareFile(n, format, opts) {
  const list = collect(n, opts), name = fileName(titleOf(n));
  await document.fonts?.load?.('700 34px Rubik').catch(() => {});
  await document.fonts?.load?.('400 34px Rubik').catch(() => {});
  if (format === 'md') { const x = await markdownOf(list); return { ...x, name: `${name}.${x.ext}` }; }
  const blob = format === 'docx' ? await wordFile(list) : format === 'pdf' ? await pdfFile(list) : format === 'png' ? await imageFile(list) : new Blob([plainText(n, opts)], { type: TYPES.txt });
  return { blob, name: `${name}.${format}`, type: TYPES[format] };
}
export const formats = () => [['pdf', 'PDF'], ['docx', 'Word'], ['md', 'Markdown'], ['txt', t('plainText')], ['png', t('image')]];
