// A Word file as the text field takes it: headings, lists, bold, tables and Word's own formulas become Markdown and LaTeX.

const MOST = 20_000_000; // bytes unpacked: more is no homework
const BAD = 'Diese Word-Datei lässt sich nicht öffnen. Kopiere den Text in Word und füg ihn hier ein.';

/** The named files of a ZIP. Read from the list at its end, as the sizes before each file may be missing. */
async function unzip(data: Uint8Array<ArrayBuffer>, want: string[]): Promise<Map<string, string>> {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength), out = new Map<string, string>();
  let end = data.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error(BAD);
  for (let p = v.getUint32(end + 16, true), n = v.getUint16(end + 10, true); n > 0 && v.getUint32(p, true) === 0x02014b50; n--) {
    const len = v.getUint16(p + 28, true), name = new TextDecoder().decode(data.subarray(p + 46, p + 46 + len)), at = v.getUint32(p + 42, true), from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
    if (want.includes(name)) {
      const raw = new Blob([data.subarray(from, from + v.getUint32(p + 20, true))]).stream();
      const reader = (v.getUint16(p + 10, true) ? raw.pipeThrough(new DecompressionStream('deflate-raw')) : raw).getReader(), parts: BlobPart[] = [];
      for (let size = 0, r = await reader.read(); !r.done; r = await reader.read()) { parts.push(r.value as BlobPart); if ((size += r.value.length) > MOST) throw new Error('Diese Word-Datei ist zu groß.'); }
      out.set(name, await new Blob(parts).text());
    }
    p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}

interface Node { n: string; val: string; attrs: string; k: Node[]; t: string }
const plain = (s: string) => s.replace(/&#(x?)([\da-f]+);/gi, (_, x, d) => String.fromCodePoint(parseInt(d, x ? 16 : 10))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
/** Word's XML is always well-formed, and there is no DOMParser in the tests. */
function tree(xml: string): Node {
  const root: Node = { n: '', val: '', attrs: '', k: [], t: '' }, open = [root];
  for (const [, close, n, attrs, self, t] of xml.matchAll(/<(\/?)([\w:]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) {
    if (t !== undefined) open.at(-1)!.t += plain(t);
    else if (close) { if (open.length > 1) open.pop(); }
    else {
      const node = { n, attrs, val: plain(/\s[wm]:val="([^"]*)"/.exec(attrs)?.[1] ?? ''), k: [], t: '' };
      open.at(-1)!.k.push(node);
      if (!self) open.push(node);
    }
  }
  return root;
}
const kid = (e: Node | undefined, ...path: string[]) => path.reduce<Node | undefined>((x, n) => x?.k.find((c) => c.n === n), e);
const all = (e: Node, n: string): Node[] => e.k.flatMap((c) => (c.n === n ? [c] : all(c, n)));
const isOn = (e?: Node) => !!e && !/^(?:0|false|none)$/.test(e.val);

/** Word's formulas (OMML) as LaTeX. shortcut: fractions, powers, indices, roots, brackets, sums; anything rarer comes as its bare signs. */
function formula(e: Node): string {
  const part = (n: string) => formula(kid(e, `m:${n}`) ?? { n: '', val: '', attrs: '', k: [], t: '' });
  switch (e.n) {
    case 'm:t': return e.t.replace(/\u2061/g, '');
    case 'm:f': return `\\frac{${part('num')}}{${part('den')}}`;
    case 'm:sSup': return `${part('e')}^{${part('sup')}}`;
    case 'm:sSub': return `${part('e')}_{${part('sub')}}`;
    case 'm:sSubSup': return `${part('e')}_{${part('sub')}}^{${part('sup')}}`;
    case 'm:rad': return `\\sqrt${part('deg') ? `[${part('deg')}]` : ''}{${part('e')}}`;
    case 'm:nary': return `${{ '∑': '\\sum', '∏': '\\prod' }[kid(e, 'm:naryPr', 'm:chr')?.val ?? ''] ?? '\\int'}_{${part('sub')}}^{${part('sup')}} ${part('e')}`;
    case 'm:d': { const pr = kid(e, 'm:dPr'); return `${kid(pr, 'm:begChr')?.val ?? '('}${e.k.filter((c) => c.n === 'm:e').map(formula).join(kid(pr, 'm:sepChr')?.val ?? '|')}${kid(pr, 'm:endChr')?.val ?? ')'}`; }
    default: return e.n.endsWith('Pr') ? '' : e.k.map(formula).join('');
  }
}

/** The words of a paragraph. Deleted text, the fallback of a text box and field codes stay out. */
function words(e: Node, bold: boolean): string {
  return e.k.map((c): string => {
    switch (c.n) {
      case 'w:t': return c.t;
      case 'w:tab': return ' ';
      case 'w:br': case 'w:cr': return '\n';
      case 'w:noBreakHyphen': return '-';
      case 'm:oMath': return `$${formula(c)}$`;
      case 'w:del': case 'w:moveFrom': case 'mc:Fallback': case 'w:pPr': case 'w:rPr': case 'w:txbxContent': return '';
      case 'w:r': {
        const t = words(c, bold), pr = kid(c, 'w:rPr'), up = kid(pr, 'w:vertAlign')?.val;
        if (!t.trim()) return t;
        if (up === 'superscript' || up === 'subscript') return `<${up.slice(0, 3)}>${t}</${up.slice(0, 3)}>`;
        return bold && isOn(kid(pr, 'w:b')) && !t.includes('\n') ? t.replace(/^(\s*)(.*?)(\s*)$/, '$1**$2**$3') : t;
      }
      default: return words(c, bold);
    }
  }).join('').replace(/\*\*(\s*)\*\*/g, '$1'); // Word cuts a bold passage into pieces
}

export async function wordText(file: Blob): Promise<string> {
  const files = await unzip(new Uint8Array(await file.arrayBuffer()), ['word/document.xml', 'word/numbering.xml', 'word/styles.xml']);
  const body = kid(tree(files.get('word/document.xml') ?? ''), 'w:document', 'w:body');
  if (!body) throw new Error(BAD);
  const lists = tree(files.get('word/numbering.xml') ?? ''), styles = all(tree(files.get('word/styles.xml') ?? ''), 'w:style');
  const id = (e: Node, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(e.attrs)?.[1];
  const count = new Map<string, number>();
  const para = (p: Node): string => {
    const pr = kid(p, 'w:pPr'), style = styles.find((s) => id(s, 'w:styleId') === kid(pr, 'w:pStyle')?.val), name = kid(style, 'w:name')?.val ?? '';
    const head = /^(?:heading (\d)|title)$/i.exec(name), text = words(p, !head).trim();
    if (!text) return '';
    if (head) return `\n${'#'.repeat(Math.min(3, Number(head[1] ?? 1)))} ${text}\n`;
    const num = kid(pr, 'w:numPr') ?? kid(style, 'w:pPr', 'w:numPr'), list = kid(num, 'w:numId')?.val, lvl = Number(kid(num, 'w:ilvl')?.val || 0);
    if (!num || list === '0') return text;
    const abs = kid(all(lists, 'w:num').find((x) => id(x, 'w:numId') === list), 'w:abstractNumId')?.val;
    const kind = kid(all(lists, 'w:abstractNum').find((x) => id(x, 'w:abstractNumId') === abs)?.k.find((l) => id(l, 'w:ilvl') === String(lvl)), 'w:numFmt')?.val;
    if (kind === 'none') return text;
    const nr = (count.get(`${list}.${lvl}`) ?? 0) + 1;
    for (const k of count.keys()) if (k.startsWith(`${list}.`) && Number(k.split('.')[1]) > lvl) count.delete(k);
    count.set(`${list}.${lvl}`, nr);
    return `${'  '.repeat(lvl)}${!kind || kind === 'bullet' ? '-' : kind === 'lowerLetter' && nr < 27 ? `${String.fromCharCode(96 + nr)})` : `${nr}.`} ${text}`;
  };
  const block = (e: Node): string[] => e.k.flatMap((c) => {
    if (c.n === 'w:p') return [para(c), ...all(c, 'w:txbxContent').slice(0, 1).flatMap(block)];
    if (c.n !== 'w:tbl') return c.n === 'w:sdt' || c.n === 'w:sdtContent' ? block(c) : [];
    const rows = c.k.filter((r) => r.n === 'w:tr').map((r) => `| ${r.k.filter((x) => x.n === 'w:tc').map((x) => block(x).join(' ').replace(/\s+/g, ' ').replace(/\|/g, '/').trim()).join(' | ')} |`);
    return rows.length ? ['', rows[0], rows[0].replace(/[^|]+/g, '---'), ...rows.slice(1), ''] : [];
  });
  return block(body).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** The text of a picked file; what is no text says where it belongs. */
export async function fileText(f: File): Promise<string> {
  const end = /\.(\w+)$/.exec(f.name)?.[1].toLowerCase() ?? '';
  if (end === 'docx') return wordText(f).catch((e) => { throw (e as Error).constructor === Error ? e : new Error(BAD); });
  if (/^(?:txt|md|markdown)$/.test(end) || (!end && f.type.startsWith('text/'))) {
    if (f.size > MOST) throw new Error('Diese Datei ist zu groß.');
    const data = await f.arrayBuffer();
    try { return new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { return new TextDecoder('windows-1252').decode(data); } // old Windows editors
  }
  throw new Error(end === 'pdf' || f.type.startsWith('image/') ? 'PDFs und Fotos gehören in den Bereich „Arbeitsblatt“. Hier gehen Word- und Textdateien.'
    : 'Hier gehen Word-Dateien (.docx) und Textdateien. Sonst kopiere den Text und füg ihn ein.');
}
