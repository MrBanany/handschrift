// "Selbst zeichnen": lines drawn by hand onto the finished sheet, for what the app cannot write (connect, underline, circle, draw).
type Pt = [number, number];
/** One line, mm from the top left of its page as shown. */
export interface Line { page: number; pts: Pt[]; w: number }

/** A nearly straight line is pulled straight. */
export function straighten(pts: Pt[]): Pt[] {
  if (pts.length < 3) return pts;
  const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
  if (l < 8) return pts; // letters, ticks and dots stay as drawn
  const off = Math.max(...pts.map(([x, y]) => Math.abs(dx * (y - ay) - dy * (x - ax)) / l));
  const way = pts.reduce((n, [x, y], i) => (i ? n + Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]) : n), 0); // there and back is not straight
  return off < Math.max(0.8, 0.025 * l) && way < 1.2 * l ? [pts[0], pts[pts.length - 1]] : pts;
}

export interface Board<S extends { w: number }> { view: HTMLElement; sheets: () => S[]; width: () => number; ink: () => string; changed: () => void }

export function zeichnen<S extends { w: number }>({ view, sheets, width, ink, changed }: Board<S>) {
  let lines: { on: S; pts: Pt[]; w: number }[] = [], zoom = 1, penSeen = false;
  let line: { id: number; touch: boolean; on: S; page: Element; pts: Pt[]; w: number; el: SVGPathElement } | null = null;
  const touches = new Map<number, Pt>();
  const d = (pts: Pt[]) => `M${pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}${pts.length > 1 ? '' : 'h.01'}`;
  const at = (e: PointerEvent, page: Element, s: S): Pt => { const r = page.getBoundingClientRect(), k = s.w / r.width; return [Math.round((e.clientX - r.left) * k * 100) / 100, Math.round((e.clientY - r.top) * k * 100) / 100]; };
  const drop = () => { line?.el.remove(); line = null; };
  /** Middle of the fingers on the view, and how far apart the first two are. */
  const hand = () => {
    const p = [...touches.values()], r = view.getBoundingClientRect();
    return { x: p.reduce((n, q) => n + q[0], 0) / p.length - r.left, y: p.reduce((n, q) => n + q[1], 0) / p.length - r.top, apart: p.length > 1 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0 };
  };
  const setZoom = (z: number) => { zoom = z; view.style.setProperty('--zoom', String(z)); };

  return {
    of: (s: S) => lines.filter((l) => l.on === s).map(({ pts, w }) => ({ pts, w })),
    get any() { return lines.some((l) => sheets().includes(l.on)); },
    /** As stored: by page number. Lines of a page that was taken out are left out, but stay here for "Rückgängig". */
    keep: (): Line[] => lines.map(({ on, pts, w }) => ({ page: sheets().indexOf(on), pts, w })).filter((l) => l.page >= 0),
    /** page: where a stored page number is now, undefined if that page is gone. Sheets stored before there was drawing have no lines. */
    restore(kept: Line[] | undefined, page: (n: number) => S | undefined) { lines = (kept ?? []).flatMap(({ page: n, pts, w }) => { const on = page(n); return on ? [{ on, pts, w }] : []; }); },
    undo() {
      const i = lines.map((l) => sheets().includes(l.on)).lastIndexOf(true);
      if (i >= 0) { lines.splice(i, 1); changed(); }
    },
    stop() { drop(); touches.clear(); setZoom(1); },
    // one finger or the pen draws; two fingers move and zoom the sheet, and after a pen one finger does too, so the hand does not paint
    down(e: PointerEvent) {
      if (e.button) return;
      e.preventDefault();
      try { view.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      if (e.isPrimary && e.pointerType === 'touch') touches.clear(); // a lift that never arrived
      if (e.pointerType === 'pen') { penSeen = true; if (line?.touch) drop(); } // the palm came down before the pen
      const page = (e.target as Element).closest('.ws-page');
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, [e.clientX, e.clientY]);
        if (penSeen || touches.size > 1 || !page) { if (line?.touch) drop(); return; }
      }
      if (line || !page) return;
      const on = sheets()[Number((page as HTMLElement).dataset.p)], pts = [at(e, page, on)], w = width();
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      for (const [k, v] of Object.entries({ d: d(pts), stroke: ink(), 'stroke-width': w.toFixed(3) })) el.setAttribute(k, v);
      page.querySelector('svg')!.append(el);
      line = { id: e.pointerId, touch: e.pointerType === 'touch', on, page, pts, w, el };
    },
    move(e: PointerEvent) {
      if (touches.has(e.pointerId)) {
        const a = hand();
        touches.set(e.pointerId, [e.clientX, e.clientY]);
        if (!line) { // not while the pen writes: a resting hand moves nothing
          const b = hand(), z = a.apart && b.apart ? Math.min(4, Math.max(1, (zoom * b.apart) / a.apart)) : zoom, k = z / zoom, left = view.scrollLeft, top = view.scrollTop;
          if (k !== 1) setZoom(z);
          view.scrollLeft = (left + a.x) * k - b.x; view.scrollTop = (top + a.y) * k - b.y;
        }
      }
      if (line?.id !== e.pointerId) return;
      const all = e.getCoalescedEvents?.() ?? [];
      for (const c of all.length ? all : [e]) {
        const p = at(c, line.page, line.on), q = line.pts[line.pts.length - 1];
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= 0.25) line.pts.push(p);
      }
      line.el.setAttribute('d', d(line.pts));
    },
    up(e: PointerEvent) {
      touches.delete(e.pointerId);
      if (line?.id !== e.pointerId) return;
      if (e.type === 'pointercancel' && line.touch) return drop(); // the system took it for a hand or a gesture
      const { on, pts, w } = line;
      line = null;
      lines.push({ on, pts: straighten(pts), w });
      changed();
    },
  };
}
