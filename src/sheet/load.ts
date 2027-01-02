import { pagesOf, type Word } from '../import/load';
import type { Raster } from '../segmentation/register';
import { detect, type Found, type Rule, type Spot } from './detect';
import { withForm, type Form } from './formular';
import { flatPaper, whiten } from './paper';

export type { Word };

/** Where a page comes from, and for a photo: turned by so many quarters, left as it was taken, or with its edges found as before 2027 (fields set then must still fit). slope: a scan in a PDF, set straight by this much: only its picture is right, not the page in the file. */
export interface Source { file: number; page: number; turn?: number; raw?: boolean; old?: boolean; slope?: number }
/** A page of the worksheet: size in mm, its picture, and what was found on it. words: what is printed on it, none on a photo. */
export interface Sheet { w: number; h: number; picture: Blob; url: string; spots: Spot[]; rules: Rule[]; words: Word[]; busy: (x: number, y: number, w: number, h: number) => boolean; from: Source }

/** ChatGPT takes ten pictures at once, and a worksheet rarely has more. */
export const PAGES_MAX = 10;
export const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
export const jpeg = (c: HTMLCanvasElement, q: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => { c.width = 0; if (b) ok(b); else no(new Error('Das Bild ist zu groß für dieses Gerät.')); }, 'image/jpeg', q));

/** Files named alike but for a number (IMG_0012, IMG_0013) in the order of the numbers: computers hand them over in any order. Others as they were picked. */
export const inOrder = (files: File[]) => (new Set(files.map((f) => f.name.replace(/\d+/g, '#'))).size > 1 ? files : [...files].sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true })));

/** Turned by quarters, clockwise. */
export function quarters(img: Raster, n: number): Raster {
  if (!(n % 4)) return img;
  const { width: W, height: H } = img, from = new Uint32Array(img.data.buffer, img.data.byteOffset, W * H), to = new Uint32Array(W * H), side = n % 2, w = side ? H : W, h = side ? W : H;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [u, v] = n % 4 === 1 ? [H - 1 - y, x] : n % 4 === 2 ? [W - 1 - x, H - 1 - y] : [y, W - 1 - x]; to[v * w + u] = from[y * W + x]; }
  return { data: new Uint8ClampedArray(to.buffer), width: w, height: h };
}

const imageData = (r: Raster) => (r instanceof ImageData ? r : new ImageData(r.data as Uint8ClampedArray<ArrayBuffer>, r.width, r.height));
export function canvasOf(img: ImageData, turn = 0) {
  const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true })!;
  c.width = img.width; c.height = img.height;
  ctx.putImageData(img, 0, 0);
  if (!turn) return c;
  const out = document.createElement('canvas'), o = out.getContext('2d', { willReadFrequently: true })!;
  out.width = img.width; out.height = img.height;
  o.fillStyle = '#fff'; o.fillRect(0, 0, out.width, out.height);
  o.translate(out.width / 2, out.height / 2); o.rotate(-turn); o.drawImage(c, -out.width / 2, -out.height / 2);
  c.width = 0;
  return out;
}

/**
 * Opens a worksheet (PDFs, photos, or both) and looks for the places to write in, one page after the other to spare memory. On a photo the sheet is cut out,
 * set straight and made to look like a scan. want: only these pages, in this order; room: how many pages at most.
 */
export async function loadSheet(files: File[], step: (page: number, read: Sheet[]) => void, { want, room = PAGES_MAX, old }: { want?: Source[]; room?: number; old?: boolean } = {}): Promise<Sheet[]> {
  const out: Sheet[] = [];
  let n = 0;
  try {
    for (const [file, f] of files.entries()) {
      const photo = !isPdf(f), last = want ? Math.max(-1, ...want.filter((q) => q.file === file).map((q) => q.page)) : Infinity;
      let page = -1;
      if (last >= 0) try {
        for await (const { img: taken, pxPerMm, words, form } of pagesOf(f)) {
          const from = want ? want.find((q) => q.file === file && q.page === page + 1) : { file, page: page + 1, ...(old && { old }) };
          page++;
          if (from) {
            if (out.length === room) throw new Error(`Das sind zusammen mehr als ${PAGES_MAX} Seiten. Nimm nur die Seiten, die du brauchst.`);
            step(++n, out);
            await new Promise((ok) => setTimeout(ok)); // the message has to get on screen
            out.push(photo ? await photoSheet(taken, pxPerMm, from) : await pdfSheet(taken, pxPerMm, from, await words().catch(() => []), await form().catch(() => []), !want && !old));
          }
          if (page >= last) break;
        }
      } catch (e) { throw files.length > 1 && (e as Error).constructor === Error && out.length < room ? new Error(`„${f.name}“: ${(e as Error).message}`) : e; }
    }
  } catch (e) { free(out); throw e; }
  if (!out.length) throw new Error('In dieser Datei ist keine Seite.');
  return want ? want.flatMap((q) => out.filter((s) => s.from === q)) : out;
}

async function sheetOf(c: HTMLCanvasElement, found: Found, px: number, from: Source, words: Word[]): Promise<Sheet> {
  const w = c.width / px, h = c.height / px, picture = await jpeg(c, 0.88);
  return { w, h, picture, url: URL.createObjectURL(picture), spots: found.spots, rules: found.rules, words, busy: found.busy, from };
}

/** fresh: opened for the first time. Fields of a sheet begun earlier stay where they were, so its pages lie as they did then. */
function pdfSheet(taken: ImageData, px: number, from: Source, words: Word[], form: Form[], fresh: boolean) {
  const found = detect(taken, px);
  if (fresh && !form.length && (found.grainy || !words.length) && Math.abs(found.slope) > 0.003) from.slope = found.slope; // a copier's PDF is a picture, too
  if (!from.slope) return sheetOf(canvasOf(taken), withForm(found, form), px, from, words);
  const a = Math.atan(from.slope), sin = Math.sin(a), cos = Math.cos(a), mx = taken.width / px / 2, my = taken.height / px / 2, c = canvasOf(taken, a);
  const moved = words.map((t) => { const x = t.x + t.w / 2 - mx, y = t.y + t.h / 2 - my; return { ...t, x: mx + x * cos + y * sin - t.w / 2, y: my + y * cos - x * sin - t.h / 2 }; });
  return sheetOf(c, detect(c.getContext('2d')!.getImageData(0, 0, c.width, c.height), px), px, from, moved);
}

function photoSheet(taken: ImageData, pxPerMm: number, from: Source) {
  const cut = from.raw ? null : flatPaper(taken, from.old), img = imageData(quarters(cut ?? taken, from.turn ?? 0)), px = (pxPerMm * img.width) / taken.width / (img.width > img.height ? 297 / 210 : 1); // the short side is that of A4
  let found = detect(img, px);
  const turn = !from.raw && Math.abs(found.slope) > 0.003 ? Math.atan(found.slope) : 0, scan = from.raw ? null : whiten(img, cut ? 10 : 0);
  if (turn) { const c = canvasOf(img, turn); found = detect(c.getContext('2d')!.getImageData(0, 0, c.width, c.height), px); c.width = 0; } // looked for on the photo itself: fields of a sheet begun earlier stay where they were
  return sheetOf(canvasOf(scan ? imageData(scan) : img, turn), found, px, from, []);
}

export const free = (sheets: Sheet[]) => sheets.forEach((s) => URL.revokeObjectURL(s.url));
