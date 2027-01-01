import { pagesOf } from '../import/load';
import { detect, type Rule, type Spot } from './detect';
import { flatPaper } from './paper';

/** A page of the worksheet: size in mm, its picture, and what was found on it. */
export interface Sheet { w: number; h: number; picture: Blob; url: string; spots: Spot[]; rules: Rule[]; busy: (x: number, y: number, w: number, h: number) => boolean }

/** ChatGPT takes ten pictures at once, and a worksheet rarely has more. */
export const PAGES_MAX = 10;
export const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
export const jpeg = (c: HTMLCanvasElement, q: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => { c.width = 0; if (b) ok(b); else no(new Error('Das Bild ist zu groß für dieses Gerät.')); }, 'image/jpeg', q));

function canvasOf(img: ImageData, turn = 0) {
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

/** Opens a worksheet (PDF or photo) and looks for the places to write in, page by page. On a photo the sheet is cut out and set straight. */
export async function loadSheet(file: File, step: (page: number) => void): Promise<Sheet[]> {
  const out: Sheet[] = [], photo = !isPdf(file);
  try {
    for await (const { img: taken, pxPerMm } of pagesOf(file)) {
      if (out.length === PAGES_MAX) throw new Error(`Das Blatt hat mehr als ${PAGES_MAX} Seiten. Nimm nur die Seiten, die du brauchst.`);
      step(out.length + 1);
      await new Promise((ok) => setTimeout(ok)); // the message has to get on screen
      const flat = photo && flatPaper(taken), img = flat ? new ImageData(flat.data as Uint8ClampedArray<ArrayBuffer>, flat.width, flat.height) : taken;
      const px = photo && img.width > img.height ? (pxPerMm * 210) / 297 : pxPerMm; // a photo taken sideways is A4 across
      let found = detect(img, px), c = canvasOf(img, 0);
      if (photo && Math.abs(found.slope) > 0.003) {
        c.width = 0;
        c = canvasOf(img, Math.atan(found.slope));
        found = detect(c.getContext('2d')!.getImageData(0, 0, c.width, c.height), px);
      }
      const picture = await jpeg(c, 0.88);
      out.push({ w: img.width / px, h: img.height / px, picture, url: URL.createObjectURL(picture), spots: found.spots, rules: found.rules, busy: found.busy });
    }
  } catch (e) { free(out); throw e; }
  if (!out.length) throw new Error('In dieser Datei ist keine Seite.');
  return out;
}

export const free = (sheets: Sheet[]) => sheets.forEach((s) => URL.revokeObjectURL(s.url));
