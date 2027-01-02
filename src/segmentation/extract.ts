import { tidy } from '../export/goodnotes';
import { near } from '../glyphstore/judge';
import type { Variant } from '../glyphstore/types';
import type { PenStroke } from '../import/ink';
import { blurOf, evenLight, findBoxes, isPhoto, wipeRules, type Shift } from '../import/foto';
import { GUIDES, MM, TEMPLATE_PAGES, type Box } from '../template/layout';
import { analyze, components } from './analyze';
import { apply, flatten, locate, lum, type Raster, type Transform } from './register';

const INSET = 0.8; // mm, keeps the printed box border out of the crop
const PAD = 2; // px around the trimmed ink

/** A letter or digit no bigger than a dot is a slip of the pen or the hand, no sample: it has to count as missing. */
export const isSpeck = (v: { key: string; w: number; h: number }) => /^[\p{L}\p{Nd}]/u.test(v.key) && Math.max(v.w, v.h) - 2 * PAD < 2 * MM;

/** Brightness halfway up the edge of a stroke, and from there to no ink / full ink. The usual: guides (lum > 185) vanish, dark pen strokes become opaque. */
interface Tone { mid: number; half: number }
const DARK: Tone = { mid: 130, half: 50 };

/** The inside of a box at template size, 255 = paper. */
function look(img: Raster, T: Transform, box: Box, at?: Shift) {
  const w = Math.round((box.w - 2 * INSET) * MM), h = Math.round((box.h - 2 * INSET) * MM), L = new Float32Array(w * h).fill(255);
  if (!at && T.length === 6 && !T[1] && !T[3]) { // straight page (PDF, sample): one sum per row and per column, the same pixels
    const xs = Array.from({ length: w }, (_, i) => Math.round(apply(T, box.x + (INSET + (i + 0.5) / MM), 0)[0]));
    for (let j = 0; j < h; j++) {
      const y = Math.round(apply(T, 0, box.y + (INSET + (j + 0.5) / MM))[1]);
      if (y >= 0 && y < img.height) for (let i = 0; i < w; i++) if (xs[i] >= 0 && xs[i] < img.width) L[j * w + i] = lum(img.data, (y * img.width + xs[i]) * 4);
    }
    return { L, w, h };
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const mx = INSET + (i + 0.5) / MM, my = INSET + (j + 0.5) / MM;
    const [u, v] = at ? apply(T, box.x + mx + at.dx, box.y + my + at.dy + at.lean * (mx - box.w / 2)) : apply(T, box.x + mx, box.y + my);
    const x = Math.round(u), y = Math.round(v);
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue;
    L[j * w + i] = lum(img.data, (y * img.width + x) * 4);
  }
  return { L, w, h };
}
type Look = ReturnType<typeof look>;

/** How dark the pen is on this page: a pencil, a thin ballpoint or a blurred photo is far from black, and a fixed limit loses it. */
function toneOf(looks: Look[]): Tone {
  const darkest = looks.map(({ L }) => { const n = new Uint32Array(256); for (const v of L) n[v | 0]++; let v = 0; for (let s = n[0]; s < 110; s += n[v]) v++; return v; }).sort((a, b) => a - b), written = darkest.filter((v) => v < (255 + darkest[darkest.length >> 3]) / 2), pen = written[written.length >> 1] ?? 0;
  if (pen < 70 || pen > 190) return DARK; // as dark as usual, or nothing written at all
  return { mid: Math.max(130, Math.min(200, (255 + pen) / 2 - 12)), half: (50 * (255 - pen)) / 200 };
}

/** The pen strokes of the page (px of the picture) that were written into this box, in px of its look. */
function inkIn(ink: PenStroke[], T: Transform, box: Box): PenStroke[] {
  if (T.length === 9) return []; // a tilted photo brings no strokes
  const [a, b, c, d, e, f] = T, det = a * e - b * d, k = MM / Math.sqrt(Math.abs(det));
  return ink.map(({ pts, w }): PenStroke => ({ w: w * k, pts: pts.map(([u, v]) => { const x = u - 0.5 - c, y = v - 0.5 - f; return [((e * x - b * y) / det - box.x - INSET) * MM, ((a * y - d * x) / det - box.y - INSET) * MM]; }) }))
    .filter(({ pts }) => { const [x, y] = pts[pts.length >> 1]; return x >= 0 && y >= 0 && x < (box.w - 2 * INSET) * MM && y < (box.h - 2 * INSET) * MM; });
}

/** Are these strokes all of the ink in the picture and nothing else? Not if something was erased, cut off at the box or came from elsewhere: then the picture alone counts. */
function sameInk(ink: PenStroke[], alpha: Uint8Array, w: number, h: number): boolean {
  if (!ink.length || !ink.every(({ pts }) => pts.every(([x, y]) => x >= 0 && y >= 0 && x < w && y < h && alpha[Math.floor(y) * w + Math.floor(x)] >= 128))) return false;
  const { labels, comps } = components(alpha.map((a) => (a >= 128 ? 1 : 0)), w, h), on = near(ink, w, h), bare = comps.map(() => 0);
  labels.forEach((l, p) => { if (l >= 0 && !on[p]) bare[l]++; });
  return comps.every((c, i) => bare[i] <= 0.05 * c.size);
}

/** ink: the pen strokes on the picture, in its px, if they are known. */
export const extractBox = (img: Raster, T: Transform, box: Box, ink: PenStroke[] = []): Variant | null => cut(look(img, T, box), box, DARK, inkIn(ink, T, box));

function cut({ L, w: W, h: H }: Look, box: Box, { mid, half }: Tone, strokes: PenStroke[]): Variant | null {
  const a = new Uint8Array(W * H);
  for (let p = 0; p < a.length; p++) a[p] = Math.max(0, Math.min(255, ((mid + half - L[p]) / (2 * half)) * 255));

  // Drop specks (compression noise, stray dots far smaller than an i-dot).
  const { labels, comps } = components(a.map((v) => (v > 40 ? 1 : 0)), W, H);
  for (let p = 0; p < a.length; p++) if (labels[p] >= 0 && comps[labels[p]].size < 8) a[p] = 0;

  let x0 = W, x1 = -1, y0 = H, y1 = -1, solid = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const v = a[j * W + i];
    if (v >= 128) solid++;
    if (v > 40) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j); }
  }
  if (solid < 25) return null; // box left empty
  if (solid > 0.45 * W * H) return null; // not handwriting: a shadow, fold or smudge covering the box

  x0 = Math.max(0, x0 - PAD); y0 = Math.max(0, y0 - PAD);
  x1 = Math.min(W - 1, x1 + PAD); y1 = Math.min(H - 1, y1 + PAD);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  if (isSpeck({ key: box.key, w, h })) return null;
  const alpha = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) alpha.set(a.subarray((j + y0) * W + x0, (j + y0) * W + x0 + w), j * w);

  const baseline = (GUIDES.base - INSET) * MM - y0;
  const ink = strokes.map((s): PenStroke => ({ w: s.w, pts: tidy(s.pts.map(([x, y]) => [x - x0, y - y0])) }));
  return { src: box.id, key: box.key, w, h, alpha, baseline, ...analyze(alpha, w, h, baseline), ...(sameInk(ink, alpha, w, h) && { ink }) };
}

/** Samples to look at again: cut off at the border of the box, very pale, or far larger or smaller than the others of the same character. */
function doubtful(variants: Variant[], looks: Map<string, Look>, tone: Tone): Set<string> {
  const size = (v: Variant) => Math.max(v.w, v.h), out = new Set<string>();
  for (const v of variants) {
    const { L, w, h } = looks.get(v.src)!, others = variants.filter((q) => q.key === v.key && q !== v).map(size).sort((a, b) => a - b), usual = others[others.length >> 1];
    let edge = 0, pale = 0, solid = 0;
    for (let p = 0; p < L.length; p++) if (L[p] < tone.mid) { const x = p % w, y = (p - x) / w; if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) edge++; }
    for (const a of v.alpha) { if (a >= 128) solid++; else if (a > 40) pale++; }
    if (edge > 8 || pale > 1.2 * solid || (others.length > 1 && (size(v) > 1.5 * usual || size(v) < 0.62 * usual))) out.add(v.src);
  }
  return out;
}

/** Register a page, identify it by its code and cut out every filled box. doubt: the src of samples that may not have come out right. ink: as in extractBox. */
export function extractPage(img: Raster, ink: PenStroke[] = []): { page: number; variants: Variant[]; doubt: Set<string> } {
  const flat = flatten(img); // even light first: photos are darker at one side
  const { T, page } = locate(flat);
  const photo = isPhoto(img);
  if (photo && blurOf(flat, T) > 0.33) throw new Error('Das Foto ist zu unscharf, die Buchstaben würden ungenau. Halte das Handy ruhig und fotografiere die Seite noch einmal.');
  const boxes = TEMPLATE_PAGES[page], at = photo ? findBoxes(flat, T, boxes) : [], looks = boxes.map((b, i) => look(flat, T, b, at[i]));
  if (photo) for (const { L, w, h } of looks) evenLight(L, w, h);
  // without the printed lines: on a nearly empty page they would pass for the pen, and a pale pen is hardly darker
  const bare = looks.map((l) => { const L = l.L.slice(); wipeRules(L, l.w, l.h, INSET); return { ...l, L }; });
  const tone = toneOf(bare), used = tone === DARK ? looks : bare, variants: Variant[] = [];
  used.forEach((l, i) => { const v = cut(l, boxes[i], tone, inkIn(ink, T, boxes[i])); if (v) variants.push(v); });
  return { page, variants, doubt: doubtful(variants, new Map(boxes.map((b, i) => [b.id, used[i]])), tone) };
}
