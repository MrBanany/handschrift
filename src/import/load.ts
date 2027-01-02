import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { MM, PAGE } from '../template/layout';
import type { PDFPageProxy, PageViewport } from 'pdfjs-dist';
import { strokesOf, type PenStroke } from './ink';
import { formOf, type Form } from '../sheet/formular';

/** Large and only needed for PDFs: fetched on its own, so the app itself starts sooner. */
export async function loadPdfjs() {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  return pdfjs;
}

const MAX_TALL = 3; // tallest accepted picture, in page widths (A4 is 1.41)
/** Pixels per page for finding letters in ordinary notes, where they are half as big as in the template: 14 px/mm on A4. iPads refuse a canvas above 16.7 million. */
const FINE = 12_500_000;

function canvasOf(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  return { c, ctx };
}

interface Sheet { page: PDFPageProxy; viewport: PageViewport; pxPerMm: number; of: number }
const A4 = PAGE.w * MM, widthFor = (tall: number, area: number) => (area ? Math.round(Math.sqrt(area / tall)) : A4);
export const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/** The pages of a PDF, one at a time to spare memory. area: how many pixels a picture of a page will have; 0 = ~2100 px wide. */
async function* sheetsOf(file: File, area: number): AsyncGenerator<Sheet> {
  const task = (await loadPdfjs()).getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise.catch((e: Error) => {
    throw new Error(e.name === 'PasswordException' ? 'Die PDF ist passwortgeschützt – bitte ohne Passwort exportieren.' : 'Die Datei lässt sich nicht als PDF lesen (beschädigt oder keine PDF).');
  });
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const { width: widthPt, height: heightPt } = page.getViewport({ scale: 1 }), W = widthFor(heightPt / widthPt, area);
      const viewport = page.getViewport({ scale: W / widthPt });
      // a poster or a very long strip would need gigabytes
      if (viewport.height > MAX_TALL * W) throw new Error(`Seite ${i} hat kein Seitenformat wie DIN A4 (zu lang oder zu breit).`);
      yield { page, viewport, pxPerMm: W / ((widthPt * 25.4) / 72), of: doc.numPages };
      page.cleanup();
    }
  } finally { await task.destroy(); }
}

async function paint(page: PDFPageProxy, viewport: PageViewport): Promise<ImageData> {
  const { c, ctx } = canvasOf(Math.round(viewport.width), Math.round(viewport.height));
  await page.render({ canvas: c, canvasContext: ctx, viewport }).promise;
  const img = ctx.getImageData(0, 0, c.width, c.height);
  c.width = 0;
  return img;
}

async function picture(file: File, area: number): Promise<{ img: ImageData; pxPerMm: number }> {
  // decoded straight at page width where the browser can: a 12-megapixel photo then never exists at full size
  const bmp = await createImageBitmap(file, { resizeWidth: area ? 2 * A4 : A4, resizeQuality: 'high' }).catch(() => createImageBitmap(file)).catch(() => {
    throw new Error(/\.hei[cf]$/i.test(file.name) ? 'Dieses Foto ist im Format HEIC, das kann dieser Browser nicht öffnen. Mach einen Screenshot davon oder speichere es als JPG.' : 'Das Bild lässt sich nicht lesen. Bitte als JPG oder PNG aufnehmen oder als PDF exportieren.');
  });
  const W = widthFor(bmp.height / bmp.width, area), s = W / bmp.width;
  if (bmp.height * s > MAX_TALL * W) { bmp.close(); throw new Error('Das Bild ist viel länger als breit – bitte nur eine Seite der Vorlage fotografieren.'); }
  const { c, ctx } = canvasOf(W, Math.round(bmp.height * s));
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const img = ctx.getImageData(0, 0, c.width, c.height);
  c.width = 0;
  return { img, pxPerMm: W / PAGE.w };
}

/** A printed word: mm from the top left of the page. h is the size of its letters, they stand at y + 0.8 h. */
export interface Word { x: number; y: number; w: number; h: number; s: string }

/** The words in the text of a PDF page. Text that runs up or down the page is left out. */
export async function wordsOf(page: PDFPageProxy): Promise<Word[]> {
  const { items } = await page.getTextContent(), [a, b, c, d, e, f] = page.getViewport({ scale: 25.4 / 72 }).transform, out: Word[] = [];
  const wide = (s: string) => [...s].reduce((n, q) => n + (/[iljtfrI.,:;!'|()\[\] ]/.test(q) ? 0.5 : /[mwMW—…]/.test(q) ? 1.5 : /[A-ZÄÖÜ]/.test(q) ? 1.25 : 1), 0);
  for (const t of items) {
    if (!('str' in t) || !t.str.trim()) continue;
    const [p, q, r, s, x, y] = t.transform as number[], dx = a * p + c * q, dy = b * p + d * q, h = Math.hypot(a * r + c * s, b * r + d * s);
    if (dx <= 0 || Math.abs(dy) > 0.2 * dx || !h) continue;
    const x0 = a * x + c * y + e, y0 = b * x + d * y + f, mm = (t.width * 25.4) / 72 / wide(t.str);
    // the file says how long a whole piece of text is, not where its words are
    for (const m of t.str.matchAll(/_{3,}|[.…]{3,}|(?:(?!_{3}|[.…]{3})\S)+/g)) out.push({ x: x0 + wide(t.str.slice(0, m.index)) * mm, y: y0 - 0.8 * h, w: wide(m[0]) * mm, h, s: m[0] });
  }
  return out;
}

/** Render each page of a PDF (or a single image) ~2100 px wide. pxPerMm is exact for PDFs; images are assumed to be A4 wide. words: what is printed on the page, as far as the file says. form: its form fields. ink: its pen strokes. */
export async function* pagesOf(file: File): AsyncGenerator<{ img: ImageData; pxPerMm: number; words(): Promise<Word[]>; form(): Promise<Form[]>; ink(): Promise<PenStroke[]> }> {
  if (isPdf(file)) for await (const { page, viewport, pxPerMm } of sheetsOf(file, 0)) yield { img: await paint(page, viewport), pxPerMm, words: () => wordsOf(page), form: () => formOf(page), ink: () => strokesOf(page, viewport) };
  else yield { ...await picture(file, FINE), words: async () => [], form: async () => [], ink: async () => [] }; // the page seldom fills the photo: at the width of a page its letters would be too coarse
}

/** A page of notes. Reading the pen strokes and painting the picture both take time, so only what is asked for is done, before the next page. */
export interface Note { size: { width: number; height: number }; pxPerMm: number; of: number; photo: boolean; ink(): Promise<PenStroke[]>; img(): Promise<ImageData> }

/** The pages of a PDF or image with ordinary notes, finer than those of the template. of: how many pages the file has. */
export async function* notesOf(file: File): AsyncGenerator<Note> {
  if (isPdf(file)) for await (const { page, viewport, pxPerMm, of } of sheetsOf(file, FINE)) {
    yield { size: { width: Math.round(viewport.width), height: Math.round(viewport.height) }, pxPerMm, of, photo: false, ink: () => strokesOf(page, viewport), img: () => paint(page, viewport) };
  } else {
    const { img, pxPerMm } = await picture(file, FINE);
    yield { size: img, pxPerMm, of: 1, photo: true, ink: async () => [], img: async () => img };
  }
}
