/**
 * [[übergang: A>A 0,7; A>B 0,3; B>A 0,4; B>B 0,6]]: a transition graph (2 to 5 states). An edge list, not a matrix:
 * whether a school reads the matrix by rows or by columns differs, "from > to" does not.
 * rechnen.ts calls drawGraph like its other drawings.
 */
import { FRAC, SP } from './markers';
import type { RechnenOpts, RechnenPlan, RLabel } from './rechnen';

type P = [number, number];
interface Edge { a: number; b: number; p: string }
const EDGE = /^(.+?) ?(?:->|→|>) ?(.+?)[ :]+(\d+(?:[.,]\d+)?(?: ?\/ ?\d+)?(?: ?%)?|[a-z]|1 ?- ?[a-z])$/;

export function parseGraph(src: string): { names: string[]; edges: Edge[] } | null {
  // a fraction may arrive already stacked
  const s = src.replace(new RegExp(`${FRAC[0]}([^${FRAC[1]}]*)${FRAC[1]}([^${FRAC[2]}]*)${FRAC[2]}`, 'g'), ' $1/$2').replace(/\\(?:to|rightarrow)/g, '>').replace(/\$/g, '');
  const names: string[] = [], edges: Edge[] = [];
  const at = (n: string) => { const i = names.indexOf(n); return i < 0 ? names.push(n) - 1 : i; };
  for (const part of s.split(/;|,(?!\d)/).map((x) => x.trim()).filter(Boolean)) {
    const m = EDGE.exec(part);
    if (!m || m[1].length > 8 || m[2].length > 8) return null;
    const a = at(m[1]), b = at(m[2]);
    if (edges.some((e) => e.a === a && e.b === b)) return null;
    edges.push({ a, b, p: m[3].replace(/ /g, '') });
  }
  return names.length > 1 && names.length <= 5 ? { names, edges } : null;
}

function plan(names: string[], edges: Edge[], { xh, lineH, width, measure, digit, stacked }: RechnenOpts): RechnenPlan | null {
  const n = names.length, size = 0.85;
  const r = Math.max(1.6 * xh, ...names.map((t) => measure(t, 1) / 2 + 0.6 * xh));
  const R = Math.max(2.2 * r, [0, 0, 7, 10, 12, 13][n] * xh), turn = [0, 0, Math.PI, -Math.PI / 2, (-3 * Math.PI) / 4, -Math.PI / 2][n];
  const pos = names.map((_, i): P => { const w = turn + (i * 2 * Math.PI) / n; return [R * Math.cos(w), R * Math.sin(w)]; });
  const go = ([x, y]: P, w: number, d: number): P => [x + d * Math.cos(w), y + d * Math.sin(w)];
  const labels: RLabel[] = [], curves: NonNullable<RechnenPlan['curves']> = [], box: P[] = [];
  const label = ([x, y]: P, text: string, s: number) => {
    const [up, down] = text.includes(FRAC[0]) ? stacked : digit, w = measure(text, s);
    labels.push({ x, y: y - ((up + down) / 2) * s, text, size: s, align: 'center' });
    box.push([x - w / 2, y + ((up - down) / 2) * s], [x + w / 2, y + ((down - up) / 2) * s]);
  };
  pos.forEach((c, i) => {
    const k = 0.5523 * r;
    for (let q = 0; q < 4; q++) {
      const w = (q * Math.PI) / 2, a = go(c, w, r), d = go(c, w + Math.PI / 2, r);
      curves.push({ p: [a, go(a, w + Math.PI / 2, k), go(d, w, k), d] });
      box.push(a);
    }
    label(c, names[i], 1);
  });
  const along = (c: P[], t: number): P => { const u = 1 - t, on = (j: 0 | 1) => u * u * u * c[0][j] + 3 * u * u * t * c[1][j] + 3 * u * t * t * c[2][j] + t * t * t * c[3][j]; return [on(0), on(1)]; };
  const arcs = edges.map(({ a, b }): { c: P[]; side: number } => {
    if (a === b) { // a loop on the side away from the middle
      const w = Math.atan2(pos[a][1], pos[a][0]);
      return { c: [go(pos[a], w - 0.6, r), go(pos[a], w - 0.75, 2.9 * r), go(pos[a], w + 0.75, 2.9 * r), go(pos[a], w + 0.6, r)], side: w };
    } // bent to the left of its direction: there and back never share a line
    const w = Math.atan2(pos[b][1] - pos[a][1], pos[b][0] - pos[a][0]), from = go(pos[a], w - 0.45, r), to = go(pos[b], w + Math.PI + 0.45, r);
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]), side = w - Math.PI / 2;
    const mid = (t: number) => go([from[0] + t * (to[0] - from[0]), from[1] + t * (to[1] - from[1])], side, 0.17 * len);
    return { c: [from, mid(1 / 3), mid(2 / 3), to], side };
  });
  // what a number must not touch: every line, every state, the numbers before it
  const taken: P[] = [...pos, ...arcs.flatMap(({ c }) => Array.from({ length: 41 }, (_, q) => along(c, q / 40)))];
  edges.forEach(({ a, b, p }, i) => {
    const m = /^(\d+)\/(\d+)$/.exec(p), text = m ? FRAC[0] + m[1] + FRAC[1] + m[2] + FRAC[2] : p.replace('.', ',').replace('-', `${SP}-${SP}`);
    const [up, down] = m ? stacked : digit, hw = measure(text, size) / 2, hh = ((down - up) * size) / 2, { c, side } = arcs[i];
    const out = (from: P, d: number) => go(from, side, d + Math.abs(Math.cos(side)) * hw + Math.abs(Math.sin(side)) * hh);
    const hits = (q: P) => taken.filter((k) => Math.abs(k[0] - q[0]) < hw + 0.25 * xh && Math.abs(k[1] - q[1]) < hh + 0.25 * xh).length;
    // nearer to its start where it can be: numbers of crossing lines stay apart
    const spots = a === b ? [out(pos[a], 2.4 * r)] : [0.38, 0.3, 0.5, 0.24, 0.6, 0.7].flatMap((t) => [out(along(c, t), 0.4 * xh), out(along(c, t), -(0.4 * xh + 2 * (Math.abs(Math.cos(side)) * hw + Math.abs(Math.sin(side)) * hh)))]);
    const at = spots.reduce((x, y) => (hits(y) < hits(x) ? y : x));
    for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) taken.push([at[0] + dx * hw, at[1] + dy * hh]);
    curves.push({ p: c, head: true });
    box.push(c[1], c[2]);
    label(at, text, size);
  });
  const x0 = Math.min(...box.map((q) => q[0])), y0 = Math.min(...box.map((q) => q[1])) + 0.7 * lineH;
  if (Math.max(...box.map((q) => q[0])) - x0 > width) return null;
  const move = ([x, y]: P): P => [x - x0, y - y0];
  return {
    rows: Math.ceil((Math.max(...box.map((q) => q[1])) - y0) / lineH), strokes: [],
    labels: labels.map((l) => ({ ...l, x: l.x - x0, y: l.y - y0 })),
    curves: curves.map((v) => ({ ...v, p: v.p.map(move) })),
    text: `Übergangsgraph: ${edges.map((e) => `${names[e.a]} → ${names[e.b]} ${e.p}`).join(', ')}`,
  };
}

export function drawGraph(src: string) {
  const g = parseGraph(src);
  return g && { plan: (o: RechnenOpts) => plan(g.names, g.edges, o), lines: g.edges.map((e) => `${g.names[e.a]} → ${g.names[e.b]}: ${e.p}`) };
}
