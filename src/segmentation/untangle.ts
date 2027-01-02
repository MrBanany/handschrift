type Pt = [number, number];
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * Where lines of a 1-px skeleton meet: the middles of the branching pixels, the two forks of one crossing together. r: how far they reach from there.
 * ends: line ends that touch another line, for the forks no single pixel shows. edge: distance from a pixel to the paper.
 */
function knots(ends: Pt[], sk: Uint8Array, w: number, h: number, pen: number, edge: (x: number, y: number) => number): { at: Pt; r: number }[] {
  const on = (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h ? sk[y * w + x] : 0);
  const forks: Pt[][] = [], add = (p: Pt) => { const g = forks.find((f) => f.some((q) => dist(p, q) < 2.5)); if (g) g.push(p); else forks.push([p]); };
  for (let i = 0; i < sk.length; i++) {
    if (!sk[i]) continue;
    const x = i % w, y = (i / w) | 0;
    const ring = [on(x, y - 1), on(x + 1, y - 1), on(x + 1, y), on(x + 1, y + 1), on(x, y + 1), on(x - 1, y + 1), on(x - 1, y), on(x - 1, y - 1)];
    if (ring.filter((v, k) => v && !ring[(k + 7) % 8]).length >= 3) add([x + 0.5, y + 0.5]);
  }
  for (const e of ends) if (!forks.some((f) => f.some((q) => dist(e, q) < 2.5))) add(e);
  const mid = (g: Pt[]): Pt => [g.reduce((s, p) => s + p[0], 0) / g.length, g.reduce((s, p) => s + p[1], 0) / g.length];
  // two forks are one crossing when the ink between them is thicker than one stroke (not the piece of a slash between the bars of a ≠); nearest first, each once
  const pairs = forks.flatMap((a, i) => forks.slice(i + 1).map((b) => ({ a, b, d: dist(mid(a), mid(b)) })))
    .filter(({ a, b, d }) => { const m = mid([mid(a), mid(b)]); return d <= 1.2 * pen || (d <= 2.5 * pen && edge(m[0] | 0, m[1] | 0) >= 0.6 * (pen + 0.5)); }).sort((p, q) => p.d - q.d);
  const used = new Set<Pt[]>(), groups: Pt[][] = [];
  for (const { a, b } of pairs) if (!used.has(a) && !used.has(b)) { used.add(a).add(b); groups.push([mid(a), mid(b)]); }
  groups.push(...forks.filter((f) => !used.has(f)));
  return groups.map((g) => {
    const at = mid(g);
    return { at, r: Math.max(...g.map((p) => dist(p, at))) };
  });
}

type Line = { pts: Pt[]; w: number };

/**
 * Thinning does not follow the pen where strokes meet: two that cross come out as two forks with a slanted piece between them (a ≠ or × with a
 * step in it, a Q whose bowl bounces off its tail), and a pointed turn (< 1 N M) as a Y. Both are set right here, on the traced lines (one point per px):
 * through a crossing every stroke runs straight on. Crumbs beside a line are left out.
 */
export function untangle<T extends Line>(lines: T[], sk: Uint8Array, w: number, h: number, edge: (x: number, y: number) => number): T[] {
  const byLength = [...lines].sort((a, b) => b.pts.length - a.pts.length);
  const crumb = (l: T) => l.pts.length > 1 && l.pts.length < 12 && byLength.some((o) => o.pts.length > l.pts.length && l.pts.every((p) => o.pts.some((q) => dist(p, q) < 1.6)));
  let out = lines.filter((l) => !crumb(l));
  const ws = out.filter((l) => l.pts.length > 3).map((l) => l.w).sort((a, b) => a - b), pen = ws[ws.length >> 1];
  if (!pen) return out;
  const ends = out.flatMap((l) => [l.pts[0], l.pts.at(-1)!].filter((e) => out.some((o) => o !== l && o.pts.slice(3, -3).some((p) => dist(p, e) < Math.max(1.5, 0.3 * pen)))));
  for (const { at, r } of knots(ends, sk, w, h, pen, edge)) {
    const R = r + Math.max(1.5, 0.6 * pen), near = (p: Pt) => dist(p, at) <= R, arms: { foot: Pt; way: Pt; stub: number }[] = [];
    /** The line in pieces outside the knot, each led to its middle. A short end that just sticks out of the knot is one, too. */
    const cut = (l: T): T[] => {
      if (!l.pts.some(near)) return [l];
      const free = (e: Pt) => near(e) && dist(e, at) > r + 2 && !out.some((o) => o !== l && o.pts.some((p) => dist(p, e) < 2));
      const last = l.pts.length - 1, parts: Pt[][] = [];
      if (free(l.pts[0])) parts.push([l.pts[0]]);
      l.pts.forEach((p, i) => { if (!near(p)) { if (!i || near(l.pts[i - 1])) parts.push([p]); else parts.at(-1)!.push(p); } });
      if (last && free(l.pts[last])) parts.push([l.pts[last]]);
      return parts.map((pts) => {
        const foot = (from: Pt[]) => { const f: Pt = [...at], far = from[Math.min(from.length - 1, Math.ceil(2 * pen))], d = dist(far, at); arms.push({ foot: f, way: [(far[0] - at[0]) / d, (far[1] - at[1]) / d], stub: from.length < 2 * pen ? 0.3 : 0 }); return f; };
        const head = pts[0] === l.pts[0] && !near(pts[0]) ? [] : pts.length === 1 && pts[0] === l.pts[0] ? [] : [foot(pts)];
        const tail = pts.at(-1) === l.pts[last] && !(pts.length === 1 && pts[0] === l.pts[0]) ? [] : [foot([...pts].reverse())];
        return { ...l, pts: [...head, ...pts, ...tail] };
      });
    };
    const pieces = out.flatMap(cut);
    if (arms.length < 4) { out = tip(out, at, R, pen); continue; }
    out = pieces;
    // the straightest pair first; a little hook at the crossing does not take a long stroke away from its other half
    const pairs = arms.flatMap((a, i) => arms.slice(i + 1).map((b) => ({ a, b, cos: a.way[0] * b.way[0] + a.way[1] * b.way[1], late: a.stub + b.stub }))).filter((p) => p.cos < -0.5).sort((p, q) => p.cos + p.late - q.cos - q.late);
    const done = new Set<object>();
    for (const { a, b } of pairs) {
      if (done.has(a) || done.has(b)) continue;
      done.add(a).add(b);
      const ends = (l: T, f: Pt) => l.pts[0] === f || l.pts.at(-1) === f, x = out.find((l) => ends(l, a.foot))!, y = out.find((l) => ends(l, b.foot))!;
      if (x === y) continue; // a loop, closed already
      const p = x.pts[0] === a.foot ? [...x.pts].reverse() : x.pts, q = y.pts[0] === b.foot ? y.pts : [...y.pts].reverse();
      out = [...out.filter((l) => l !== x && l !== y), { ...x, pts: [...p, ...q.slice(1)], w: (x.w * p.length + y.w * q.length) / (p.length + q.length) }];
    }
  }
  return out;
}

/** A pointed turn: a stub no longer than the pen is wide with two lines leaving its foot at a sharp angle. Both are led to its tip, where the pen turned. */
function tip<T extends Line>(lines: T[], at: Pt, R: number, pen: number): T[] {
  const far = Math.ceil(R + 1.6 * pen), from = Math.ceil(pen), met = (p: Pt) => dist(p, at) < Math.max(2, 0.3 * pen);
  const sharp = (p?: Pt, q?: Pt) => !!p && !!q && ((p[0] - at[0]) * (q[0] - at[0]) + (p[1] - at[1]) * (q[1] - at[1])) / (dist(p, at) * dist(q, at)) > 0.3; // wider than about 70° is a real fork
  /** The stub sticks out of the turn; the short arm of an arrow head points back along its legs. */
  const out = (top: Pt, ...legs: Pt[]) => legs.every((q) => (top[0] - at[0]) * (q[0] - at[0]) + (top[1] - at[1]) * (q[1] - at[1]) <= 0);
  for (const a of lines) for (const p of [a.pts, [...a.pts].reverse()]) {
    const k = p.findIndex(met), top = p[0];
    if (k < 1 || k > 1.6 * pen || lines.some((l) => l !== a && l.pts.some((q) => dist(q, top) < 2))) continue; // no stub, or no free end: a piece between two knots
    for (const b of lines) {
      if (b === a) continue;
      const q = met(b.pts[0]) ? b.pts : met(b.pts.at(-1)!) ? [...b.pts].reverse() : null, m = b.pts.findIndex(met);
      // the pen's way runs on from the stub into one leg, the other starts at its foot …
      if (q && sharp(p[k + far], q[far]) && out(top, p[k + far], q[far])) return lines.map((l) => (l === a ? { ...a, pts: [top, ...p.slice(k + from)] } : l === b ? { ...b, pts: [top, ...q.slice(from)] } : l));
      // … or both legs are one line and the stub is a piece of its own
      if (p.length - k < 4 && m > 0 && sharp(b.pts[m - far], b.pts[m + far]) && out(top, b.pts[m - far], b.pts[m + far])) return lines.flatMap((l) => (l === a ? [] : l === b ? [{ ...b, pts: [...b.pts.slice(0, m - from), top, ...b.pts.slice(m + from)] }] : [l]));
    }
  }
  return lines;
}
