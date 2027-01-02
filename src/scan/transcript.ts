import { SCAN_PROMPT } from './prompt';

/** One handwritten line: its words in order, null = ink that is there but must not be used (unreadable, crossed out, drawn). */
export type Line = (string | null)[];
/** What the AI read: page number -> its lines, and whether the closing ENDE came along (without it the answer was cut off). */
export interface Transcript { pages: Map<number, Line[]>; complete: boolean; /** Pages that are not simply written line below line. */ blocks?: Map<number, Block[]> }
/** Lines that stand below each other, a column of a table, a note on the margin: from which line of its page on, and roughly where (left, top, right, bottom as parts of the page). */
export interface Block { from: number; box: [number, number, number, number]; /** Column of a table the AI sent without places: which one, of how many. */ col?: [number, number] }

/** Longest answer taken: about 40 written pages. */
export const SCAN_MAX = 200_000;

const HEAD = /^[^\p{L}\d|]*(?:seite|page|blatt)[\s:.#]*(?:nr\.?\s*)?(\d{1,3})(?:\s*(?:von|of|\/)\s*\d+)?[^\p{L}\d]*(?:\([^)]*\)|fortsetzung|continued)?[^\p{L}\d]*$/iu;
const TITLE = /^[^\p{L}\d|]*(?:seite|page)\s*(\d{1,3})\b/iu; // "SEITE 2: Zellatmung", only where the lines have numbers
const BAR = /^[\s>*•+-]*(\|?)\s*(?:zeile|line)?\s*(\d{1,3})\s*[.:)]?\s*\|\s?(.*)$/i; // "12| Text", what the prompt asks for, also as a table row
const COLON = /^\s*[([]?(?:zeile|line)?\s*(\d{1,3})(?:\s*[:)\]]\s*|\s*[.–-]?(?:\s+|$))(.*)$/i; // "12: Text", "12. Text", "12 Text": only if the numbers really count the lines
const END = /^[^\p{L}\d|]*(?:ende|end)(?:\s+der\s+(?:abschrift|datei|antwort|transkription))?[^\p{L}\d]*$/iu;
const FRAME = /^[^\p{L}\d|]*(?:hand(?:schrift|writing)(?:\s+v?\d+)?|ende\s+(?:der\s+|von\s+)?(?:seite|handschrift)(?:\s+\d+)?)[^\p{L}\d]*$/iu;
// "BLOCK links 5, oben 12, rechts 45, unten 30": what stands between the numbers is free, other words are not
const BLOCK = /^[^\p{L}\d|]*block(?:\s*(?:nr\.?\s*)?\d+\s*[:.)–-])?((?:[^\p{L}]|links|oben|rechts|unten|left|top|right|bottom|bis|von)+)$/iu;
const boxOf = (l: string): Block['box'] | null => {
  const s = BLOCK.exec(l)?.[1] ?? '', num = (v: string) => Number(v.replace(',', '.')), named = ['links|left', 'oben|top', 'rechts|right', 'unten|bottom'].map((w) => new RegExp(`(?:${w})[^\\p{L}\\d]*(\\d+(?:[.,]\\d+)?)`, 'iu').exec(s)?.[1]);
  const n = named.every(Boolean) ? named.map((v) => num(v!)) : s.match(/\d+(?:[.,]\d+)?/g)?.slice(-4).map(num);
  if (n?.length !== 4) return null;
  const whole = Math.max(...n) > 100 ? 1000 : 100, [a, b, c, d] = n.map((v) => Math.min(1, v / whole)); // Gemini likes to count to 1000
  return c > a && d > b ? [a, b, c, d] : null;
};
const COLUMN = /^BLOCK SPALTE (\d+) VON (\d+)$/, RULE = /^[\s>]*\|?(?:\s*:?-{2,}:?\s*\|)+(?:\s*:?-{2,}:?)?\s*$/;
/** Tables in Markdown, or lines with " | " between the cells, rewritten as one block per column: that is how page.ts looks for them. */
function columns(text: string): string {
  const all = text.split('\n'), out: string[] = [], cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());
  for (let i = 0; i < all.length;) {
    const ruled = RULE.test(all[i + 1] ?? '') && all[i].includes('|'), row = (l = '') => (ruled ? l.includes('|') && !HEAD.test(l) : /^\s*\d{1,3}\s*\|.*\S \| /.test(l) && cells(l).length === cells(all[i]).length);
    let k = i;
    while (k < all.length && row(all[k])) k++;
    let rows = all.slice(i, k).filter((l) => !RULE.test(l)).map(cells);
    const body = ruled ? rows.slice(1) : rows, step = Number(body[0]?.[0]), numbered = body.length > 0 && body.every((c, j) => /^\d{1,3}$/.test(c[0]) && Number(c[0]) === step + j) && (!ruled || step === 1 || Number(rows[0][0]) === step - 1);
    if (numbered) rows = rows.map((c) => c.slice(1));
    const n = Math.max(0, ...rows.map((c) => c.length));
    if (rows.length < 2 || n < 2) { out.push(all[i++]); continue; }
    const bars = numbered || all.some((l, j) => (j < i || j >= k) && BAR.test(l));
    for (let c = 0; c < n; c++) { out.push(`BLOCK SPALTE ${c + 1} VON ${n}`); rows.map((r) => r[c]).filter(Boolean).forEach((t, j) => out.push(bars ? `${j + 1}| ${t}` : t)); }
    out.push('BLOCK SPALTE 0 VON 0'); // what follows stands below the table
    i = k;
  }
  return out.join('\n');
}
const FENCE = /^[\s>]*(?:`{3,}|~{3,})(.*)$/;
const SAYS_NO = /\b(?:ich|i)\b.*\b(?:nicht|keine?n?|can'?t|cannot|unable|don't)\b|\bleider\b|tut mir leid|\bsorry\b/i;
const TALK = /^(?:klar|gerne|natürlich|hier (?:ist|kommt) (?:die|deine))\b.*[:!.]$|\b(?:möchtest du|soll ich|sag (?:mir )?bescheid|lass (?:es )?mich wissen|would you like|let me know)\b/i;
// [?] [-] [Skizze], what is left of formulas, and the other ways chatbots say "unreadable"
const SKIP = /\[[^\]]*\]|\\[a-z]+|\^|_\{|\ufffd|[({<]\?+[)}>]|(?<!\S)\?{2,}(?!\S)|\((?:un(?:leserlich|lesbar)|(?:durch)?gestrichen|leer|keine handschrift|skizze|zeichnung|diagramm|illegible|crossed out|drawing|sketch)[^)]*\)/gi;

const NAMED: Record<string, string> = { __proto__: null as never, amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', szlig: 'ß', rarr: '→', larr: '←', middot: '·', bull: '•', hellip: '…', ndash: '–', shy: '' };
const TEX: Record<string, string> = { __proto__: null as never,
  to: '→', rightarrow: '→', longrightarrow: '→', leftarrow: '←', uparrow: '↑', downarrow: '↓', leftrightarrow: '↔', Rightarrow: '⇒', Leftrightarrow: '⇔', implies: '⇒', iff: '⇔',
  cdot: '·', times: '×', div: '÷', pm: '±', approx: '≈', neq: '≠', ne: '≠', leq: '≤', le: '≤', geq: '≥', ge: '≥', Delta: 'Δ', pi: 'π', infty: '∞', circ: '°', bullet: '•', checkmark: '✓',
};
const small = (s: string, low: boolean) => [...s].map((c) => (low ? '₀₁₂₃₄₅₆₇₈₉' : '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ')['0123456789+-n'.indexOf(c)]).join('');
const marks = (s: string) => s.trim().split(/\s+/).map(() => '[-]').join(' ');

/** Characters as they were meant: invisible ones out, every space a space, full-width, HTML and split-up umlauts (a + ¨) back to normal. */
const plain = (s: string) => s.replace(/\r\n?|[\v\f\u0085\u2028\u2029]/g, '\n')
  .replace(/\u00ad(?=[^\S\n]*(?:\n|$))/g, '-').replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\u20e3\ufe00-\ufe0f\ufeff]/g, '').replace(/[^\S\n]/g, ' ')
  .replace(/[\uff01-\uff5e\ufb00-\ufb06\u{1d400}-\u{1d7ff}]/gu, (c) => c.normalize('NFKC')).normalize('NFC')
  .replace(/<(s|del|strike)>(.{0,200}?)<\/\1>/gi, '~~$2~~').replace(/<sub>(.{0,50}?)<\/sub>/gi, '_{$1}').replace(/<sup>(.{0,50}?)<\/sup>/gi, '^{$1}')
  .replace(/<\/?(?:br|p|div|li|[uo]l|h\d|pre|tr)\b[^<>\n]*>/gi, '\n').replace(/<\/?(?:b|i|u|em|strong|mark|span|code|font|t[dh])\b[^<>\n]*>/gi, '')
  .replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|([aou])uml|(\w+));/gi, (m, d, x, u, n) => (d || x ? String.fromCodePoint(d ? Number(d) : parseInt(x, 16)) : u ? `${u}\u0308`.normalize('NFC') : NAMED[n] ?? m));

/** One row without what the chatbot put around the words (Markdown, LaTeX, source marks). Typographic signs become the ones a hand writes. */
const clean = (s: string) => s.replace(/【[^】]{0,99}】|\ue200[^\ue201]{0,99}\ue201|\[cite[^\]]{0,99}\]|:contentReference\[[^\]]{0,99}\](?:\{[^}]{0,99}\})?/g, '')
  .replace(/\\(?:text\w*|math\w+|ce|underline)\{([^{}]*)\}/g, '$1').replace(/\^\{?\\circ\}?/g, '°').replace(/\\([a-z]+)/gi, (m, n) => TEX[n] ?? m)
  .replace(/(?<=[\p{L})])_(?:\{(\d+)\}|(\d+))/gu, (_, a, b) => small(a ?? b, true))
  // a formula word by word: letters, digits and signs are written as they are, powers, fractions and roots are not
  .replace(/(?<!\\)\$\$?([^$]+)\$\$?|\\\((.{1,300}?)\\\)/g, (_, a, b) => (a ?? b).replace(/\\[,;:! ]/g, ' ').replace(/\{[^{}]*\}/g, (g: string) => g.replace(/\s/g, '')).split(' ').map((w: string) => (/[\\^_{}]/.test(w) ? '[-]' : w)).join(' '))
  .replace(/(?<=[\p{L}\d)])\^(?:\{([\d+\-n]+)\}|([+-]?\d+(?:[+-](?![\p{L}\d]))?|[+\-n]))/gu, (_, a, b) => small(a ?? b, false))
  .replace(/_{3,}/g, '[-]').replace(/~~(.{1,300}?)~~/g, (_, x) => marks(x)) // crossed out, or a gap to fill in
  .replace(/\*\*|`/g, '').replace(/(?<![\p{L}\d\\])(__?|\*|==)(?=[^\s*_=])(.{1,300}?)(?<=\S)\1(?![\p{L}\d])/gu, '$2').replace(/^([\s\d|]*)#{1,6}\s+(?=\S)/, '$1').replace(/\\([!-/:-@[-`{-~])/g, '$1')
  .replace(/[“”‟]/g, '"').replace(/[‘’´]/g, "'").replace(/…/g, '...').replace(/[‐‑−]/g, '-').replace(/—/g, '–').replace(/[│¦∣❘ǀ]/g, '|').replace(/[●▪◦‣∙]/g, '•')
  .replace(/[➔➜➝➞➡⟶]/g, '→').replace(/<-{1,4}>/g, '↔').replace(/<={1,4}>/g, '⇔').replace(/-{1,4}>/g, '→').replace(/={1,4}>/g, '⇒').replace(/<-{1,4}(?=\s|$)/g, '←').replace(/<=/g, '≤').replace(/>=/g, '≥').replace(/!=/g, '≠');

const split = (row: string): Line => row.replace(SKIP, (m) => (/\s/.test(m) ? '[?]' : m)) // a mark with spaces in it stays one word
  .split(/\s+/).filter(Boolean).map((w) => (new RegExp(SKIP.source, 'i').test(w) ? null : w));
/** One line of text as words. */
export const words = (text: string): Line => split(clean(plain(text)));

/** Where the JSON that starts here ends, and that piece; brackets still open at the end of a cut-off answer are closed. */
function piece(s: string): { json: string; end: number; cut: boolean } {
  const open: string[] = [];
  let str = false, i = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if (str) { if (c === '\\') i++; else if (c === '"') str = false; } else if (c === '"') str = true; else if (c === '[' || c === '{') open.push(c === '[' ? ']' : '}');
    else if (c === ']' || c === '}') { open.pop(); if (!open.length) return { json: s.slice(0, i + 1), end: i + 1, cut: false }; } else if (c === '`') break;
  }
  return { json: s.slice(0, i).replace(/[\s,]+$/, '') + (str ? '"' : '') + open.reverse().join(''), end: i, cut: true };
}

/**
 * The answer as JSON, in case the AI prefers that. Shapes differ ({ seiten: [{ seite, zeilen: [...] }] }, { "SEITE 1": [...] }, [["…"], ["…"]], one object
 * per line …), so every one is rewritten as rows of the format itself: numbers of pages are found by their key, texts by theirs or by standing in a list.
 */
function jsonRows(text: string): string[] | null {
  const out: string[] = [];
  let page = 0, n = 0, cut = false, found = false;
  const turn = (p: unknown) => { const q = Number(p); if (Number.isInteger(q) && q > 0 && q !== page) { page = q; n = 0; out.push(`SEITE ${q}`); } };
  const walk = (v: unknown, key = 'text') => {
    if (typeof v === 'string') {
      const ls = v.split('\n');
      if (!/^(?:\d+|te?xt|zeilen?|lines?|inhalt|content|abschrift|(?:transkript|transcript)\w*)$/i.test(key)) return;
      if (ls.length > 1 && ls.some((l) => BAR.test(l))) out.push(...ls); else for (const l of ls) out.push(`${++n}| ${BAR.exec(l)?.[3] ?? l}`);
    } else if (Array.isArray(v)) {
      const line = /^(?:zeilen|lines)$/i.test(key), pages = /^(?:seiten|pages)$/i.test(key) || (!line && v.every(Array.isArray)); // [["Die", "Zelle"]] under "zeilen" are words
      v.forEach((x, i) => { if (pages) turn(i + 1); walk(line && Array.isArray(x) ? x.join(' ') : x); });
    } else if (v && typeof v === 'object') {
      const all = Object.entries(v);
      for (const [k, x] of all) if (/^(?:seite|page|seitennummer|page_?number)$/i.test(k) || (/^(?:nummer|nr)$/i.test(k) && all.some((e) => Array.isArray(e[1])))) { if (typeof x !== 'object' && out.at(-1) === `SEITE ${page}`) out.pop(); turn(x); }
      for (const [k, x] of all) { const m = /^(?:seite|page)?[\s_-]*(\d{1,3})$/i.exec(k); if (m && (typeof x === 'object' || /\D/.test(k))) { turn(m[1]); walk(x); } else walk(x, k); }
    }
  };
  for (const start = /^ *(?=\[\s*["[{]|\{\s*")/gm; ;) {
    const m = start.exec(text);
    if (!m) break;
    const p = piece(text.slice(start.lastIndex));
    for (let s = p.json, t = 0; t < 4; t++) {
      try { walk(JSON.parse(s.replace(/,(?=\s*[\]}])/g, ''))); found = true; cut = p.cut; break; } catch { if (!p.cut) break; s = piece(s.slice(0, Math.max(0, s.lastIndexOf(',')))).json; }
    }
    start.lastIndex += p.end;
  }
  return found && out.some((l) => BAR.test(l)) ? [...out, ...(cut ? [] : ['ENDE'])] : null;
}

/** Is b the line a once more? The start of it (the answer was cut off there) or, `loose`, mostly the same words. */
const again = (a: Line, b: Line, loose: boolean) => {
  const [x, y] = [a, b].map((l) => l.map((w) => w ?? '[?]').join(' '));
  return x.startsWith(y) || y.startsWith(x) || (loose && a.filter((w) => b.includes(w)).length >= 0.5 * Math.max(a.length, b.length));
};

/**
 * Reads the answer to SCAN_PROMPT, pasted or from a file. Made for what chatbots really send: a code block with chatter around it,
 * several blocks (the answer went on after "weiter"), bold page headings, missing line numbers, another number style, JSON.
 * Numbered lines count wherever they stand; only without numbers do code blocks and headings have to tell the text from the chatter.
 */
export function parseTranscript(raw: string): Transcript {
  let text = plain(raw.slice(0, SCAN_MAX));
  const close = SCAN_PROMPT.split('\n').at(-1)!, asked = text.lastIndexOf(close);
  if (asked >= 0) text = text.slice(asked + close.length); // the whole chat was copied: the example in the prompt is not the answer
  const json = jsonRows(text), count = (re: RegExp) => text.match(re)?.length ?? 0;
  if (json) text = json.join('\n');
  if (!text.trim().includes('\n')) text = text.replace(/\\n/g, '\n');
  if (count(/^ *>/gm) > 0.5 * count(/^ *\S/gm)) text = text.replace(/^ *> ?/gm, ''); // all of it quoted
  // copied from the rendered page, all lines can end up in one
  if (count(/(?<!\S)\d{1,3} ?\|/g) > Math.max(2, 1.5 * count(/^ *\S/gm))) text = text.replace(/\s+(?=(?:seite \d+ )?\d{1,3} ?\||ENDE\W*$)/gi, '\n').replace(/^(.*seite \d+) (?=\d+ ?\|)/gim, '$1\n');

  text = columns(text);

  const lines = text.split('\n'), odd = lines.filter((l) => FENCE.test(l)).length % 2 === 1;
  const rows: string[] = [], inside: boolean[] = [], put = (l: string, on: boolean) => { rows.push(l); inside.push(on); };
  let open = false;
  lines.forEach((l, i) => {
    const f = FENCE.exec(l);
    if (!f) return put(clean(l).trim(), open);
    // a block that was cut off is never closed: then one fence is missing, and the one before the next heading or number opens a block
    let k = i + 1;
    while (k < lines.length && !lines[k].trim()) k++;
    const rest = clean(f[1]).trim(), code = /^[\w+-]*$/.test(rest), next = clean(lines[k] ?? '');
    open = !open || rest !== '' || (odd && (HEAD.test(next) || FRAME.test(next) || BAR.test(next)));
    put('```', false);
    if (!code) put(rest, open);
  });
  const isText = (l: string) => l !== '' && l !== '```' && !HEAD.test(l) && !FRAME.test(l) && !BLOCK.test(l) && !COLUMN.test(l);
  const fenced = rows.some((l, i) => inside[i] && isText(l)), top = rows.findIndex((l) => HEAD.test(l) || FRAME.test(l));
  const counted = (l: string, i: number) => isText(l) && (fenced ? inside[i] : i > top); // the rest is chatter
  const barred = rows.filter((l) => BAR.test(l)).length, free = rows.filter((l, i) => counted(l, i) && !BAR.test(l) && !END.test(l)).length;
  const filled = rows.filter(Boolean), lead = filled.some((l, i) => BAR.exec(l)?.[2] === '1' && i > 0 && !isText(filled[i - 1])); // "SEITE 1" and right below it "1| …"
  const bars = barred > 0 && (lead || barred >= 0.5 * free); // then whatever has no number is chatter
  let seq = 0, hits = 0;
  if (!bars) rows.forEach((l, i) => { if (HEAD.test(l)) seq = 0; const m = counted(l, i) && COLON.exec(l); if (m) { if (Number(m[1]) === seq + 1) hits++; seq = Number(m[1]); } });
  const colon = !bars && hits > 0 && hits >= 0.8 * free; // "1. Aufgabe" in the notes themselves is no line number

  // without numbers a "Seite 57" among headings like "SEITE 1" is a line of the notes
  const style = (l: string) => l.replace(/\d[^]*/, '').replace(/[\s#:.]/g, ''), first = rows.find((l) => HEAD.test(l)) ?? '';
  if (!bars && !colon) { // no numbers at all: is that a transcript, or the chatbot saying why there is none?
    const own = rows.filter(counted), bare = !fenced && top < 0;
    if (((bare || own.length < 4) && SAYS_NO.test(own[0] ?? '')) || (bare && (own.length < 3 || own.some((l) => l.split(' ').length > 20)))) return { pages: new Map(), complete: false };
  }

  const blocks = new Map<number, Block[]>(), pages = new Map<number, Line[]>(), at = new Map<Line[], Map<number, number>>(); // page -> line number -> where that line is
  let page = 1, last = 0, live = true, repeat = false, complete = false;
  rows.forEach((l, i) => {
    if (l === '```') { repeat = true; return; }
    if (!l) return;
    const col = COLUMN.exec(l)?.slice(1).map(Number);
    if (col || BLOCK.test(l)) {
      const box: Block['box'] | null = col ? [0, 0, 1, 1] : boxOf(l), key = pages.get(page) ?? [], list = blocks.get(page) ?? [];
      pages.set(page, key);
      if (!box || (!col && String(list.at(-1)?.box) === String(box))) return; // said once more after "weiter"
      blocks.set(page, [...list, { from: key.length, box, ...(col?.[0] && { col: [col[0] - 1, col[1]] as [number, number] }) }]);
      at.delete(key); last = 0; live = true; // the numbers may begin again
      return;
    }
    const slip = bars ? COLON.exec(l) : null; // a bar forgotten in the middle
    const m = bars ? BAR.exec(l)?.slice(1) ?? (last && Number(slip?.[1]) === last + 1 ? slip : null) : colon && counted(l, i) ? COLON.exec(l) : null;
    const nr = m ? Number(m[1]) : 0, body = m ? (m[0] === '|' ? m[2].replace(/\s*\|\s*$/, '') : m[2]) : l;
    const follows = () => { let k = i; while (k < i + 4 && rows[k] && rows[k] !== '```' && !BAR.test(rows[k])) k++; return last > 0 && Number(BAR.exec(rows[k] ?? '')?.[2]) === last + 1; };
    if (!nr) {
      const h = HEAD.exec(l) ?? (bars && !follows() ? TITLE.exec(l) : null);
      if (h && (bars || colon || style(l) === style(first))) { page = Number(h[1]); last = 0; live = repeat = true; return; }
      if (END.test(l) && (bars || colon || /END/.test(l))) { complete = true; live = fenced; return; }
      if (FRAME.test(l)) { live ||= /^\W*h/i.test(l); return; }
      if (!bars && !colon && !fenced && TALK.test(l) && (i === 0 || !rows[i - 1])) return;
      if (!live || !(counted(l, i) || (HEAD.test(l) && i > top)) || (bars && !follows())) return; // between line 3 and line 4 stands the rest of line 3, anywhere else chatter
    } else if (body === 'ENDE' && !rows.slice(i + 1).some((q) => BAR.test(q))) { complete = true; return; }
    const ws = split(body);
    if (!ws.length) return;
    if (nr === 1 && last > 1 && pages.get(page)?.length && !again(pages.get(page)![0], ws, true)) page++; // counting starts again without a heading: the next page
    const key = pages.get(page) ?? [], known = at.get(key) ?? new Map<number, number>();
    pages.set(page, key); at.set(key, known);
    complete = false;
    // after "weiter" the AI may repeat the heading and the last lines: what is already there is not added twice, a line cut off there is completed
    const same = JSON.stringify(ws), old = known.get(nr), twin = repeat ? key.findIndex((k, j) => JSON.stringify(k) === same || (!nr && j === key.length - 1 && again(k, ws, false))) : -1;
    const hit = old !== undefined && again(key[old], ws, nr !== last) ? old : twin;
    last = nr || last;
    if (hit >= 0) { if (ws.join(' ').length >= key[hit].join(' ').length) key[hit] = ws; return; }
    repeat = false;
    if (nr && old === undefined) known.set(nr, key.length);
    key.push(ws);
  });
  // a page without a single word ("SEITE 2: [keine Handschrift]") is no page
  return { pages: new Map([...pages].filter(([, ls]) => ls.some((l) => l.some(Boolean))).sort((a, b) => a[0] - b[0])), complete, ...(blocks.size && { blocks: new Map([...blocks].map(([n, bs]) => [n, bs.filter((b) => b.from < (pages.get(n)?.length ?? 0))] as const).filter((e) => e[1].length)) }) };
}

export const countWords = (t: Transcript) => [...t.pages.values()].flat(2).filter(Boolean).length;
