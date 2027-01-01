/**
 * Physics sketches from a pasted AI answer, drawn on the same board as the geometry of figur.ts:
 *
 *   [[schaltplan: Batterie 9V, Schalter, Lampe, R1=100Ω]]                  in series, clockwise from the source
 *   [[schaltplan: Batterie 6V, Amperemeter, parallel(R1=100Ω, R2=200Ω)]]   R1 || R2 and reihe(R1, R2) inside a branch too
 *   [[schaltplan: Batterie, Lampe, Voltmeter an Lampe]]
 *   [[kräfte: F_G=50N unten, F_N=50N oben, F_Z=30N rechts, F_R=10N links]]  arrows as long as the forces are big
 *   [[kräfte: schiefe Ebene 30°, F_G, F_N, F_H, F_R]]
 *
 * A part or force that is not understood: no sketch at all, layout() then writes the line in words.
 */

import { SUB, SUB_LETTERS } from './clean';
import { board, type FigurOpts, type FigurPlan } from './figur';

type Pt = [number, number];
type Board = ReturnType<typeof board>;
/** Commas and semicolons outside brackets part the list; the comma of 4,5 V does not. */
function split(s: string, at = /[,;]/): string[] {
  const out = [''];
  let d = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') d++; else if (s[i] === ')') d--;
    if (d === 0 && at.test(s[i]) && !(s[i] === ',' && /\d/.test(s[i - 1] ?? '') && /\d/.test(s[i + 1] ?? ''))) out.push(''); else out[out.length - 1] += s[i];
  }
  return d === 0 ? out.map((x) => x.trim()).filter(Boolean) : [];
}
/** What AIs write besides the plain form: LaTeX (\Omega, \text{V}), "Ohm". */
const normal = (s: string) => s.replace(/\$/g, '').replace(/\\(?:text|mathrm|vec)\{([^{}]*)\}/g, '$1').replace(/\\Omega/g, 'Ω').replace(/\^?\{?\\circ\}?|\s*Grad\b/g, '°').replace(/\\[,;! ]/g, ' ').replace(/\\alpha/g, 'α').replace(/\\mu(?![a-z])\s*|µ/g, 'μ').replace(/\bk(?:ilo)?ohm\b/gi, 'kΩ').replace(/\bohm\b/gi, 'Ω').replace(/_\{(\w+)\}/g, '_$1');
/** R1, R_ges, F_G -> the same with lowered signs. */
const lowered = (n: string) => n.replace(/^(\p{L})_?(\d+|(?<=_)[A-Za-z]{1,4}|ges)$/u, (_, a: string, b: string) => a + [...b].map((c) => (/\d/.test(c) ? SUB[+c] : SUB_LETTERS[c] ?? c)).join(''));
const VALUE = /(-?\d+(?:[.,]\d+)?|\?)\s*([mkMμn]?(?:Ω|V|A|W|F|H|Hz|N))?(?![\p{L}\d])/u;
const pretty = (m: RegExpExecArray) => `${m[1].replace('.', ',')}${m[2] ? ' ' + m[2] : ''}`;

// ---------- circuit ----------

type Kind = 'battery' | 'terminals' | 'switch' | 'closed' | 'lamp' | 'resistor' | 'variable' | 'diode' | 'led' | 'capacitor' | 'coil' | 'fuse' | 'A' | 'V' | 'M' | 'G' | 'Ω';
const PARTS: [RegExp, Kind, string?][] = [
  [/^(?:batterien?|akku|(?:flach)?zelle|gleichspannungsquelle|spannungsquelle|stromquelle|quelle)$/i, 'battery'], [/^(?:netzgerät|netzteil|klemmen|wechselspannung(?:squelle)?|steckdose)$/i, 'terminals'],
  [/^(?:schalter|taster)$/i, 'switch'], [/^(?:glüh)?(?:lampe|birne|lämpchen)$/i, 'lamp'], [/^(?:(?:vor|last|heiz|mess)?widerstand|verbraucher|heizung|heizdraht)$/i, 'resistor'],
  [/^(?:potentiometer|potenziometer|poti|schiebewiderstand|drehwiderstand)$/i, 'variable'], [/^(?:leuchtdiode|led)$/i, 'led'], [/^diode$/i, 'diode'], [/^kondensator$/i, 'capacitor'], [/^(?:spule|elektromagnet)$/i, 'coil'], [/^sicherung$/i, 'fuse'],
  [/^(?:amperemeter|strommesser|strommessgerät|ammeter)$/i, 'A', ''], [/^(?:voltmeter|spannungsmesser|spannungsmessgerät)$/i, 'V', ''], [/^ohmmeter$/i, 'Ω', ''], [/^(?:elektro)?motor$/i, 'M', ''], [/^generator$/i, 'G', ''],
];
/** The kind a mere letter stands for: R1, L1, S, U0, C. */
const BY_LETTER: Record<string, Kind> = { R: 'resistor', L: 'lamp', S: 'switch', U: 'battery', C: 'capacitor', D: 'diode', A: 'A', V: 'V', M: 'M' };
const WIDE: Partial<Record<Kind, number>> = { battery: 0.7, terminals: 3, switch: 3.2, closed: 3.2, lamp: 2.6, resistor: 4.2, variable: 4.2, fuse: 4.2, diode: 1.8, led: 1.8, capacitor: 0.7, coil: 4.4 }; // in x-heights

interface Part { kind: Kind; label: string; names: string[] }
type Node = Part | { all: Node[]; side: boolean }; // side: the branches lie side by side (parallel)
const source = (n: Node): boolean => ('kind' in n ? n.kind === 'battery' || n.kind === 'terminals' : n.side && n.all.some(source));

function part(text: string): Part | null {
  let s = text.replace(/\s*[=:]\s*/g, ' ').trim(), closed = false, variable = false;
  let v = VALUE.exec(s.replace(/(?<=\p{L})_?\d+/gu, (m) => '#'.repeat(m.length))); // not the 1 of R1
  if (v && !v[2] && v[1] !== '?' && !/[=:]/.test(text)) v = null; // "Lampe 2" is a name
  if (v) s = (s.slice(0, v.index) + s.slice(v.index + v[0].length)).trim();
  s = s.replace(/\b(?:geschlossene?r?|zu|an)\b/i, () => { closed = true; return ''; }).replace(/\b(?:offene?r?|auf|aus|geöffnet)\b/i, '').replace(/\b(?:regelbare?r?|variable?r?|veränderbare?r?|einstellbare?r?)\b/i, () => { variable = true; return ''; }).replace(/[()"]/g, ' ');
  let kind: Kind | undefined, word = '', label = '', plain = true;
  for (const w of s.split(/\s+/).filter(Boolean)) {
    const hit = PARTS.find(([re]) => re.test(w)), numbered = /^(\p{L}{3,})(\d+)$/u.exec(w), hit2 = numbered && PARTS.find(([re]) => re.test(numbered[1]));
    if (hit && !kind) { kind = hit[1]; word = w; plain = hit[2] === undefined; }
    else if (hit2 && !kind) { kind = hit2[1]; word = `${numbered![1]} ${numbered![2]}`; plain = true; }
    else if (/^[A-Z](?:_?(?:\d{1,2}|[a-zA-Z]{1,4}))?$/.test(w) && !label) label = w;
    else if (/^\d{1,2}$/.test(w) && kind && !label) word += ` ${w}`;
    else return null;
  }
  kind ??= BY_LETTER[label[0]];
  if (!kind) return null;
  if (kind === 'switch' && closed) kind = 'closed';
  if (kind === 'resistor' && variable) kind = 'variable';
  const name = label.length === 1 && label === kind ? '' : lowered(label), val = v ? pretty(v) : '';
  return { kind, label: name && val ? `${name} = ${val}` : name || val || (plain ? word : ''), names: [word, label, kind].map((x) => x.toLowerCase()) };
}

const NEXT = /^(voltmeter|spannungsmesser|spannungsmessgerät)\s*(?:an|über|parallel\s+zu[mr]?|\()\s*(?:der|die|das|dem)?\s*(.+?)\)?$/i;
function node(text: string): Node | null {
  const g = /^(parallel(?:schaltung)?|reihe(?:nschaltung)?|in reihe|serie)\s*[:(]\s*(.*?)\)?$/is.exec(text);
  const bars = text.replace(/∥/g, '||').split(/\s*\|\|\s*/);
  if (!g && bars.length > 1) return group(bars, true);
  if (g) return group(split(text.slice(text.search(/[:(]/) + 1).replace(/\)$/, '')), /^p/i.test(g[1]));
  return part(text);
}
function group(items: string[], side: boolean): Node | null {
  const all: Node[] = [], meters: [Node, string][] = [];
  for (const it of items) {
    const m = NEXT.exec(it), n = m ? part(m[1]) : node(it);
    if (!n) return null;
    if (m) meters.push([n, m[2].trim().toLowerCase()]); else all.push(n);
  }
  for (const [meter, at] of meters) { // a voltmeter lies beside the part it measures
    if (!attach(all, meter, at)) return null;
  }
  return all.length > 1 ? { all, side } : all[0] ?? null;
}

function attach(all: Node[], meter: Node, at: string): boolean {
  const i = all.findIndex((n) => 'kind' in n && n.names.includes(at));
  if (i >= 0) { all[i] = { all: [all[i], meter], side: true }; return true; }
  return all.some((n) => !('kind' in n) && attach(n.all, meter, at));
}

const LEAD = 0.9, TEXT = 2.5; // wire on both sides of a part; room for its label above it
interface Size { w: number; up: number; down: number }
/** Extent of a piece around the wire it sits in, in x-heights. */
function size(n: Node, b: Board): Size {
  if ('kind' in n) { const t = n.label ? n.label.split(' ').reduce((s, x) => s + b.measure(x, 0.78) / b.xh + 0.45, 0.3) : 0, h = (WIDE[n.kind] ?? 3.2) / 2; return { w: Math.max(2 * h, t) + 2 * LEAD, up: (/battery|lamp|led|capacitor/.test(n.kind) ? 1.35 : /^[AVMGΩ]$/.test(n.kind) ? 1.6 : /switch|variable/.test(n.kind) ? 1.5 : 0.8) + (n.label ? TEXT : 0.3), down: /^[AVMGΩ]$/.test(n.kind) ? 1.7 : 1.4 }; }
  const s = n.all.map((x) => size(x, b));
  if (!n.side) return { w: s.reduce((x, y) => x + y.w, 0), up: Math.max(...s.map((x) => x.up)), down: Math.max(...s.map((x) => x.down)) };
  const h = rows(s), m = h.at(-1)! / 2;
  return { w: Math.max(...s.map((x) => x.w)) + 1.6, up: m + s[0].up, down: m + s.at(-1)!.down };
}
/** Where the branches lie, the first at 0. */
const rows = (s: Size[]) => s.reduce<number[]>((y, x, i) => [...y, i ? y[i - 1] + s[i - 1].down + x.up + 0.5 : 0], []);

/** Draws a piece into the wire from x0 to x1 (in x-heights) at height y; the texts come last, so they keep off every line. */
function draw(n: Node, b: Board, x0: number, x1: number, y: number, say: (() => void)[]) {
  const u = b.xh, p = (x: number, yy = 0): Pt => [x * u, (y + yy) * u], wire = (a: number, e: number) => { if (e - a > 0.05) b.line(p(a), p(e)); };
  if (!('kind' in n)) {
    const s = n.all.map((x) => size(x, b));
    if (!n.side) {
      const gap = (x1 - x0 - s.reduce((a, c) => a + c.w, 0)) / (n.all.length + 1);
      let x = x0;
      n.all.forEach((c, i) => { wire(x, x + gap); x += gap; draw(c, b, x, x + s[i].w, y, say); x += s[i].w; });
      wire(x, x1);
      return;
    }
    const h = rows(s), m = h.at(-1)! / 2, W = Math.max(...s.map((x) => x.w)), a = (x0 + x1 - W) / 2, e = a + W;
    wire(x0, a); wire(e, x1);
    for (const x of [a, e]) { b.line(p(x, -m), p(x, m)); for (const v of new Set([0, ...h.slice(1, -1).map((q) => q - m)])) b.dot(p(x, v)); }
    n.all.forEach((c, i) => draw(c, b, a, e, y + h[i] - m, say));
    return;
  }
  const c = (x0 + x1) / 2, w = (WIDE[n.kind] ?? 3.2) / 2, l = c - w, r = c + w, k = n.kind, tick = (a: Pt, e: Pt) => b.tick(p(...a), p(...e));
  wire(x0, l); wire(r, x1);
  const box = () => { const q = [p(l, -0.75), p(r, -0.75), p(r, 0.75), p(l, 0.75)]; q.forEach((a, i) => b.line(a, q[(i + 1) % 4])); };
  const plates = (a: number, e: number) => { tick([l, -a], [l, a]); tick([r, -e], [r, e]); };
  let top = -1.35;
  if (k === 'battery') { plates(1.35, 0.7); tick([r + 0.13, -0.7], [r + 0.13, 0.7]); } // long thin: plus, short thick: minus
  else if (k === 'capacitor') plates(1.2, 1.2);
  else if (k === 'terminals') { for (const x of [l, r]) b.ring(p(x + (x < c ? 0.28 : -0.28)), 0.28 * u); top = -0.5; }
  else if (k === 'switch' || k === 'closed') { b.dot(p(l)); b.dot(p(r)); if (k === 'closed') { b.line(p(l), p(r)); top = -0.4; } else { b.line(p(l), p(r - 0.35, -1.35)); top = -1.5; } }
  else if (k === 'lamp') { b.ring(p(c), w * u); const d = w * Math.SQRT1_2; tick([c - d, -d], [c + d, d]); tick([c - d, d], [c + d, -d]); }
  else if (k === 'resistor' || k === 'fuse' || k === 'variable') {
    box(); top = -0.75;
    if (k === 'fuse') wire(l, r);
    if (k === 'variable') { b.arrow(p(c - 1.5, 1.3), p(c + 1.5, -1.5)); top = -1.5; }
  } else if (k === 'diode' || k === 'led') {
    b.line(p(l, -0.9), p(l, 0.9)); b.line(p(l, 0.9), p(r)); b.line(p(r), p(l, -0.9)); tick([r, -0.9], [r, 0.9]); wire(l, r); top = -1;
    if (k === 'led') { b.arrow(p(c, -1), p(c + 0.9, -2)); b.arrow(p(c + 0.8, -0.8), p(c + 1.7, -1.8)); top = -2.1; }
  } else if (k === 'coil') { const a = w / 4; for (let i = 0; i < 4; i++) b.arc(p(l + a * (2 * i + 1)), a * u, a * 1.5 * u, 0, Math.PI); top = -0.9; }
  else { b.ring(p(c), w * u); say.push(() => b.write(k, () => [p(c)], 0.85, false) || b.write(k, () => [p(c)], 0.7, false) || b.write(k, () => [p(c)], 0.5)); /* a wide M is written smaller */ top = -1.6; }
  if (n.label) say.push(() => b.write(n.label, (_, h) => [0.3, 0.45, 0.6, 0.9].flatMap((g) => [0, 0.5, -0.5].map((x) => [(c + x) * u, (y + top - g) * u - h] as Pt))));
}

function circuit(spec: string, b: Board): boolean {
  const all = group(split(normal(spec).replace(/\s*(?:→|->|⟶)\s*/g, ';')), false);
  if (!all) return false;
  let list = 'kind' in all || all.side ? [all] : all.all;
  const at = list.findIndex(source);
  list = at < 0 ? [{ kind: 'terminals', label: '', names: [] }, ...list] : [...list.slice(at), ...list.slice(0, at)]; // clockwise from the source
  if (list.length < 2) return false;
  // the source on top, as many parts beside it as makes both sides about equally wide
  const s = list.map((n) => size(n, b)), sum = (x: Size[]) => x.reduce((a, c) => a + c.w, 0), wide = (k: number) => Math.max(sum(s.slice(0, k)), sum(s.slice(k)));
  let cut = 1;
  for (let k = 2; k < list.length; k++) if (wide(k) < wide(cut) - 1) cut = k;
  const W = Math.max(wide(cut) + 2, 20), top: Node = { all: list.slice(0, cut), side: false }, bottom: Node = { all: list.slice(cut).reverse(), side: false }, a = size(top, b), e = size(bottom, b), H = Math.max(6.5, a.down + e.up + 1), say: (() => void)[] = [];
  draw(top, b, 0, W, 0, say);
  draw(bottom, b, 0, W, H, say);
  for (const x of [0, W]) b.line([x * b.xh, 0], [x * b.xh, H * b.xh]);
  say.forEach((f) => f());
  return true;
}

// ---------- forces ----------

interface Force { name: string; value: string; num: number | null; dir: number | null } // dir: degrees, 0 = right, counterclockwise
const DIRS: [RegExp, number][] = [[/^(?:(?:nach )?unten|abwärts|↓)$/i, 270], [/^(?:(?:nach )?oben|aufwärts|↑)$/i, 90], [/^(?:(?:nach )?rechts|→|->)$/i, 0], [/^(?:(?:nach )?links|←|<-)$/i, 180]];
/** Where the usual forces point when the answer does not say so. */
const USUAL: Record<string, number> = { G: 270, N: 90, A: 90, R: 180, L: 180, W: 180, Z: 0, H: 0, S: 90, F: 90 };

function forces(spec: string, b: Board): boolean {
  let s = normal(spec).replace(/\s*=\s*/g, '=').replace(/\bauf (?:einer?|der) /i, ''), slope = 0;
  s = s.replace(/(?:schiefe[rn]?\s+ebene|hang)\s*(?:(?:mit|α=|alpha=|winkel)\s*)*(\d+(?:[.,]\d+)?)?\s*°?/i, (_, a?: string) => { slope = a ? +a.replace(',', '.') : 30; return ';'; });
  if (slope && !(slope >= 10 && slope <= 60)) return false;
  const list: Force[] = [];
  let free = false;
  for (const it of split(s)) {
    if (/^(?:körper|klotz|block|kiste|auto)$/i.test(it)) continue;
    if (/^(?:punkt|massenpunkt|kugel)$/i.test(it)) { free = true; continue; }
    const m = /^(F(?:_?[A-Za-z\d]{1,4})?)(?:=?\s*(?=[\d?])([^\s]+(?:\s*k?N)?))?\s*(.*)$/.exec(it), v = m?.[2] ? VALUE.exec(m[2]) : null, d = m?.[3].replace(/[()]/g, '').trim() ?? '', angle = /^(?:unter |bei )?(-?\d+(?:[.,]\d+)?)\s*°$/.exec(d), dir = DIRS.find(([re]) => re.test(d));
    if (!m || (m[2] && !v) || (d && !angle && !dir)) return false;
    list.push({ name: lowered(m[1]), value: v ? pretty(v) : '', num: v && v[1] !== '?' ? Math.abs(+v[1].replace(',', '.')) : null, dir: angle ? +angle[1].replace(',', '.') : dir ? dir[1] : USUAL[m[1].replace(/^F_?/, '')[0]?.toUpperCase()] ?? null });
  }
  if (!list.length || list.length > 6 || list.some((f) => f.dir === null)) return false;
  const u = b.xh, rad = Math.PI / 180, nums = list.flatMap((f) => (f.num ? [f.num] : [])), max = Math.max(0, ...nums), scale = Math.min(14 / max, Math.max(9 / max, 3.6 / Math.min(...nums))); // x-heights per newton
  const turn = ([x, y]: Pt): Pt => { const c = Math.cos(slope * rad), q = Math.sin(slope * rad); return [(x * c + y * q) * u, (-x * q + y * c) * u]; }; // the slope rises to the right
  const R = 1.9, body: Pt = [0, 0];
  if (slope) { // under the body: the wedge, its angle bottom left
    const L = 24, base = Math.cos(slope * rad) * L * u, q = turn([-L / 2 - 1, R]), e: Pt = [q[0] + base, q[1]], t: Pt = [e[0], q[1] - Math.tan(slope * rad) * base];
    b.line(q, e); b.line(e, t); b.line(t, q);
    b.angle(q, e, t, `${String(slope).replace('.', ',')}°`)();
  } else if (!free) b.line([-9 * u, R * u], [9 * u, R * u]);
  if (free) b.ring(body, 0.5 * u); else { const q = ([[-R, -R], [R, -R], [R, R], [-R, R]] as Pt[]).map(turn); q.forEach((a, i) => b.line(a, q[(i + 1) % 4])); }
  b.dot(body);
  const along = slope ? { H: 180, R: 0, Z: 0, N: 90 } as Record<string, number> : {};
  const ends = list.map((f): Pt => {
    const key = f.name.replace(/^F/, '').normalize('NFKC'), letter = Object.entries(SUB_LETTERS).find(([, v]) => v === key[0])?.[0] ?? key[0];
    const dir = (slope && along[letter] !== undefined ? along[letter] + slope : f.dir!) * rad, guess = slope ? ({ G: 9, N: 9 * Math.cos(slope * rad), H: 9 * Math.sin(slope * rad), R: 3.6 } as Record<string, number>)[letter] ?? 6 : 7;
    const len = Math.max(2.9, f.num !== null && max ? f.num * scale : guess) * u;
    return [Math.cos(dir) * len, -Math.sin(dir) * len];
  });
  ends.forEach((e) => b.arrow(body, e));
  list.forEach((f, i) => { const e = ends[i], l = Math.hypot(...e), n: Pt = [e[0] / l, e[1] / l]; b.write(f.value ? `${f.name} = ${f.value}` : f.name, (w, h) => [0.8, 1.1, 1.5, 1.9].flatMap((g) => [[n[0] * (w + g * u), n[1] * (h + g * u)], [(Math.abs(n[1]) > 0.5 ? 1 : 0) * (w + g * u), Math.abs(n[1]) > 0.5 ? -n[1] * h : -h - g * u], [(Math.abs(n[1]) > 0.5 ? -1 : 0) * (w + g * u), Math.abs(n[1]) > 0.5 ? -n[1] * h : h + g * u]].map(([x, y]): Pt => [e[0] + x, e[1] + y]))); });
  return true;
}

const SKETCH = /^(schaltplan|schaltbild|schaltskizze|kräfte|kraefte|kräfteskizze)\b\s*(.*)$/is;
/** Is this spec one of the sketches here? */
export const isPhysik = (spec: string) => SKETCH.test(spec);
export function planPhysik(spec: string, o: FigurOpts, text: string): FigurPlan | null {
  const m = SKETCH.exec(spec)!, make = /^k/i.test(m[1]) ? forces : circuit;
  for (const f of [1.1, 1, 0.9, 0.8, 0.7, 0.6]) { // wide circuits are drawn smaller
    const b = board(1, { ...o, xh: o.xh * f, measure: (t, size) => o.measure(t, size * f) }, false);
    if (!make(m[2], b)) return null;
    const plan = b.plan(text);
    if (plan) return { ...plan, labels: plan.labels.map((l) => ({ ...l, size: l.size * f })) };
  }
  return null;
}
/** The sketch in words, written when it cannot be drawn. */
export const physikText = (spec: string) => { const m = SKETCH.exec(spec)!; return `${m[1][0].toUpperCase()}${m[1].slice(1)}: ${normal(m[2]).replace(/(?<!\p{L})\p{L}_[A-Za-z\d]{1,4}/gu, lowered).replace(/\s*=\s*/g, ' = ').replace(/\|\|/g, 'parallel zu').replace(/[\\{}_]/g, '')}`; };
