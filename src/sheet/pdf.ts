import type { InkStroke } from '../export/goodnotes';
import { cssRgba } from '../export/goodnotes';

/** A page as shown: its size in mm, its picture, and the handwriting on it (mm from the top left). */
export interface Leaf { w: number; h: number; picture: Blob; strokes: InkStroke[] }

/**
 * The worksheet with the handwriting on it as pen lines. A PDF stays as it is (text, drawings, page size), only the lines are added;
 * a photo, or a PDF that may not be changed (encrypted), becomes its picture.
 */
export async function sheetPdf(file: Blob | null, leaves: Leaf[], ink: string): Promise<Blob> {
  const { PDFDocument, moveTo, lineTo, stroke, setLineWidth, setLineCap, setLineJoin, setStrokingRgbColor, pushGraphicsState, popGraphicsState } = await import('pdf-lib');
  let doc = file && await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false }).catch(() => null);
  if (doc && doc.getPageCount() !== leaves.length) doc = null;
  if (!doc) {
    doc = await PDFDocument.create();
    for (const l of leaves) {
      const page = doc.addPage([(l.w * 72) / 25.4, (l.h * 72) / 25.4]);
      page.drawImage(await doc.embedJpg(await l.picture.arrayBuffer()), { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
    }
  }
  const rgb = (c: string) => (cssRgba(c) ?? [0, 0, 0]).slice(0, 3) as [number, number, number];
  doc.getPages().forEach((page, i) => {
    const { w, h, strokes } = leaves[i];
    if (!strokes.length) return;
    const b = page.getCropBox(), turn = ((page.getRotation().angle % 360) + 360) % 360, k = (turn % 180 ? b.height : b.width) / w; // points per mm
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
  return new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' });
}
