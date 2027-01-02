import { onA4, sheetFile } from '../export/goodnotes';
import { jpeg } from './load';
import type { Leaf } from './pdf';

/** The little picture of the page in GoodNotes' library: the sheet with the answers, 2 px per mm. */
async function thumbnail({ w, h, picture, strokes }: Leaf, ink: string): Promise<Uint8Array> {
  const c = document.createElement('canvas'), ctx = c.getContext('2d')!, { k, x, y } = onA4(w, h), b = await createImageBitmap(picture);
  c.width = 420; c.height = 594;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.setTransform(2 * k, 0, 0, 2 * k, 2 * x, 2 * y);
  ctx.imageSmoothingQuality = 'high'; // else the sheet's thin lines are lost
  ctx.drawImage(b, 0, 0, w, h); b.close();
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const s of strokes) {
    ctx.strokeStyle = s.missing ? '#d11' : ink; ctx.lineWidth = s.w;
    ctx.beginPath(); s.pts.forEach(([a, d], i) => (i ? ctx.lineTo(a, d) : ctx.moveTo(a, d))); if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] + 0.01, s.pts[0][1]);
    ctx.stroke();
  }
  return new Uint8Array(await (await jpeg(c, 0.8)).arrayBuffer());
}

/** The finished sheet for GoodNotes, one file per page like the app's other texts (docs/gn-mehrseitig.md). */
export async function sheetBooks(leaves: Leaf[], ink: string, name: string): Promise<File[]> {
  const out: File[] = [];
  for (const [i, l] of leaves.entries()) {
    const file = await sheetFile(l, new Uint8Array(await l.picture.arrayBuffer()), ink, await thumbnail(l, ink));
    out.push(new File([file as BlobPart], `${name}${leaves.length > 1 ? `-${String(i + 1).padStart(String(leaves.length).length, '0')}` : ''}.goodnotes`, { type: 'application/octet-stream' }));
  }
  return out;
}
