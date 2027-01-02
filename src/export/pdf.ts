import { deflate } from './goodnotes';
import { forEachPage } from './pages';

const PT_PER_MM = 72 / 25.4;

/**
 * Rendered pages (paper and ink in one picture each, page by page) as a PDF with the exact page size, for importing into GoodNotes.
 * No hidden text layer: GoodNotes would let you select and copy typed letters instead of the handwriting.
 * The pixels go in directly, packed by the browser: pdf-lib's embedPng unpacks and repacks every PNG in JavaScript (3 s a page on a tablet, frozen).
 * photo: the paper is a photo, whose grain packs badly (15 MB a page): as JPEG instead.
 */
export async function toPdf(count: number, draw: (i: number) => HTMLCanvasElement, wMm: number, hMm: number, photo = false): Promise<Blob> {
  const { PDFDocument, concatTransformationMatrix, drawObject, popGraphicsState, pushGraphicsState } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  await forEachPage(count, draw, async (c) => {
    if (photo) {
      const jpg = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Das Bild ist zu groß für dieses Gerät.'))), 'image/jpeg', 0.88));
      const page = doc.addPage([wMm * PT_PER_MM, hMm * PT_PER_MM]);
      return page.drawImage(await doc.embedJpg(await jpg.arrayBuffer()), { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
    }
    const W = c.width, H = c.height, px = c.getContext('2d')!.getImageData(0, 0, W, H).data, rgb = new Uint8Array(3 * W * H);
    for (let i = 0, k = 0; i < px.length; i += 4) {
      const a = px[i + 3] / 255, white = 255 * (1 - a); // paper "Ohne" is see-through, which reads as black: the page is white there
      rgb[k++] = px[i] * a + white; rgb[k++] = px[i + 1] * a + white; rgb[k++] = px[i + 2] * a + white;
    }
    const dict = { Type: 'XObject', Subtype: 'Image', Width: W, Height: H, ColorSpace: 'DeviceRGB', BitsPerComponent: 8 };
    const z = await deflate(rgb, 'deflate');
    const image = doc.context.register(z ? doc.context.stream(z, { ...dict, Filter: 'FlateDecode' }) : doc.context.flateStream(rgb, dict));
    const page = doc.addPage([wMm * PT_PER_MM, hMm * PT_PER_MM]);
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(page.getWidth(), 0, 0, page.getHeight(), 0, 0), drawObject(page.node.newXObject('Image', image)), popGraphicsState());
  });
  return new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' });
}
