import { deflateRawSync } from 'node:zlib';
import { expect, test } from 'vitest';
import { fileText } from '../src/import/word';

/** A ZIP as Word writes it; checksums are not looked at. */
function zip(files: Record<string, string>, name = 'a.docx') {
  const head: Buffer[] = [], list: Buffer[] = [];
  let at = 0;
  for (const [n, text] of Object.entries(files)) {
    const id = Buffer.from(n), data = deflateRawSync(Buffer.from(text)), l = Buffer.alloc(30), c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt16LE(id.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt16LE(id.length, 28); c.writeUInt32LE(at, 42);
    head.push(l, id, data); list.push(c, id); at += 30 + id.length + data.length;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return new File([Buffer.concat([...head, dir, end])], name);
}
const doc = (body: string, more: Record<string, string> = {}) => fileText(zip({ 'word/document.xml': `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${body}<w:sectPr/></w:body></w:document>`, ...more }));
const p = (t: string, pr = '') => `<w:p>${pr && `<w:pPr>${pr}</w:pPr>`}<w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;

test('headings, lists, bold and a table', async () => {
  const li = (t: string, id: number, lvl = 0) => p(t, `<w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="${id}"/></w:numPr>`);
  expect(await doc([p('Die Zelle', '<w:pStyle w:val="berschrift1"/>'), p('Plus &amp; Minus'), li('Kern', 1), li('innen', 1, 1), li('erst', 2), li('dann', 2),
    '<w:p><w:r><w:t xml:space="preserve">ist </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>sehr</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve"> wichtig</w:t></w:r><w:del><w:r><w:delText>weg</w:delText></w:r></w:del></w:p>',
    `<w:tbl><w:tr><w:tc>${p('a')}</w:tc><w:tc>${p('b')}</w:tc></w:tr><w:tr><w:tc>${p('1')}</w:tc><w:tc>${p('2')}</w:tc></w:tr></w:tbl>`].join(''), {
    'word/styles.xml': '<w:styles><w:style w:type="paragraph" w:styleId="berschrift1"><w:name w:val="heading 1"/></w:style></w:styles>',
    'word/numbering.xml': '<w:numbering><w:abstractNum w:abstractNumId="7"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="8"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="7"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="8"/></w:num></w:numbering>',
  })).toBe('# Die Zelle\n\nPlus & Minus\n- Kern\n  - innen\n1. erst\n2. dann\nist **sehr wichtig**\n\n| a | b |\n|---|---|\n| 1 | 2 |');
});

test('formulas become LaTeX', async () => {
  const r = (t: string) => `<m:r><m:t>${t}</m:t></m:r>`;
  expect(await doc(`<w:p><m:oMath><m:sSup><m:e>${r('x')}</m:e><m:sup>${r('2')}</m:sup></m:sSup>${r('=')}<m:f><m:num>${r('1')}</m:num><m:den><m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${r('3')}</m:e></m:rad></m:den></m:f></m:oMath></w:p>`))
    .toBe('$x^{2}=\\frac{1}{\\sqrt{3}}$');
});

test('other files say where they belong', async () => {
  expect(await fileText(new File([new Uint8Array([0x47, 0x72, 0xfc, 0xdf, 0x65])], 'alt.txt'))).toBe('Grüße');
  await expect(fileText(new File(['x'], 'blatt.pdf'))).rejects.toThrow('Arbeitsblatt');
  await expect(fileText(new File(['kein Zip'], 'a.docx'))).rejects.toThrow('nicht öffnen');
  await expect(fileText(zip({ 'mimetype': 'x' }))).rejects.toThrow('nicht öffnen');
});
