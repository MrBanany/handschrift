/**
 * Rule of three and simple charts, drawn the way pupils do it, from one line an AI writes reliably:
 *
 *   [[dreisatz: Äpfel in kg | Preis in €; 3 | 6; 1 | 2; 5 | 10]]     table with arrows and ": 3", "· 5" on both sides
 *   [[diagramm: säulen Apfel 5, Birne 3]]                            columns over an axis (also "balken": lying bars)
 *   [[diagramm: kreis Bus 50%, Rad 30%, zu Fuß 20%]]                 pie chart
 *
 * rechnen.ts cuts the blocks out and hands them to layout() like its own (RechnenPlan). The factors at the arrows are
 * worked out here from the numbers in the table. What cannot be read or does not fit is written as plain text.
 */

import { FRAC, SP } from './markers';
import type { RechnenOpts, RechnenPlan, RLabel } from './rechnen';

type Plan = RechnenPlan;
const joined = (x: string) => x.trim().replace(/\s+/g, SP);
const near = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
/** layout() sets the words of one label very close; here they stand apart like in any other line. */
const spread = (o: RechnenOpts): RechnenOpts => ({ ...o, measure: (t, size) => t.split(SP).reduce((a, w, i) => a + o.measure(w, size) + (i ? 0.75 * o.xh * size : 0), 0) });
const words = (p: Plan | null, { measure, xh }: RechnenOpts): Plan | null => p && { ...p, labels: p.labels.flatMap((l) => {
  const w = measure(l.text, l.size);
  let x = l.x - (l.align === 'left' ? 0 : l.align === 'right' ? w : w / 2);
  return l.text.includes(SP) ? l.text.split(SP).map((text): RLabel => { const at = x; x += measure(text, l.size) + 0.75 * xh * l.size; return { ...l, text, x: at, align: 'left' }; }) : [l];
}) };
/** "1.200 €", "2,5 kg" -> the number, else null. */
const number = (s: string): number | null => {
  const m = /^[^\d-]{0,3}(-?\d[\d.]*(?:,\d+)?)(?![\d,])\s*[^\d]*$/.exec(s.trim());
  if (!m) return null;
  const n = Number((/^-?[1-9]\d{0,2}(?:\.\d{3})+(?:,|$)/.test(m[1]) ? m[1].replace(/\./g, '') : m[1]).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

// ---------- rule of three ----------

interface Dreisatz { head: string[]; rows: string[][]; left: string[]; right: string[] } // left, right: what happens between two rows ('' = not known)

/** ":3", "·5", "·5/3" for the way from a to b, '' if it is no handy number. */
function factor(a: number, b: number): string {
  if (!(a > 0 && b > 0) || near(a, b)) return '';
  const k = b / a, short = (v: number) => near(v * 100, Math.round(v * 100), 1e-7), say = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');
  if (k > 1 && short(k)) return `·${SP}${say(k)}`;
  if (k < 1 && short(1 / k)) return `:${SP}${say(1 / k)}`;
  for (let d = 2; d <= 20; d++) if (near(k * d, Math.round(k * d), 1e-7)) return `·${SP}${FRAC[0]}${Math.round(k * d)}${FRAC[1]}${d}${FRAC[2]}`;
  return '';
}
const inverse = (op: string) => (op[0] === ':' ? `·${op.slice(1)}` : op.includes(FRAC[0]) ? '' : op && `:${op.slice(1)}`);

export function parseDreisatz(src: string): Dreisatz | null {
  const rows = src.split(';').map((r) => r.split('|').map((c) => c.trim())).filter((r) => r.some(Boolean));
  const head = rows[0]?.some((c) => number(c) === null && !/^[?x]$/.test(c)) ? rows.shift()! : [];
  if (rows.length < 2 || rows.length > 6 || [...rows, ...(head.length ? [head] : [])].some((r) => r.length !== 2 || r.some((c) => !c || c.length > 30))) return null;
  const v = rows.map((r) => r.map(number));
  if (v.some(([a, b]) => a === null && b === null)) return null;
  const left: string[] = [], right: string[] = [];
  for (let i = 0; i + 1 < rows.length; i++) {
    const [[a, c], [b, d]] = [v[i], v[i + 1]];
    let l = a !== null && b !== null ? factor(a, b) : '', r = c !== null && d !== null ? factor(c, d) : '';
    // a rounded value on one side: the same step as on the other side, or its opposite, if that comes out right up to the rounding
    const guess = (op: string, x: number | null, y: number | null) => {
      const k = op.includes(FRAC[0]) ? NaN : Number(op.slice(2).replace(',', '.')), f = op[0] === ':' ? 1 / k : k;
      return x === null || y === null || !op ? '' : near(x * f, y, 0.006) ? op : near(x / f, y, 0.006) ? inverse(op) : '';
    };
    const whole = (op: string) => /^.\u0010\d+$/.test(op);
    if (!whole(r) && whole(l)) r = guess(l, c, d) || r; else if (!whole(l) && whole(r)) l = guess(r, a, b) || l;
    left.push(l); right.push(r);
  }
  return left.some(Boolean) || right.some(Boolean) ? { head, rows, left, right } : null;
}

/** Table without a frame: a line under the header, one between the columns, a bowed arrow with its step from row to row on both sides. */
function planDreisatz(t: Dreisatz, { xh, lineH, width, measure, digit: [up, down] }: RechnenOpts): Plan | null {
  const all = [...(t.head.length ? [t.head] : []), ...t.rows].map((r) => r.map(joined)), h = t.head.length ? 1 : 0, OP = 0.9;
  const col = [0, 1].map((k) => Math.max(...all.map((r) => measure(r[k], 1))) + 1.6 * xh);
  const side = (ops: string[]) => (ops.some(Boolean) ? Math.max(...ops.map((o) => (o ? measure(o, OP) : 0))) + 2.4 * xh : 0);
  const x0 = side(t.left) + 0.2 * xh, x1 = x0 + col[0], x2 = x1 + col[1];
  if (x2 + side(t.right) > width) return null;
  const pitch = [...t.left, ...t.right].some((o) => o.includes(FRAC[0])) ? 2 : 1, y = (i: number) => h * lineH + (i < h ? 0 : h * lineH + (i - h) * pitch * lineH), last = y(all.length - 1);
  const labels: RLabel[] = all.flatMap((r, i) => r.map((text, k): RLabel => ({ x: k ? (x1 + x2) / 2 : (x0 + x1) / 2, y: y(i), text, size: 1, align: 'center' })));
  const strokes: Plan['strokes'] = [[x1, y(0) - 1.9 * xh, x1, last + 0.6 * xh]], curves: NonNullable<Plan['curves']> = [];
  if (h) strokes.push([x0, y(0) + 0.32 * lineH, x2, y(0) + 0.32 * lineH]);
  const mid = (up + down) / 2;
  for (const [ops, x, s] of [[t.left, x0, -1], [t.right, x2, 1]] as const) ops.forEach((op, i) => {
    if (!op) return;
    const a = y(i + h) + mid + 0.15 * lineH * (i ? 1 : 0), b = y(i + h + 1) + mid - 0.05 * lineH, X = x + s * 0.2 * xh, out = X + s * 1.7 * xh;
    curves.push({ p: [[X, a], [out, a + 0.1 * (b - a)], [out, b - 0.1 * (b - a)], [X, b]], head: true });
    labels.push({ x: X + s * 1.7 * xh, y: (a + b) / 2 - (op.includes(FRAC[0]) ? -0.1 * lineH : mid * OP), text: op, size: OP, align: s < 0 ? 'right' : 'left' });
  });
  return { rows: Math.ceil(last / lineH), labels, strokes, curves, text: all.map((r) => r.join(' - ').replaceAll(SP, ' ')).join(' / ') };
}

// ---------- charts ----------

interface Part { name: string; value: number; shown: string }
interface Chart { kind: 'säulen' | 'balken' | 'kreis'; parts: Part[] }

export function parseChart(src: string): Chart | null {
  const m = /^\s*(säulen|saeulen|balken|kreis)(?:diagramm)?\s*[:,]?\s+(.+)$/i.exec(src);
  if (!m) return null;
  const word = m[1].toLowerCase(), kind = word === 'saeulen' ? 'säulen' : word as Chart['kind'];
  const parts = m[2].split(/;|,(?!\d)|,(?=\d+\s*[^\d\s%,;])/).map((x) => x.trim()).filter(Boolean).map((x): Part | null => {
    const p = /^(.*?\S)\s*(?:[:=]\s*|\s)(\d[\d.]*(?:,\d+)?)\s*(%|[^\d\s]{1,4})?$/.exec(x), value = p && number(p[2]);
    return p && value !== null && p[1].length <= 30 ? { name: p[1].replace(/[:=]$/, '').trim(), value, shown: p[2].replace(/(\d)\.(?=\d{1,2}$)/, '$1,') + (p[3] ? SP + p[3] : '') } : null;
  });
  const ps = parts as Part[];
  if (parts.length < 2 || parts.length > 12 || parts.some((p) => !p) || !ps.some((p) => p.value > 0)) return null;
  const sum = ps.reduce((a, p) => a + p.value, 0);
  return kind === 'kreis' && ps.every((p) => p.shown.endsWith('%')) && sum > 101 ? null : { kind, parts: ps };
}

/** A round step so that the biggest value needs at most n of them. */
const nice = (max: number, n: number) => { const p = 10 ** Math.floor(Math.log10(max / n)); return [1, 2, 5, 10].map((k) => k * p).find((s) => max / s <= n + 1e-9)!; };
const say = (v: number) => String(Number(v.toPrecision(6))).replace('.', ',');
const textOf = (c: Chart) => c.parts.map((p) => `${p.name}: ${p.shown.replaceAll(SP, ' ')}`).join(', ');

/** On squared paper: a box is half a line, every step of the axis is one box, every bar two boxes wide. */
function planBars(c: Chart, { xh, lineH, width, measure, digit: [up, down] }: RechnenOpts): Plan | null {
  const b = lineH / 2, max = Math.max(...c.parts.map((p) => p.value)), step = nice(max, 9), lying = c.kind === 'balken';
  const names = c.parts.map((p) => joined(p.name)), labels: RLabel[] = [], strokes: Plan['strokes'] = [], curves: NonNullable<Plan['curves']> = [];
  const arrow = (x0: number, y0: number, x1: number, y1: number) => curves.push({ p: [[x0, y0], [x0 + (x1 - x0) / 3, y0 + (y1 - y0) / 3], [x0 + (2 * (x1 - x0)) / 3, y0 + (2 * (y1 - y0)) / 3], [x1, y1]], head: true });
  const mid = (up + down) / 2, NUM = Math.min(0.85, (1.3 * b) / (down - up)), every = (k: number, n: number) => n <= 4 || k % 2 === 0;
  if (lying) {
    const X = Math.ceil((Math.max(...names.map((n) => measure(n, 0.95))) + 0.8 * xh) / b) * b, steps = Math.ceil(max / step - 1e-9), room = width - X - Math.max(...c.parts.map((p) => measure(p.shown, 0.9))) - 2 * b;
    const unit = Math.min(3, Math.floor(room / b / steps)) * b, bottom = c.parts.length * lineH;
    if (unit < b) return null;
    arrow(X, bottom, X + steps * unit + 1.5 * b, bottom); arrow(X, bottom, X, -b);
    for (let k = 0; k <= steps; k++) {
      if (k) strokes.push([X + k * unit, bottom - 0.3 * xh, X + k * unit, bottom + 0.3 * xh]);
      if (unit > b || every(k, steps)) labels.push({ x: X + k * unit, y: bottom + 1.55 * b - down * NUM, text: say(k * step), size: NUM, align: 'center' });
    }
    c.parts.forEach((p, i) => {
      const y = i * lineH, w = (p.value / step) * unit, [t, u] = [y - 0.5 * b, y + 0.8 * b];
      if (w) strokes.push([X, t, X + w, t], [X + w, t, X + w, u], [X + w, u, X, u]);
      labels.push({ x: X - 0.5 * xh, y: (t + u) / 2 - mid * 0.95, text: names[i], size: 0.95, align: 'right' }, { x: X + w + 0.5 * xh, y: (t + u) / 2 - mid * 0.9, text: p.shown, size: 0.9, align: 'left' });
    });
    return { rows: c.parts.length + 1, labels, strokes, curves, text: textOf(c) };
  }
  let n = Math.max(2, Math.ceil(max / step - 1e-9));
  if (n % 2) n++; // the axis lies on a writing line
  const bottom = (n + 2) * b, X = Math.ceil((Math.max(...Array.from({ length: n + 1 }, (_, k) => measure(say(k * step), NUM))) + 0.7 * xh) / b) * b;
  for (const size of [0.95, 0.85, 0.75]) {
    // as far apart as the widest name (or value) needs, at least three boxes
    const pitch = Math.max(3, Math.ceil((Math.max(...names.map((t) => measure(t, size)), ...c.parts.map((p) => measure(p.shown, 0.85))) + 0.9 * xh) / b)) * b, right = X + b + c.parts.length * pitch;
    if (right + b > width) continue;
    arrow(X, bottom, right + 0.6 * b, bottom); arrow(X, bottom, X, 0.1 * b);
    for (let k = 0; k <= n; k++) {
      if (k) strokes.push([X - 0.3 * xh, bottom - k * b, X + 0.3 * xh, bottom - k * b]);
      if (every(k, n)) labels.push({ x: X - 0.6 * xh, y: bottom - k * b - mid * NUM, text: say(k * step), size: NUM, align: 'right' });
    }
    c.parts.forEach((p, i) => {
      const x = X + b + i * pitch + Math.floor((pitch / b - 2) / 2) * b, top = bottom - (p.value / step) * b;
      if (p.value) strokes.push([x, bottom, x, top], [x, top, x + 2 * b, top], [x + 2 * b, top, x + 2 * b, bottom]);
      labels.push({ x: x + b, y: top - 0.45 * xh, text: p.shown, size: 0.85, align: 'center' }, { x: x + b, y: bottom + 1.75 * b, text: names[i], size, align: 'center' });
    });
    return { rows: Math.ceil((n + 4) / 2), labels, strokes, curves, text: textOf(c) };
  }
  return null;
}

/** The first part starts at the top, then clockwise; the names stand next to their part. */
function planPie(c: Chart, { xh, lineH, width, maxRows, measure, digit: [up, down] }: RechnenOpts): Plan | null {
  const parts = c.parts.filter((p) => p.value > 0), sum = parts.reduce((a, p) => a + p.value, 0), total = parts.every((p) => p.shown.endsWith('%')) && sum < 99 ? 100 : sum;
  const texts = parts.map((p) => `${joined(p.name)}:${SP}${p.shown}`), wide = Math.max(...texts.map((t) => measure(t, 1)));
  const R = Math.min(2.4 * lineH, width / 2 - wide - 1.5 * xh, (maxRows * lineH) / 2 - lineH);
  if (R < 1.2 * lineH || parts.length < 2) return null;
  const cy = R - 0.4 * lineH, cx = wide + 1.2 * xh + R, at = (t: number, r = R): [number, number] => [cx + r * Math.sin(t), cy - r * Math.cos(t)];
  const strokes: Plan['strokes'] = [], curves: NonNullable<Plan['curves']> = [], N = 8, d = (2 * Math.PI) / N, k = (4 / 3) * Math.tan(d / 4) * R;
  for (let i = 0; i < N; i++) {
    const [a, b] = [i * d, (i + 1) * d], [ax, ay] = at(a), [bx, by] = at(b);
    curves.push({ p: [[ax, ay], [ax + k * Math.cos(a), ay + k * Math.sin(a)], [bx - k * Math.cos(b), by - k * Math.sin(b)], [bx, by]] });
  }
  let t = 0;
  const sides: Record<'left' | 'right', { text: string; y: number; t: number }[]> = { left: [], right: [] };
  parts.forEach((p, i) => {
    strokes.push([cx, cy, ...at(t)]);
    const m = t + (Math.PI * p.value) / total;
    sides[Math.sin(m) < -1e-6 ? 'left' : 'right'].push({ text: texts[i], y: at(m, R + 0.5 * xh)[1], t: m });
    t += (2 * Math.PI * p.value) / total;
  });
  if (total > sum) strokes.push([cx, cy, ...at(t)]);
  const labels: RLabel[] = [], mid = (up + down) / 2, apart = 0.8 * lineH;
  let low = cy + R;
  for (const align of ['left', 'right'] as const) {
    const s = sides[align].sort((a, b) => a.y - b.y);
    s.forEach((l, i) => { l.y = Math.max(l.y, i ? s[i - 1].y + apart : -0.5 * lineH); }); // two thin parts: their names not on top of each other
    for (const l of s) {
      // beside the circle at the height where the name really stands
      const dy = Math.min(1, Math.abs(l.y - cy) / (R + 0.5 * xh)), x = Math.sqrt(1 - dy * dy) * (R + 0.5 * xh) + 0.3 * xh;
      labels.push({ x: cx + (align === 'left' ? -x : x), y: l.y - mid, text: l.text, size: 1, align: align === 'left' ? 'right' : 'left' });
      low = Math.max(low, l.y - mid);
    }
  }
  return { rows: Math.ceil(low / lineH - 0.05), labels, strokes, curves, text: textOf(c) };
}

/** What rechnen.ts needs for a token: can it be read, its plan, its text when it cannot be drawn. */
export const drawDreisatz = (spec: string) => { const t = parseDreisatz(spec); return t && { plan: (o: RechnenOpts) => words(planDreisatz(t, spread(o)), spread(o)), lines: [...(t.head.length ? [t.head] : []), ...t.rows].map((r) => r.join(' → ')) }; };
export const drawChart = (spec: string) => { const c = parseChart(spec); return c && { plan: (o: RechnenOpts) => words((c.kind === 'kreis' ? planPie : planBars)(c, spread(o)), spread(o)), lines: c.parts.map((p) => `- ${p.name}: ${p.shown.replaceAll(SP, ' ')}`) }; };

/** An AI writes the rule of three as a table of two columns: drawn with its arrows when every step is a whole number. */
export const tableAsDreisatz = (text: string) => (!/dreisatz/i.test(text) ? text
  : text.replace(/^[ \t]*\|([^|\n]+)\|([^|\n]+)\|[ \t]*\n[ \t]*\|[ \t]*:?-+:?[ \t]*\|[ \t]*:?-+:?[ \t]*\|[ \t]*\n((?:[ \t]*\|[^|\n]+\|[^|\n]+\|[ \t]*(?:\n|$)){2,3})(?![ \t]*\|)/gm, (m, a: string, b: string, body: string) => {
    const spec = [`${a}|${b}`, ...body.trim().split('\n').map((r) => r.trim().slice(1, -1))].join(';').replace(/\*\*|__/g, ''), t = parseDreisatz(spec.replace(/\$|\\[,;! ]|\\text|[{}]/g, ''));
    return t?.head.length && [...t.left, ...t.right].every((op) => /^.\u0010\d+$/.test(op)) ? `\n[[dreisatz: ${spec}]]\n` : m;
  }));
