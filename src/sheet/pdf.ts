import type { PDFPage } from 'pdf-lib';
import type { InkStroke } from '../export/goodnotes';
import { cssRgba } from '../export/goodnotes';
import { flatten } from './formular';

/** A page as shown: its size in mm, its picture, and the handwriting on it (mm from the top left). pdf, page: where it comes from, if not from a photo. */
export interface Leaf { w: number; h: number; picture: Blob; strokes: InkStroke[]; pdf?: Blob; page?: number }

interface Box { x: number; y: number; width: number; height: number }
/** The part of a page that is shown: a crop box may be bigger than the paper. */
function shown(c: Box, m: Box): Box {
  const x = Math.max(c.x, m.x), y = Math.max(c.y, m.y), width = Math.min(c.x + c.width, m.x + m.width) - x, height = Math.min(c.y + c.height, m.y + m.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : m;
}

/**
 * The worksheet with the handwriting on it as pen lines. A PDF stays as it is (text, drawings, page size), only the lines are added;
 * a photo, or a PDF that may not be changed (encrypted), becomes its picture. file: the PDF if there is just one; pages picked from it or from several are copied.
 */
export async function sheetPdf(file: Blob | null, leaves: Leaf[], ink: string): Promise<Blob> {
  const { PDFDocument, moveTo, lineTo, stroke, setLineWidth, setLineCap, setLineJoin, setStrokingRgbColor, pushGraphicsState, popGraphicsState } = await import('pdf-lib');
  const open = async (f: Blob) => { const d = await PDFDocument.load(await f.arrayBuffer(), { updateMetadata: false }).catch(() => null); return d && (await flatten(d).then(() => true, () => false)) ? d : null; };
  let doc = file && leaves.every((l, i) => (l.page ?? i) === i) ? await open(file) : null;
  if (doc && doc.getPageCount() !== leaves.length) doc = null;
  if (!doc) {
    doc = await PDFDocument.create();
    const copies = new Map<Leaf, PDFPage>();
    for (const pdf of new Set(leaves.map((l) => l.pdf))) {
      const from = pdf && await open(pdf), mine = leaves.filter((l) => l.pdf === pdf);
      if (from) (await doc.copyPages(from, mine.map((l) => l.page!))).forEach((c, i) => copies.set(mine[i], c));
    }
    for (const l of leaves) {
      if (copies.has(l)) { doc.addPage(copies.get(l)); continue; }
      const page = doc.addPage([(l.w * 72) / 25.4, (l.h * 72) / 25.4]);
      page.drawImage(await doc.embedJpg(await l.picture.arrayBuffer()), { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
    }
  }
  const rgb = (c: string) => (cssRgba(c) ?? [0, 0, 0]).slice(0, 3) as [number, number, number];
  doc.getPages().forEach((page, i) => {
    const { w, h, strokes } = leaves[i];
    if (!strokes.length) return;
    const b = shown(page.getCropBox(), page.getMediaBox()), turn = ((page.getRotation().angle % 360) + 360) % 360, k = (turn % 180 ? b.height : b.width) / w; // points per mm
    const at = ([x, y]: [number, number]): [number, number] => {
      const X = x * k, Y = y * ((turn % 180 ? b.width : b.height) / h);
      return turn === 90 ? [b.x + Y, b.y + X] : turn === 180 ? [b.x + b.width - X, b.y + Y] : turn === 270 ? [b.x + b.width - Y, b.y + b.height - X] : [b.x + X, b.y + b.height - Y];
    };
    page.pushOperators(pushGraphicsState(), setLineCap(1), setLineJoin(1), setStrokingRgbColor(...rgb(ink)));
    for (const s of strokes) {
      const pts = s.pts.length > 1 ? s.pts : [s.pts[0], [s.pts[0][0] + 0.01, s.pts[0][1]] as [number, number]]; // a dot
      if (s.missing) page.pushOperators(pushGraphicsState(), setStrokingRgbColor(...rgb('#d11')));
      page.pushOperators(setLineWidth(s.w * k), ...pts.map((p, j) => (j ? lineTo : moveTo)(...at(p))), stroke());
      if (s.missing) page.pushOperators(popGraphicsState());
    }
    page.pushOperators(popGraphicsState());
  });
  return new Blob([(await doc.save({ updateFieldAppearances: false })) as BlobPart], { type: 'application/pdf' });
}
