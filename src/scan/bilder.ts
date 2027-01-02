import { isPdf, loadPdfjs } from '../import/load';
import { flatten, type Raster } from '../segmentation/register';

const WIDE = 1800, GAP = 40, HEAD = 70; // px per page; two side by side still fit a canvas of an iPad

/** Which pages share a picture. Free ChatGPT takes about three uploads a day: up to three pages get a picture each and stay easy to read, more go in pairs. */
export const spread = (pages: number): number[][] => {
  const per = pages > 3 ? 2 : 1;
  return Array.from({ length: Math.ceil(pages / per) }, (_, i) => Array.from({ length: Math.min(per, pages - i * per) }, (_, k) => i * per + k + 1));
};

/** What is wrong with a page before an AI has worked on it: '' = can be read. */
export function pageFault(img: Raster, photo: boolean): '' | 'leer' | 'unscharf' | 'zu blass' {
  const flat = flatten(img), { width: W, height: H, data } = flat, hist = new Uint32Array(256), x0 = Math.round(0.08 * W), y0 = Math.round(0.08 * H); // the rim may show the table
  let n = 0;
  for (let y = y0; y < H - y0; y += 2) for (let x = x0; x < W - x0; x += 2) { hist[data[(y * W + x) * 4]]++; n++; }
  let pen = 0;
  for (let s = hist[0]; s < 0.004 * n && pen < 255; s += hist[pen]) pen++;
  if (pen > 205) return 'leer';
  if (!photo) return '';
  if (pen > 165) return 'zu blass';
  // px from paper to ink, along the rows
  const lo = pen + 0.25 * (255 - pen), hi = pen + 0.75 * (255 - pen), runs: number[] = [];
  for (let y = y0; y < H - y0; y += 5) for (let x = x0, from = -1; x < W - x0; x++) {
    const v = data[(y * W + x) * 4];
    if (v > hi) from = x; else if (v < lo && from >= 0) { runs.push(x - from); from = -1; }
  }
  return runs.sort((a, b) => a - b)[runs.length >> 1] > SOFT ? 'unscharf' : '';
}
const SOFT = 3;

/** The chosen pages as pictures for the AI: without an account ChatGPT takes pictures but no PDF. Two pages side by side carry their number. Single photos go as they are. each: a small picture of every page and what is wrong with it. */
export async function pageImages(files: File[], pages: number, each: (nr: number, small: HTMLCanvasElement, fault: string) => void): Promise<File[]> {
  const out: File[] = [], plan = spread(pages);
  let nr = 0, c: HTMLCanvasElement | null = null;
  const add = async (photo: boolean, ratio: number, draw: (c: HTMLCanvasElement, w: number, h: number) => Promise<unknown>) => {
    nr++;
    const group = plan.find((p) => p.includes(nr))!, k = group.indexOf(nr), head = plan[0].length > 1 ? HEAD : 0;
    const h = Math.round(Math.min(3, ratio) * WIDE), one = document.createElement('canvas');
    one.width = WIDE; one.height = h;
    const o = one.getContext('2d', { willReadFrequently: true })!;
    o.fillStyle = '#fff'; o.fillRect(0, 0, WIDE, h);
    await draw(one, WIDE, h);
    const small = document.createElement('canvas');
    small.width = 180; small.height = Math.round((180 * h) / WIDE);
    small.getContext('2d')!.drawImage(one, 0, 0, small.width, small.height);
    each(nr, small, pageFault(o.getImageData(0, 0, WIDE, h), photo));
    await new Promise((ok) => setTimeout(ok)); // the app has to answer to taps meanwhile
    if (!k) { c = document.createElement('canvas'); c.width = group.length * WIDE + (group.length - 1) * GAP; c.height = 0; }
    const x0 = k * (WIDE + GAP), before = c!.height ? c!.getContext('2d')!.getImageData(0, 0, c!.width, c!.height) : null;
    c!.height = Math.max(c!.height, head + h); // empties it
    const x = c!.getContext('2d')!;
    x.fillStyle = '#fff'; x.fillRect(0, 0, c!.width, c!.height);
    if (before) x.putImageData(before, 0, 0);
    x.drawImage(one, x0, head);
    one.width = 0;
    if (head) { x.fillStyle = '#000'; x.font = 'bold 44px sans-serif'; x.fillText(`SEITE ${nr}`, x0 + 30, 52); if (k) x.fillRect(x0 - GAP / 2 - 2, 0, 4, c!.height); }
    if (k < group.length - 1) return;
    const b = await new Promise<Blob | null>((ok) => c!.toBlob(ok, 'image/jpeg', 0.85));
    c!.width = 0;
    if (!b) throw new Error('Das Bild ist zu groß für dieses Gerät.');
    out.push(new File([b], `seite-${group.join('-und-')}.jpg`, { type: 'image/jpeg' }));
  };
  for (const f of files) {
    if (!isPdf(f)) { const b = await createImageBitmap(f); await add(true, b.height / b.width, async (one, w, h) => one.getContext('2d')!.drawImage(b, 0, 0, w, h)); b.close(); continue; }
    const task = (await loadPdfjs()).getDocument({ data: new Uint8Array(await f.arrayBuffer()) });
    try {
      const doc = await task.promise;
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i), size = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: WIDE / size.width });
        await add(false, size.height / size.width, (canvas) => page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise);
        page.cleanup();
      }
    } finally { await task.destroy(); }
  }
  return files.some(isPdf) || pages > 3 ? out : files;
}
