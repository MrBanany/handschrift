/**
 * Hand-drawn geometry sketches from a pasted AI answer, all lengths to scale:
 *
 *   [[figur: dreieck a=5 cm b=4 cm c=3 cm]]     also two sides and an angle (alpha=40°), "rechter Winkel bei C", h=…
 *   [[figur: rechteck a=6 b=4]]                 quadrat, parallelogramm, raute, trapez, kreis r=3 (or d=6)
 *   [[figur: quader a=5 b=3 c=4]]               würfel, zylinder r h, kegel r h s, pyramide a h, kugel r
 *   [[figur: strahlensatz ZA=3 AA'=2 AB=4 A'B'=?]]
 *   [[figur: zahlenstrahl -3..5 A=2,5 [1;3[]]   marked points and intervals (x>=2 works too)
 *
 * A value may be a number, a letter (x) or "?"; a bare name only labels the side. The plan has the form of a graph's
 * (plot.ts), so layout() treats both alike: page breaks, headings, pen strokes. What was given is compared with what was
 * drawn in the end: a sketch that contradicts its numbers is never made, layout() then writes figurText() instead.
 */

import { SUB_LETTERS } from './clean';
import { SP } from './markers';
import { isPhysik, physikText, planPhysik } from './skizze-physik';
import { compile, fmt, niceStep, type PlotLabel, type PlotPlan } from './plot';

const BLOCK = /\[\[\s*(?:(?:figur|skizze)\s*:\s*|(?=(?:schalt(?:plan|bild|skizze)|kr(?:ä|ae)fte(?:skizze)?)\s*:))([^\n]+?)\]\](?!\])/gi, TAG = 'figur:';
/** Replaces every [[figur: …]] by put(spec); the spec goes the same way as a graph's (plot.ts). */
export const extractFiguren = (text: string, put: (spec: string) => string) => text.replace(BLOCK, (_, s: string) => put(TAG + s.trim().replace(/^(schalt\p{L}+|kr(?:ä|ae)fte\p{L}*)\s*:\s*/iu, '$1 ').replace(/\s+/g, SP)));
/** What stands in a graph token if it is a sketch, else null. */
export const figurSpec = (spec: string) => (spec.startsWith(TAG) ? spec.slice(TAG.length).replaceAll(SP, ' ') : null);

// ---------- reading ----------

type Pt = [number, number];
interface Given { label: string; value: string; num: number | null; unit: string } // num: lengths in the sketch's common unit, angles in degrees
interface Spec { kind: string; given: Map<string, Given>; words: string[]; cm: boolean; raw: string }

// __proto__: null – looked up by words of the text: "constructor" must not find what every object has
const KINDS: Record<string, string> = { __proto__: null as never, würfel: 'wuerfel', rhombus: 'raute', kreiszylinder: 'zylinder', kreiskegel: 'kegel', zahlengerade: 'zahlenstrahl', strahlensätze: 'strahlensatz',
  ...Object.fromEntries(['dreieck', 'rechteck', 'quadrat', 'parallelogramm', 'raute', 'trapez', 'kreis', 'quader', 'wuerfel', 'zylinder', 'kegel', 'pyramide', 'kugel', 'strahlensatz', 'zahlenstrahl'].map((k) => [k, k])) };
const ALIAS: Record<string, string> = { __proto__: null as never, höhe: 'h', hoehe: 'h', radius: 'r', durchmesser: 'd', grundseite: 'g', mantellinie: 's', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ' };
const NOISE = /^(?:und|mit|bei|im|in|am|der|die|das|ein|eine|einem|ecke|seiten?|kanten?|winkel|rechte[rnm]?|rechtwinklige?[srn]?|gleichseitige?[srn]?|gleichschenklige?[srn]?|punkte?|intervalle?|von|bis|schrägbild|skizze|abcd?|[A-D])$/i;
const MM: Record<string, number> = { mm: 1, cm: 10, dm: 100, m: 1000, km: 1e6 };
const ANGLE = /^[α-δ]$/;

/** What AIs write besides the plain form: LaTeX (\alpha, 40^\circ, 5\,\text{cm}), ′, "Grad". */
const normal = (s: string) => s
  .replace(/\$/g, '').replace(/\\(?:text|mathrm)\{([^{}]*)\}/g, '$1').replace(/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2').replace(/\^\{?\\circ\}?|\\degree/g, '°').replace(/\\[,;! ]/g, ' ')
  .replace(/\\leq?\b|≤/g, '<=').replace(/\\geq?\b|≥/g, '>=').replace(/\\/g, '').replace(/[’′]/g, "'").replace(/[−–]/g, '-').replace(/\s*Grad\b/gi, '°')
  .replace(/_\{(\w+)\}/g, '_$1').replace(/(?<![<>])\s*[=:]\s*/g, '=').replace(/\s*([+*/·])\s*/g, '$1').replace(/(\d)\s+°/g, '$1°');

/** A number, also 3/4 or 2*sqrt(2); null for a letter or "?". */
const number = (v: string) => { const n = /\d/.test(v) ? compile(v)?.(NaN) : undefined; return n !== undefined && Number.isFinite(n) ? n : null; };
const pretty = (v: string) => v.replace(/^(?:unbekannt|gesucht)$/i, '?').replace(/(\d)\.(?=\d)/g, '$1,').replace(/sqrt\(([^()]*)\)/g, '√$1').replace(/\*/g, '·');

function parse(spec: string): Spec | null {
  const given = new Map<string, Given>(), name = (n: string) => ALIAS[n.toLowerCase()] ?? n;
  // h_c: the c is lowered, drawn from the writer's own letters
  const label = (n: string) => n.replace(/^([a-z])_?([a-c])$/, (_, a: string, b: string) => a + SUB_LETTERS[b]);
  const key = (n: string) => name(n).replace(/^h_/, 'h');
  const rest = normal(spec).replace(/(\p{L}[\p{L}\d_']*)=((?:[^\s,;[\]]|,(?=\d))+)(?:\s+(mm|cm|dm|km|m|LE)(?![\p{L}\d=]))?/gu, (_, n: string, v: string, u?: string) => {
    const m = /^(.*?[\d)])(mm|cm|dm|km|m|LE|°)$/.exec(v);
    given.set(key(n), { label: label(name(n)), value: pretty(m ? m[1] : v), num: number(m ? m[1] : v), unit: u ?? m?.[2] ?? '' });
    return ' ';
  });
  const words = rest.split(/[\s,;]+/).filter(Boolean), at = words.findIndex((w) => KINDS[w.toLowerCase()]);
  if (at < 0) return null;
  const kind = KINDS[words.splice(at, 1)[0].toLowerCase()];
  const unit = [...given.values()].find((g) => MM[g.unit])?.unit ?? '';
  for (const g of given.values()) if (g.num !== null && MM[g.unit]) g.num *= MM[g.unit] / MM[unit];
  if (kind !== 'zahlenstrahl') {
    for (const w of words) {
      const n = key(w);
      if (/^(?:[a-hrs]|h[a-c]|[α-δ]|[A-Z]'?[A-Z]'?)$/.test(n)) { if (!given.has(n)) given.set(n, { label: label(name(w)), value: '', num: null, unit: '' }); }
      else if (!NOISE.test(w)) return null;
    }
    if ([...given.values()].some((g) => g.num !== null && !(g.num > 0 && g.num < 1e9))) return null;
  }
  return { kind, given, words, cm: unit === 'cm', raw: spec };
}

/** The sketch in words ("Skizze: Dreieck, a = 5 cm, b = 1 cm"), written when it cannot be drawn. */
export const figurText = (spec: string): string => isPhysik(spec) ? physikText(spec) : 'Skizze: ' + normal(spec).replace(/^./, (c) => c.toUpperCase()).replace(/\b(alpha|beta|gamma|delta)\b/gi, (n) => ALIAS[n.toLowerCase()])
  .replace(/,?\s+(?=[\p{L}][\p{L}\d_']*=)/gu, ', ').replace(/(?<![<>])=/g, ' = ').replace(/(\d)\.(?=\d)/g, '$1,').replace(/_/g, '');

// ---------- drawing board ----------

const SIZE = 0.78; // labels, in x-heights of the text
export interface FigurOpts { width: number; xh: number; lineH: number; maxRows: number; measure: (text: string, size: number) => number }
export interface FigurPlan extends PlotPlan { edges: [Pt, Pt][] }

const add = (p: Pt, d: Pt, t = 1): Pt => [p[0] + d[0] * t, p[1] + d[1] * t];
const mid = (p: Pt, q: Pt, t = 0.5): Pt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
const dist = (p: Pt, q: Pt) => Math.hypot(q[0] - p[0], q[1] - p[1]);
const unit = (p: Pt, q: Pt): Pt => { const l = dist(p, q) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
type Box = [number, number, number, number];
/** Does the line p–q touch the box? (Liang–Barsky) */
function hits(p: Pt, q: Pt, [x0, y0, x1, y1]: Box): boolean {
  let a = 0, b = 1;
  for (const [d, lo, hi] of [[q[0] - p[0], x0 - p[0], x1 - p[0]], [q[1] - p[1], y0 - p[1], y1 - p[1]]]) {
    if (Math.abs(d) < 1e-9) { if (lo > 0 || hi < 0) return false; continue; }
    a = Math.max(a, Math.min(lo / d, hi / d)); b = Math.min(b, Math.max(lo / d, hi / d));
  }
  return a <= b;
}

/** Collects strokes and labels in mm, y down. Strokes first: a label looks for a place that is free of all of them. strict: a side's label stays right beside it, so it never ends up next to another line. */
export function board(k: number, o: FigurOpts, strict: boolean) {
  const { xh } = o;
  const edges: [Pt, Pt][] = [], ticks: [Pt, Pt][] = [], axes: [Pt, Pt][] = [], curves: Pt[][] = [], walls: [Pt, Pt][] = [], boxes: Box[] = [], labels: PlotLabel[] = [];
  let full = true; // every label found a free place
  const P = (p: Pt): Pt => [p[0] * k, -p[1] * k];
  const dashes = (pts: Pt[]) => { // along a line or arc
    const on = 0.85 * xh, off = 0.6 * xh;
    let left = on, pen = true, from = pts[0];
    for (let i = 1; i < pts.length; i++) {
      let p = pts[i - 1];
      for (let d = dist(p, pts[i]); d > left; d = dist(p, pts[i])) { p = add(p, unit(p, pts[i]), left); if (pen) ticks.push([from, p]); pen = !pen; from = p; left = pen ? on : off; }
      left -= dist(p, pts[i]);
    }
    if (pen && dist(from, pts.at(-1)!) > 0.3 * xh) ticks.push([from, pts.at(-1)!]);
  };
  const b = {
    k, xh, P, measure: o.measure,
    arrow(p: Pt, q: Pt) { walls.push([p, q]); axes.push([p, q]); },
    tick(p: Pt, q: Pt) { walls.push([p, q]); ticks.push([p, q]); },
    line(p: Pt, q: Pt, dashed = false) { walls.push([p, q]); if (dashed) dashes([p, q]); else edges.push([p, q]); },
    /** Part of an ellipse from angle a0 to a1 (0 = right, counterclockwise). */
    arc(c: Pt, rx: number, ry: number, a0: number, a1: number, dashed = false) {
      const n = Math.max(6, Math.ceil((Math.abs(a1 - a0) * rx) / 5));
      const pts = Array.from({ length: n + 1 }, (_, i): Pt => { const a = a0 + ((a1 - a0) * i) / n; return [c[0] + rx * Math.cos(a), c[1] - ry * Math.sin(a)]; });
      for (let i = 1; i <= n; i++) walls.push([pts[i - 1], pts[i]]);
      if (dashed) dashes(pts); else curves.push(pts);
    },
    ring(c: Pt, r: number) { b.arc(c, r, r, 0, 2 * Math.PI); },
    dot(c: Pt) { b.ring(c, 0.13 * xh); b.ring(c, 0.05 * xh); },
    /** Writes the text with its middle on the first free of these places (given how far the text reaches from its middle). */
    write(text: string, places: (w: number, h: number) => Pt[], size = SIZE, must = true): boolean {
      const ws = text.split(' '), wide = ws.map((w) => o.measure(w, size)), gap = 0.45 * xh, w = wide.reduce((x, y) => x + y, 0) + gap * (ws.length - 1);
      const up = (/[A-Z']/.test(text) ? 1.95 : /[^a-zα-δ=, ]|[bdfhklt]/.test(text) ? 1.75 : 1.05) * size * xh, down = (/[gjpqyβγ,]/.test(text) ? 0.55 : [...text].some((c) => '₀₁₂₃₄₅₆₇₈₉'.includes(c) || Object.values(SUB_LETTERS).includes(c)) ? 0.4 : 0.05) * size * xh, h = up + down, pad = 0.3 * xh;
      const all = places(w / 2, h / 2), box = ([x, y]: Pt, e = 0): Box => [x - w / 2 - e, y - h / 2 - e, x + w / 2 + e, y + h / 2 + e];
      const at = all.find((c) => !walls.some(([p, q]) => hits(p, q, box(c, pad))) && !boxes.some((d) => { const e = box(c, pad); return e[0] < d[2] && d[0] < e[2] && e[1] < d[3] && d[1] < e[3]; }));
      if (!at) { if (must) full = false; return false; }
      boxes.push(box(at));
      let x = at[0] - w / 2;
      ws.forEach((t, i) => { labels.push({ x, y: at[1] + h / 2 - down, text: t, size, align: 'left', ...(i && { after: gap }) }); x += wide[i] + gap; });
      return true;
    },
    /** Beside the line p–q, on the side away from `from` if there is room there; without `from` on either side. */
    beside(p: Pt, q: Pt, text: string, from?: Pt, both = !from, must = true) {
      const u = unit(p, q), m = mid(p, q);
      let n: Pt = [-u[1], u[0]];
      if (from && (from[0] - m[0]) * n[0] + (from[1] - m[1]) * n[1] > 0) n = [-n[0], -n[1]];
      const lean = (v: number) => Math.max(-1, Math.min(1, 2.5 * v)); // beside a slanted line the text's corner points at it
      return b.write(text, (w, h) => {
        const dx = lean(n[0]) * w, dy = lean(n[1]) * h, more = Math.abs(n[0]) * w + Math.abs(n[1]) * h - n[0] * dx - n[1] * dy;
        return (strict || (both && !must) ? [0.55, 0.85] : [0.55, 0.85, 1.4, 2.2, 3.2, 4.2]).flatMap((g) => [0.5, 0.42, 0.58, 0.34, 0.66, 0.25, 0.75, 0.15, 0.86].flatMap((t) => (both ? [1, -1] : [1]).map((s): Pt => { const c = add(mid(p, q, t), n, s * (g * xh + more)); return [c[0] + s * dx, c[1] + s * dy]; })));
      }, SIZE, must);
    },
    /** A length drawn once more beside the figure, with an end mark on each side: where there is no room for its text, or another length lies on the same line. */
    span(p: Pt, q: Pt, text: string, from: Pt) {
      const u = unit(p, q), e: Pt = [-0.45 * xh * u[1], 0.45 * xh * u[0]];
      b.line(p, q);
      for (const c of [p, q]) b.tick(add(c, e, -1), add(c, e));
      b.beside(p, q, text, from);
    },
    /** A corner's letter, outside: away from `inner`. */
    corner(p: Pt, inner: Pt, text: string) {
      const u = unit(inner, p), a = Math.atan2(u[1], u[0]);
      b.write(text, (w, h) => [0.35, 0.7, 1.2, 2].flatMap((g) => [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1].map((t): Pt => { const c = Math.cos(a + t), s = Math.sin(a + t); return add(p, [c, s], g * xh + Math.min(w / Math.max(0.01, Math.abs(c)), h / Math.max(0.01, Math.abs(s)))); })));
    },
    /** The angle at v between p and q: an arc, with a dot in it for 90° (as at German schools). Gives what writes its value later. */
    angle(v: Pt, p: Pt, q: Pt, text = '') {
      const a0 = Math.atan2(v[1] - p[1], p[0] - v[0]);
      let d = Math.atan2(v[1] - q[1], q[0] - v[0]) - a0;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const right = Math.abs(Math.abs(d) - Math.PI / 2) < 0.01, r = Math.min((right ? 2.1 : Math.abs(d) < 0.8 ? 4.2 : 3.2) * xh, 0.45 * Math.min(dist(v, p), dist(v, q)));
      const half = a0 + d / 2, dir: Pt = [Math.cos(half), -Math.sin(half)];
      b.arc(v, r, r, a0, a0 + d);
      if (right) { b.dot(add(v, dir, 0.55 * r)); return () => {}; }
      // in the angle, past the arc if it is too narrow there; else outside
      return () => { if (text) b.write(text, () => [...Array.from({ length: 30 }, (_, i) => add(v, dir, (0.9 + 0.3 * i) * xh)), ...Array.from({ length: 20 }, (_, i) => add(v, dir, -(1.5 + 0.3 * i) * xh))]); };
    },
    plan(text: string): FigurPlan | null {
      const pts = [...edges, ...ticks, ...axes].flat().concat(curves.flat(), boxes.flatMap((e): Pt[] => [[e[0], e[1]], [e[2], e[3]]])), e = 0.5 * xh;
      const x0 = Math.min(...pts.map((p) => p[0])) - e, y0 = Math.min(...pts.map((p) => p[1])) - e;
      const width = Math.max(...pts.map((p) => p[0])) + e - x0, height = Math.max(...pts.map((p) => p[1])) + e - y0, rows = Math.ceil(height / o.lineH);
      if (!full || width > o.width || rows > o.maxRows) return null;
      const s = (p: Pt): Pt => [p[0] - x0, p[1] - y0], two = ([p, q]: [Pt, Pt]): [Pt, Pt] => [s(p), s(q)];
      return { width, height, rows, axes: axes.map(two), ticks: ticks.map(two), edges: edges.map(two), curves: curves.map((c) => c.map(s)), labels: labels.map((l) => ({ ...l, x: l.x - x0, y: l.y - y0 })), text };
    },
  };
  return b;
}
type Board = ReturnType<typeof board>;

// ---------- shapes ----------

/** w, h: size in the sketch's unit. is: every length and angle that may be given, as drawn. */
interface Shape { w: number; h: number; is: Record<string, number>; draw: (b: Board) => void }
const RAD = Math.PI / 180, sin = (d: number) => Math.sin(d * RAD), cos = (d: number) => Math.cos(d * RAD);
const asin = (v: number) => Math.asin(v) / RAD, acos = (v: number) => Math.acos(v) / RAD;

/** What stands at a side: "a = 5 cm", "a = x", only "a". */
const named = (g: Given) => (g.value ? `${g.label} = ${g.value}${g.unit ? ` ${g.unit}` : ''}` : g.label);
/** In an angle there is less room: its value, or its letter if that is asked for. */
const angled = (g: Given | undefined) => (g ? (g.value && g.value !== '?' ? g.value + (g.num !== null ? '°' : '') : g.label) : '');

function triangle({ given, words }: Spec): Shape | null {
  const S = ['a', 'b', 'c'], W = ['α', 'β', 'γ'], is = (re: RegExp) => words.some((x) => re.test(x));
  for (const [i, v] of ['A', 'B', 'C'].entries()) { const g = given.get(v); if (g) { if (g.unit !== '°') return null; given.set(W[i], { ...g, label: W[i] }); given.delete(v); } }
  if (given.has('g') && !given.has('c')) { given.set('c', given.get('g')!); given.delete('g'); } // base g, height h
  const num = (n: string): number | null => given.get(n)?.num ?? null, s: (number | null)[] = S.map(num), w: (number | null)[] = W.map(num);
  const same = is(/^gleichseitig/i) ? [0, 1, 2] : is(/^gleichschenk/i) ? [0, 1] : [];
  for (const i of same) s[i] ??= same.map((j) => s[j]).find((v) => v !== null) ?? null;
  if (same.length === 3) w.fill(60);
  const rightAt = is(/^rechtwink|^rechte/i) ? Math.max(0, 'ABC'.indexOf(words.find((x) => /^[ABC]$/.test(x)) ?? 'C')) : -1;
  if (rightAt >= 0) { if (w[rightAt] !== null && w[rightAt] !== 90) return null; w[rightAt] = 90; }
  // the height: onto c, unless only another side is known or it is called h_a, h_b
  const hKey = ['h', 'ha', 'hb', 'hc'].find((n) => given.has(n)) ?? '', only = S.filter((n) => given.has(n));
  const k = hKey.length > 1 ? 'abc'.indexOf(hKey[1]) : only.length === 1 ? S.indexOf(only[0]) : 2, i = (k + 1) % 3, j = (k + 2) % 3, h = hKey ? num(hKey) : null;

  const third = () => { const open = w.flatMap((v, n) => (v === null ? [n] : [])); if (open.length === 1) w[open[0]] = 180 - w.reduce<number>((x, v) => x + (v ?? 0), 0); };
  const fill = (n: number, v: number) => { w[n] ??= v; third(); };
  third();
  if (h !== null) {
    if (s[k] !== null && s[i] === null && s[j] === null && w[i] === null && w[j] === null && w[k] === null) { s[i] = Math.hypot(0.6 * s[k]!, h); s[j] = Math.hypot(0.4 * s[k]!, h); }
    else {
      if (s[j] !== null && w[i] === null) w[i] = asin(Math.min(1, h / s[j]!));
      if (s[i] !== null && w[j] === null && w.filter((v) => v !== null).length < 2) w[j] = asin(Math.min(1, h / s[i]!));
      third();
      if (!s.some((v) => v !== null)) { fill(i, 50); fill(j, 0.45 * (180 - w[i]!)); s[j] = h / sin(w[i]!); }
      else if (s[j] === null && w[i] !== null) s[j] = h / sin(w[i]!);
      else if (s[i] === null && w[j] !== null) s[i] = h / sin(w[j]!);
    }
  }
  const known = s.flatMap((v, n) => (v === null ? [] : [n]));
  // too little is known: a sketch that fits what there is
  if (known.length === 2 && !w.some((v) => v !== null)) w[3 - known[0] - known[1]] = 65;
  if (known.length < 2) { for (const n of [0, 1, 2]) if (w.filter((v) => v !== null).length < 2 && w[n] === null) fill(n, 0.45 * (180 - w.reduce<number>((x, v) => x + (v ?? 0), 0)) * (n ? 1 : 0.8)); if (!known.length) s[2] = 6; }
  if (w.some((v) => v !== null && !(v > 0 && v < 180))) return null;

  if (s.every((v) => v !== null)) { /* SSS */ }
  else if (w.every((v) => v !== null)) { const n = s.findIndex((v) => v !== null), q = s[n]! / sin(w[n]!); for (const m of [0, 1, 2]) s[m] ??= q * sin(w[m]!); } // WSW
  else {
    const n = s.findIndex((v) => v === null), [p, q] = [0, 1, 2].filter((m) => m !== n);
    if (w[n] === null) { // SSW: the angle lies opposite a side (two triangles may fit: the one with the longer third side)
      const m = w[p] !== null ? p : q, r = m === p ? q : p, x = (s[r]! * sin(w[m]!)) / s[m]!;
      if (x > 1 + 1e-9) return null;
      w[n] = 180 - w[m]! - asin(Math.min(1, x));
      if (w[n]! <= 0) return null;
    }
    s[n] = Math.sqrt(s[p]! ** 2 + s[q]! ** 2 - 2 * s[p]! * s[q]! * cos(w[n]!)); // SWS
  }
  const [a, b, c] = s as number[];
  if (!(a + b > c * 1.001 && a + c > b * 1.001 && b + c > a * 1.001)) return null;
  const al = acos((b * b + c * c - a * a) / (2 * b * c)), be = acos((a * a + c * c - b * b) / (2 * a * c));
  const V: Pt[] = [[0, 0], [c, 0], [b * cos(al), b * sin(al)]], area = c * b * sin(al);
  const xs = V.map((p) => p[0]);
  return {
    w: Math.max(...xs) - Math.min(...xs), h: V[2][1],
    is: { a, b, c, α: al, β: be, γ: 180 - al - be, ha: area / a, hb: area / b, hc: area / c, h: area / [a, b, c][k] },
    draw(d) {
      const Q = V.map(d.P), mitte = mid(mid(Q[0], Q[1]), Q[2], 1 / 3), say: (() => void)[] = [];
      for (const n of [0, 1, 2]) d.line(Q[(n + 1) % 3], Q[(n + 2) % 3]);
      for (const n of [0, 1, 2]) if (given.has(W[n]) || n === rightAt) say.push(d.angle(Q[n], Q[(n + 1) % 3], Q[(n + 2) % 3], angled(given.get(W[n]))));
      if (hKey) {
        const [p, q, top] = [Q[i], Q[j], Q[k]], u = unit(p, q), t = (top[0] - p[0]) * u[0] + (top[1] - p[1]) * u[1], L = dist(p, q), foot = add(p, u, t);
        const atCorner = Math.min(Math.abs(t), Math.abs(L - t)) < 0.02 * L; // right-angled: the height is a side
        if (!atCorner) {
          if (t < 0) d.line(p, foot, true); if (t > L) d.line(q, foot, true); // falls beside the triangle: the side is made longer
          d.line(top, foot, true);
          d.angle(foot, top, t > L / 2 ? p : q);
        }
        say.push(() => d.beside(top, foot, named(given.get(hKey)!)));
      }
      Q.forEach((p, n) => d.corner(p, mitte, 'ABC'[n]));
      for (const n of [0, 1, 2]) if (given.has(S[n])) d.beside(Q[(n + 1) % 3], Q[(n + 2) % 3], named(given.get(S[n])!), mitte);
      say.forEach((f) => f());
    },
  };
}

/** Rectangle, square, parallelogram, rhombus, trapezium: A bottom left, a at the bottom, b right, c on top, d left. */
function quad({ kind, given, words }: Spec): Shape | null {
  const num = (n: string) => given.get(n)?.num ?? null, box = kind === 'rechteck' || kind === 'quadrat', equal = kind === 'quadrat' || kind === 'raute';
  let a: number, c: number, off: number, h: number; // off: how far D stands right of A
  if (kind === 'trapez') {
    const b = num('b') ?? (words.some((x) => /^gleichschenk/i.test(x)) ? num('d') : null), d = num('d') ?? (words.some((x) => /^gleichschenk/i.test(x)) ? b : null), al = num('α');
    a = num('a') ?? (num('c') ?? 3.5) * 1.7; c = num('c') ?? a * 0.58;
    const g = a - c, iso = words.some((x) => /^gleichschenk/i.test(x));
    if (b !== null && d !== null && g) { off = (d * d - b * b + g * g) / (2 * g); h = Math.sqrt(d * d - off * off); }
    else {
      h = num('h') ?? (d !== null && al !== null ? d * sin(al) : d !== null ? d * 0.94 : b !== null ? b * 0.94 : 0.5 * a);
      off = al !== null ? h / Math.tan(al * RAD) : iso ? g / 2 : d !== null ? Math.sqrt(d * d - h * h) : b !== null ? g - Math.sqrt(b * b - h * h) : 0.35 * g;
    }
  } else {
    const e = num('e'), f = num('f'), al0 = box ? 90 : num('α') ?? (num('β') !== null ? 180 - num('β')! : null);
    const byDiag = kind === 'raute' && e !== null && f !== null, diag = box ? num('d') ?? e : null, hgt = num('h');
    a = num('a') ?? (byDiag ? Math.hypot(e, f) / 2 : diag !== null ? (equal ? diag / Math.SQRT2 : num('b') !== null ? Math.sqrt(diag ** 2 - num('b')! ** 2) : diag * 0.83) : num('b') !== null ? num('b')! * (equal ? 1 : 1.5) : 6);
    const b = equal ? a : num('b') ?? (diag !== null && num('a') !== null ? Math.sqrt(diag ** 2 - a * a) : hgt !== null ? hgt / sin(al0 ?? 60) : a / 1.5);
    const al = byDiag ? 2 * Math.atan(f / e) / RAD : al0 ?? (hgt !== null ? asin(hgt / b) : 60);
    c = a; h = b * sin(al); off = b * cos(al);
  }
  if (![a, c, h, off].every(Number.isFinite) || !(h > 0)) return null;
  const V: Pt[] = [[0, 0], [a, 0], [off + c, h], [off, h]], xs = V.map((p) => p[0]), len = (p: number, q: number) => dist(V[p], V[q]);
  const al = Math.atan2(h, off) / RAD, be = Math.atan2(h, a - off - c) / RAD, trap = kind === 'trapez';
  return {
    w: Math.max(...xs) - Math.min(...xs), h,
    is: { a, b: len(1, 2), ...(trap ? { c, d: len(0, 3) } : box ? { d: len(0, 2), c: a } : { c: a, d: len(0, 3) }), h, α: al, β: be, γ: 180 - be, δ: 180 - al, e: len(0, 2), f: len(1, 3) },
    draw(d) {
      const Q = V.map(d.P), m = mid(mid(Q[0], Q[1]), mid(Q[2], Q[3])), say: (() => void)[] = [];
      for (const n of [0, 1, 2, 3]) d.line(Q[n], Q[(n + 1) % 4]);
      ['α', 'β', 'γ', 'δ'].forEach((n, i) => { if (given.has(n)) say.push(d.angle(Q[i], Q[(i + 1) % 4], Q[(i + 3) % 4], angled(given.get(n)))); });
      const diagonal = (p: Pt, q: Pt, n: string) => { d.line(p, q, true); say.push(() => d.beside(p, q, named(given.get(n)!))); };
      if (given.has('e')) diagonal(Q[0], Q[2], 'e'); else if (box && given.has('d')) diagonal(Q[0], Q[2], 'd');
      if (given.has('f')) diagonal(Q[1], Q[3], 'f');
      if (given.has('h') && !box) { // from D, or from C if D stands beside the base
        const top = off >= 0 ? Q[3] : Q[2], foot: Pt = [top[0], Q[0][1]];
        if (Math.abs(off) > 0.02 * a) { d.line(top, foot, true); if (foot[0] > Q[1][0]) d.line(Q[1], foot, true); d.angle(foot, top, foot[0] < m[0] ? Q[1] : Q[0]); }
        say.push(() => d.beside(top, foot, named(given.get('h')!)));
      }
      Q.forEach((p, n) => d.corner(p, m, 'ABCD'[n]));
      (box ? ['a', 'b', 'c'] : ['a', 'b', 'c', 'd']).forEach((n, i) => { if (given.has(n)) d.beside(Q[i], Q[(i + 1) % 4], named(given.get(n)!), m); });
      say.forEach((f) => f());
    },
  };
}

const TAU = 2 * Math.PI, FLAT = 0.32; // how flat a circle lies in a picture of a solid
/** Radius from r or d, and which of the two to write. */
const radius = ({ given }: Spec, or: number): [number, string] => [given.get('r')?.num ?? (given.get('d')?.num ? given.get('d')!.num! / 2 : or), given.has('d') && !given.has('r') ? 'd' : given.has('r') ? 'r' : ''];

function round(sp: Spec): Shape | null {
  const { kind, given } = sp, h0 = given.get('h')?.num ?? null, s0 = given.get('s')?.num ?? null;
  const cone = kind === 'kegel', solid = cone || kind === 'zylinder';
  const [r, key] = radius(sp, cone && h0 !== null && s0 !== null ? Math.sqrt(s0 * s0 - h0 * h0) : h0 !== null ? h0 * 0.5 : s0 !== null ? s0 * 0.45 : 3);
  const h = h0 ?? (cone && s0 !== null ? Math.sqrt(s0 * s0 - r * r) : r * 2);
  if (!(r > 0) || !(h > 0)) return null;
  const text = key && named(given.get(key)!);
  return {
    w: 2 * r, h: solid ? h + (cone ? 1 : 2) * FLAT * r : 2 * r,
    is: { r, d: 2 * r, ...(solid ? { h } : {}), ...(cone ? { s: Math.hypot(r, h) } : {}) },
    draw(b) {
      const R = r * b.k, E = FLAT * R, m: Pt = [0, 0], right: Pt = [R, 0], left: Pt = [-R, 0];
      const across = (c: Pt, dashed: boolean) => { if (key) b.line(key === 'd' ? add(c, left) : c, add(c, right), dashed); };
      if (!solid) {
        b.ring(m, R);
        if (kind === 'kugel') { b.arc(m, R, E, Math.PI, TAU); b.arc(m, R, E, 0, Math.PI, true); }
        across(m, kind === 'kugel');
        b.dot(m);
        if (text) b.beside(key === 'd' ? left : m, right, text, [0, R], true);
        if (kind === 'kreis') b.write('M', (w, hh) => [[-w - 0.4 * b.xh, hh + 0.4 * b.xh], [-w, -hh - 0.5 * b.xh], [0, hh + 0.5 * b.xh]]);
        return;
      }
      const H = h * b.k, top: Pt = [0, -H];
      if (cone) {
        const t = Math.asin(Math.min(0.99, E / H)), T: Pt = [R * Math.cos(t), -E * Math.sin(t)]; // where the sides touch the base
        b.arc(m, R, E, Math.PI - t, TAU + t); b.arc(m, R, E, t, Math.PI - t, true);
        b.line([-T[0], T[1]], top); b.line(top, T);
        if (given.has('h')) b.line(top, m, true);
        across(m, true); b.dot(m);
        if (given.has('h')) { if (key) b.angle(m, top, right); if (!b.beside(top, m, named(given.get('h')!), undefined, true, false)) b.span([-R - 1.5 * b.xh, -H], [-R - 1.5 * b.xh, 0], named(given.get('h')!), m); }
        if (given.has('s')) b.beside(top, T, named(given.get('s')!), m);
        if (text) b.beside(m, right, text, [0, -R], true);
        return;
      }
      b.arc(m, R, E, Math.PI, TAU); b.arc(m, R, E, 0, Math.PI, true); b.arc(top, R, E, 0, TAU);
      b.line(left, add(left, top)); b.line(add(right, top), right);
      across(top, false);
      if (key === 'r') b.dot(top);
      if (given.has('h')) b.beside(add(right, top), right, named(given.get('h')!), m);
      if (text) b.beside(key === 'd' ? add(left, top) : top, add(right, top), text, [0, 0], true);
    },
  };
}

/** Cuboid, cube and pyramid as an oblique drawing: what runs to the back is half as long, at 45°; hidden edges are dashed. */
function slanted({ kind, given }: Spec): Shape | null {
  const num = (n: string) => given.get(n)?.num ?? null, cube = kind === 'wuerfel', peak = kind === 'pyramide';
  if (kind === 'quader' && given.has('h') && !given.has('c')) { given.set('c', given.get('h')!); given.delete('h'); }
  const a = num('a') ?? (num('b') ?? (num('c') ?? num('h') ?? 4) / 1.2) * (peak ? 1 : 1.4), b = cube || (peak && !given.has('b')) ? a : num('b') ?? a / 1.4, s = num('s'), ha = num('ha');
  const h = cube ? a : peak ? num('h') ?? (s !== null ? Math.sqrt(s * s - (a * a + b * b) / 4) : ha !== null ? Math.sqrt(ha * ha - (b * b) / 4) : 1.2 * a) : num('c') ?? 0.8 * a;
  if (!(h > 0)) return null;
  const t = (b * Math.SQRT1_2) / 2, B: Pt[] = [[0, 0], [a, 0], [a + t, t], [t, t]];
  const is: Record<string, number> = cube ? { a } : peak ? { a, b, h, s: Math.hypot(h, a / 2, b / 2), ha: Math.hypot(h, b / 2) } : { a, b, c: h };
  return {
    w: a + t, h: peak ? Math.max(t, h + t / 2) : h + t, is,
    draw(d) {
      const Q = B.map(d.P), say = (n: string, p: Pt, q: Pt, from?: Pt) => { if (given.has(n)) d.beside(p, q, named(given.get(n)!), from); }, m = mid(Q[0], Q[2]);
      d.line(Q[0], Q[1]); d.line(Q[1], Q[2]);
      if (peak) {
        const foot: Pt = [(a + t) / 2, t / 2], top = d.P([foot[0], foot[1] + h]), F = d.P(foot), front = mid(Q[0], Q[1]);
        const flat = t > (t / foot[0]) * (foot[1] + h); // so low that the left side shows
        d.line(Q[2], Q[3], h > t / 2); d.line(Q[3], Q[0], !flat);
        d.line(Q[0], top); d.line(Q[1], top); d.line(Q[2], top); d.line(Q[3], top, !flat);
        if (given.has('h')) { d.line(top, F, true); d.dot(F); }
        if (given.has('ha')) d.line(top, front, true);
        say('a', Q[0], Q[1], m); say('b', Q[1], Q[2], m); say('s', Q[2], top, m); say('ha', top, front);
        const g = given.get('h'), x = Q[0][0] - 1.5 * d.xh;
        if (g && !d.beside(top, F, named(g), undefined, true, false)) d.span([x, top[1]], [x, F[1]], named(g), m);
        return;
      }
      const U = Q.map((p): Pt => [p[0], p[1] - h * d.k]);
      for (const i of [0, 1, 2, 3]) d.line(U[i], U[(i + 1) % 4]);
      for (const i of [0, 1, 2]) d.line(Q[i], U[i]);
      d.line(Q[2], Q[3], true); d.line(Q[3], Q[0], true); d.line(Q[3], U[3], true);
      say('a', Q[0], Q[1], U[0]); say('b', Q[1], Q[2], U[0]); say('c', Q[0], U[0], U[1]);
    },
  };
}

/** Two rays from Z, cut by the parallels AB and A'B'. */
function rays({ given }: Spec): Shape | null {
  const num = (n: string) => given.get(n)?.num ?? null;
  const side = (X: string) => { let z = num('Z' + X), y = num(`Z${X}'`); const d = num(X + X + "'"); if (d !== null) { z ??= y !== null ? y - d : null; y ??= z !== null ? z + d : null; } return { z, y, d }; };
  const A = side('A'), B = side('B');
  let ab = num('AB'); const ab2 = num("A'B'");
  const r = A.z && A.y ? A.y / A.z : B.z && B.y ? B.y / B.z : ab && ab2 ? ab2 / ab : 1.7;
  if (!(r > 0) || Math.abs(r - 1) < 0.02) return null;
  ab ??= ab2 !== null ? ab2 / r : null;
  const near = (s: typeof A) => s.z ?? (s.y !== null ? s.y / r : s.d !== null ? s.d / Math.abs(r - 1) : null);
  let za = near(A), zb = near(B);
  za ??= zb ?? (ab !== null ? 1.5 * ab : 4);
  zb ??= ab !== null ? Math.max(za * 0.95, ab * 0.7) : za * 0.95;
  ab ??= Math.sqrt(za * za + zb * zb - 2 * za * zb * cos(36));
  const c = (za * za + zb * zb - ab * ab) / (2 * za * zb), far = Math.max(1, r) * 1.12;
  if (!(Math.abs(c) < 0.999)) return null;
  const dirB: Pt = [c, Math.sqrt(1 - c * c)], zero: Pt = [0, 0];
  const is = { ZA: za, "ZA'": za * r, "AA'": za * Math.abs(r - 1), ZB: zb, "ZB'": zb * r, "BB'": zb * Math.abs(r - 1), AB: ab, "A'B'": ab * r };
  return {
    w: Math.max(za, zb * c) * far - Math.min(0, zb * c * far), h: zb * dirB[1] * far, is,
    draw(d) {
      const at = (p: Pt, k: number) => d.P([p[0] * k, p[1] * k]), a: Pt = [za, 0], b: Pt = [zb * dirB[0], zb * dirB[1]], Z = d.P(zero), m = mid(at(a, 1), at(b, 1));
      const P: Record<string, Pt> = { Z, A: at(a, 1), B: at(b, 1), "A'": at(a, r), "B'": at(b, r) };
      d.line(Z, at(a, far)); d.line(Z, at(b, far)); d.line(P.A, P.B); d.line(P["A'"], P["B'"]);
      const say = (n: string, from?: Pt) => { const [, p, q] = /^(\w)(\w'?)$/.exec(n)!; if (given.has(n)) d.beside(P[p], P[q], named(given.get(n)!), from); };
      d.corner(Z, m, 'Z');
      for (const n of ['A', 'B', "A'", "B'"]) d.corner(P[n], add(P[n], unit(at(n[0] === 'A' ? b : a, 1), at(n[0] === 'A' ? a : b, 1)), -5), n);
      for (const n of ['ZA', "AA'", 'ZB', "BB'"]) say(n, m);
      for (const n of ['A', 'B']) { // the whole way Z–A' gets its own line outside, with an end mark on each side
        const g = given.get(`Z${n}'`), q = P[n + "'"];
        if (!g) continue;
        const u = unit(Z, q), out: Pt = n === 'A' ? [-u[1], u[0]] : [u[1], -u[0]], o = 3.6 * d.xh;
        d.span(add(Z, out, o), add(q, out, o), named(g), m);
      }
      if (given.has('AB')) say('AB', Z);
      if (given.has("A'B'")) d.beside(P["A'"], P["B'"], named(given.get("A'B'")!), Z);
    },
  };
}

/** Number line: a range, marked points (A=2,5 or just 2,5) and intervals ([1;3[ or -1<x<=2 or x>=2). */
function line({ raw }: Spec): Shape | null {
  const num = String.raw`-?\d+(?:[.,]\d+)?(?:/\d+)?`, N = `(${num})`, INF = String.raw`(${num}|[+-]?(?:∞|inf\w*))`, R = String.raw;
  const val = (v: string) => (/∞|inf/.test(v) ? (v[0] === '-' ? -Infinity : Infinity) : number(v)!);
  const points: { at: number; text: string; name: boolean }[] = [], parts: { a: number; b: number; inA: boolean; inB: boolean }[] = [];
  let range: Pt | null = null, s = normal(raw).replace(/zahlen(?:strahl|gerade)/i, ' ');
  const eat = (re: string, f: (...m: string[]) => void) => { s = s.replace(new RegExp(re, 'g'), (_, ...m) => { f(...(m as string[])); return ' '; }); };
  eat(R`${N}\s*(?:\.{2,}|…|bis)\s*\+?${N}`, (a, b) => { range ??= [val(a), val(b)]; });
  eat(R`([\[\](])\s*${INF}\s*[;|,]\s*${INF}\s*([\[\])])`, (l, a, b, r) => { parts.push({ a: val(a), b: val(b), inA: l === '[', inB: r === ']' }); });
  eat(R`${N}\s*(<=?)\s*[a-z]\s*(<=?)\s*${N}`, (a, l, r, b) => { parts.push({ a: val(a), b: val(b), inA: l === '<=', inB: r === '<=' }); });
  eat(R`[a-z]\s*([<>]=?)\s*${N}`, (o, v) => { const e = o.length > 1; parts.push(o[0] === '<' ? { a: -Infinity, b: val(v), inA: false, inB: e } : { a: val(v), b: Infinity, inA: e, inB: false }); });
  eat(R`([A-Za-z][\w']*)=${N}`, (n, v) => { points.push({ at: val(v), text: n, name: true }); });
  eat(N, (v) => { points.push({ at: val(v), text: pretty(v), name: false }); });
  if (s.split(/[\s,;]+/).some((w) => w && !NOISE.test(w)) || parts.some((p) => !(p.a < p.b)) || parts.length > 3) return null;
  const ends = [...points.map((p) => p.at), ...parts.flatMap((p) => [p.a, p.b])].filter(Number.isFinite), given = range as Pt | null;
  if (given && !(given[0] < given[1])) return null;
  const lo = Math.min(given?.[0] ?? (ends.length ? Infinity : -5), ...ends.map((e) => (given ? e : Math.floor(e) - 2))), hi = Math.max(given?.[1] ?? (ends.length ? -Infinity : 5), ...ends.map((e) => (given ? e : Math.ceil(e) + 2)));
  if (!(hi - lo < 1e6)) return null;
  return {
    w: hi - lo, h: 0, is: {},
    draw(d) {
      const { xh } = d, X = (v: number) => (v - lo) * d.k, size = 0.68, at = (v: number, up = 0): Pt => [X(v), -up * xh];
      d.arrow([-xh, 0], [X(hi) + 1.6 * xh, 0]);
      const wide = Math.max(d.measure(fmt(Math.round(lo)), size), d.measure(fmt(Math.round(hi)), size)) + 1.3 * xh, fine = niceStep(hi - lo, X(hi) / wide), step = hi - lo > 3 ? Math.max(1, fine) : fine, marks: number[] = [];
      for (let n = Math.ceil(lo / step - 1e-9); n * step <= hi + 1e-9 * step; n++) marks.push(n * step);
      for (const v of marks) { d.tick(at(v, -0.4), at(v, 0.4)); d.write(fmt(v), (_, h) => [[X(v), xh + h]], size); }
      parts.forEach((p, i) => {
        const up = 1.3 + 1.1 * i, r = 0.3 * xh, a = at(Math.max(lo, p.a), up), b = at(Math.min(hi, p.b), up), from = Number.isFinite(p.a), to = Number.isFinite(p.b);
        const l: Pt = from ? [a[0] + r, a[1]] : [a[0] - 0.5 * xh, a[1]], e: Pt = to ? [b[0] - r, b[1]] : [b[0] + 0.8 * xh, b[1]];
        if (!from) d.arrow(e, l); else if (!to) d.arrow(l, e); else d.line(l, e);
        for (const [c, on, full] of [[a, from, p.inA], [b, to, p.inB]] as const) if (on) { d.ring(c, r); if (full) for (const k of [0.8, 0.6, 0.4, 0.2]) d.ring(c, k * r); } // a full dot: belongs to it, a ring: does not
      });
      for (const p of points) { d.dot(at(p.at)); d.ring(at(p.at), 0.22 * xh); }
      for (const p of points) if (p.name || !marks.some((v) => Math.abs(v - p.at) < 1e-6 * step)) d.write(p.text, (w, h) => [0.8, 1.2, 2, 2.9, 3.8, 5].flatMap((g) => [0, 0.5, -0.5, 1].map((x): Pt => [X(p.at) + x * w, -g * xh - h])));
    },
  };
}

const SHAPES: Record<string, (s: Spec) => Shape | null> = {
  dreieck: triangle, rechteck: quad, quadrat: quad, parallelogramm: quad, raute: quad, trapez: quad, kreis: round, kugel: round, zylinder: round, kegel: round,
  quader: slanted, wuerfel: slanted, pyramide: slanted, strahlensatz: rays, zahlenstrahl: line,
};

/** The sketch, or null if something in it is not understood, contradicts itself or does not fit on a page. */
export function planFigur(spec: string, o: FigurOpts): FigurPlan | null {
  if (isPhysik(spec)) return planPhysik(spec, o, figurText(spec));
  const sp = parse(spec), shape = sp && SHAPES[sp.kind](sp);
  if (!sp || !shape || !(shape.w > 0)) return null;
  for (const [n, g] of sp.given) { // given values are often rounded
    if (sp.kind === 'zahlenstrahl') break;
    const is = shape.is[n];
    if (typeof is !== 'number' || (g.num !== null && !(Math.abs(is - g.num) <= (ANGLE.test(n) ? 1.5 : 0.025 * g.num)))) return null;
  }
  const { xh } = o, flat = sp.kind === 'zahlenstrahl', known = new Map<string, number>();
  const measure = (t: string, size: number) => { const k = t + size; if (!known.has(k)) known.set(k, o.measure(t, size)); return known.get(k)!; };
  let k0 = flat ? Math.min(46 * xh, o.width - 5 * xh) / shape.w : Math.min((26 * xh) / shape.w, (17 * xh) / shape.h);
  // centimetres that suit the page are drawn as long as they are, so a ruler agrees
  if (sp.cm && Math.max(shape.w, shape.h) >= 3.5 && shape.w * 10 <= Math.min(110, o.width) && shape.h * 10 <= 80) k0 = 10;
  for (const strict of [true, false]) for (const f of [1, 1.3, 1.6, 0.8, 0.62, 0.48]) {
    const b = board(k0 * f, { ...o, measure }, strict);
    shape.draw(b);
    const plan = b.plan(figurText(spec));
    if (plan) return plan;
  }
  return null;
}
