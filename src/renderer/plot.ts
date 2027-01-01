/**
 * Hand-drawn function graphs from a pasted AI answer:
 *
 *   [[plot: x^2 - 1, -3..3]]              one function, x from -3 to 3
 *   [[plot: sin(x); cos(x), -pi..pi]]     several functions, separated by ";"
 *   [[plot: 1/x, -4..4, -5..5]]           a second range is the y range (chosen automatically otherwise)
 *   [[plot: x^3-3x, -3..3; H(-1|2); T(1|-2)]]   points, marked with a cross and labelled
 *   [[plot: f(x)=x^2; g(x)=x+2, -2..3; Fläche zwischen -1..2]]   names at the curves, a hatched area (without "zwischen": down to the x axis)
 *   [[plot: 1/(x-1)+2, -3..5; x=1; Asymptote: y=2]]   dashed lines
 *   [[plot: x^2 für x<1; 2x-1 für x>=1, -2..3]]   piecewise
 *   [[plot: A(1|1); B(4|3); A->B; A--(1|3)]]   only points, vectors (->) and segments (--), no function
 *   [[plot: Glocke mu=170 sigma=8; Fläche 160..180]]   the normal distribution, numbers at mu, mu ± sigma, …
 *   [[raum: P(2|3|4); O->P; E: 3x1+2x2+x3=6]]   coordinates in space (raum.ts)
 * Ranges also as "von -3 bis 3", "x ∈ [-3; 3]", ", -3 ≤ x ≤ 3".
 *
 * clean() cuts such a block out and hands it to layout() as ONE token on its own line (PLOT markers, no whitespace
 * inside); this file parses it, evaluates the formulas (no eval) and plans every stroke and label in mm.
 * Drawing is done by layout() (it owns the handwriting and the pen strokes).
 */

import { PLOT } from './markers';

export { PLOT } from './markers'; // the codes live in markers.ts
export const RAUM = 'raum:';
const BLOCK = /\[\[\s*(plot|raum)\s*:\s*((?:[^\]\n]|\](?!\]))+\]?)\]\](?!\])/gi; // a single "]" inside is an interval: [-3; 3]

/** Replaces every [[plot: …]] by put(spec); put returns the text to leave in its place. */
export const extractPlots = (text: string, put: (spec: string) => string) => text.replace(BLOCK, (_, kind: string, spec: string) => put((/raum/i.test(kind) ? RAUM : '') + spec.trim()));
/** One whitespace-free token for the layout. */
export const encodePlot = (spec: string) => PLOT[0] + (/^(?:figur|raum):/.test(spec) ? spec : pre(spec)).replace(/\s+/g, '') + PLOT[1];
const NUM = String.raw`[-−–]?(?:\d+(?:[.,]\d+)?(?:pi|π)?|pi|π)`, dot = (v: string) => v.replace(',', '.');
/** Ranges the way people write them, to ", a..b" (needs the spaces still in: "2, 5..7" is not "2,5..7"). */
function pre(spec: string): string {
  return spec
    .replace(new RegExp(`(^|[\\s;])(${NUM})\\.\\.(${NUM})(?=[\\s;,]|$)`, 'gi'), (_, p: string, a: string, b: string) => `${p}${dot(a)}..${dot(b)}`)
    .replace(new RegExp(`(?:\\bvon\\s+)?(${NUM})\\s+(?:bis|to)\\s+(${NUM})(?![\\d,.])`, 'gi'), (_, a: string, b: string) => `, ${dot(a)}..${dot(b)}`)
    .replace(new RegExp(`(?:(?:für|fuer|for|mit)\\s+)?(?:[xy]\\s*(?:∈|in|=|:)\\s*)?\\[\\s*(${NUM})\\s*[;,]\\s*(${NUM})\\s*\\]`, 'gi'), (_, a: string, b: string) => `, ${dot(a)}..${dot(b)}`)
    .replace(new RegExp(`,\\s*(?:(?:für|fuer|for|mit)\\s+)?(${NUM})\\s*(?:≤|<=?)\\s*x\\s*(?:≤|<=?)\\s*(${NUM})(?=\\s*(?:[;,]|$))`, 'gi'), (_, a: string, b: string) => `, ${dot(a)}..${dot(b)}`);
}
/** The spec inside a token, or null if it is not a plot token. */
export const decodePlot = (token: string) => (token.startsWith(PLOT[0]) && token.endsWith(PLOT[1]) ? token.slice(1, -1) : null);

// ---------- formulas ----------

export type Fn = (x: number) => number;
const FUNCS: Record<string, (v: number) => number> = {
  sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, abs: Math.abs, ln: Math.log, lg: Math.log10, log: Math.log10,
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };
const NAMES = [...Object.keys(FUNCS), 'pi', 'e', 'x'].sort((a, b) => b.length - a.length); // longest first: "exp" before "e"

/** What AIs write besides the plain form: LaTeX (\frac{1}{x}, \cdot, \sin), x², π, a decimal comma, "f(x) = …". */
const normal = (src: string) => {
  let s = src.toLowerCase().replace(/\s+/g, '').replace(/\$|\\left|\\right|\\,|\\!/g, '');
  for (let i = 0; i < 4; i++) s = s.replace(/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g, '(($1)/($2))');
  return s
    .replace(/\\(?:cdot|times)|[·×⋅]/g, '*').replace(/\\/g, '').replace(/[−–]/g, '-').replace(/[÷:]/g, '/')
    .replace(/²/g, '^2').replace(/³/g, '^3').replace(/π/g, 'pi').replace(/√/g, 'sqrt').replace(/\bsqrt(?=x|\d)/g, 'sqrt#')
    .replace(/[{[]/g, '(').replace(/[}\]]/g, ')').replace(/(\d),(?=\d)/g, '$1.')
    .replace(/^(?:[a-z]\(x\)|y)=/, '');
};

/**
 * A formula in x as a function, or null if it is not one. Recursive descent, nothing is ever executed as code:
 * + - * / ^, brackets, |x|, sin cos tan exp ln lg log sqrt abs (with brackets), pi, e, implicit products ("2x", "3(x+1)", "x sin(x)").
 */
export function compile(src: string): Fn | null {
  const s = normal(src);
  let i = 0, bars = 0;
  const eat = (c: string) => (s[i] === c ? (i++, true) : false);
  const need = (c: string) => { if (!eat(c)) throw new SyntaxError(c); };
  const name = () => NAMES.find((n) => s.startsWith(n, i));
  const startsFactor = () => i < s.length && (/[\d.(]/.test(s[i]) || (s[i] === '|' && !bars) || !!name());

  const expr = (): Fn => {
    let f = term();
    for (;;) {
      const a = f;
      if (eat('+')) { const b = term(); f = (x) => a(x) + b(x); }
      else if (eat('-')) { const b = term(); f = (x) => a(x) - b(x); }
      else return f;
    }
  };
  const term = (): Fn => {
    let f = unary();
    for (;;) {
      const a = f;
      if (eat('*')) { const b = unary(); f = (x) => a(x) * b(x); }
      else if (eat('/')) { const b = unary(); f = (x) => a(x) / b(x); }
      else if (startsFactor()) { const b = power(); f = (x) => a(x) * b(x); } // 2x, 3(x+1)
      else return f;
    }
  };
  const unary = (): Fn => {
    if (eat('-')) { const a = unary(); return (x) => -a(x); }
    if (eat('+')) return unary();
    return power();
  };
  const power = (): Fn => {
    const a = primary();
    if (!eat('^')) return a;
    const b = unary(); // right-associative, and 2^-x works
    return (x) => Math.pow(a(x), b(x));
  };
  const primary = (): Fn => {
    const num = /^(?:\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (num) { i += num[0].length; const v = Number(num[0]); return () => v; }
    if (eat('(')) { const a = expr(); need(')'); return a; }
    if (!bars && eat('|')) { bars++; const a = expr(); need('|'); bars--; return (x) => Math.abs(a(x)); }
    const n = name();
    if (!n) throw new SyntaxError(s.slice(i));
    i += n.length;
    if (n === 'x') return (x) => x;
    if (n in CONSTS) return () => CONSTS[n];
    const fn = FUNCS[n];
    if (eat('#')) { const a = primary(); return (x) => fn(a(x)); } // √x, √2: the root sign takes just the next number or x
    need('('); // sin(x), never "sin x": what the argument is would be a guess
    const a = expr();
    need(')');
    return (x) => fn(a(x));
  };

  try {
    const f = expr();
    return i === s.length && s.length ? f : null;
  } catch { return null; }
}

type Pt = [number, number];
export interface PlotPoint { x: number; y: number; text: string; name: string }
export interface PlotSpec {
  fns: string[]; x: [number, number]; y?: [number, number];
  points?: PlotPoint[]; // marked with a cross and labelled
  arrows?: { a: Pt; b: Pt; head: boolean }[]; // vectors (head) and segments
  dashed?: string[]; // formulas drawn dashed (asymptotes)
  vert?: number[]; // dashed vertical lines x = …
  area?: { a: number; b: number; between: boolean }; // hatched: first function down to the x axis, or between the first two
  bell?: { mu: number; sigma: number }; // the normal distribution: numbers at mu, mu ± sigma, …
}

const MAX_FNS = 4, MAX_ABS = 1e6, MAX_EXTRA = 12;
const num = (src: string) => { const v = compile(src)?.(NaN); return v !== undefined && Math.abs(v) <= MAX_ABS ? v : null; };
const POINT = /^([A-Za-z][A-Za-z0-9_']{0,2})?\(([^|()]+)\|([^|()]+)\)$/;

/**
 * "x^2-1; 2x, -3..3" -> formulas and ranges; null if a range is not a number or upside down. Without a range x runs
 * from -5 to 5 (around the points if there are only points). Parts that are no formula: points, arrows, dashed lines, an area.
 */
export function parsePlot(spec: string): PlotSpec | null {
  let rest = pre(spec).replace(/\s+/g, '').replace(/,+/g, ',').replace(/;,/g, ';'), bad = false, area: PlotSpec['area'], bell: PlotSpec['bell'];
  rest = rest.replace(/^(?:glocken?(?:kurve)?|normalverteilung|gau(?:ß|ss)(?:kurve)?)[:,;(]?(?:mu|μ|µ)=([^;,()a-zσ]+)[;,]?(?:sigma|σ)=([^;,()a-z]+)\)?/i, (all, m: string, s: string) => {
    const mu = num(m), sigma = num(s);
    if (mu === null || sigma === null || !(sigma > 0)) return all;
    bell = { mu, sigma };
    return `exp(-((x-(${mu}))/${sigma})^2/2)/(${sigma}*sqrt(2pi))`;
  });
  rest = rest.replace(/(?:fl(?:ä|ae|a)che|integral|area|schraffur)(zwischen|between)?[:,=]*([^,;]+?)\.\.([^,;]+)(?=;|$)/i, (all, btw: string | undefined, A: string, B: string) => {
    const a = num(A), b = num(B);
    if (a === null || b === null || !(a < b)) return all;
    area = { a, b, between: !!btw };
    return '';
  });
  const ranges: [number, number][] = [];
  rest = rest.replace(/(^|[,;])([^,;]*?[^,;.])\.\.([^,;]+)(?=[,;]|$)/g, (all, sep: string, A: string, B: string) => {
    const a = compile(A)?.(NaN), b = compile(B)?.(NaN); // "-pi..pi" is fine: a formula without x (with x it is NaN)
    if (a === undefined || b === undefined || ranges.length > 1) return all; // no range at all: stays, and is written as text
    if (!(a < b) || Math.abs(a) > MAX_ABS || Math.abs(b) > MAX_ABS) bad = true; else ranges.push([a, b]);
    return sep === ';' ? ';' : '';
  });
  if (bad) return null;
  const fns: string[] = [], points: PlotPoint[] = [], arrows: NonNullable<PlotSpec['arrows']> = [], dashed: string[] = [], vert: number[] = [];
  const point = (src: string, add = true): Pt | null => {
    const known = points.find((p) => p.name && p.name === src);
    if (known) return [known.x, known.y];
    const m = POINT.exec(src), x = m && num(m[2]), y = m && num(m[3]);
    if (!m || x === null || y === null || Number.isNaN(x) || Number.isNaN(y)) return null;
    if (add && (m[1] || src === m[0]) && !points.some((p) => p.x === x && p.y === y)) points.push({ x: x!, y: y!, name: m[1] ?? '', text: src.replace(/\./g, ',') });
    return [x!, y!];
  };
  const vertical = (src: string) => { const m = /^x=(.+)$/i.exec(src), v = m && num(m[1]); if (v === null || Number.isNaN(v)) return false; vert.push(v!); return true; };
  for (const part of rest.split(';').filter(Boolean)) {
    const dash = /^(?:asymptoten?|gestrichelt|dashed)[:=]?(.+)$/i.exec(part);
    if (dash) { if (!vertical(dash[1])) dashed.push(dash[1]); continue; }
    if (vertical(part)) continue;
    const vec = /^(?:vektor|vector|pfeil|strecke)?:?(.+?)(->|→|⟶|--|—)(.+)$/i.exec(part);
    if (vec) {
      const named = /^[A-Za-z]/.test(vec[1]) || /^[A-Za-z]/.test(vec[3]), a = point(vec[1], named), b = a && point(vec[3], named); // "(0|0)->(3|2)" is just an arrow, "A(0|0)->B(3|2)" marks A and B too
      if (a && b) { arrows.push({ a, b, head: vec[2] !== '--' && vec[2] !== '—' }); continue; }
    }
    const from0 = /^(?:vektor|vector|pfeil):?(\(.+\))$/i.exec(part), tip = from0 && point(from0[1], false);
    if (tip) { arrows.push({ a: [0, 0], b: tip, head: true }); continue; }
    if (point(part)) continue;
    fns.push(part);
  }
  if ((!fns.length && !points.length && !arrows.length) || fns.length > MAX_FNS || points.length > MAX_EXTRA || arrows.length > MAX_EXTRA || dashed.length + vert.length > MAX_FNS) return null;
  let x = ranges[0] ?? (bell && [bell.mu - 3.5 * bell.sigma, bell.mu + 3.5 * bell.sigma]), y = ranges[1];
  const marks = [...points.map((p): Pt => [p.x, p.y]), ...arrows.flatMap((k) => [k.a, k.b])];
  if (!x && marks.length) { // around the points, 0 in the picture; with a function at least the usual -5..5
    const around = (vs: number[]): [number, number] => [Math.floor(Math.min(0, ...vs) - 0.5), Math.ceil(Math.max(0, ...vs) + 0.5)];
    x = around([...marks.map((q) => q[0]), ...(fns.length ? [-4.5, 4.5] : [])]);
    if (!fns.length && !y) y = around(marks.map((q) => q[1]));
  }
  return {
    fns, x: x ?? [-5, 5], ...(y ? { y } : {}), ...(points.length ? { points } : {}), ...(arrows.length ? { arrows } : {}),
    ...(dashed.length ? { dashed } : {}), ...(vert.length ? { vert } : {}), ...(area ? { area } : {}), ...(bell ? { bell } : {}),
  };
}

const OP = '(?:<=?|>=?|≤|≥)', BOUND = '-?(?:\\d+(?:[.,]\\d+)?)?(?:pi|e)?';
const PIECE = new RegExp(`^(.+?)[,(]?(?:für|fuer|falls|wenn|if|for|bei)?((?:${BOUND}${OP})?x${OP}${BOUND}|${BOUND}${OP}x)\\)?$`, 'i');
/** One function of the spec: "f(x)=x^2" has a name (written at the curve), "x^2 für x<1" is only defined there. */
function readFn(src: string): { f: Fn; name: string; ends?: { x: number; y: number; full: boolean }[] } | null {
  const named = /^([a-zA-Z])(?:_?(\d))?\(x\)=/.exec(src), name = named && named[1].toLowerCase() !== 'y' ? named[1] + (named[2] ?? '') : '';
  const piece = PIECE.exec(src), whole = compile(src);
  if (whole || !piece) return whole && { f: whole, name };
  const f = compile(piece[1]), c = new RegExp(`^(?:(${BOUND})(${OP}))?x(?:(${OP})(${BOUND}))?$`, 'i').exec(piece[2].toLowerCase());
  if (!f || !c) return null;
  const tests: ((x: number) => boolean)[] = [], ends: { x: number; y: number; full: boolean }[] = [];
  const add = (op: string, v: number | null, flip: boolean) => { // flip: the bound stands left of x
    if (v === null || Number.isNaN(v)) return false;
    const less = (op[0] === '<' || op === '≤') !== flip, eq = op.length > 1 || op === '≤' || op === '≥';
    ends.push({ x: v, y: f(v), full: eq });
    tests.push((x) => (less ? x < v || (eq && x === v) : x > v || (eq && x === v)));
    return true;
  };
  if ((c[2] && !add(c[2], num(c[1]), true)) || (c[3] && !add(c[3], num(c[4]), false))) return null;
  return { f: (x) => (tests.every((t) => t(x)) ? f(x) : NaN), name, ends };
}

// ---------- plan ----------

export interface PlotLabel { x: number; y: number; text: string; size: number; align: 'left' | 'center' | 'right'; tall?: boolean; after?: number } // y: baseline; tall: letters and brackets, not just digits
export interface PlotPlan {
  width: number; height: number; // mm; everything below is relative to the top left corner, y down
  rows: number; // lines of the page the plot takes up
  axes: [Pt, Pt][]; // from -> to, an arrow head at "to"
  ticks: [Pt, Pt][];
  labels: PlotLabel[];
  curves: Pt[][]; // one polyline per unbroken piece of a function
  lines?: [Pt, Pt][]; // segments, pulled like the axes but without a head
  rings?: { x: number; y: number; full: boolean }[]; ringR?: number; // ends of a piece: full = belongs to it
  origin?: Pt; // where the axes cross: layout puts it on a crossing of squared paper
  edges?: [Pt, Pt][]; // straight lines (figur.ts)
  text: string; // alt text
}
export interface PlotOpts { width: number; xh: number; lineH: number; maxRows: number; measure?: (text: string, size: number) => number }

const SAMPLES = 400, LABEL = 0.65;
/**
 * Smallest "round" step (1, 2, 5 × 10^k) that gives at most `max` steps over `span`. From a span of 2 on only whole
 * numbers. unit/cell (mm per 1, mm per box): a step that lands on the lines of squared paper is preferred (then 4 counts as round too).
 */
export const niceStep = (span: number, max: number, unit = 0, cell = 1) => {
  const raw = Math.max(span / Math.max(1, max), span >= 2 ? 1 : 0), pow = 10 ** Math.floor(Math.log10(raw));
  const ok = [1, 2, 4, 5, 10, 20, 40, 50].map((m) => m * pow).filter((v) => v >= raw * (1 - 1e-9));
  const onGrid = (v: number) => Math.abs((v * unit) / cell - Math.round((v * unit) / cell)) < 1e-6 && v * unit >= cell * (1 - 1e-6);
  return (unit ? ok.find(onGrid) : undefined) ?? ok.find((v) => !/4/.test(String(v / pow)))!;
};
/** The unit (mm per 1) a pupil would pick on squared paper: whole boxes, or 2, 5, 10 … units per box. At most `max`, a little bigger than u is fine. */
export const gridUnit = (u: number, max: number, cell: number) => {
  const top = Math.min(u * 1.15, max), boxes = Math.floor(top / cell + 1e-9);
  if (boxes >= 1) return boxes * cell;
  return [2, 5, 10, 20, 50, 100, 200, 500, 1000].map((d) => cell / d).find((c) => c <= top + 1e-9) ?? u;
};
export const fmt = (v: number) => String(Number(v.toPrecision(6)) || 0).replace('.', ',');
/** Rough ink width of a tick label (mm): digits are about 0.75 x-heights wide. Only used to keep labels apart. */
export const labelWidth = (text: string, xh: number) => [...text].length * 0.75 * xh * LABEL;
/** Rough ink box of a label (mm): left, top, right, bottom. */
export const labelBox = (l: PlotLabel, xh: number, measure?: PlotOpts['measure']): [number, number, number, number] => {
  const w = measure ? measure(l.text, l.size) : labelWidth(l.text, xh) * (l.size / LABEL) * (l.tall ? 1.15 : 1), x0 = l.align === 'left' ? l.x : l.align === 'right' ? l.x - w : l.x - w / 2;
  return [x0, l.y - (l.tall ? 1.9 : 1.3) * xh * l.size, x0 + w, l.y + (l.tall ? 0.3 * xh * l.size : 0)];
};

/** True if a box keeps `pad` away from the lines and `gap` from the other boxes. */
export const isFree = ([x0, y0, x1, y1]: number[], boxes: number[][], lines: Pt[][], pad: number, gap = 0) =>
  !boxes.some(([a0, b0, a1, b1]) => x0 < a1 + gap && a0 < x1 + gap && y0 < b1 && b0 < y1)
  && !lines.some((c) => c.some((q, i) => {
    if (!i) return false;
    const p0 = c[i - 1], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p0[0], q[1] - p0[1]) / Math.min(pad, 1))); // walk along the piece
    for (let k = 0; k <= n; k++) {
      const px = p0[0] + ((q[0] - p0[0]) * k) / n, py = p0[1] + ((q[1] - p0[1]) * k) / n;
      if (px > x0 - pad && px < x1 + pad && py > y0 - pad && py < y1 + pad) return true;
    }
    return false;
  }));

/** n halves of π as a pupil writes them: π/2, π, 3π/2 */
const piText = (n: number) => { const k = n % 2 ? n : n / 2; return `${k === 1 ? '' : k === -1 ? '-' : k}π${n % 2 ? '/2' : ''}`; };
/** y values that must be seen well: marked points, high and low points (two or more), the area's edge. Empty: nothing special. */
function keyValues(spec: PlotSpec, fs: Fn[], xs: number[]): number[] {
  const marks = (spec.points ?? []).map((p) => p.y), turns = fs.flatMap((f) => xs.slice(1, -1).map((x, i) => [f(xs[i]), f(x), f(xs[i + 2])]).filter(([a, b, c]) => (b > a && b >= c) || (b < a && b <= c)).map(([, b]) => b));
  if (!marks.length && new Set(turns.map((v) => v.toFixed(3))).size < 2) return [];
  const { area } = spec, edge = area ? fs.slice(0, 2).flatMap((f) => xs.filter((x) => x >= area.a && x <= area.b).map(f)) : [];
  return [...marks, ...turns, ...edge, ...(spec.arrows ?? []).flatMap((k) => [k.a[1], k.b[1]])].filter(Number.isFinite);
}

/**
 * True if f jumps between a and b (a pole, a step): halving the interval towards the bigger difference does not
 * make the difference shrink, as it would for a steep but unbroken curve.
 */
function jumps(f: Fn, a: number, b: number): boolean {
  let fa = f(a), fb = f(b);
  const d0 = Math.abs(fb - fa);
  for (let i = 0; i < 12; i++) {
    const m = (a + b) / 2, fm = f(m);
    if (!Number.isFinite(fm)) return true;
    if (Math.abs(fm - fa) > Math.abs(fb - fm)) { b = m; fb = fm; } else { a = m; fa = fm; }
  }
  return Math.abs(fb - fa) > 0.3 * d0;
}

/**
 * Where everything goes: axes through 0 (at the edge if 0 is outside the range), ticks at round numbers with their
 * labels, the curves cut at poles and jumps and clipped to the visible y range. One unit is as long on both axes when
 * that gives a sensible height, otherwise the height is limited. null if a formula cannot be read or nothing is visible.
 */
export function planPlot(spec: PlotSpec, o: PlotOpts): PlotPlan | null {
  const read = spec.fns.map(readFn), dashFns = (spec.dashed ?? []).map((d) => compile(d));
  const points = spec.points ?? [], arrows = spec.arrows ?? [], bare = !read.length && points.length + arrows.length > 0;
  if ((!read.length && !bare) || read.some((f) => !f) || dashFns.some((f) => !f)) return null;
  const { xh } = o, [a, b] = spec.x, fs = read.map((r) => r!.f), cell = o.lineH / 2;
  const xs = Array.from({ length: SAMPLES + 1 }, (_, i) => a + ((b - a) * i) / SAMPLES);

  // y range: everything, unless a few values run away (poles): then what most of the curve needs, plus half of that again
  let lo: number, hi: number;
  if (spec.y) [lo, hi] = spec.y;
  else {
    const ys = fs.flatMap((f) => xs.map(f)).filter(Number.isFinite).sort((p, q) => p - q);
    if (!ys.length && !bare) return null;
    if (!ys.length) ys.push(0);
    const q = (t: number) => ys[Math.round(t * (ys.length - 1))], spread = q(0.9) - q(0.1);
    lo = ys[0]; hi = ys.at(-1)!;
    if (hi - lo > 12 * spread) { lo = Math.max(lo, q(0.1) - 0.5 * spread); hi = Math.min(hi, q(0.9) + 0.5 * spread); }
    for (const q of [...points.map((p) => p.y), ...arrows.flatMap((k) => [k.a[1], k.b[1]])]) { lo = Math.min(lo, q - 0.5); hi = Math.max(hi, q + 0.5); } // marked points are in the picture
    lo = Math.min(lo, 0); hi = Math.max(hi, 0); // the x axis is always in the picture
    if (!(hi - lo > 1e-9)) { lo -= 1; hi += 1; }
    const keys = keyValues(spec, fs, xs), full = hi - lo;
    let step = niceStep(hi - lo, 6);
    if (keys.length && full > 1.6 * (b - a)) { // steep ends would press the interesting part flat: they are cut off
      const k0 = Math.min(0, ...keys), k1 = Math.max(0, ...keys), m = Math.max(3, 0.75 * (k1 - k0)), l = Math.max(lo, k0 - m), h = Math.min(hi, k1 + m);
      if (h - l < 0.7 * full) { lo = l; hi = h; step = niceStep(hi - lo, 12); }
    }
    lo = Math.floor(lo / step + 1e-9) * step; hi = Math.ceil(hi / step - 1e-9) * step;
  }
  if (!(hi > lo) || Math.abs(lo) > MAX_ABS || Math.abs(hi) > MAX_ABS) return null;

  // a range written in π gets its numbers in π
  const halves = [a, b].map((v) => (v * 2) / Math.PI), isPi = halves.every((v) => Math.abs(v - Math.round(v)) < 0.005) && ![a, b].every(Number.isInteger);

  // size: room around the drawing area for the arrow tips and the labels of an axis at the edge
  const wOf = (t: string) => (o.measure ? o.measure(t, LABEL) : labelWidth(t, xh)), wide = Math.max(...[lo, hi, niceStep(hi - lo, 6)].map((v) => wOf(fmt(v)))), padL = Math.max(2.6 * xh, a >= 0 ? wide + 1.2 * xh : 0), padR = Math.max(2 * xh, isPi ? wOf(piText(Math.round(halves[1]))) + 0.6 * xh : 0), padT = 1.6 * xh, padB = 1.8 * xh;
  let iw = Math.min(o.width, 40 * xh) - padL - padR;
  const maxIh = Math.min(o.maxRows, 14) * o.lineH - padT - padB - cell, minIh = Math.min(maxIh, 4 * o.lineH);
  if (iw < 8 * xh || maxIh < 3 * xh) return null;
  let ih = ((hi - lo) * iw) / (b - a); // same unit on both axes
  if (ih > maxIh && (maxIh * (b - a)) / (hi - lo) >= 0.45 * iw) { iw = (maxIh * (b - a)) / (hi - lo); ih = maxIh; } // narrower, still true to scale
  ih = Math.min(maxIh, Math.max(minIh, ih));
  // steps on the x axis: every π/2 if the range is written in π, every sigma at a bell curve (by = 0: 1, 2, 5, …)
  const at = spec.bell?.mu ?? 0, by = spec.bell?.sigma ?? (isPi ? Math.PI / 2 : 0);
  { // squared paper: one unit is a whole number of boxes (or a box a round number of units), on both axes the same if it was so
    const same = Math.abs(ih / (hi - lo) - iw / (b - a)) < 1e-9, maxW = (o.width - padL - padR) / (b - a), maxH = maxIh / (hi - lo);
    const maxX = same && !by ? Math.min(maxW, maxH) : maxW, ux = by ? gridUnit((iw / (b - a)) * by, maxX * by, cell) / by : gridUnit(iw / (b - a), maxX, cell), uy = same && !by ? ux : gridUnit(ih / (hi - lo), maxH, cell);
    iw = ux * (b - a); ih = uy * (hi - lo);
  }
  const width = iw + padL + padR, height = ih + padT + padB, rows = Math.ceil((height + cell) / o.lineH);
  const X = (v: number) => padL + ((v - a) / (b - a)) * iw, Y = (v: number) => padT + ((hi - v) / (hi - lo)) * ih;

  const ax = Math.min(b, Math.max(a, 0)), ay = Math.min(hi, Math.max(lo, 0)); // where the axes cross
  const over = 0.5 * xh, tip = 1.3 * xh;
  const axes: [Pt, Pt][] = [[[X(a) - over, Y(ay)], [X(b) + tip, Y(ay)]], [[X(ax), Y(lo) + over], [X(ax), Y(hi) - tip]]];

  // nums: for every tick its number, where it normally stands first, then the places to try if a curve runs through it
  const ticks: [Pt, Pt][] = [], labels: PlotLabel[] = [], nums: PlotLabel[][] = [], t = 0.35 * xh;
  const sx = by ? by * [1, 2, 4, 8, 16, 32].find((m) => (m * by * iw) / (b - a) >= 3.4 * xh || m === 32)! : niceStep(b - a, iw / (3 * xh), iw / (b - a), cell), sy = niceStep(hi - lo, ih / (2.4 * xh), ih / (hi - lo), cell);
  for (let k = Math.ceil((a - at) / sx - 0.01); at + k * sx <= b + 0.01 * sx; k++) {
    const v = at + k * sx;
    if (Math.abs(v - ax) < 1e-9 * sx) continue; // no tick on the other axis
    ticks.push([[X(v), Y(ay) - t], [X(v), Y(ay) + t]]);
    const num = { text: isPi ? piText(Math.round((v * 2) / Math.PI)) : fmt(v), size: LABEL }, below = Y(ay) + 0.85 * xh + 1.3 * xh * LABEL;
    // below the tick; else above the axis (a full x-height: the hand-drawn axis bows); else below, beside the tick (a curve crossing the axis here takes both middle places)
    nums.push([{ ...num, x: X(v), y: below, align: 'center' }, { ...num, x: X(v), y: Y(ay) - xh, align: 'center' },
      { ...num, x: X(v) + 0.3 * xh, y: below, align: 'left' }, { ...num, x: X(v) - 0.3 * xh, y: below, align: 'right' }]);
  }
  for (let k = Math.ceil(lo / sy - 1e-9); k * sy <= hi + 1e-9 * sy; k++) {
    const v = k * sy;
    if (Math.abs(v - ay) < 1e-9 * sy) continue;
    ticks.push([[X(ax) - t, Y(v)], [X(ax) + t, Y(v)]]);
    const num = { text: fmt(v), size: LABEL, y: Y(v) + 0.65 * xh * LABEL };
    nums.push([{ ...num, x: X(ax) - 0.6 * xh, align: 'right' }, { ...num, x: X(ax) + 0.6 * xh, align: 'left' }, ...[-1, 1].map((d) => ({ ...num, y: num.y + 0.8 * d * xh, x: X(ax) - 0.6 * xh, align: 'right' as const }))]); // left of the axis, else right of it, else a little higher or lower
  }
  // axis names: "x" above the right arrow tip, "y" right of the upper one (the numbers stand below and left)
  labels.push({ x: X(b) + 0.9 * xh, y: Y(ay) - 0.5 * xh, text: 'x', size: 0.8, align: 'center' });
  labels.push({ x: X(ax) + 0.6 * xh, y: Y(hi) - 0.5 * xh, text: 'y', size: 0.8, align: 'left' });

  // curves: cut where the function is undefined or jumps, clipped a little outside the y range
  const m = (0.6 * xh * (hi - lo)) / ih, cLo = lo - m, cHi = hi + m;
  const inside = (v: number) => v >= cLo && v <= cHi;
  /** The visible pieces of f as polylines in mm. */
  const trace = (f: Fn): Pt[][] => {
    const curves: Pt[][] = [];
    let run: Pt[] = [];
    const end = () => { if (run.length > 1) curves.push(thin(run, 2.2)); run = []; };
    /** The point where the segment p -> q crosses the clip edge nearest to the outside point `out`. */
    const cross = (p: Pt, q: Pt, out: number): Pt => { const e = out > cHi ? cHi : cLo, k = (e - p[1]) / (q[1] - p[1]); return [p[0] + k * (q[0] - p[0]), e]; };
    let prev: Pt | null = null;
    for (const x of xs) {
      const cur: Pt = [x, f(x)];
      if (!Number.isFinite(cur[1])) { end(); prev = null; continue; }
      const far = prev && Math.abs(cur[1] - prev[1]) > 0.25 * (hi - lo);
      if (prev && far && jumps(f, prev[0], cur[0])) { end(); prev = null; }
      if (!prev) { if (inside(cur[1])) run.push(cur); }
      else if (inside(prev[1]) && inside(cur[1])) run.push(cur);
      else if (inside(prev[1])) { run.push(cross(prev, cur, cur[1])); end(); }
      else if (inside(cur[1])) { run = [cross(prev, cur, prev[1]), cur]; }
      else if ((prev[1] > cHi) !== (cur[1] > cHi)) { run = [cross(prev, cur, prev[1]), cross(prev, cur, cur[1])]; end(); } // straight through the picture
      prev = cur;
    }
    end();
    return curves;
  };
  const traced = fs.map(trace), curves = traced.flat();
  if (!curves.length && !bare) return null;

  // ends of the pieces: a ring, filled if the value belongs to it; none where two pieces meet without a jump
  const ends = read.flatMap((r) => r!.ends ?? []), near = (u: number, v: number) => Math.abs(u - v) < 1e-9, ringR = 0.33 * xh;
  const rings = ends.filter((e, i) => e.x > a - 1e-9 && e.x < b + 1e-9 && inside(e.y) && !ends.some((o, j) => j !== i && near(o.x, e.x) && near(o.y, e.y) && (o.full || e.full)))
    .map((e) => ({ x: X(e.x), y: Y(e.y), full: e.full }));
  for (const r of rings) for (const c of curves) for (const i of [0, c.length - 1]) { // the line ends at the ring, not inside it
    const n = c[i ? i - 1 : 1], far = Math.hypot(n[0] - r.x, n[1] - r.y);
    if (!r.full && Math.hypot(c[i][0] - r.x, c[i][1] - r.y) < ringR && far > ringR) c[i] = [r.x + ((n[0] - r.x) * ringR) / far, r.y + ((n[1] - r.y) * ringR) / far];
  }

  // extras: dashed lines, the hatched area, points, vectors. Dashes, hatching and crosses are short fine strokes like the ticks.
  const lines: [Pt, Pt][] = [], solid: Pt[][] = rings.map((r) => [[r.x - ringR, r.y], [r.x + ringR, r.y]]); // solid: what a label must not stand on besides the curves
  const inX = (v: number) => v >= a - 1e-9 && v <= b + 1e-9, inY = (v: number) => v >= lo - 1e-9 && v <= hi + 1e-9;
  const dashes = (poly: Pt[]) => {
    const on = 1.1 * xh, off = 0.7 * xh;
    let left = on, pen = true, from = poly[0];
    for (let i = 1; i < poly.length; i++) {
      let p = poly[i - 1];
      const q = poly[i];
      for (let d = Math.hypot(q[0] - p[0], q[1] - p[1]); d > left; d -= left, left = pen ? on : off) {
        const at: Pt = [p[0] + ((q[0] - p[0]) * left) / d, p[1] + ((q[1] - p[1]) * left) / d];
        if (pen) ticks.push([from, at]);
        from = p = at; pen = !pen;
      }
      left -= Math.hypot(q[0] - p[0], q[1] - p[1]);
    }
    if (pen && Math.hypot(poly.at(-1)![0] - from[0], poly.at(-1)![1] - from[1]) > 0.3 * xh) ticks.push([from, poly.at(-1)!]);
    solid.push(poly);
  };
  for (const v of spec.vert ?? []) if (inX(v) && Math.abs(v - ax) > 1e-9) dashes([[X(v), Y(hi)], [X(v), Y(lo)]]);
  for (const f of dashFns) trace(f!).forEach(dashes);
  if (spec.area && fs.length) { // slanted strokes, each cut to the part between the curve and the axis (or the second curve)
    const f = fs[0], g = spec.area.between && fs[1] ? fs[1] : () => 0, x0 = Math.max(a, spec.area.a), x1 = Math.min(b, spec.area.b), gap = 0.8 * xh, ds = 0.25;
    for (let c = X(x0) - ih; c < X(x1); c += gap) { // the stroke through (c + t, Y(lo) - t)
      let from: Pt | null = null, last: Pt | null = null;
      for (let t = 0; t <= ih + ds; t += ds) {
        const px = c + t, py = Y(lo) - t, x = a + ((px - padL) / iw) * (b - a), y = hi - ((py - padT) / ih) * (hi - lo), u = f(x), w = g(x);
        if (x >= x0 && x <= x1 && t <= ih && y >= Math.min(u, w) && y <= Math.max(u, w)) { from ??= [px, py]; last = [px, py]; }
        else { if (from && last![0] - from[0] > 0.3 * xh) { ticks.push([from, last!]); solid.push([from, last!]); } from = null; }
      }
    }
  }
  for (const k of arrows) {
    if (![k.a, k.b].every((q) => inX(q[0]) && inY(q[1])) || (k.a[0] === k.b[0] && k.a[1] === k.b[1])) continue;
    const seg: [Pt, Pt] = [[X(k.a[0]), Y(k.a[1])], [X(k.b[0]), Y(k.b[1])]];
    (k.head ? axes : lines).push(seg); solid.push(seg);
  }
  const shown = points.filter((p) => inX(p.x) && inY(p.y)), c = 0.42 * xh;
  for (const p of shown) {
    const px = X(p.x), py = Y(p.y);
    ticks.push([[px - c, py - c], [px + c, py + c]], [[px - c, py + c], [px + c, py - c]]);
    solid.push([[px - c, py - c], [px + c, py + c]], [[px - c, py + c], [px + c, py - c]]);
  }
  /** Drops points closer than `mm` to the last kept one (first and last stay): fewer, longer pen strokes. */
  function thin(run: Pt[], mm: number): Pt[] {
    const pts = run.map(([x, y]): Pt => [X(x), Y(y)]), out = [pts[0]];
    for (const p of pts.slice(1, -1)) if (Math.hypot(p[0] - out.at(-1)![0], p[1] - out.at(-1)![1]) >= mm) out.push(p);
    out.push(pts.at(-1)!);
    return out;
  }
  // A number the curve would run through moves to its next place; if none is free it is left out (the tick stays).
  const pad = 0.25 * xh;
  const free = (l: PlotLabel) => { // names (tall) keep off the axes too, the numbers belong there
    const b = labelBox(l, xh, o.measure);
    return b[0] >= 0 && b[1] >= 0 && b[2] <= width && b[3] <= height
      && isFree(b, labels.map((q) => labelBox(q, xh, o.measure)), [...curves, ...solid, ...(l.tall ? axes : [])], l.tall ? 0.45 * xh : pad, (l.tall ? 0.5 : 0.25) * xh);
  };
  const moved: PlotLabel[][] = [];
  for (const places of nums) { if (free(places[0])) labels.push(places[0]); else moved.push(places); } // first every number that can stay
  for (const places of moved) { const l = places.slice(1).find(free); if (l) labels.push(l); }
  // names: beside the point (with its coordinates if there is room, else just the letter), at the curve near its right end
  const beside = (px: number, py: number, text: string, size: number, d: number): PlotLabel[] => {
    const up = py - d - 0.3 * xh * size, down = py + d + 1.9 * xh * size, mid = py + 0.9 * xh * size;
    return [{ x: px + d, y: up, align: 'left' }, { x: px - d, y: up, align: 'right' }, { x: px + d, y: down, align: 'left' }, { x: px - d, y: down, align: 'right' },
      { x: px, y: up - 0.3 * xh, align: 'center' }, { x: px, y: down + 0.3 * xh, align: 'center' }, { x: px + 1.6 * d, y: mid, align: 'left' }, { x: px - 1.6 * d, y: mid, align: 'right' }]
      .map((l) => ({ ...l, text, size, tall: true } as PlotLabel));
  };
  for (const p of shown) {
    const l = [p.text, p.name].filter(Boolean).flatMap((t) => [1, 1.5].flatMap((d) => beside(X(p.x), Y(p.y), t, 0.75, d * xh))).find(free);
    if (l) labels.push(l);
  }
  read.forEach((r, i) => {
    const piece = traced[i].reduce<Pt[] | null>((best, c) => (!best || c.length > best.length ? c : best), null);
    if (!r!.name || !piece) return;
    const l = [0.88, 0.75, 0.12, 0.25, 0.6, 0.4].flatMap((t) => { const q = piece[Math.round(t * (piece.length - 1))]; return beside(q[0], q[1], r!.name, 0.8, 0.7 * xh); }).find(free);
    if (l) labels.push(l);
  });
  return { width, height, rows, axes, ticks, labels, curves, lines, ...(rings.length ? { rings, ringR } : {}), origin: [X(ax), Y(ay)], text: `Graph: ${[...spec.fns, ...points.map((p) => p.text)].join('; ')}` };
}
