import type { Word } from './load';

/** A page of the worksheet for the AI: size in mm, its picture with the numbers on it (JPEG), and what is printed on it, '' if nobody knows (photo). */
export interface PackPage { w: number; h: number; picture: Blob; text: string }
interface Numbered { nr: number; x: number; y: number; w: number; h: number; rows: number }

// ---------- what is printed on a page, as text ----------
/** Something in a line: b is the line it stands on (mm from the top). cell: an empty cell of a table. */
interface Bit { x: number; w: number; b: number; h: number; s: string; cell?: boolean; script?: '^' | '_'; field?: boolean }

const near = (a: number, b: number, d: number) => Math.abs(a - b) <= d, end = (t: Bit) => t.x + t.w, last = <T>(a: T[], ok: (t: T) => boolean) => [...a].reverse().find(ok);
const tick = (f: Numbered) => !f.rows && f.w < 6 && f.h < 6;

/** Small and raised or lowered right behind something: x^2, x_1, 10^{-3}. */
function scripts(bits: Bit[]): Bit[] {
  const out: Bit[] = [];
  for (const t of bits.sort((a, b) => a.x - b.x)) {
    const p = last(out, (q) => t.x - end(q) > -0.25 * q.h && t.x - end(q) < 0.3 * q.h && near(q.b, t.b, 0.8 * q.h)), up = p ? (p.b - t.b) / p.h : 0;
    if (p?.script && near(up, 0, 0.1) && near(p.h, t.h, 0.2 * p.h)) { p.s += t.s; p.w = end(t) - p.x; }
    else out.push(p && !p.script && t.h < 0.85 * p.h && (up > 0.15 || up < -0.06) ? { ...t, script: up > 0 ? '^' : '_' } : t);
  }
  out.forEach((t, i) => {
    if (!t.script) return;
    const p = last(out.slice(0, i), (q) => !q.script && near(q.b, t.b, 0.8 * q.h) && end(q) > t.x - 3 * q.h);
    t.s = t.script + (t.s.length > 1 ? `{${t.s}}` : t.s);
    if (p) { t.b = p.b; t.h = p.h; }
  });
  return out;
}

/** Words of one line that belong together. */
function runs(bits: Bit[]): Bit[] {
  const out: Bit[] = [];
  for (const t of bits.sort((a, b) => a.x - b.x)) {
    const p = last(out, (q) => near(q.b, t.b, 0.15 * q.h) && t.x - end(q) < 0.6 * q.h);
    if (!p) { out.push({ ...t, script: undefined }); continue; }
    p.s += (t.x - end(p) > 0.12 * p.h && !t.script ? ' ' : '') + t.s; p.w = Math.max(p.w, end(t) - p.x);
  }
  return out;
}

/** 3 over 4 with something beside the bar between them ("+", "="): 3/4. */
function fractions(bits: Bit[]): Bit[] {
  const all = runs(bits), gone = new Set<Bit>(), group = (s: string) => (/^[\p{L}\p{N},.^]+$/u.test(s) ? s : `(${s})`), made: Bit[] = [];
  for (const a of all) for (const b of all) {
    const d = b.b - a.b, h = Math.max(a.h, b.h);
    if (gone.has(a) || gone.has(b) || d < 0.8 * h || d > 2.2 * h || Math.max(a.w, b.w) > 12 * h || !near(a.x + a.w / 2, b.x + b.w / 2, 0.3 * h)) continue;
    const x0 = Math.min(a.x, b.x), x1 = Math.max(end(a), end(b)), beside = (c: Bit) => Math.max(c.x - x1, x0 - end(c));
    const c = all.find((c) => c !== a && c !== b && c.h > 0.8 * h && (c.b - a.b) / d > 0.25 && (c.b - a.b) / d < 0.75 && beside(c) > -0.2 * h && beside(c) < 1.5 * h);
    if (!c) continue;
    gone.add(a).add(b);
    made.push({ x: x0, w: x1 - x0, b: c.b, h: c.h, s: `${group(a.s)}/${group(b.s)}` });
  }
  return made.length ? [...all.filter((t) => !gone.has(t)), ...made] : bits;
}

interface Line { b: number; h: number; s: string }
/** The lines of a part of the page, each with the height it stands at. */
function linesOf(words: Bit[], fields: Bit[]): Line[] {
  const lines: { b: number; h: number; of: Bit[] }[] = [];
  for (const t of fractions(scripts(words)).sort((a, b) => a.b - b.b)) {
    const l = last(lines, (q) => t.b - q.b < 0.4 * Math.min(t.h, q.h));
    if (l) { l.of.push(t); l.h = Math.max(l.h, t.h); } else lines.push({ b: t.b, h: t.h, of: [t] });
  }
  for (const f of fields) { // the line to write on is often drawn a little below the one the print stands on
    const l = lines.filter((q) => near(q.b, f.b, 2.6)).sort((p, q) => Math.abs(p.b - f.b) - Math.abs(q.b - f.b))[0];
    if (l) l.of.push(f); else lines.push({ b: f.b, h: f.h, of: [f] });
  }
  return lines.sort((a, b) => a.b - b.b).map(({ b, h, of }) => {
    let s = '';
    of.sort((p, q) => p.x - q.x).forEach((t, i) => {
      const p = of[i - 1], gap = p ? t.x - end(p) : 0;
      s += (!p ? '' : p.cell || t.cell || gap > (t.field && t.w > 6 ? 4 : 2.2) * h ? ' | ' : !t.script && (gap > 0.12 * h || t.field || p.field) ? ' ' : '') + t.s;
    });
    return { b, h, s: s.replace(/(\[Feld \d+\]) (?=[.,;:!?)])/g, '$1').replace(/\( (?=\[Feld)/g, '(') };
  });
}

/** Two columns of running text beside each other: where they start, end and are parted (mm). Short entries beside each other are a table and read across. */
function columns(words: Word[], fields: Numbered[]) {
  const all = [...words.map((w) => ({ ...w, n: w.s.length + 1 })), ...fields.map((f) => ({ ...f, n: 10 }))], x0 = Math.min(...all.map((t) => t.x)), x1 = Math.max(...all.map((t) => t.x + t.w));
  const rest: number[] = []; // where the whole page has a break
  let best: { x: number; top: number; low: number; n: number } | null = null, low = 1e4;
  for (const t of [...all].sort((a, b) => a.y - b.y)) { if (t.y - low > 12) rest.push((t.y + low) / 2); low = low === 1e4 ? t.y + t.h : Math.max(low, t.y + t.h); }
  for (let x = x0 + 0.3 * (x1 - x0); x < x0 + 0.7 * (x1 - x0); x++) {
    const cuts = [-1, ...rest, ...all.filter((t) => t.x < x + 1.5 && t.x + t.w > x - 1.5).map((t) => t.y + t.h / 2), 1e4].sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      const top = cuts[i - 1], low = cuts[i], part = all.filter((t) => t.y + t.h / 2 > top && t.y + t.h / 2 < low), sides = [part.filter((t) => t.x < x), part.filter((t) => t.x > x)];
      const prose = sides.every((side) => { const lines = new Set(side.map((t) => Math.round((t.y + t.h) / 3))).size; return lines > 3 && side.reduce((n, t) => n + t.n, 0) > 22 * lines; });
      if (prose && part.length > (best?.n ?? 0)) best = { x, top, low, n: part.length };
    }
  }
  return best;
}

/** What is printed on the page, line by line, with [Feld 3] where field 3 is. '' if the page has no text of its own (scan, photo). */
export function pageText(words: Word[], fields: Numbered[]): string {
  if (words.reduce((n, w) => n + (w.s.match(/[\p{L}\p{N}]/gu)?.length ?? 0), 0) < 25) return ''; // a scan with just the name of the scanner app on it
  return read(words, fields);
}

function read(words: Word[], fields: Numbered[]): string {
  const two = columns(words, fields), mid = (t: { y: number; h: number }) => t.y + t.h / 2, part = (ok: (t: Word | Numbered) => boolean) => read(words.filter(ok), fields.filter(ok));
  if (!two) return across(words, fields);
  const { x, top, low } = two, between = (t: Word | Numbered) => mid(t) > top && mid(t) < low;
  return [part((t) => mid(t) <= top), part((t) => between(t) && t.x < x), part((t) => between(t) && t.x > x), part((t) => mid(t) >= low)].filter(Boolean).join('\n\n');
}

function across(words: Word[], fields: Numbered[]): string {
  // "____" and "....." are the field itself
  const inside = (w: Word) => /^[_.…·\-–—]{2,}$/.test(w.s) && fields.some((f) => w.x + w.w / 2 > f.x - 1 && w.x + w.w / 2 < f.x + f.w + 1 && w.y + w.h > f.y - 1 && w.y < f.y + f.h + 1);
  let left: Bit[] = words.filter((w) => !inside(w)).map((w) => ({ x: w.x, w: w.w, b: w.y + 0.8 * w.h, h: w.h, s: w.s }));
  const size = left.map((w) => w.h).sort((a, b) => a - b)[left.length >> 1] ?? 4, rows: Line[] = [], flow: Bit[] = [];
  const isCell = (f: Numbered) => !f.rows && !tick(f);
  const bit = (f: Numbered): Bit => ({ x: f.x, w: f.w, b: f.rows ? f.y + f.h / f.rows - 0.8 : tick(f) ? f.y + f.h - 0.4 : f.y + Math.min(f.h / 2, 8) + 0.3 * size, h: size, s: `[Feld ${f.nr}]`, field: true, cell: isCell(f) });
  const cells = new Set(fields.filter((f) => isCell(f) && f.h < 40).sort((a, b) => a.h - b.h));
  for (const f of cells) { // a row of a table: what stands in a cell stays together, even on two lines
    const row = [...cells].filter((q) => near(q.y, f.y, 1.5) && near(q.h, f.h, 1.5)), within = (t: Bit) => t.b - 0.3 * t.h > f.y && t.b - 0.3 * t.h < f.y + f.h;
    row.forEach((q) => cells.delete(q));
    if (fields.some((q) => !row.includes(q) && within(bit(q)))) { flow.push(...row.map(bit)); continue; }
    const cols: { x: number; x1: number; of: Bit[] }[] = [];
    for (const t of left.filter(within).sort((a, b) => a.x - b.x)) {
      const c = cols[cols.length - 1];
      if (c && t.x - c.x1 < 0.9 * t.h && !row.some((q) => q.x > c.x && q.x < t.x)) { c.of.push(t); c.x1 = Math.max(c.x1, end(t)); } else cols.push({ x: t.x, x1: end(t), of: [t] });
    }
    left = left.filter((t) => !within(t));
    const parts = [...cols.map((c) => ({ x: c.x, s: linesOf(c.of, []).map((l) => l.s).join(' ') })), ...row.map(bit)];
    rows.push({ b: bit(f).b, h: size, s: parts.sort((a, b) => a.x - b.x).map((q) => q.s).join(' | ') });
  }
  flow.push(...fields.filter((f) => !isCell(f) || f.h >= 40).map(bit));
  const all = [...linesOf(left, flow), ...rows].sort((a, b) => a.b - b.b);
  return all.map((l, i) => (i && !(rows.includes(l) && rows.includes(all[i - 1])) && l.b - all[i - 1].b > 2.6 * Math.max(size, l.h) ? '\n' : '') + l.s).join('\n');
}

// ---------- the file ----------
/** Signs the standard font of a PDF does not have, the way the AI writes them itself. */
const SIGNS: Record<string, string> = {
  '−': '-', '‐': '-', '‑': '-', '‒': '-', '―': '-', '⁄': '/', '∕': '/', '∙': '·', '⋅': '·', '∗': '*', '∶': ':', '′': "'", '″': '"', '‟': '"', '●': '•', '▪': '•', '■': '•', '◦': '•', '○': '•', '►': '•', '➢': '•', '✓': '•', '□': '[ ]', '☐': '[ ]',
  '→': '->', '←': '<-', '↔': '<->', '⇒': '=>', '⇔': '<=>', '⇌': '<=>', '√': '\\sqrt ', '≤': '\\le ', '≥': '\\ge ', '≠': '\\ne ', '≈': '\\approx ', '≡': '\\equiv ', '∼': '~', '≅': '\\cong ', '∝': '\\propto ', '∞': '\\infty ', '∫': '\\int ', '∑': '\\sum ', '∏': '\\prod ', '∂': '\\partial ', '∇': '\\nabla ',
  '∈': '\\in ', '∉': '\\notin ', '∅': '\\emptyset ', '∪': '\\cup ', '∩': '\\cap ', '⊂': '\\subset ', '⊆': '\\subseteq ', '∧': '\\land ', '∨': '\\lor ', '∀': '\\forall ', '∃': '\\exists ', '∠': '\\angle ', '∡': '\\angle ', '⊥': '\\perp ', '∥': '\\parallel ', '△': '\\triangle ', 'ϕ': '\\varphi ', 'ϑ': '\\vartheta ', 'ϵ': '\\epsilon ',
};
'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi o pi rho varsigma sigma tau upsilon varphi chi psi omega'.split(' ').forEach((n, i) => {
  SIGNS[String.fromCharCode(0x3b1 + i)] = n === 'o' ? 'o' : `\\${n} `;
  if (/^(gamma|delta|theta|lambda|xi|pi|sigma|upsilon|varphi|psi|omega)$/.test(n)) SIGNS[String.fromCharCode(0x391 + i)] = `\\${n.replace('varp', 'p').replace(/^./, (c) => c.toUpperCase())} `;
});

/** Only signs the font has. lost: how many could not be said in any other way. */
export function printable(s: string, has: (code: number) => boolean): { s: string; lost: number } {
  let lost = 0;
  const flat = (t: string) => t.normalize('NFKD').replaceAll('−', '-');
  const one = (c: string, again = true): string => {
    const code = c.codePointAt(0)!;
    if (c === '\n') return c;
    if (/\s/.test(c)) return ' ';
    if (code === 0xad || /[\p{Cc}\p{Cf}\p{M}]/u.test(c)) return '';
    if (has(code)) return c;
    if (SIGNS[c]) return SIGNS[c];
    const parts = [...c.normalize('NFKD')].filter((q) => !/\p{M}/u.test(q)); // č, ﬁ, ⅓, the slanted letters of a formula editor
    if (again && parts.join('') !== c) return parts.map((q) => one(q, false)).join('');
    if (/\p{Co}/u.test(c)) return '•'; // from a symbol font, nearly always the dot of a list
    lost++;
    return '?';
  };
  const out = s.normalize('NFC').replace(/[¹²³]*[⁰-ⁿ][⁰-ⁿ¹²³]*/g, (m) => `^{${flat(m)}}`).replace(/[₀-₎]+/g, (m) => `_{${flat(m)}}`);
  return { s: [...out].map((c) => one(c)).join(''), lost };
}

const PT = 72 / 25.4, A4 = [595.28, 841.89] as const, EDGE = 48;

/** One PDF with everything an AI needs: page 1 the prompt as text, the pages as pictures with the numbers, and their text for the chats that only read the text of a PDF. */
export async function packFile(pages: PackPage[], prompt: string, name: string): Promise<File> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create(), plain = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), set = new Set(plain.getCharacterSet()), has = (c: number) => set.has(c);
  doc.setTitle(printable(name, has).s);

  function write(title: string, text: string) {
    let page = doc.addPage([...A4]), y = A4[1] - EDGE - 12;
    page.drawText(title, { x: EDGE, y, size: 16, font: bold });
    y -= 8;
    for (const line of printable(text, has).s.split('\n')) {
      const font = /^(?!ENDE)[A-ZÄÖÜ]{4,}(, SEITE \d+)?$/.test(line) ? bold : plain, hang = line.startsWith('- ') ? plain.widthOfTextAtSize('- ', 10) : 0, wide = (s: string) => font.widthOfTextAtSize(s, 10) > A4[0] - 2 * EDGE - hang, out: string[] = [];
      let now = '';
      for (let w of line.match(/\[Feld \d+\]\S*|\S+/g) ?? []) {
        if (now && wide(`${now} ${w}`)) { out.push(now); now = ''; }
        while (wide(w)) { let n = w.length - 1; while (wide(w.slice(0, n))) n--; out.push(w.slice(0, n)); w = w.slice(n); }
        now += (now && ' ') + w;
      }
      [...out, now].forEach((s, i) => {
        y -= s ? 13.4 : 8;
        if (!s) return;
        if (y < EDGE) { page = doc.addPage([...A4]); y = A4[1] - EDGE - 10; }
        page.drawText(s, { x: EDGE + (i ? hang : 0), y, size: 10, font });
      });
    }
  }

  write('AUFTRAG', prompt);
  // where the font has no letters for the language of the sheet, the text would be question marks: then only the picture counts
  const texts = pages.map(({ text }) => { const all = text.match(/\p{L}/gu)?.length ?? 0, greek = text.match(/[α-ωά-ώ]{2}/gu)?.length ?? 0; return printable(text, has).lost + 2 * greek > 0.15 * all ? '' : text; });
  for (const [i, p] of pages.entries()) {
    const top = 9 * PT, w = p.w * PT, h = p.h * PT, page = doc.addPage([w, h + top]);
    page.drawText(`Arbeitsblatt, Seite ${i + 1} von ${pages.length}${texts[i] ? ' (Bild; derselbe Text steht am Ende der Datei)' : ' (Bild)'}`, { x: 12, y: h + top * 0.35, size: 9, font: plain, color: rgb(0.35, 0.35, 0.35) });
    page.drawImage(await doc.embedJpg(await p.picture.arrayBuffer()), { x: 0, y: 0, width: w, height: h });
  }
  if (texts.some(Boolean)) write('TEXT DES ARBEITSBLATTS', ['Derselbe Inhalt wie auf den Bildern, als Text. Die Nummer in eckigen Klammern steht dort, wo auf dem Blatt das Feld ist. Ein | trennt Spalten.', ...texts.flatMap((t, i) => ['', `ARBEITSBLATT, SEITE ${i + 1}`, t || 'Diese Seite gibt es nur als Bild.'])].join('\n'));
  return new File([(await doc.save()) as BlobPart], `${name} für die KI.pdf`, { type: 'application/pdf' });
}
