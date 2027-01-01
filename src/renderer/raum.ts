/**
 * Coordinates in space the way German school books draw them: x1 comes towards you (half as long, slanted), x2 to the right, x3 up.
 *
 *   [[raum: P(2|3|4); Q(-1|2|1)]]              points, with dashed lines down to the x1x2 plane
 *   [[raum: A(1|0|2); B(3|4|1); A->B]]         vectors (->) and segments (--); "Vektor (1|2|3)" starts at the origin, O is known
 *   [[raum: E: 3x1 + 2x2 + x3 = 6]]            a plane by its trace points (x, y, z work too)
 *   [[raum: E: (1|0|2) + r(2|1|0) + s(-1|0|3)]]   the same from two directions
 *   [[raum: g: (1|2|3) + r(1|0|-1)]]           a line, drawn from r = -1 to 2
 *
 * The plan is a PlotPlan, layout() draws it like a graph.
 */
import { compile, gridUnit, isFree, labelBox, niceStep, fmt, RAUM, type PlotLabel, type PlotOpts, type PlotPlan } from './plot';

type Pt = [number, number];
type V = [number, number, number];
const TRIPLE = /\(([^|()]+)\|([^|()]+)\|([^|()]+)\)/, LIMIT = 1000;
const num = (s: string) => { const v = compile(s)?.(NaN); return v !== undefined && Math.abs(v) <= LIMIT ? v : NaN; };
const vec = (s: string): V | null => { const m = new RegExp(`^${TRIPLE.source}$`).exec(s), v = m && [num(m[1]), num(m[2]), num(m[3])]; return v && v.every(Number.isFinite) ? (v as V) : null; };
const add = (a: V, b: V, k = 1): V => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (i: number, k = 1): V => [0, 1, 2].map((j) => (i === j ? k : 0)) as V;

/** "3x1-2x2+x3" -> [3, -2, 1]; null if it is no such sum. */
function normalOf(s: string): V | null {
  const n: V = [0, 0, 0];
  const rest = s.replace(/([+-]?)([\d.,/]*)\*?(?:x_?([123])|([xyz]))/gi, (_, sign: string, k: string, i?: string, c?: string) => { n[i ? +i - 1 : 'xyz'.indexOf(c!.toLowerCase())] += (sign === '-' ? -1 : 1) * (k ? num(k) : 1); return ''; });
  return !rest && n.every(Number.isFinite) && n.some(Boolean) ? n : null;
}
/** The corners of the piece of the plane n · x = d that is drawn: between its trace points, along an axis it never meets for `len`. */
function piece(n: V, d: number, len: number): V[] {
  const meets = [0, 1, 2].filter((i) => n[i]), free = [0, 1, 2].filter((i) => !n[i]);
  if (!d && meets.length > 1) { // through the origin: two of its directions
    const [u, v] = [cross(n, unit(free[0] ?? 2)), free.length ? unit(free[0]) : cross(n, unit(0))].map((w) => w.map((x) => (x * len) / Math.max(...w.map(Math.abs))) as V);
    return [[0, 0, 0], u, add(u, v), v];
  }
  const at = meets.map((i) => unit(i, d / n[i]));
  if (free.length === 0) return at;
  if (free.length === 1) return [at[0], at[1], add(at[1], unit(free[0], len)), add(at[0], unit(free[0], len))];
  return [at[0], add(at[0], unit(free[0], len)), add(add(at[0], unit(free[0], len)), unit(free[1], len)), add(at[0], unit(free[1], len))];
}

/** null if something in the spec cannot be read: then it is written as text. */
export function planRaum(spec: string, o: PlotOpts): PlotPlan | null {
  const src = spec.slice(RAUM.length).replace(/\s+/g, '').replace(/[₁₂₃]/g, (c) => String('₁₂₃'.indexOf(c) + 1)).replace(/[−–]/g, '-').replace(/[·⋅]/g, '*');
  const points: { v: V; name: string; text: string }[] = [], segs: { a: V; b: V; head: boolean }[] = [], names: { v: V; text: string }[] = [], planes: { n: V; d: number; name: string }[] = [];
  const point = (s: string, mark: boolean): V | null => {
    const known = points.find((p) => p.name === s);
    if (known) return known.v;
    if (/^[O0]$/.test(s)) return [0, 0, 0];
    const name = /^[A-Za-z]\w?'?(?=\()/.exec(s)?.[0] ?? '', v = vec(s.slice(name.length));
    if (v && (mark || name)) points.push({ v, name, text: s.replace(/\./g, ',') });
    return v;
  };
  for (const part of src.split(';').filter(Boolean)) {
    const [, name = '', body] = /^(?:(?:ebene|gerade|vektor|strecke|punkt)?:?(?:([A-Za-z]\w?):)?)?(.+)$/i.exec(part)!;
    const eq = /^(.+)=([^=]+)$/.exec(body), n = eq && normalOf(eq[1]);
    if (n) { const d = num(eq![2]); if (Number.isNaN(d)) return null; planes.push({ n, d, name: name || 'E' }); continue; }
    const way = new RegExp(`^(${TRIPLE.source})\\+[a-z]\\*?(${TRIPLE.source})(?:\\+[a-z]\\*?(${TRIPLE.source}))?$`, 'i').exec(body.replace(/^vecx=|^x=/i, ''));
    if (way) {
      const p = vec(way[1]), u = vec(way[5]), v = way[9] ? vec(way[9]) : null;
      if (!p || !u || !u.some(Boolean) || (way[9] && !v)) return null;
      if (!v) { const b = add(p, u, 2); segs.push({ a: add(p, u, -1), b, head: false }); names.push({ v: b, text: name || 'g' }); continue; }
      const m = cross(u, v);
      if (!m.some(Boolean)) return null;
      planes.push({ n: m, d: m[0] * p[0] + m[1] * p[1] + m[2] * p[2], name: name || 'E' });
      continue;
    }
    const line = /^(.+?)(->|→|--)(.+)$/.exec(body);
    if (line) {
      const a = point(line[1], false), b = point(line[3], false);
      if (!a || !b) return null;
      segs.push({ a, b, head: line[2] !== '--' });
      continue;
    }
    if (/^vektor/i.test(part)) { const b = vec(body); if (!b) return null; segs.push({ a: [0, 0, 0], b, head: true }); continue; }
    if (!point(body, true)) return null;
  }
  if (!points.length && !segs.length && !planes.length || points.length + segs.length + planes.length > 16) return null;

  const plain = [...points.map((p) => p.v), ...segs.flatMap((k) => [k.a, k.b])], len = Math.max(3, ...plain.flat().map(Math.abs), ...planes.flatMap((p) => p.n.filter(Boolean).map((k) => Math.abs(p.d / k))).filter((v) => v < 12));
  const faces = planes.map((p) => piece(p.n, p.d, Math.min(len, 5))), all = [...plain, ...faces.flat()];
  if (all.flat().some((v) => Math.abs(v) > LIMIT)) return null;
  const big = Math.max(1, ...all.flat().map(Math.abs)), more = Math.max(1, big / 6); // the axes go on a little beyond the last point
  const lo = [0, 1, 2].map((i) => { const m = Math.min(0, ...all.map((v) => v[i])); return m < 0 ? m - 0.6 * more : -0.5 * more; }), hi = [0, 1, 2].map((i) => Math.max(more, ...all.map((v) => v[i])) + more);

  // x1 runs along the diagonal of the boxes: one unit to the front is half a unit left and half a unit down
  const flat = (v: V): Pt => [v[1] - v[0] / 2, v[0] / 2 - v[2]];
  const ends = [0, 1, 2].map((i): [Pt, Pt] => [flat(unit(i, lo[i])), flat(unit(i, hi[i]))]), pts = [...ends.flat(), ...all.map(flat), ...points.map((p) => flat([p.v[0], p.v[1], 0]))];
  const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
  const { xh } = o, cell = o.lineH / 2, pad = 2.6 * xh, max = Math.min((Math.min(o.width, 40 * xh) - 2 * pad) / (x1 - x0), (Math.min(o.maxRows, 14) * o.lineH - 2 * pad - cell) / (y1 - y0), 2 * cell);
  if (!(max > 0)) return null;
  const u = gridUnit(max, max, cell), width = (x1 - x0) * u + 2 * pad, height = (y1 - y0) * u + 2 * pad;
  const P = (v: V): Pt => { const [x, y] = flat(v); return [pad + (x - x0) * u, pad + (y - y0) * u]; };

  const axes = [0, 1, 2].map((i): [Pt, Pt] => [P(unit(i, lo[i])), P(unit(i, hi[i]))]), ticks: [Pt, Pt][] = [], lines: [Pt, Pt][] = [], labels: PlotLabel[] = [], solid: Pt[][] = [...axes];
  const dashed = (a: V, b: V) => {
    const [p, q] = [P(a), P(b)], L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.round((L / xh + 0.6) / 1.6), on = 1 / 1.6, at = (t: number): Pt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    for (let k = 0; k < n; k++) ticks.push([at(k / (n - 1 + on)), at((k + on) / (n - 1 + on))]);
    if (n) solid.push([p, q]);
  };
  for (const { v: [a, b, c] } of points) if ([a, b, c].filter(Boolean).length > 1) {
    dashed([a, 0, 0], [a, b, 0]); dashed([0, b, 0], [a, b, 0]); // where it stands on the ground, then up
    if (c && (a || b)) dashed([a, b, 0], [a, b, c]);
  }
  for (const k of segs) { const s: [Pt, Pt] = [P(k.a), P(k.b)]; (k.head ? axes : lines).push(s); solid.push(s); }
  for (const f of faces) f.forEach((v, i) => { const s: [Pt, Pt] = [P(v), P(f[(i + 1) % f.length])]; lines.push(s); solid.push(s); });
  const c = 0.42 * xh;
  for (const p of points) { const [x, y] = P(p.v); for (const s of [[[x - c, y - c], [x + c, y + c]], [[x - c, y + c], [x + c, y - c]]] as [Pt, Pt][]) { ticks.push(s); solid.push(s); } }

  const box = (l: PlotLabel) => labelBox(l, xh, o.measure), free = (l: PlotLabel, gap = 0.3 * xh) => { const b = box(l); return b[0] >= 0 && b[1] >= 0 && b[2] <= width && b[3] <= height && isFree(b, labels.map(box), solid, 0.25 * xh, gap); };
  const tips = axes.slice(0, 3).map((s) => s[1]);
  labels.push({ x: tips[0][0] - 0.5 * xh, y: tips[0][1] + 0.2 * xh, text: 'x₁', size: 0.8, align: 'right' }, { x: tips[1][0], y: tips[1][1] - 0.7 * xh, text: 'x₂', size: 0.8, align: 'center' }, { x: tips[2][0] + 0.7 * xh, y: tips[2][1] + 0.4 * xh, text: 'x₃', size: 0.8, align: 'left' });
  // names first: they matter more than a number on an axis
  const around = ([x, y]: Pt, text: string, d: number): PlotLabel[] => {
    const up = y - d, down = y + d + 1.2 * xh, mid = y + 0.6 * xh;
    return [{ x: x + d, y: up, align: 'left' }, { x: x + 1.4 * d, y: mid, align: 'left' }, { x: x - d, y: up, align: 'right' }, { x: x - 1.4 * d, y: mid, align: 'right' }, { x: x + d, y: down, align: 'left' }, { x: x - d, y: down, align: 'right' }, { x, y: up - 0.4 * xh, align: 'center' }, { x, y: down + 0.4 * xh, align: 'center' }]
      .map((l) => ({ ...l, text, size: 0.75, tall: true } as PlotLabel));
  };
  const name = (at: Pt, texts: string[]) => { const l = texts.filter(Boolean).flatMap((t) => [0.9, 1.5, 2.2].flatMap((d) => around(at, t, d * xh))).find((l) => free(l)); if (l) labels.push(l); };
  for (const p of points) name(P(p.v), [p.text, p.name]);
  for (const n of names) name(P(n.v), [n.text]);
  faces.forEach((f, i) => name(P(f.reduce((a, v) => add(a, v, 1 / f.length), [0, 0, 0] as V)), [planes[i].name]));
  const t = 0.35 * xh, step = niceStep(big * 2, (big * 2 * 0.7 * u) / (2 * xh));
  for (let i = 0; i < 3; i++) for (let k = Math.ceil(lo[i] / step); k * step < hi[i] - 0.4 * more; k++) {
    if (!k) continue;
    const [x, y] = P(unit(i, k * step)), text = fmt(k * step), size = 0.65;
    ticks.push(i === 1 ? [[x, y - t], [x, y + t]] : [[x - t, y], [x + t, y]]);
    const num = { text, size }, low = y + 0.55 * xh + 1.3 * xh * size, mid = y + 0.65 * xh * size;
    const places: PlotLabel[] = i === 1 ? [{ ...num, x, y: low, align: 'center' }, { ...num, x: x + 0.3 * xh, y: low, align: 'left' }, { ...num, x, y: y - 0.7 * xh, align: 'center' }, { ...num, x: x + 0.4 * xh, y: y - 0.5 * xh, align: 'left' }]
      : i === 2 ? [{ ...num, x: x - 0.6 * xh, y: mid, align: 'right' }, { ...num, x: x + 0.6 * xh, y: mid, align: 'left' }]
        : [{ ...num, x: x - 0.6 * xh, y: y + 0.2 * xh, align: 'right' }, { ...num, x: x + 0.7 * xh, y: mid + 0.2 * xh, align: 'left' }];
    const l = places.find((p) => free(p, 0));
    if (l) labels.push(l);
  }
  return { width, height, rows: Math.ceil((height + cell) / o.lineH), axes, ticks, labels, curves: [], lines, origin: P([0, 0, 0]), text: `Koordinatensystem: ${src.split(';').join('; ')}` };
}
