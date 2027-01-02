import { sampleConnector } from '../connectors/connect';
import { evenWidth, glyphLines } from '../export/goodnotes';
import type { Variant } from '../glyphstore/types';
import { ownShape } from './eigenform';
import type { Page } from './layout';

export type Background = 'blank' | 'lined' | 'grid' | 'dots' | 'transparent' | 'eigen';
export interface DrawOpts {
  pxPerMm: number; ink: string; weight: number;
  head?: string; // heading colour, default: ink
  mark?: string; // highlighter colour (CSS), default: yellow
  background: Background;
  pageW: number; pageH: number; lineH: number; margin: number; crop: boolean;
  rand?: number; // x of the correction margin's line (mm), see rand.ts
  eigen?: { bild: CanvasImageSource; at: number }; // the picture behind 'eigen', see eigenpapier.ts; at tells one from another
}

function bounds(page: Page) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
  for (const { g, m } of page.glyphs) for (const [x, y] of [[0, 0], [g.w, 0], [0, g.h], [g.w, g.h]]) add(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
  for (const ms of page.missing) { add(ms.x, ms.y); add(ms.x + ms.w, ms.y + ms.h); }
  for (const c of page.connectors) for (const [x, y] of c.p) add(x, y); // rings and boxes reach past the letters
  for (const k of page.marks) { add(k.x0, k.y0 - k.h / 2); add(k.x1, k.y1 + k.h / 2); }
  return { x0, y0, x1, y1 };
}

/**
 * All ink (glyph bitmaps + connector strokes) goes into one alpha mask first and is coloured
 * once, so overlapping strokes never darken and joins show no seam.
 */
export function drawPage(page: Page, o: DrawOpts, variant: (src: string) => Variant): HTMLCanvasElement {
  const px = o.pxPerMm;
  let ox = 0, oy = 0, Wmm = o.pageW, Hmm = o.pageH;
  if (o.crop && (page.glyphs.length || page.missing.length)) {
    const b = bounds(page), pad = 3;
    ox = b.x0 - pad; oy = b.y0 - pad; Wmm = b.x1 - b.x0 + 2 * pad; Hmm = b.y1 - b.y0 + 2 * pad;
  }
  const W = Math.max(1, Math.round(Wmm * px)), H = Math.max(1, Math.round(Hmm * px));
  const extra = o.weight * 0.05 * px; // thicker pen: every stroke wider by 2 x extra
  const even = evenWidth(page, variant);

  /** One colour layer: these glyphs and connectors into an alpha mask, coloured once. accent null = all ink. */
  const layer = (accent: boolean | null, colour: string) => {
    const ink = document.createElement('canvas');
    ink.width = W; ink.height = H;
    const ic = ink.getContext('2d')!;
    // Letters are drawn as smooth pen strokes (the glyph's centre lines, as in the GoodNotes file), not stamped as bitmaps:
    // sharp at every size and zoom instead of a blurred, stair-stepped scan.
    ic.lineCap = ic.lineJoin = 'round';
    for (const p of page.glyphs) {
      const { g, m, accent: a } = p;
      if (accent !== null && !!a !== accent) continue;
      const k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
      ic.setTransform(m[0] * px, m[1] * px, m[2] * px, m[3] * px, (m[4] - ox) * px, (m[5] - oy) * px);
      for (const line of ownShape(glyphLines(variant(g.src)), p)) {
        ic.lineWidth = (even(p, line) * px + 2 * extra) / (k * px);
        ic.beginPath();
        line.pts.forEach(([x, y], i) => (i ? ic.lineTo(x, y) : ic.moveTo(x, y)));
        if (line.pts.length === 1) ic.lineTo(line.pts[0][0] + 0.01, line.pts[0][1]);
        ic.stroke();
      }
    }
    ic.setTransform(1, 0, 0, 1, 0, 0);
    ic.beginPath();
    for (const c of page.connectors) {
      if (accent !== null && !!c.accent !== accent) continue;
      const r = Math.max(0.4, ((c.w0 + c.w1) / 4) * px + extra); // as wide all along as the letters
      for (const p of sampleConnector(c, Math.max(0.02, Math.min(c.w0, c.w1) * 0.25))) {
        const x = (p.x - ox) * px, y = (p.y - oy) * px;
        ic.moveTo(x + r, y);
        ic.arc(x, y, r, 0, 2 * Math.PI);
      }
    }
    ic.fill();
    ic.globalCompositeOperation = 'source-in';
    ic.fillStyle = colour;
    ic.fillRect(0, 0, W, H);
    return ink;
  };
  const split = !!o.head && o.head !== o.ink;
  const inks = split ? [layer(false, o.ink), layer(true, o.head!)] : [layer(null, o.ink)];

  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const c = out.getContext('2d')!;
  if (o.background !== 'transparent') {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, W, H);
    if (o.background === 'eigen' && o.eigen) { c.imageSmoothingQuality = 'high'; c.drawImage(o.eigen.bild, -ox * px, -oy * px, o.pageW * px, o.pageH * px); }
    c.lineWidth = Math.max(1, 0.15 * px);
    c.beginPath();
    if (o.background === 'lined') {
      c.strokeStyle = '#b9cde0';
      for (let y = o.margin + o.lineH; y <= o.pageH - o.margin + 0.01; y += o.lineH) { c.moveTo(0, (y - oy) * px); c.lineTo(W, (y - oy) * px); }
    } else if (o.background === 'grid' || o.background === 'dots') {
      // A written line spans two boxes, and every baseline falls on a grid line.
      const cell = o.lineH / 2, first = (from: number, phase: number) => phase + Math.ceil((from - phase) / cell) * cell - from;
      if (o.background === 'dots') {
        c.strokeStyle = '#9dacbc'; c.lineCap = 'round'; c.lineWidth = Math.max(1.2, 0.4 * px);
        for (let y = first(oy, o.margin + o.lineH); y < Hmm; y += cell) for (let x = first(ox, o.margin); x < Wmm; x += cell) { c.moveTo(x * px, y * px); c.lineTo(x * px + 0.01, y * px); }
      } else {
        c.strokeStyle = '#d6e2ed';
        for (let x = first(ox, o.margin); x < Wmm; x += cell) { c.moveTo(x * px, 0); c.lineTo(x * px, H); }
        for (let y = first(oy, o.margin + o.lineH); y < Hmm; y += cell) { c.moveTo(0, y * px); c.lineTo(W, y * px); }
      }
    }
    c.stroke();
    if (o.rand !== undefined) {
      c.strokeStyle = '#dd9a97'; c.lineWidth = Math.max(1, 0.25 * px);
      c.beginPath();
      c.moveTo((o.rand - ox) * px, 0); c.lineTo((o.rand - ox) * px, H);
      c.stroke();
    }
  }
  // Highlighter behind the ink: translucent, flat-ended like a chisel tip.
  c.lineCap = 'butt';
  c.strokeStyle = o.mark ?? 'rgba(255, 212, 0, 0.42)';
  for (const k of page.marks) {
    c.lineWidth = k.h * px;
    c.beginPath();
    c.moveTo((k.x0 - ox) * px, (k.y0 - oy) * px);
    c.lineTo((k.x1 - ox) * px, (k.y1 - oy) * px);
    c.stroke();
  }
  for (const ink of inks) { c.drawImage(ink, 0, 0); ink.width = 0; } // free memory early (Safari has a tight canvas budget)

  // Missing characters: clearly marked, never silently replaced.
  c.strokeStyle = c.fillStyle = '#d11';
  c.lineWidth = Math.max(1, 0.2 * px);
  c.setLineDash([0.6 * px, 0.4 * px]);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const ms of page.missing) {
    const x = (ms.x - ox) * px, y = (ms.y - oy) * px;
    c.strokeRect(x, y, ms.w * px, ms.h * px);
    c.font = `${ms.h * 0.6 * px}px sans-serif`;
    c.fillText(ms.ch, x + (ms.w * px) / 2, y + (ms.h * px) / 2);
  }
  return out;
}
