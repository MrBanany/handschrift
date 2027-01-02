/**
 * Drawings of school maths from one line an AI writes reliably:
 *
 *   [[baum: rot 3/5 (rot 2/4, blau 2/4); blau 2/5 (rot 3/4, blau 1/4)]]   probability tree, up to 4 stages
 *   [[schriftlich: 345 + 278]]                                            + - * : on paper, one digit per box, with carries
 *   [[schriftlich: 7 : 4 = 1,75]]                                         a result with a comma: divided on past the comma, else "R 3"
 *   [[schriftlich: (x^3 - 6x^2 + 11x - 6) : (x - 1)]]                     polynomial division
 *   [[schriftlich: Primfaktoren 84]]                                     split into prime factors, 84 | 2 and so on
 *   [[dreisatz: …]], [[diagramm: …]]                                      see dreisatz.ts
 *   [[übergang: A>B 0,3; …]]                                              transition graph, see uebergang.ts
 *
 * clean() cuts such a block out (extractRechnen) and puts back one token on its own line; this file parses it, does the
 * sums itself (exactly, with whole numbers) and plans every digit and stroke; layout() draws the plan (placeRechnen).
 * What cannot be read or does not fit is written as plain text.
 */

import { drawChart, drawDreisatz, tableAsDreisatz } from './dreisatz';
import { FRAC, INDENT, RECHNEN, SP } from './markers';
import { drawGraph } from './uebergang';

const BLOCK = /\[\[\s*(baum(?:diagramm)?|schriftlich|polynomdivision|dreisatz|diagramm|übergang(?:sgraph)?|uebergang(?:sgraph)?)\s*:([^[\]]*)\]\]?/gi;
const DRAW: Record<string, typeof drawChart | typeof drawDreisatz | typeof drawGraph> = { d: drawDreisatz, c: drawChart, u: drawGraph };

/** Replaces every block by put(token) or, if it cannot be read, by its bare text. tidy: clean() for the texts in a tree. */
export const extractRechnen = (text: string, tidy: (x: string) => string, put: (token: string) => string) => writtenOut(tableAsDreisatz(text)).replace(BLOCK, (_, kind: string, raw: string) => {
  const spec = raw.replace(/\s+/g, ' ').trim(), k = /^[uü]/i.test(kind) ? 'u' : /^dr/i.test(kind) ? 'd' : /^di/i.test(kind) ? 'c' : /^b/i.test(kind) ? 'b' : 's', body = k === 's' ? spec : tidy(spec);
  return (DRAW[k]?.(body) ?? (k === 'b' ? parseTree(body) : k === 's' && calc(body))) ? put(RECHNEN[0] + k + body.replace(/\s/g, SP) + RECHNEN[1]) : `\n${spec}\n`;
});

export interface RLabel { x: number; y: number; text: string; size: number; align: 'left' | 'center' | 'right' } // y: baseline; spaces are SP
/** Everything in mm from the left margin and the baseline of the line the drawing starts on, y down. */
export interface RechnenPlan { rows: number; labels: RLabel[]; strokes: [number, number, number, number][]; curves?: { p: [number, number][]; head?: boolean }[]; text: string } // rows: lines it reaches below its first one; curves: four Bézier points, head: an arrow head at the end
export interface RechnenOpts { width: number; xh: number; lineH: number; maxRows: number; measure: (text: string, size: number) => number; digit: [number, number]; stacked: [number, number] } // digit, stacked: top and bottom of this hand's digits / fractions (mm from the baseline)

const spec = (token: string) => token.slice(2, -1).replaceAll(SP, ' ');
export const planRechnen = (token: string, o: RechnenOpts): RechnenPlan | null => {
  const p = DRAW[token[1]] ? DRAW[token[1]](spec(token))?.plan(o) : token[1] === 'b' ? planTree(parseTree(spec(token)), o) : calc(spec(token))?.plan(o);
  return p && p.rows <= o.maxRows ? p : null;
};
/** One that does not fit on the page, as plain lines. */
export const rechnenAsLines = (token: string): string[] => {
  if (DRAW[token[1]]) return DRAW[token[1]](spec(token))?.lines ?? [spec(token)];
  if (token[1] !== 'b') return [calc(spec(token))?.text ?? spec(token)];
  const list = (ns: Node[], depth: number): string[] => ns.flatMap((n) => [`${INDENT.repeat(Math.min(3, depth))}- ${n.name}${n.prob ? `: ${n.prob}` : ''}`, ...list(n.kids, depth + 1)]);
  return list(parseTree(spec(token)) ?? [], 0);
};

// ---------- a calculation an AI wrote out itself ----------

const N = String.raw`\d[\d. ]*(?:,\d+)?`, RULE = /^[-–—_=─]{2,}$/, NUMERIC = new RegExp(`^(?:[+\\-−–=]? ?${N}|[-–—_=─]{2,})$`);
const SUM = new RegExp(`^([+\\-−–]) ?(${N})$`), PRODUCT = new RegExp(`^(${N}) ?[·⋅*×x] ?(${N})(?: ?= ?(${N})?)?$`), QUOTIENT = new RegExp(`^(${N}) ?[:÷/] ?(${N}) ?= ?(${N})(?: ?R(?:est)?\\.? ?(\\d+))?$`);
const plain = (s: string) => s.replace(/[ .=]/g, '');
/** The digits that count: 6960, 696 and 6,96 are the same row of a multiplication. */
const core = (s: string) => s.replace(/\D/g, '').replace(/^0+|0+$/g, '');
/** The numbers below the first line of a division as the app would write them. */
const stepsOf = (spec: string) => {
  const rows = new Map<number, string>();
  for (const l of calc(spec)?.plan({ width: Infinity, xh: 1, lineH: 2, maxRows: Infinity, measure: () => 0, digit: [-1, 0], stacked: [-1, 0] })?.labels ?? []) rows.set(l.y, (rows.get(l.y) ?? '') + l.text);
  return [...rows].sort((a, b) => a[0] - b[0]).map((r) => r[1]).filter((r) => !r.includes(':')).map((r) => String(Number(r.replace('-', ''))));
};
/** The calculation that starts at line i and how many lines it takes, if the result written there is right. */
function writtenAt(ls: string[], i: number): { spec: string; n: number } | null {
  const ends = (spec: string, res: string) => calc(spec)?.text.split(' = ')[1]?.replace(/ R .*/, '') === plain(res);
  let j = i + 1, m: RegExpExecArray | null;
  const first = ls[i];
  if ((m = /^(\d+) ?\| ?\d+$/.exec(first))) {
    while (/^\d+ ?\| ?\d*$/.test(ls[j] ?? '')) j++;
    const own = ls.slice(i, j).map((l) => l.split('|').map(Number)), fits = own.every(([a, p], k) => !p || a / p === (own[k + 1]?.[0] ?? 1)), spec = `Primfaktoren ${m[1]}`;
    if (ls[j] === '1') j++;
    return j - i > 2 && fits && calc(spec)?.text === `${m[1]} = ${own.map((o) => o[1]).filter(Boolean).join(' · ')}` ? { spec, n: j - i } : null;
  }
  if (new RegExp(`^${N}$`).test(first)) {
    const ops: string[] = [], nums = [first];
    while (new RegExp(`^${N}$`).test(ls[j] ?? '')) nums.push(ls[j++]); // only the last one has the plus
    const bare = nums.length > 1;
    for (; (m = SUM.exec(ls[j] ?? '')); j++) { ops.push(m[1] === '+' ? '+' : '-'); nums.push(m[2]); }
    if (!ops.length || ops.some((o) => o !== ops[0]) || (bare && ops[0] === '-')) return null;
    const spec = nums.map(plain).join(` ${ops[0]} `);
    if (/^[1-9 ]+$/.test(ls[j] ?? '') && (RULE.test(ls[j + 1] ?? '') || (!ends(spec, ls[j]) && ends(spec, ls[j + 1] ?? '')))) j++; // their row of carries
    // no line above the result: still a written sum, unless it could be a column of small values (10, -4, 6)
    if (NUMERIC.test(ls[j] ?? '') && ends(spec, ls[j]) && [...nums, ls[j]].filter((n) => n.replace(/\D/g, '').length > 1).length > 1) return { spec, n: j + 1 - i + (RULE.test(ls[j + 1] ?? '') ? 1 : 0) };
    return RULE.test(ls[j] ?? '') && ends(spec, ls[j + 1] ?? '') ? { spec, n: j + 2 - i + (RULE.test(ls[j + 2] ?? '') ? 1 : 0) } : null;
  }
  while (NUMERIC.test(ls[j] ?? '')) j++;
  const own = ls.slice(i + 1, j);
  if ((m = PRODUCT.exec(first))) {
    const spec = `${plain(m[1])} * ${plain(m[2])}`, at = own.map((l, k) => k > 0 && RULE.test(own[k - 1]) && ends(spec, l)).lastIndexOf(true);
    if (at >= 0) return { spec, n: at + 2 + (RULE.test(own[at + 1] ?? '') ? 1 : 0) };
    // no line above the result: every row has to be the first number times one digit of the second, in either order
    const a = BigInt(core(m[1]) || 0), parts = [...core(m[2])].filter((d) => d !== '0').map((d) => core(String(a * BigInt(d)))), rows = own.flatMap((l, k) => (/[1-9]/.test(l) ? [k] : [])), got = rows.slice(0, parts.length).map((k) => core(own[k])).join();
    if (!a || !parts.length || (parts.length < 2 && core(m[1]).length < 3) || (m[3] && !ends(spec, m[3]))) return null;
    if (parts.length > 1 && got !== parts.join() && got !== [...parts].reverse().join()) return null;
    const from = parts.length > 1 ? parts.length : 0, sumAt = [rows[from], /^[1-9 ]+$/.test(own[rows[from]] ?? '') ? rows[from + 1] : undefined].find((k) => k !== undefined && ends(spec, own[k]));
    return sumAt === undefined ? null : { spec, n: sumAt + 2 + (RULE.test(own[sumAt + 1] ?? '') ? 1 : 0) };
  }
  if ((m = QUOTIENT.exec(first)) && own.length > 1) {
    const spec = `${plain(m[1])} : ${plain(m[2])}${m[3].includes(',') ? ` = ${plain(m[3])}` : ''}`;
    if (!ends(spec, m[3])) return null;
    if (own.some((l) => /^[-−–] ?\d/.test(l))) return { spec, n: own.length + 1 };
    const steps = stepsOf(spec).join(), got = own.filter((l) => !RULE.test(l)).map((l) => String(Number(plain(l)))).join(); // no minus signs: only if every step is right
    return got === steps || `${got},0` === steps ? { spec, n: own.length + 1 } : null;
  }
  return null;
}
/** Written sums in a code block or a LaTeX array, or just typed under each other, as [[schriftlich: …]]: in the app's own boxes. */
function writtenOut(text: string): string {
  const walk = (ls: string[]) => {
    const bare = ls.map((l) => l.replace(/\\(?:cdot|times)/g, '·').replace(/\{,\}/g, ',').replace(/\$|\*\*|\\[,;:! ]/g, '').replace(/(\d)\s+\([^()]*\)\s*$/, '$1').trim().replace(/ +/g, ' ')), out: string[] = [];
    for (let i = 0; i < ls.length;) { const w = /^\d/.test(bare[i]) ? writtenAt(bare, i) : null; out.push(w ? `[[schriftlich: ${w.spec}]]` : ls[i]); i += w?.n ?? 1; }
    return out.join('\n');
  };
  const t = text.replace(/(?:\$\$|\\\[)?\s*\\begin\{(array|aligned)\}(?:\{[^{}]*\})?((?:(?!\\begin)[\s\S])*?)\\end\{\1\}\s*(?:\$\$|\\\])?/g, (m, _, body: string) => {
    const rows = body.replace(/\\hline/g, '\\\\---\\\\').replace(/\\underline\{([^{}]*)\}/g, '$1\\\\---').replace(/\\[hv]?phantom\{[^{}]*\}|\\q?quad|(?<!\\)\\[,;:! ]|&|[{}]/g, ' ').replace(/\\(?:cdot|times)/g, '·').replace(/\\div/g, ':').split('\\\\').map((r) => r.trim()).filter(Boolean);
    const done = rows.every((r) => /^[\d.,+\-−–·:=R ]+$/.test(r)) ? walk(rows) : '';
    // not one the app can do: at least its "+ 2082" is no list item
    return done.startsWith('[[') && !done.includes('\n') ? `\n${done}\n` : m.replace(/((?:\\\\|\\hline)\s*)([+\-−])(?:\s|\\[,;:! ])*(?=\d)/g, '$1$2');
  });
  return walk(t.split('\n')).replace(/^([ \t]*[\d.,]+[ \t]*\n[ \t]*[+\-−])[ \t]+(?=[\d.,]+[ \t]*$)/gm, '$1');
}

// ---------- exact numbers ----------

interface Q { n: bigint; d: bigint }
const gcd = (a: bigint, b: bigint): bigint => (b ? gcd(b, a % b) : a < 0n ? -a : a);
const q = (n: bigint, d = 1n): Q => { const g = (gcd(n, d) || 1n) * (d < 0n ? -1n : 1n); return { n: n / g, d: d / g }; };
const mul = (a: Q, b: Q) => q(a.n * b.n, a.d * b.d);
const frac = (a: string, b: string) => FRAC[0] + a + FRAC[1] + b + FRAC[2];

/** A written number: its digits as a whole number and how many of them stand after the comma. */
interface Num { v: bigint; dec: number }
const num = (s: string): Num | null => {
  s = s.replace(/[\s'\\]/g, '');
  if (s.length > 40) return null;
  if (/^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/.test(s)) s = s.replace(/\./g, ''); // 12.345 is twelve thousand in German, 0.5 and 2.5 are not
  const m = /^(\d+)(?:[.,](\d+))?$/.exec(s);
  return m && { v: BigInt(m[1] + (m[2] ?? '')), dec: m[2]?.length ?? 0 };
};
const show = (v: bigint, dec = 0) => { const s = v.toString().padStart(dec + 1, '0'); return dec ? `${s.slice(0, -dec)},${s.slice(-dec)}` : s; };
const ten = (k: number) => 10n ** BigInt(k);

// ---------- written calculation ----------

interface Calc { text: string; plan: (o: RechnenOpts) => RechnenPlan | null }

/** A calculation the app can do on paper, or null. */
function calc(src: string): Calc | null {
  const s = src.replace(/\$|\\left|\\right|\\[,;! ]/g, '').replace(/\{,\}/g, ',').replace(/\\(?:cdot|times)|[·×⋅∙]/g, '*').replace(/\\div|÷/g, ':').replace(/[−–]/g, '-').replace(/²/g, '^2').replace(/³/g, '^3');
  const pf = /^\s*primfaktor[a-z]*\s*:?\s*(\d{1,7})\s*$/i.exec(s);
  if (pf) return primes(Number(pf[1]));
  if (/[a-z]/i.test(s)) return polyDivision(s);
  const [task, given = ''] = s.split('='), parts = task.replace(/\//g, ':').split(/([+\-*:])/), ops = parts.filter((_, i) => i % 2), nums = parts.filter((_, i) => !(i % 2)).map(num);
  if (!ops.length || nums.length > 6 || ops.some((o) => o !== ops[0]) || nums.some((n) => !n)) return null;
  const ns = nums as Num[], op = ops[0];
  if (op === '+' || op === '-') return sum(op, ns);
  if (ns.length > 2) return null;
  return op === '*' ? product(ns[0], ns[1]) : quotient(ns[0], ns[1], /,|\d\.\d/.test(given));
}

/** Squared paper: a box is half a line, row 0 is the box above the baseline the drawing starts on. */
class Grid {
  labels: [row: number, x: number, text: string, size: number][] = []; // x in boxes
  strokes: [x0: number, x1: number, y: number][] = []; // in boxes
  rows = 0;
  down?: [x: number, row: number]; // a line from the top down to this row
  /** One character per box from box `col` on, a comma on the line between two boxes. Returns the next free box. */
  write(row: number, col: number, text: string, size = 1) {
    this.rows = Math.max(this.rows, row);
    for (const c of text) {
      if (c === ',') this.labels.push([row, col, c, size]);
      else { if (c !== ' ') this.labels.push([row, col + 0.5, c, size]); col++; }
    }
    return col;
  }
  /** The same, its last digit in box `end`. */
  upTo(row: number, end: number, text: string) { this.write(row, end + 1 - text.replace(',', '').length, text); }
  under(row: number, from: number, to: number) { this.strokes.push([from, to + 1, row]); }
  /** Small carries in their own row, right above the line. */
  carries(row: number, end: number, c: number[]) { c.forEach((v, k) => { if (v) this.write(row, end - k, String(v), 0.5); }); }
  calc(text: string): Calc {
    return { text, plan: ({ lineH, width, digit: [up, down] }) => {
      const b = lineH / 2, fit = Math.min(1, (0.78 * b) / (down - up)); // a digit fills its box, a hair of air to the lines along its edges
      const right = Math.max(...this.labels.map((l) => l[1] + 0.5), ...this.strokes.map((s) => s[1])) + 1; // one box in from the margin
      return right * b > width ? null : {
        rows: Math.ceil(this.rows / 2), text,
        labels: this.labels.map(([row, x, t, size]) => ({ x: (x + 1) * b, y: (row - (size < 1 ? 0.18 : 0.08)) * b - down * fit * size, text: t, size: size * fit, align: 'center' })),
        strokes: [...this.strokes.map(([x0, x1, y]): [number, number, number, number] => [(x0 + 1) * b, y * b, (x1 + 1) * b, y * b]), ...(this.down ? [[(this.down[0] + 1) * b, -b, (this.down[0] + 1) * b, this.down[1] * b] as [number, number, number, number]] : [])],
      };
    } };
  }
}

/** Digit k of v, counted from the right. */
const digit = (v: bigint, k: number) => Number((v / ten(k)) % 10n);
/** carries[k]: what is carried into column k (from the right) when the values are added / taken away from `top`. */
const carried = (vs: bigint[], len: number, top?: bigint) => {
  const out = [0];
  for (let k = 0; k + 1 < len; k++) {
    const t = vs.reduce((a, v) => a + digit(v, k), out[k]);
    out.push(top === undefined ? Math.floor(t / 10) : Math.ceil(Math.max(0, t - digit(top, k)) / 10)); // "von 8 bis 15 sind 7, 1 gemerkt"
  }
  return out;
};

function sum(op: '+' | '-', ns: Num[]): Calc | null {
  const dec = Math.max(...ns.map((n) => n.dec)), shown = ns.map((n) => show(n.v, n.dec)).join(` ${op} `);
  let vs = ns.map((n) => n.v * ten(dec - n.dec)), res = vs.slice(1).reduce((a, v) => (op === '+' ? a + v : a - v), vs[0]);
  const neg = res < 0n;
  if (neg) { if (vs.length > 2) return null; vs = [vs[1], vs[0]]; res = -res; } // 12 - 30: the bigger one on top, the sign afterwards
  const g = new Grid(), all = [...vs, res].map((v) => show(v, dec)), end = Math.max(...all.map((t) => t.replace(',', '').length)); // box 0 holds the sign
  vs.forEach((_, i) => { g.upTo(i, end, all[i]); if (i) g.write(i, 0, op); });
  const c = carried(op === '+' ? vs : vs.slice(1), end, op === '+' ? undefined : vs[0]);
  let row = vs.length;
  if (c.some(Boolean)) g.carries(row++, end, c);
  g.under(row - 1, 0, end);
  g.upTo(row, end, show(res, dec));
  const text = `${shown} = ${neg ? '-' : ''}${show(res, dec)}`;
  if (neg) g.write(row + 2, 0, text.replace(/ /g, ''));
  return g.calc(text);
}

/** German style: the partial product of each digit of the second factor ends under that digit, the first digit comes first. */
function product(a: Num, b: Num): Calc {
  const g = new Grid(), A = show(a.v, a.dec), B = show(b.v, b.dec), dec = a.dec + b.dec, res = show(a.v * b.v, dec);
  const from = A.replace(',', '').length + 2, end = g.write(0, 1, `${A}·${B}`) - 1; // box 0 stays free for the plus sign
  g.under(0, 1, end);
  const digits = [...B.replace(',', '')].map((d, i) => ({ v: a.v * BigInt(d), at: from + i })).filter((_, i, all) => i >= Math.min(all.findIndex((p) => p.v), all.length - 1)); // 0,25: starts with the 2
  let row = 1;
  if (digits.length > 1 && a.v * b.v) {
    for (const p of digits) g.upTo(row++, p.at, String(p.v));
    g.write(row - 1, 0, '+');
    const c = carried(digits.map((p) => p.v * ten(end - p.at)), end);
    if (c.some(Boolean)) g.carries(row++, end, c);
    g.under(row - 1, 0, end);
  }
  g.upTo(row, end, res);
  return g.calc(`${A} · ${B} = ${res}`);
}

/** 84 | 2, 42 | 2, 21 | 3, 7 | 7, 1 |: each number over the next, a line down the middle. */
function primes(n: number): Calc | null {
  if (n < 2) return null;
  const g = new Grid(), end = String(n).length, all: number[] = [], text = String(n);
  let row = 0;
  for (let p = 2; n > 1; p = n % p ? (p * p > n ? n : p + 1) : p) if (n % p === 0) { g.upTo(row, end, String(n)); g.write(row++, end + 2, String(p)); all.push(p); n /= p; }
  g.upTo(row, end, '1');
  g.down = [end + 1.5, row];
  return g.calc(`${text} = ${all.join(' · ')}`);
}

const DECIMALS = 6;
/** past: go on after the comma instead of leaving a remainder; always so when one of the numbers has a comma. */
function quotient(a: Num, b: Num, past: boolean): Calc | null {
  if (!b.v) return null;
  const g = new Grid(), by = String(b.v), task = `${show(a.v, a.dec)}:${show(b.v, b.dec)}`;
  const dec = Math.max(0, a.dec - b.dec), A = show(a.v * ten(Math.max(0, b.dec - a.dec)), dec); // both commas moved until the divisor is whole
  past ||= a.dec > 0 || b.dec > 0;
  let top = 0;
  if (b.dec) { g.write(0, 1, `${task}=`); top = 2; }
  const D = A.replace(',', ''), whole = D.length - dec, at = (i: number) => i + 1; // box of digit i; box 0 is for the minus
  let pos = 0;
  while (pos + 1 < whole && BigInt(D.slice(0, pos + 1)) < b.v) pos++;
  let cur = D.slice(0, pos + 1), res = '', row = top + 1, rem = 0n, period = -1;
  const seen = new Map<bigint, number>();
  for (;;) {
    const d = BigInt(cur) / b.v, first = at(pos) - cur.length + 1;
    res += d; rem = BigInt(cur) - d * b.v;
    g.write(row, first - 1, '-');
    g.upTo(row, at(pos), String(d * b.v));
    g.under(row, first - 1, at(pos));
    row++;
    if (pos + 1 >= D.length) { // only zeros left to bring down
      if (seen.has(rem)) period = seen.get(rem)!;
      if (!rem || !past || period >= 0 || pos + 1 - whole >= DECIMALS) break;
    }
    if (pos + 1 === whole) res += ',';
    if (pos + 1 >= D.length) seen.set(rem, res.length);
    pos++;
    cur = rem + (D[pos] ?? '0');
    g.upTo(row++, at(pos), cur);
  }
  g.upTo(row, at(pos), String(rem));
  const open = past && rem > 0n && period < 0, rest = !past && rem ? ` R ${rem}` : '';
  const from = g.write(top, 1, `${A}:${by}=`), next = g.write(top, from, res + rest);
  if (open) g.labels.push([top, next + 0.4, '...', 1]);
  if (period >= 0) g.strokes.push([from + period - 1 + 0.1, next - 0.1, top - 1.02]); // the bar over the repeating digits; -1: the comma has no box
  return g.calc(`${task.replace(':', ' : ')} = ${res}${open || period >= 0 ? '...' : rest}`);
}

// ---------- polynomial division ----------

type Poly = Map<number, Q>; // degree -> coefficient, no zeros
const DEGREE = 8;
function poly(s: string): Poly | null {
  const out: Poly = new Map();
  s = s.replace(/\s/g, '').replace(/^\((.*)\)$/, '$1').replace(/\\d?frac\{(\d+)\}\{(\d+)\}/g, '$1/$2').replace(/\^\{(\d+)\}/g, '^$1');
  if (!s || s.replace(/[+-]?(?:\d+(?:[.,]\d+)?(?:\/\d+)?\*?x(?:\^\d)?|x(?:\^\d)?|\d+(?:[.,]\d+)?(?:\/\d+)?)(?=[+-]|$)/g, '')) return null;
  for (const t of s.match(/[+-]?[^+-]+/g)!) {
    const [, sign, c, , x, e] = /^([+-]?)([\d.,]*(\/\d+)?)\*?(x?)(?:\^(\d))?$/.exec(t)!, [a, b = '1'] = c.split('/'), n = a ? num(a) : { v: 1n, dec: 0 }, k = x ? Number(e ?? 1) : 0;
    if (!n || b === '0' || k > DEGREE) return null;
    const v = q((sign === '-' ? -n.v : n.v), ten(n.dec) * BigInt(b)), old = out.get(k);
    out.set(k, old ? q(old.n * v.d + v.n * old.d, old.d * v.d) : v);
  }
  for (const [k, v] of out) if (!v.n) out.delete(k);
  return out;
}
const degrees = (p: Poly) => [...p.keys()].sort((a, b) => b - a);
const SUPS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** "+ 3x²" in pieces: its sign and the rest. */
const term = (v: Q, k: number): [sign: string, body: string] => {
  const n = v.n < 0n ? -v.n : v.n, c = v.d > 1n ? frac(String(n), String(v.d)) : n === 1n && k ? '' : String(n);
  return [v.n < 0n ? '-' : '+', c + (k ? `x${k > 1 ? SUPS[k] : ''}` : '')];
};
const polyText = (p: Poly) => degrees(p).map((k, i) => { const [s, b] = term(p.get(k)!, k); return i ? `${s}${SP}${b}` : s === '-' ? `-${b}` : b; }).join(SP) || '0';

function polyDivision(src: string): Calc | null {
  const m = /^\s*(\([^()]*\)|[^():]+?)\s*[:/]\s*(\([^()]*\)|[^():=]+?)\s*(?:=.*)?$/.exec(src);
  const A = m && poly(m[1].toLowerCase()), B = m && poly(m[2].toLowerCase());
  if (!A?.size || !B?.size) return null;
  const db = degrees(B)[0], lead = B.get(db)!, res: Poly = new Map(), steps: { sub: Poly; left: Poly }[] = [];
  let rem: Poly = A;
  while (rem.size && degrees(rem)[0] >= db) {
    const k = degrees(rem)[0] - db, c = mul(rem.get(k + db)!, q(lead.d, lead.n)), sub: Poly = new Map([...B].map(([e, v]) => [e + k, mul(v, c)]));
    const left: Poly = new Map();
    for (const e of new Set([...rem.keys(), ...sub.keys()])) { const x = rem.get(e) ?? q(0n), y = sub.get(e) ?? q(0n), d = q(x.n * y.d - y.n * x.d, x.d * y.d); if (d.n) left.set(e, d); }
    res.set(k, c); steps.push({ sub, left }); rem = left;
  }
  if (!steps.length) return null;
  const tail = rem.size ? `${SP}+${SP}${frac(polyText(rem), polyText(B))}` : '', head = `:${SP}(${polyText(B)})${SP}=${SP}${polyText(res)}${tail}`;
  return { text: `(${polyText(A)}) ${head}`.replaceAll(SP, ' '), plan: ({ xh, lineH, width, measure }) => {
    const high = [...A.values(), ...steps.flatMap((s) => [...s.sub.values(), ...s.left.values()])].some((v) => v.d > 1n) ? 1.5 : 1, n = degrees(A)[0];
    const labels: RLabel[] = [], strokes: RechnenPlan['strokes'] = [], right: number[] = [];
    const rows = [A, ...steps.flatMap((s) => [s.sub, s.left])];
    // one column per power, as wide as its widest term with the sign before it
    for (let k = n, x = 1.6 * xh; k >= 0; k--) right[k] = x += Math.max(0, ...rows.map((p) => (p.has(k) ? measure(term(p.get(k)!, k).join(SP), 1) + 0.6 * xh : 0)));
    /** A row of terms, each in its column; returns where it starts and ends. */
    const write = (p: Poly, row: number, open = '', close = '') => {
      const y = row * high * lineH, ks = degrees(p);
      let x0 = Infinity;
      ks.forEach((k, i) => { const [s, b] = term(p.get(k)!, k), text = i ? `${s}${SP}${b}` : `${open}${s === '-' ? '-' : ''}${b}`; labels.push({ x: right[k], y, text, size: 1, align: 'right' }); if (!i) x0 = right[k] - measure(text, 1); });
      const end = ks.length ? right[ks.at(-1)!] : right[0];
      if (close) labels.push({ x: end + 0.15 * xh, y, text: close, size: 1, align: 'left' });
      return [Math.min(x0, end - xh), end + (close ? 0.7 * xh : 0)];
    };
    write(A, 0, '(', ')');
    const x = right[degrees(A).at(-1)!] + 1.3 * xh;
    labels.push({ x, y: 0, text: head, size: 1, align: 'left' });
    steps.forEach(({ sub, left }, i) => {
      const [x0, x1] = write(sub, 2 * i + 1, '-(', ')'), y = ((2 * i + 1) * high + (high > 1 ? 0.45 : 0.3)) * lineH;
      strokes.push([x0, y, x1, y]);
      // only what the next step needs is brought down; the last row is the remainder
      const low = i + 1 < steps.length ? Math.min(...steps[i + 1].sub.keys()) : 0;
      if (left.size) write(new Map([...left].filter(([k]) => k >= low)), 2 * i + 2);
      else labels.push({ x: right[degrees(sub).at(-1)!], y: (2 * i + 2) * high * lineH, text: '0', size: 1, align: 'right' });
    });
    return x + measure(head, 1) > width ? null : { rows: Math.ceil(2 * steps.length * high), labels, strokes, text: `(${polyText(A)}) ${head}`.replaceAll(SP, ' ') };
  } };
}

// ---------- probability tree ----------

interface Node { name: string; prob: string; kids: Node[] }
const STAGES = 4, LEAVES = 27;
const PROB = String.raw`\d+(?:[.,]\d+)?(?: ?\/ ?\d+)?(?: ?%)?|1 ?- ?[a-z]|[pq]`;
const LAST = new RegExp(`^(.*?)(?:^|[\\s:=]+)(${PROB})$`), FIRST = new RegExp(`^(${PROB})[\\s:]+(.+)$`);

/** "rot 3/5 (rot 2/4, blau 2/4); blau 2/5 (…)" -> nodes, or null. Also "rot: 0,6", "3/5 rot", "P(rot) = 3/5", "rot (3/5) (…)". */
export function parseTree(src: string): Node[] | null {
  const s = src.replace(/[{}]/g, (c) => '()'['{}'.indexOf(c)]).replace(new RegExp(`${FRAC[0]}([^${FRAC[1]}]*)${FRAC[1]}([^${FRAC[2]}]*)${FRAC[2]}`, 'g'), ' $1/$2 ')
    .replace(/\bP ?\(([^()]*)\) ?=/g, '$1 ').replace(new RegExp(`\\( ?(${PROB}) ?\\)`, 'g'), ' $1 ');
  let i = 0, leaves = 0, ok = true;
  const level = (depth: number): Node[] => {
    const out: Node[] = [];
    if (depth > STAGES) ok = false;
    while (ok && i < s.length && s[i] !== ')') {
      let t = '';
      for (; i < s.length && !/[();]/.test(s[i]) && !(s[i] === ',' && !/\d,\d/.test(s.slice(Math.max(0, i - 1), i + 2))); i++) t += s[i]; // 0,5 is a number
      let kids: Node[] = [];
      if (s[i] === '(') { i++; kids = level(depth + 1); if (s[i] === ')') i++; else ok = false; }
      t = t.replace(/->|→/g, ' ').replace(/\s+/g, ' ').trim();
      const last = LAST.exec(t), first = last?.[1] ? null : FIRST.exec(t);
      const name = (last?.[1] || first?.[2] || t).trim(), prob = (last?.[1] ? last[2] : first?.[1] ?? '').replace(/ /g, '');
      if (name) { out.push({ name, prob, kids }); if (!kids.length) leaves++; } else if (kids.length) ok = false;
      while (i < s.length && /[\s;,]/.test(s[i])) i++;
      if (s[i] === '(') ok = false; // a bracket that belongs to nothing
    }
    return out;
  };
  const top = level(1);
  return ok && i >= s.length && leaves > 1 && leaves <= LEAVES ? top : null;
}

const value = (p: string): Q | null => {
  const m = /^([\d.,]+)(?:\/(\d+))?(%?)$/.exec(p), n = m && num(m[1]);
  return n && m[2] !== '0' && !/^0+$/.test(m[2] ?? '1') ? q(n.v, ten(n.dec) * BigInt(m[2] ?? 1) * (m[3] ? 100n : 1n)) : null;
};
const probText = (p: string) => { const m = /^(\d+)\/(\d+)$/.exec(p); return m ? frac(m[1], m[2]) : p.replace('.', ',').replace('-', `${SP}-${SP}`); };
/** The product along a path: a fraction when it was given in fractions, else as they wrote it (decimal, percent). */
function product01(probs: string[]): string | null {
  const vs = probs.map(value);
  if (!probs.length || vs.some((v) => !v)) return null;
  const p = (vs as Q[]).reduce(mul);
  if (probs.some((x) => x.includes('/'))) return p.d === 1n ? String(p.n) : frac(String(p.n), String(p.d));
  const pct = probs.every((x) => x.includes('%')), v = (Number(p.n) / Number(p.d)) * (pct ? 100 : 1);
  return String(Number(v.toPrecision(4))).replace('.', ',') + (pct ? '%' : '');
}

/** Root on the left, the stages side by side, every end on its own row with its probability (product along the path) at the right. */
function planTree(top: Node[] | null, o: RechnenOpts): RechnenPlan | null {
  if (!top) return null;
  const { xh, lineH, measure } = o, joined = (x: string) => x.replaceAll(' ', SP);
  const root = top.length === 1 && !top[0].prob && top[0].kids.length ? top[0].name : '', first = root ? top[0].kids : top;
  const names: number[] = [], ends: { path: Node[] }[] = [];
  let prob = 0; // the widest probability
  const walk = (ns: Node[], path: Node[]) => ns.forEach((n) => { names[path.length] = Math.max(names[path.length] ?? 0, measure(joined(n.name), 1)); if (n.prob) prob = Math.max(prob, measure(probText(n.prob), 0.8)); if (n.kids.length) walk(n.kids, [...path, n]); else ends.push({ path: [...path, n] }); });
  walk(first, []);
  // the path's product written out if there is room, else only its value, else nothing
  const value01 = ends.map(({ path }) => product01(path.map((n) => n.prob))), known = value01.every(Boolean);
  const long = ends.map(({ path }, i) => (path.length > 1 ? `${path.map((n) => probText(n.prob)).join(`${SP}·${SP}`)}${SP}=${SP}` : '') + value01[i]);
  const air = 0.55 * xh, x0 = root ? measure(joined(root), 1) + air : 0.3 * xh, used = x0 + names.reduce((a, w) => a + w + 2 * air, 0) + 0.7 * xh;
  const MIN = 6.5 * xh, MAX = 12 * xh;
  let results: string[] = [], L = 0;
  for (const r of known ? [long, value01.map((v) => `=${SP}${v}`), []] : [[]]) {
    results = r;
    L = Math.min(MAX, (o.width - used - (r.length ? Math.max(...r.map((t) => measure(t, 0.9))) + xh : 0)) / names.length);
    if (L >= MIN) break;
  }
  if (L < MIN || prob > L) return null; // a number longer than its branch would run over the names and off the page
  const pitch = [1.5, 1].find((p) => Math.ceil((ends.length - 1) * p) <= o.maxRows && p * lineH > 2.9 * xh);
  if (!pitch) return null;
  const labels: RLabel[] = [], strokes: RechnenPlan['strokes'] = [], mid = 0.5 * xh;
  // where on a branch its probability stands, and how big: two branches of one fork must not touch there
  const t = 0.68, LAB = Math.min(0.8, (0.8 * t * pitch * lineH) / (o.stacked[1] - o.stacked[0]));
  let row = 0;
  const colX = (stage: number) => x0 + L * (stage + 1) + names.slice(0, stage).reduce((a, w) => a + w + 2 * air, 0);
  /** Places a node's subtree and returns its baseline. */
  const place = (n: Node, stage: number): number => {
    const x = colX(stage) + air;
    let y: number;
    if (n.kids.length) {
      y = fork(n.kids, stage + 1, x + measure(joined(n.name), 1) + 0.7 * air);
    } else {
      y = row * pitch * lineH;
      if (results.length) labels.push({ x: colX(names.length - 1) + 2 * air + names.at(-1)! + 0.7 * xh, y, text: results[row], size: 0.9, align: 'left' });
      row++;
    }
    labels.push({ x, y, text: joined(n.name), size: 1, align: 'left' });
    return y;
  };
  /** The branches from x to these nodes; returns the baseline of the point they start from. */
  const fork = (ns: Node[], stage: number, x: number): number => {
    const ys = ns.map((n) => place(n, stage)), y = (ys[0] + ys.at(-1)!) / 2, x1 = colX(stage);
    ns.forEach((n, i) => {
      const from = [x, y - mid], to = [x1, ys[i] - mid];
      if (!n.prob) { strokes.push([from[0], from[1], to[0], to[1]]); return; }
      // the probability stands in the branch, nearer to its end where the branches are further apart; the line leaves room for it
      const text = probText(n.prob), [up, down] = text.includes(FRAC[0]) ? o.stacked : o.digit, cx = x + t * (x1 - x), cy = from[1] + t * (to[1] - from[1]);
      const hw = measure(text, LAB) / 2 + 0.35 * xh, hh = ((down - up) / 2) * LAB + 0.15 * xh, gap = Math.min(0.34, hw / (x1 - x), hh / Math.max(1e-6, Math.abs(to[1] - from[1])));
      const at = (k: number): [number, number] => [x + k * (x1 - x), from[1] + k * (to[1] - from[1])];
      strokes.push([...at(0), ...at(t - gap)], [...at(t + gap), ...at(1)]);
      labels.push({ x: cx, y: cy - ((up + down) / 2) * LAB, text, size: LAB, align: 'center' });
    });
    return y;
  };
  const y = fork(first, 0, x0);
  if (root) labels.push({ x: 0, y, text: joined(root), size: 1, align: 'left' });
  return { rows: Math.ceil((ends.length - 1) * pitch), labels, strokes, text: `Baumdiagramm: ${ends.map(({ path }) => path.map((n) => n.name).join(', ')).join(' / ')}` };
}
