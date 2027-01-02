// Writes a .goodnotes file whose writing is real GoodNotes ink (ballpoint strokes): erasable, lasso-movable.
// The format is undocumented. Field layout after InkLift's notes (https://github.com/yellowHatpro/InkLift,
// docs/goodnotes-format.md, MIT); a GoodNotes update may break it.
import type { Background } from '../renderer/draw';
import type { Page } from '../renderer/layout';
import { madeDot, madeWidth } from '../glyphstore/pen';
import { QUOTE } from '../glyphstore/optimize';
import type { Variant } from '../glyphstore/types';
import { components, zhangSuen } from '../segmentation/analyze';
import { ATTACHMENT_UUID, PAGE_UUID, TEMPLATE } from './goodnotes-template';

const GN_PER_MM = 132 / 25.4; // GoodNotes units per PDF point are 132/72
const BALLPOINT = 24;
const DEVICE_TAG = 1184897455800006800n, APP_TAG = 5381; // opaque constants from files GoodNotes wrote

type Pt = [number, number];
export interface InkStroke { pts: Pt[]; w: number; accent?: boolean; missing?: boolean; mark?: boolean } // mm
const MISSING_RGBA = [0xdd / 255, 0x11 / 255, 0x11 / 255, 1]; // the preview's red (draw.ts #d11)
const MARK_DEFAULT = 'rgba(255, 212, 0, 0.42)'; // the highlighter of the preview (draw.ts)

/** '#rgb', '#rrggbb', '#rrggbbaa' or 'rgb(a)(r, g, b[, a])' as [r, g, b, a] in 0..1; null if it is none of these. */
export function cssRgba(css: string): number[] | null {
  const c = css.trim(), hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(c);
  if (hex) {
    const h = hex[1].length <= 4 ? [...hex[1]].map((d) => d + d).join('') : hex[1];
    return [0, 2, 4, 6].map((i) => (i < h.length ? parseInt(h.slice(i, i + 2), 16) / 255 : 1));
  }
  const fn = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/i.exec(c);
  return fn ? [fn[1], fn[2], fn[3]].map((v) => Math.min(255, +v) / 255).concat(fn[4] === undefined ? 1 : Math.min(1, +fn[4])) : null;
}

// ---------- glyph bitmap -> centre lines ----------

const N8: Pt[] = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]]; // straight ones first

/**
 * Centre lines of an ink bitmap (glyph px): thinned to a 1-px skeleton, then walked from the line ends.
 * w: the ink width along each line (glyph px), measured on the bitmap: a dot is as wide as it is, not as the pen.
 * letter: the picture is one letter, so strokes the pen left just apart (the bar and stem of an F) are joined too.
 */
export function centerlines(alpha: Uint8Array, w: number, h: number, letter = false): { pts: Pt[]; w: number }[] {
  const bin = alpha.map((a) => (a >= 110 ? 1 : 0));
  const sk = zhangSuen(bin, w, h);
  // thinning can erase a perfectly round blob (a dot) completely: keep its middle pixel
  const { labels, comps } = components(bin, w, h);
  const sums = comps.map(() => ({ x: 0, y: 0, n: 0, has: false }));
  labels.forEach((l, i) => { if (l >= 0) { const c = sums[l]; c.x += i % w; c.y += (i / w) | 0; c.n++; if (sk[i]) c.has = true; } });
  for (const c of sums) if (!c.has) sk[Math.round(c.y / c.n) * w + Math.round(c.x / c.n)] = 1;
  /** Distance from an ink pixel to the nearest background pixel centre (the picture's edge counts as background). */
  const edge = (x: number, y: number) => {
    let best = Infinity;
    for (let r = 1; r <= best; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || !bin[ny * w + nx]) best = Math.min(best, Math.hypot(dx, dy));
      }
    }
    return best;
  };
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && sk[y * w + x] === 1;
  const nbs = (i: number) => {
    const x = i % w, y = (i / w) | 0, out: number[] = [];
    for (const [dx, dy] of N8) if (on(x + dx, y + dy)) out.push((y + dy) * w + x + dx);
    return out;
  };
  const seen = new Uint8Array(w * h), paths: { pts: Pt[]; w: number; comp: number; knot?: boolean }[] = [];
  const trace = (start: number) => {
    const path = [start];
    let joined = false;
    seen[start] = 1;
    let cur = start, prev = -1;
    for (;;) {
      const free = nbs(cur).filter((n) => !seen[n]);
      if (!free.length) {
        // reached a part already drawn (a junction or the start of a loop): join it, so there is no gap
        const join = nbs(cur).find((n) => n !== prev && !path.slice(-4).includes(n));
        if (join !== undefined) { path.push(join); joined = true; }
        break;
      }
      // keep going in the same direction at forks
      const px = cur % w - (prev < 0 ? cur % w : prev % w), py = ((cur / w) | 0) - (prev < 0 ? (cur / w) | 0 : (prev / w) | 0);
      const next = free.reduce((b, n) => ((n % w - cur % w) * px + (((n / w) | 0) - ((cur / w) | 0)) * py > (b % w - cur % w) * px + (((b / w) | 0) - ((cur / w) | 0)) * py ? n : b));
      seen[next] = 1;
      path.push(next);
      prev = cur; cur = next;
    }
    return { path, joined };
  };
  const walk = (start: number, leftover = false) => {
    let { path, joined } = trace(start);
    // a line without a free end (the bowl of a P) is picked up somewhere in its middle: follow it the other way too,
    // or the rest falls into crumbs, and the dropped ones leave gaps
    if (leftover && nbs(start).some((n) => !seen[n])) {
      const back = trace(start);
      if (back.path.length > 3 || !back.joined) { path = [...back.path.reverse(), ...path.slice(1)]; joined &&= back.joined; }
    }
    // a pixel or two the walks skipped at a staircase corner, next to a line already drawn: not a stroke of its own
    // (each came out as a pen-wide dot on the line, 15 of them on a small o: they stay behind when the letter is erased)
    if (leftover && joined && path.length <= 3) return;
    // -0.5: the soft edge of the picture (alpha below the threshold) still shows, ink area then matches the PNG within ~5 %
    const wid = Math.max(1, (2 * path.reduce((sum, i) => sum + edge(i % w, (i / w) | 0), 0)) / path.length - 0.5);
    // a thinning spur stays inside the blob it sprouts from (shorter than that blob's radius at the junction);
    // a real short stroke reaches out of it (the bar of t and f): measured against its own width, those got dropped
    const end = path[path.length - 1];
    const short = joined && path.length < edge(end % w, (end / w) | 0) + 2;
    if (short && nbs(start).length === 1) return;
    // a short piece between two junctions (inside a, e, k, a join) is part of the letter: dropping it leaves a gap.
    // It lies in the thick knot, so its own width would draw a blob: it gets the pen's width below.
    paths.push({ pts: path.map((i) => [i % w + 0.5, ((i / w) | 0) + 0.5]), w: wid, comp: labels[start], knot: short });
  };
  const pix: number[] = [];
  for (let i = 0; i < sk.length; i++) if (sk[i]) pix.push(i);
  for (const i of pix) if (!seen[i] && nbs(i).length === 1) walk(i); // line ends first
  for (const i of pix) if (!seen[i]) walk(i, true); // closed loops (o, 0) and dots
  // Specks (dust, scan noise, a stray pixel of the next box) would come out as solid round dots: drop pieces of ink much
  // smaller than a pen-wide dot. A real dot (i, ä, full stop) is at least about as big as the stroke is wide.
  const widths = paths.filter((p) => p.pts.length >= 4).map((p) => p.w).sort((a, b) => a - b);
  const pen = widths.length ? widths[widths.length >> 1] : 0;
  const kept = paths.filter((p) => comps[p.comp].size >= 0.5 * pen * pen);
  const lines = kept.map((p) => ({ pts: simplify(smooth(p.pts), 0.7), w: p.knot && pen ? Math.min(p.w, pen) : p.w, comp: p.comp }));
  joinParts(lines, letter);
  return lines.map(({ pts, w }) => ({ pts, w }));
}

const GAP = 10; // px (0.2 x-heights): strokes of one letter at most this far apart, ink to ink, were meant to touch
const DOT_LEN = 12; // px: a shorter line is a dot or a speck, never joined to the letter

/** The point of line q nearest to p, and how far away it is. */
function nearest(p: Pt, q: Pt[]): { d: number; at: Pt } {
  let best = { d: Infinity, at: q[0] };
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[i + 1] ?? a, dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
    const at: Pt = [a[0] + t * dx, a[1] + t * dy], d = Math.hypot(p[0] - at[0], p[1] - at[1]);
    if (d < best.d) best = { d, at };
  }
  return best;
}

const crosses = (p: Pt[], q: Pt[]) => {
  const side = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return p.some((a, i) => i > 0 && q.some((c, j) => j > 0
    && side(p[i - 1], a, q[j - 1]) * side(p[i - 1], a, c) < 0 && side(q[j - 1], c, p[i - 1]) * side(q[j - 1], c, a) < 0));
};

/**
 * Runs a line on to the stroke it belongs to, nearest pair first: its end, or a corner (the K's arms towards its stem). Ink that was one piece is always one piece again
 * (thinning drops short spurs at junctions); pieces the pen left apart only in a single letter and only over a small gap.
 */
function joinParts(lines: { pts: Pt[]; w: number; comp: number }[], letter: boolean) {
  const part = lines.map((_, i) => i);
  const unite = (i: number, j: number) => { const from = part[j], to = part[i]; part.forEach((p, k) => { if (p === from) part[k] = to; }); };
  const long = lines.map(({ pts }) => pts.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0) >= DOT_LEN);
  const gaps: { i: number; j: number; from: Pt; d: number; at: Pt }[] = []; // point of line i -> nearest point of line j
  lines.forEach((a, i) => lines.forEach((b, j) => {
    if (i === j) return;
    const touch = 0.8 * (a.w + b.w) / 2; // the round pen ends still overlap
    if (i < j && crosses(a.pts, b.pts)) unite(i, j);
    for (const from of a.pts) {
      const n = nearest(from, b.pts);
      if (n.d <= touch) unite(i, j);
      else if (a.comp === b.comp || (letter && long[i] && long[j] && n.d - (a.w + b.w) / 2 <= GAP)) gaps.push({ i, j, from, ...n });
    }
  }));
  for (const { i, j, from, at } of gaps.sort((a, b) => a.d - b.d)) {
    if (part[i] === part[j]) continue;
    const { pts } = lines[i], k = pts.indexOf(from);
    if (k === pts.length - 1) pts.push(at); else if (k === 0) pts.unshift(at);
    else pts.splice(k + 1, 0, at, from); // out to the other stroke and back, still one pen stroke
    unite(i, j);
  }
}

/** Smooth the pixel staircase of a skeleton path (1-2-1 average, twice), ends stay where they are. */
function smooth(p: Pt[]): Pt[] {
  let q = p;
  for (let pass = 0; pass < 2; pass++) {
    q = q.map((pt, i) => (i === 0 || i === q.length - 1 ? pt : [(q[i - 1][0] + 2 * pt[0] + q[i + 1][0]) / 4, (q[i - 1][1] + 2 * pt[1] + q[i + 1][1]) / 4]));
  }
  return q;
}

/** Ramer-Douglas-Peucker: drop points closer than eps to the piece between their neighbours (not its endless line: a pen that runs past the end and back stays). */
function simplify(p: Pt[], eps: number): Pt[] {
  if (p.length < 3) return p;
  const a = p[0], b = p[p.length - 1];
  let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const d = nearest(p[i], [a, b]).d;
    if (d > far) { far = d; at = i; }
  }
  return far <= eps ? [a, b] : [...simplify(p.slice(0, at + 1), eps).slice(0, -1), ...simplify(p.slice(at), eps)];
}

/**
 * Dots as the eye expects them: one size across the page (a colon was hair-thin in one word and a blob in the next), a dot written as a small
 * tick stays a tick. Quotation marks are ticks of pen width, a bullet written as a tiny ring is a filled dot.
 */
function evenDots(lines: { pts: Pt[]; w: number }[], key: string, dot?: number, pen?: number) {
  if (!dot) return;
  const thin = pen || (dot - 1) / 2, len = (p: Pt[]) => p.slice(1).reduce((n, [x, y], i) => n + Math.hypot(x - p[i][0], y - p[i][1]), 0);
  const all = lines.flatMap((l) => l.pts), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const box = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (/^[•·]$/.test(key) && all.length && box[1] - box[0] < 30 && box[3] - box[2] < 30) {
    lines.splice(0, lines.length, { pts: [[(box[0] + box[1]) / 2, (box[2] + box[3]) / 2]], w: dot * (key === '•' ? 1.3 : 1) });
  } else if (QUOTE.test(key)) {
    for (const l of lines) {
      const a = l.pts[0], b = l.pts.at(-1)!, d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      l.w = thin;
      if (d >= 11) continue;
      const [ux, uy] = d < 3 ? [-0.2, 0.98] : [(b[0] - a[0]) / d, (b[1] - a[1]) / d], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      l.pts = [[mx - 5.5 * ux, my - 5.5 * uy], [mx + 5.5 * ux, my + 5.5 * uy]];
    }
  } else if (/[ijäöüÄÖÜ.:;!?…÷%]/.test(key)) {
    for (const l of lines) {
      const n = len(l.pts);
      if (n > DOT_LEN || lines.some((o) => o !== l && l.pts.some((p) => nearest(p, o.pts).d < (o.w + l.w) / 2 + 1))) continue; // a piece of the letter
      l.w = Math.max(thin, Math.min(dot, dot + 1 - 0.35 * n));
    }
  }
}

// keyed by the bitmap itself: box ids repeat across handwriting sets
const lineCache = new WeakMap<Uint8Array, { pts: Pt[]; w: number }[]>();
/** Centre lines of a glyph (glyph px), made once per bitmap. Also what the picture is drawn from (renderer/draw). */
export function glyphLines(v: Variant) {
  // shortcut: letters whose dots are written as long strokes (ä, i …) and pairs/words keep the gaps the pen left; tell dots from strokes by place when that shows
  let lines = lineCache.get(v.alpha);
  if (!lines) {
    lines = centerlines(v.alpha, v.w, v.h, /^[a-hk-zA-Z0-9ß]$/.test(v.key));
    // The width guessed per line is off by up to a fifth, and a word written as one piece looked bold beside the others: bring the glyph's mean to the pen's.
    const goal = madeWidth.get(v.alpha), strokes = lines.filter((l) => l.pts.length > 1);
    const len = (l: { pts: Pt[] }) => l.pts.slice(1).reduce((n, [x, y], i) => n + Math.hypot(x - l.pts[i][0], y - l.pts[i][1]), 0);
    const L = strokes.reduce((n, l) => n + len(l), 0), A = strokes.reduce((n, l) => n + len(l) * l.w, 0);
    if (goal && A) { const f = Math.max(0.25, Math.min(2.5, (goal * L) / A)); for (const l of strokes) l.w *= f; }
    evenDots(lines, v.key, madeDot.get(v.alpha), goal);
    lineCache.set(v.alpha, lines);
  }
  return lines;
}

const meanWidth = new WeakMap<object, number>();
/**
 * How much wider or thinner than scaled a placed glyph's strokes are drawn: exponents, indices, fractions and headings are the same letters in
 * another size, but written with the same pen. Brings every glyph to the page's usual stroke width (mm); dots alone stay as they are.
 */
export function evenWidth(page: Page, get: (src: string) => Variant): (p: Page['glyphs'][number]) => number {
  const width = ({ g, m }: Page['glyphs'][number]) => {
    const lines = glyphLines(get(g.src));
    let w = meanWidth.get(lines);
    if (w === undefined) {
      let L = 0, A = 0;
      for (const l of lines) l.pts.forEach((p, i) => { if (i) { const d = Math.hypot(p[0] - l.pts[i - 1][0], p[1] - l.pts[i - 1][1]); L += d; A += d * l.w; } });
      meanWidth.set(lines, w = L >= DOT_LEN ? A / L : 0);
    }
    return w * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  };
  const all = page.glyphs.map(width).filter((w) => w > 0).sort((a, b) => a - b), pen = all[all.length >> 1];
  return (p) => { const w = width(p); return w > 0 ? Math.max(0.5, Math.min(2, pen / w)) : 1; };
}

/** Every pen stroke on a laid-out page, in page mm. weight: the "Strichstärke" setting, as in the picture (draw.ts) 0.1 mm wider per step. */
export function inkStrokes(page: Page, get: (src: string) => Variant, weight = 0): InkStroke[] {
  const out: InkStroke[] = [], extra = 0.1 * weight;
  // The highlighter first, so the writing lies on top of it (strokes are stacked in the order they are written).
  // GoodNotes' round pen ends would stick out by half the width: the line is shortened by that, so the mark ends where the picture's does.
  for (const k of page.marks) {
    const len = Math.hypot(k.x1 - k.x0, k.y1 - k.y0), cut = len > k.h ? k.h / 2 / len : 0.5; // shorter than it is thick: one dot in the middle
    const at = (t: number): Pt => [k.x0 + (k.x1 - k.x0) * t, k.y0 + (k.y1 - k.y0) * t];
    out.push({ pts: cut === 0.5 ? [at(0.5)] : [at(cut), at(1 - cut)], w: k.h, mark: true });
  }
  const even = evenWidth(page, get);
  for (const p of page.glyphs) {
    const { g, m, accent } = p, k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])), f = even(p);
    for (const line of glyphLines(get(g.src))) {
      out.push({ pts: line.pts.map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]), w: line.w * k * f + extra, accent });
    }
  }
  for (const c of page.connectors) {
    const [p0, p1, p2, p3] = c.p, pts: Pt[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, u = 1 - t;
      pts.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
    }
    out.push({ pts, w: 0.885 * (c.w0 + c.w1) / 2 + extra, accent: c.accent }); // the picture's are up to 18 % thinner in the middle (sampleConnector): on average this much
  }
  // A character the handwriting lacks: a red box where it belongs, as in the picture, so the gap is never silent.
  for (const { x, y, w, h } of page.missing) out.push({ pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], w: 0.25, missing: true });
  return out;
}

/** What to say when the GoodNotes file is made: missing characters (red boxes there), that it is always A4, and another number of pages than the preview shows. '' if nothing to say. */
export function gnHint(missing: Iterable<string>, format: string, pages = 1, shown = pages): string {
  const keys = [...missing], list = keys.slice(0, 8).join(' ') + (keys.length > 8 ? ' …' : '');
  const parts = [];
  const one = keys.length === 1;
  if (keys.length) parts.push(`${one ? '1 Zeichen fehlt' : `${keys.length} Zeichen fehlen`} in deiner Handschrift: ${list}. In GoodNotes ${one ? 'ist die Stelle' : 'sind die Stellen'} rot umrandet. Schreib ${one ? 'es' : 'sie'} unter „Zeichen“ nach.`);
  if (format !== 'a4') parts.push('Die GoodNotes-Datei ist immer A4 hochkant.');
  if (pages !== shown) parts.push(`In GoodNotes ${pages === 1 ? 'ist es 1 Seite' : `sind es ${pages} Seiten`} statt ${shown} wie in der Vorschau, weil Papier und Zeilenabstand dort anders sind. Es fehlt nichts.`);
  return parts.join(' ');
}

// ---------- bytes ----------

const ENC = new TextEncoder(), NUM = new DataView(new ArrayBuffer(8)); // one of each for all strokes: a page has thousands of numbers
class Proto {
  b: number[] = [];
  static varint(v: number | bigint, out: number[] = []) {
    if (typeof v === 'number' && v < 2 ** 31) { // BigInt is slow, and nearly every number is small
      for (; v > 127; v >>>= 7) out.push((v & 127) | 128);
      out.push(v);
      return out;
    }
    let x = BigInt(v);
    do { const byte = Number(x & 0x7fn); x >>= 7n; out.push(x ? byte | 0x80 : byte); } while (x);
    return out;
  }
  private key(f: number, wire: number) { Proto.varint((f << 3) | wire, this.b); }
  varint(f: number, v: number | bigint) { this.key(f, 0); Proto.varint(v, this.b); return this; }
  bytes(f: number, v: ArrayLike<number>) { this.key(f, 2); Proto.varint(v.length, this.b); for (let i = 0; i < v.length; i++) this.b.push(v[i]); return this; }
  string(f: number, s: string) { return this.bytes(f, ENC.encode(s)); }
  msg(f: number, p: Proto) { return this.bytes(f, p.b); }
  float(f: number, v: number) { this.key(f, 5); NUM.setFloat32(0, v, true); for (let i = 0; i < 4; i++) this.b.push(NUM.getUint8(i)); return this; }
  double(f: number, v: number) { this.key(f, 1); this.b.push(...new Uint8Array(new Float64Array([v]).buffer)); return this; }
  /** As a length-prefixed record of a stream. */
  record() { return [...Proto.varint(this.b.length), ...this.b]; }
}

const le = (n: number, v: number) => Array.from({ length: n }, (_, i) => (v >>> (8 * i)) & 0xff); // little-endian

const TPL_FORMAT = [...ENC.encode('vuA(v)A(S(uu))A(S(uuuu))vA(f)'), 0];
/** TPL image of a ballpoint stroke: "vuA(v)A(S(uu))A(S(uuuu))vA(f)" – width, start point, then point pairs. */
export function tpl(width: number, pts: Pt[]): Uint8Array {
  // GoodNotes reads pairs: a control point, then the end of a curve. With the middle as control every piece stays straight; a real corner there was cut off (f and t torn at their crossing)
  const rest = pts.slice(1).flatMap(([x, y], i): Pt[] => [[(pts[i][0] + x) / 2, (pts[i][1] + y) / 2], [x, y]]);
  const quads = rest.length / 2, out = new Uint8Array(8 + TPL_FORMAT.length + 34 + 18 * quads), dv = new DataView(out.buffer);
  let at = 8 + TPL_FORMAT.length;
  const u16 = (v: number) => { dv.setUint16(at, v, true); at += 2; }, u32 = (v: number) => { dv.setUint32(at, v, true); at += 4; }, f32 = (v: number) => { dv.setFloat32(at, v, true); at += 4; };
  out.set(ENC.encode('tpl')); dv.setUint32(4, out.length, true); out.set(TPL_FORMAT, 8);
  u16(2); f32(width); u32(quads + 1); u16(0);
  for (let i = 0; i < quads; i++) u16(1);
  u32(1); f32(pts[0][0]); f32(pts[0][1]); u32(quads);
  for (const [x, y] of rest) { f32(x); f32(y); }
  u16(1); u32(0);
  return out;
}

// One table for all blocks (a page has thousands of small ones): an entry older than tableBase is from an earlier block and counts as empty.
const table = new Int32Array(1 << 14);
let tableBase = 1;
/** One LZ4 block (greedy matching, 4-byte hash table). Ends like the spec asks: last match starts >= 12 and ends >= 5 bytes before the end. */
function lz4Block(src: Uint8Array): number[] {
  const n = src.length, out: number[] = [];
  if (tableBase > 1e9) { table.fill(0); tableBase = 1; }
  const base = tableBase;
  tableBase += n;
  const len = (r: number) => { for (; r >= 255; r -= 255) out.push(255); out.push(r); };
  const seq = (from: number, to: number, mlen = 0, off = 0) => {
    const ll = to - from, ml = mlen ? mlen - 4 : 0;
    out.push((Math.min(ll, 15) << 4) | Math.min(ml, 15));
    if (ll >= 15) len(ll - 15);
    for (let k = from; k < to; k++) out.push(src[k]);
    if (!mlen) return;
    out.push(off & 255, off >> 8);
    if (ml >= 15) len(ml - 15);
  };
  let anchor = 0, i = 0;
  while (i < n - 11) {
    const v = src[i] | (src[i + 1] << 8) | (src[i + 2] << 16) | (src[i + 3] << 24), h = Math.imul(v, -1640531535) >>> 18;
    const ref = table[h] - base;
    table[h] = base + i;
    if (ref < 0 || i - ref > 65535 || (src[ref] | (src[ref + 1] << 8) | (src[ref + 2] << 16) | (src[ref + 3] << 24)) !== v) { i++; continue; }
    let m = 4;
    while (i + m < n - 5 && src[ref + m] === src[i + m]) m++;
    seq(anchor, i, m, i - ref);
    i += m; anchor = i;
  }
  seq(anchor, n);
  return out;
}

/** Apple's framed LZ4 ("bv41" blocks of up to 32 KB, each decodable on its own; "bv4$" end). */
export function appleLz4(data: ArrayLike<number>): number[] {
  const all = Uint8Array.from(data as ArrayLike<number>), out: number[] = [], magic = (s: string) => ENC.encode(s);
  for (let at = 0; at < all.length; at += 32768) {
    const chunk = all.subarray(at, at + 32768), block = lz4Block(chunk);
    out.push(...magic('bv41'), ...le(4, chunk.length), ...le(4, block.length));
    for (const b of block) out.push(b);
  }
  out.push(...magic('bv4$'));
  return out;
}

let counter = 3_653_600;
function strokeRecords(s: InkStroke, rgba: number[]): number[] {
  // connectors come as 13 curve samples: drop the ones within 0.15 GN units (0.03 mm) of the line between their neighbours
  const pts = simplify(s.pts.map(([x, y]): Pt => [x * GN_PER_MM, y * GN_PER_MM]), 0.15);
  if (pts.length === 1) pts.push([pts[0][0] + 0.01, pts[0][1] + 0.01]); // a dot
  const uuid = crypto.randomUUID().toUpperCase(), n = ++counter;
  const clock = new Proto().varint(1, 2).varint(2, (Math.random() * 2 ** 32) >>> 0);
  const meta = new Proto().string(1, uuid).msg(2, clock).string(6, crypto.randomUUID().toUpperCase())
    .varint(8, DEVICE_TAG).varint(9, n).varint(14, APP_TAG).varint(16, BALLPOINT);
  const color = new Proto();
  rgba.forEach((v, i) => color.float(i + 1, v));
  const stamp = new Proto().msg(1, new Proto().varint(1, n).varint(2, Date.now()));
  const inner = new Proto().string(1, uuid).bytes(2, appleLz4(tpl(Math.max(0.5, s.w * GN_PER_MM), pts))).msg(4, color)
    .bytes(6, []).msg(7, stamp).bytes(9, []).msg(15, clock).bytes(20, []).varint(21, BALLPOINT);
  return [...meta.record(), ...new Proto().msg(7, inner).record()];
}

// ---------- zip (deflate, like GoodNotes' own files; stored where that does not help) ----------

const CRC = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (d: Uint8Array) => { let c = 0xffffffff; for (const b of d) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export async function deflate(d: Uint8Array, format: 'deflate' | 'deflate-raw' = 'deflate-raw'): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null; // very old browsers: store the entry
  return new Uint8Array(await new Response(new Blob([d as BlobPart]).stream().pipeThrough(new CompressionStream(format))).arrayBuffer());
}

/** An entry given as a function is made when its turn comes and kept only packed: the ink of many pages is never in memory at once. */
export async function zip(files: [string, Uint8Array | (() => Uint8Array)][]): Promise<Uint8Array> {
  const parts: Uint8Array[] = [], central: number[] = [];
  let off = 0;
  for (const [name, entry] of files) {
    const data = typeof entry === 'function' ? entry() : entry;
    const nm = [...new TextEncoder().encode(name)], crc = crc32(data);
    const z = data.length > 64 ? await deflate(data) : null, packed = z && z.length < data.length ? z : data;
    const head = [...le(2, 20), ...le(2, 0x0800), ...le(2, packed === data ? 0 : 8), ...le(2, 0), ...le(2, 0), ...le(4, crc), ...le(4, packed.length), ...le(4, data.length), ...le(2, nm.length), ...le(2, 0)];
    const local = Uint8Array.from([...le(4, 0x04034b50), ...head, ...nm]);
    parts.push(local, packed);
    central.push(...le(4, 0x02014b50), ...le(2, 20), ...head, ...le(2, 0), ...le(2, 0), ...le(2, 0), ...le(4, 0), ...le(4, off), ...nm);
    off += local.length + packed.length;
  }
  const end = [...le(4, 0x06054b50), ...le(2, 0), ...le(2, 0), ...le(2, files.length), ...le(2, files.length), ...le(4, central.length), ...le(4, off), ...le(2, 0)];
  return new Uint8Array(await new Blob([...parts, Uint8Array.from([...central, ...end])] as BlobPart[]).arrayBuffer());
}

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// ---------- GoodNotes' own papers ----------

/**
 * The A4 papers GoodNotes offers, read from empty pages GoodNotes itself exported (docs/gn-papier.md), in pt.
 * id: the paper's name is "<id>_a4_1_2 - White". pitch: line to line. top: where its text area starts; lines are 0.5 pt
 * thick with their lower edge at first + k * pitch. GoodNotes shows the paper that goes with the name, whatever PDF we attach.
 */
const PAPERS = {
  wide: { id: 'AA273C17-F440-5125-B34E-F9C3C62F89E2', pitch: 25, top: 25, first: 50 },
  narrow: { id: '238EE861-EE9A-51BD-B010-832CD3C50D2C', pitch: 17.5, top: 33, first: 50.5 },
  squared: { id: '9FE8F365-4BEE-5057-8573-1A56C77CAC19', pitch: 16, top: 32, first: 16 },
  blank: { id: 'B03314A5-9B9F-556B-B373-4678E13D0DAC', pitch: 16, top: 34, first: Infinity }, // no lines; the pitch is for typed text
};
export type GnPaper = keyof typeof PAPERS;
const A4 = { w: 595.28, h: 841.89 }, MM_PER_PT = 25.4 / 72, U = 132 / 72; // U: GoodNotes units per pt
/** The page of GoodNotes' papers, in mm: lay the text out on this size. */
export const GN_A4 = { w: A4.w * MM_PER_PT, h: A4.h * MM_PER_PT };

/**
 * The GoodNotes paper for a background, with the line spacing and margin (mm) that put every baseline on one of its lines:
 * the tightest spacing the paper allows that is not much below the wanted one. Blank paper keeps the wanted spacing and margin (at most 12 mm).
 */
export function gnPaper(background: Background, lineH: number, margin: number): { paper: GnPaper; lineH: number; margin: number } {
  const want = (0.85 * lineH) / MM_PER_PT;
  if (background === 'lined') {
    const paper: GnPaper = want <= PAPERS.narrow.pitch ? 'narrow' : 'wide', p = PAPERS[paper];
    return { paper, lineH: p.pitch * MM_PER_PT, margin: (p.first - 0.25 - p.pitch) * MM_PER_PT };
  }
  if (background !== 'grid') return { paper: 'blank', lineH, margin: Math.min(margin, 12) };
  const p = PAPERS.squared, rows = Math.max(1, Math.ceil(want / p.pitch)); // squares per line of writing
  return { paper: 'squared', lineH: rows * p.pitch * MM_PER_PT, margin: (2 * p.pitch - 0.25) * MM_PER_PT };
}

/** The paper as a PDF, drawn like GoodNotes' own (white page, grey 0.5 pt lines at the same places; none on blank paper). */
export async function paperPdf(paper: GnPaper): Promise<Uint8Array> {
  const { PDFDocument, rgb } = await import('pdf-lib');
  const p = PAPERS[paper], doc = await PDFDocument.create(), page = doc.addPage([A4.w, A4.h]), grey = rgb(0.8156863, 0.8235294, 0.827451);
  page.drawRectangle({ x: 0, y: 0, width: A4.w, height: A4.h, color: rgb(1, 1, 1) });
  const last = paper === 'squared' ? A4.h : A4.h - 15; // ruled paper ends above the edge: wide at 825 pt, narrow at 820.5 (not 838)
  for (let y = p.first; y - 0.5 < last; y += p.pitch) page.drawRectangle({ x: 0, y: A4.h - y, width: A4.w, height: 0.5, color: grey });
  if (paper === 'squared') for (let x = p.first; x - 0.5 < A4.w; x += p.pitch) page.drawRectangle({ x: x - 0.5, y: 0, width: 0.5, height: A4.h, color: grey });
  return doc.save({ useObjectStreams: false });
}

/** The page's paper event (kind 2) for one of GoodNotes' papers: page size, name, line pitch, text area – the fields GoodNotes wrote. */
function withPaper(events: Uint8Array, paper: GnPaper): Uint8Array {
  const p = PAPERS[paper], W = A4.w * U, H = A4.h * U, u = (pt: number) => Math.fround(Math.fround(pt) * Math.fround(U)); // float arithmetic: bit for bit the numbers of the real files
  const pitch = u(p.pitch); // stored as a double
  const xy = (x: number, y: number) => new Proto().float(1, x).float(2, y), raw = (pr: Proto) => parseFields(Uint8Array.from(pr.b));
  const area = new Proto().msg(1, new Proto().msg(1, xy(44, u(p.top))).msg(2, xy(u(A4.w - 48), u(A4.h - 2 * p.top))));
  if (paper === 'blank') area.float(2, pitch).varint(5, 1); else area.float(2, u(p.pitch - 0.5)).float(3, u(0.5)).varint(5, 1); // the gap between two lines and their thickness
  return mapEvent(events, 2, (fs) => fs.flatMap((x) => {
    if (x.f === 8) return [...raw(new Proto().double(7, pitch)), ...raw(new Proto().msg(8, xy(W, H)))];
    if (x.f === 9) return raw(new Proto().string(9, `${p.id}_a4_1_2 - White`));
    if (x.f === 12) return [{ ...x, v: Uint8Array.from([...new Proto().double(1, pitch).b, ...x.v]) }];
    if (x.f === 18) return raw(new Proto().msg(18, area));
    return [x];
  }));
}

// ---------- event log: the attachment's byte size ----------

interface Field { f: number; w: number; v: Uint8Array } // v: the payload of a length-delimited field, else the raw value bytes
function parseFields(b: Uint8Array): Field[] {
  const out: Field[] = [];
  let at = 0;
  const varint = () => { let x = 0, m = 1; for (;;) { const c = b[at++]; x += (c & 127) * m; m *= 128; if (c < 128) return x; } };
  while (at < b.length) {
    const k = varint(), w = k & 7;
    let st = at;
    if (w === 0) varint(); else if (w === 5) at += 4; else if (w === 1) at += 8; else if (w === 2) { const l = varint(); st = at; at += l; } else throw new Error(`wire ${w}`);
    out.push({ f: k >> 3, w, v: b.subarray(st, at) });
  }
  return out;
}
const encodeFields = (fs: Field[]) => fs.flatMap(({ f, w, v }) => [...Proto.varint((f << 3) | w), ...(w === 2 ? Proto.varint(v.length) : []), ...v]);

/**
 * The template's event log says how many bytes the background attachment has (f6 "attachment added", f5 = 41951 = the dot grid's size).
 * Write the size of our PDF there; the log is a stream of length-prefixed events.
 */
export function withAttachmentSize(events: Uint8Array, size: number): Uint8Array {
  return mapEvent(events, 6, (fs) => fs.map((x) => (x.f === 5 && x.w === 0 ? { ...x, v: Uint8Array.from(Proto.varint(size)) } : x)));
}

/** Rewrite the body of every event of one kind (the event's field number: 6 attachment added, 2 the page's paper). */
function mapEvent(events: Uint8Array, kind: number, fn: (body: Field[]) => Field[]): Uint8Array {
  return Uint8Array.from(splitLog(events).flatMap((ev) => eventRecord(ev.map((e) => (e.f === kind && e.w === 2 ? { ...e, v: Uint8Array.from(encodeFields(fn(parseFields(e.v)))) } : e)))));
}
function splitLog(events: Uint8Array): Field[][] {
  const out: Field[][] = [];
  for (let at = 0; at < events.length;) {
    let l = 0, m = 1;
    for (;;) { const c = events[at++]; l += (c & 127) * m; m *= 128; if (c < 128) break; }
    out.push(parseFields(events.subarray(at, at + l)));
    at += l;
  }
  return out;
}
const eventRecord = (ev: Field[]) => { const body = encodeFields(ev); return [...Proto.varint(body.length), ...body]; };

const LOG_END = { ms: 1787052064647, seq: 1785957087504 }; // time (f10) and running number (f14) of the template's last event
/**
 * The log with more pages added, as in the two-page reference file (record.goodnotes, docs/gn-mehrseitig.md): each page has its own
 * "page added" (54) and "ink changed" (102) event; all pages share one paper event and its attachment. The pages are sorted by
 * their order key (54: f4.f1, compared as text), not by the index files. The template's page has '4ES6R'.
 * shortcut: three digits, so keys sort right up to 999 pages; give them more digits if anyone ever writes that much.
 */
function addPages(events: Uint8Array, notesIds: string[]): Uint8Array {
  const log = splitLog(events), text = (s: string) => new TextEncoder().encode(s);
  const set = (fs: Field[], v: Record<number, ArrayLike<number>>) => fs.map((x) => (x.f in v ? { ...x, v: Uint8Array.from(v[x.f]) } : x));
  const stamp = () => new Proto().varint(1, 1).varint(2, (Math.random() * 2 ** 32) >>> 0).b; // version and random tag of a value
  let n = 0;
  const like = (kind: number, id: string, change: (body: Field[]) => Record<number, ArrayLike<number>>) => {
    const ev = log.find((e) => e.some((x) => x.f === kind))!, body = parseFields(ev.find((x) => x.f === kind)!.v);
    const own = { 10: new Uint8Array(new Float64Array([LOG_END.ms + ++n]).buffer), 11: text(crypto.randomUUID().toUpperCase()), 14: Proto.varint(LOG_END.seq + n) };
    return eventRecord(set(ev, { 1: text(id), [kind]: encodeFields(set(body, { ...own, ...change(body) })) }));
  };
  const more = notesIds.flatMap((notesId, i) => {
    const pageId = notesId.slice(0, -1) + '0', part = (body: Field[], f: number, v: Record<number, ArrayLike<number>>) => encodeFields(set(parseFields(body.find((x) => x.f === f)!.v), v));
    return [
      ...like(54, pageId, (b) => ({ 2: text(pageId), 3: part(b, 3, { 2: stamp() }), 4: part(b, 4, { 1: text(`5${String(i + 1).padStart(3, '0')}V`), 2: stamp() }), 17: part(b, 17, { 2: stamp() }) })),
      ...like(102, notesId, () => ({ 1: text(notesId) })),
    ];
  });
  return Uint8Array.from([...events, ...more]);
}

/**
 * Fresh ids for one export. The template's ids (document, page, attachment, events) are the same in every file we write;
 * GoodNotes keeps attachments and page renderings by id, so a second import with other paper could be shown with the first one's.
 * Every file GoodNotes writes itself has ids of its own. The paper's name ("<uuid>_standard_1_2 - White") keeps its uuid.
 */
// Not ours to renew: the same in every reference file (document event f3/f7, and the "PagingViewServiceUpdater:" name).
const SHARED_IDS = ['5A53E89E-F4C2-4548-8DD3-E9DF9FB4592E', 'E1940363-20DF-415F-9D75-9F6BC464911B'];
const freshPair = () => crypto.randomUUID().toUpperCase().slice(0, -1); // + '0': the page, + '1': its ink
function freshIds() {
  // GoodNotes finds a page's ink by id alone: notes id = page id + 1 (so in all five pages of the four reference files,
  // no event links the two). Two unrelated ids left the page without its writing. The pair gets one new id, ending in 0 and 1.
  const pair = freshPair();
  const ids = new Map<string, string>([[PAGE_UUID.slice(0, -1) + '0', pair + '0'], [PAGE_UUID, pair + '1']]);
  const id = (u: string) => (SHARED_IDS.includes(u) ? u : ids.get(u) ?? (ids.set(u, crypto.randomUUID().toUpperCase()), ids.get(u)!));
  const swap = (b: Uint8Array) => Uint8Array.from(String.fromCharCode(...b).replace(/[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}(?!_)/g, id), (c) => c.charCodeAt(0));
  return { id, swap };
}

/** One page, or several in this order, as one .goodnotes document: GN_A4 pages of one of GoodNotes' papers (lay the text out with gnPaper). ink, head (headings), mark (highlighter): '#rrggbb' or 'rgba(…)'. */
export async function goodnotesFile(page: Page | Page[], get: (src: string) => Variant, ink: string, thumbnail?: Uint8Array, head = ink, weight = 0, paper: GnPaper = 'blank', mark = MARK_DEFAULT): Promise<Uint8Array> {
  const rgba = cssRgba(ink) ?? [0, 0, 0, 1], rgbaHead = cssRgba(head) ?? rgba, rgbaMark = cssRgba(mark) ?? cssRgba(MARK_DEFAULT)!; // a colour we cannot read must not become NaN in the file
  const { id, swap } = freshIds(), pageId = id(PAGE_UUID), attId = id(ATTACHMENT_UUID), pdf = await paperPdf(paper);
  const [first, ...rest] = Array.isArray(page) ? page : [page], more = rest.map((p) => ({ p, id: freshPair() + '1' }));
  // a stroke with a NaN in it (a layout slip) is left out: written, it would spoil the whole page
  const sound = (s: InkStroke) => s.pts.length > 0 && Number.isFinite(s.w) && s.pts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  const strokes = (p: Page) => () => {
    const notes: number[] = [];
    for (const s of inkStrokes(p, get, weight)) if (sound(s)) notes.push(...strokeRecords(s, s.missing ? MISSING_RGBA : s.mark ? rgbaMark : s.accent ? rgbaHead : rgba));
    return new Uint8Array(notes);
  };
  return zip([
    ['document.info.pb', new Uint8Array()],
    ['index.search.pb', swap(b64(TEMPLATE.search))],
    ['index.notes.pb', Uint8Array.from([...swap(b64(TEMPLATE.notes)), ...more.flatMap((m) => new Proto().string(1, m.id).string(2, `notes/${m.id}`).record())])],
    [`search/${pageId}`, new Uint8Array([0x04, 0x10, 0x01, 0x1a, 0x00])],
    [`search/${attId}`, b64(TEMPLATE.attSearch)],
    [`notes/${pageId}`, strokes(first)],
    ...more.map((m): [string, () => Uint8Array] => [`notes/${m.id}`, strokes(m.p)]),
    ['index.events.pb', addPages(swap(withPaper(withAttachmentSize(b64(TEMPLATE.events), pdf.length), paper)), more.map((m) => m.id))],
    ...(thumbnail ? [['thumbnail.jpg', thumbnail] as [string, Uint8Array]] : []),
    ['index.attachments.pb', swap(b64(TEMPLATE.attachments))],
    [`attachments/${attId}`, pdf],
    ['schema.pb', b64(TEMPLATE.schema)],
  ]);
}
