// A Word file made by hand: a zip of small XML files. Only what a book needs.
import { zip } from './transfer.js';

const x = s => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MARKS = { B: '<w:b/>', I: '<w:i/>', U: '<w:u w:val="single"/>', S: '<w:strike/>', MARK: '<w:highlight w:val="yellow"/>' };
/** The words of a block, with bold, italic and the rest kept. */
function runs(html) {
  const walk = (node, marks) => [...node.childNodes].map(c => {
    if (c.nodeType === 3) return `<w:r>${marks ? `<w:rPr>${marks}</w:rPr>` : ''}<w:t xml:space="preserve">${x(c.data)}</w:t></w:r>`;
    if (c.nodeName === 'BR') return '<w:r><w:br/></w:r>';
    return walk(c, marks + (MARKS[c.nodeName] || ''));
  }).join('');
  return walk(new DOMParser().parseFromString(`<body>${html}`, 'text/html').body, '');
}
const para = (html, style = '', indent = 0, extra = '') => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${extra}${indent ? `<w:ind w:left="${indent * 360}"/>` : ''}</w:pPr>${runs(html)}</w:p>`;
const text = s => s.split('\n').map(x).join('<br>');

export function docxBody(blocks) {
  let num = 0;
  return blocks.map(b => {
    num = b.t === 'ol' ? num + 1 : 0;
    const head = { title: 'Title', h: 'Heading1', th: 'Heading1', h2: 'Heading2', th2: 'Heading2', h3: 'Heading3', th3: 'Heading3', quote: 'Quote' }[b.t];
    if (head) return para(b.h, head, b.i, b.br ? '<w:pageBreakBefore/>' : '');
    if (b.t === 'author') return para(b.h, '', 0, '<w:jc w:val="center"/>');
    if (b.t === 'hr') return para('* * *', '', 0, '<w:jc w:val="center"/>');
    if (b.t === 'code' || b.t === 'eq') return para(text(b.s), '', 1);
    if (b.t === 'table') return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4"/>`).join('')}</w:tblBorders></w:tblPr>${b.r.map(r => `<w:tr>${r.map(c => `<w:tc>${para(c)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>${para('')}`;
    if (b.h === undefined) return b.cap ? para(text(`[${b.cap}]`)) : '';
    return para(({ todo: b.done ? '☑ ' : '☐ ', ul: '• ', ol: num + '. ', toggle: '', callout: '' }[b.t] || '') + b.h, '', b.i);
  }).join('');
}
const NS = 'http://schemas.openxmlformats.org';
const style = (id, name, size, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:qFormat/><w:pPr><w:spacing w:before="240" w:after="120"/>${extra}</w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`;
const PAPER = { a4: [11906, 16838], letter: [12240, 15840] };
export function docx(blocks, paper = 'a4') {
  const [w, h] = PAPER[paper] || PAPER.a4;
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return zip([
    { name: '[Content_Types].xml', bytes: `${head}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>` },
    { name: '_rels/.rels', bytes: `${head}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
    { name: 'word/_rels/document.xml.rels', bytes: `${head}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'word/styles.xml', bytes: `${head}<w:styles xmlns:w="${NS}/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>${style('Title', 'Title', 56, '<w:jc w:val="center"/>')}${style('Heading1', 'heading 1', 36, '<w:outlineLvl w:val="0"/>')}${style('Heading2', 'heading 2', 30, '<w:outlineLvl w:val="1"/>')}${style('Heading3', 'heading 3', 26, '<w:outlineLvl w:val="2"/>')}<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:pPr><w:ind w:left="567"/></w:pPr><w:rPr><w:i/></w:rPr></w:style></w:styles>` },
    { name: 'word/document.xml', bytes: `${head}<w:document xmlns:w="${NS}/wordprocessingml/2006/main"><w:body>${docxBody(blocks)}<w:sectPr><w:pgSz w:w="${w}" w:h="${h}"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>` },
  ]);
}
