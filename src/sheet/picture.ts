import type { Spot } from './detect';
import { jpeg, type Sheet } from './load';
import { isTick } from './place';

/** What a picture for the AI needs to know of a field. */
export interface Marked extends Spot { nr: number; page: number }

const BLUE = '#3550c8';
const meet = (x: number, y: number, w: number, h: number, q: Spot, m = 0) => x < q.x + q.w + m && x + w > q.x - m && y < q.y + q.h + m && y + h > q.y - m;

/** Numbers the fields in their order. top: the highest number an AI has been given, 0 for none yet. After that numbers stay, and a new field never gets one that was used: an answer may still come for it. */
export const numberFields = (fields: { nr: number }[], top: number) => fields.forEach((f, i) => { if (!top) f.nr = i + 1; else f.nr ||= Math.max(top, ...fields.map((q) => q.nr)) + 1; });

/** Small boxes that touch are for letters (a word to find, a crossword), not to tick. */
export const inRow = (f: Spot, all: Spot[]) => !f.rows && all.some((q) => q !== f && !q.rows && Math.abs(q.h - f.h) < 1 && meet(f.x, f.y, f.w, f.h, q, 1.2));

/**
 * Where a field's number goes (mm): into the field itself, smaller if it has to be. Only for a box to tick beside it, where nothing is printed and no
 * other field is near: a number in or next to the wrong box shifts all answers. size: how much bigger than 3.6 mm, k: how big it became.
 */
export function labelSpot(f: Spot, nr: number, busy: Sheet['busy'], size = 1, all: Spot[] = []) {
  const w1 = 1.6 + 1.9 * String(nr).length, h1 = 3.6, row = f.rows ? f.h / f.rows : f.h, w = w1 * size, h = h1 * size;
  if (isTick(f) && !inRow(f, all)) {
    const mx = f.x + f.w / 2 - w / 2, my = f.y + f.h / 2 - h / 2, beside = [[f.x - w - 0.7, my], [f.x + f.w + 0.7, my], [mx, f.y - h - 0.7], [mx, f.y + f.h + 0.7]];
    const at = beside.find(([x, y]) => !busy(x, y, w, h) && !all.some((q) => q !== f && meet(x, y, w, h, q, 1.2)));
    if (at) return { x: at[0], y: at[1], w, h };
  }
  const k = Math.min(size, (f.w - 0.6) / w1, (row - 0.6) / h1), W = w1 * k, H = h1 * k, x0 = f.x + 0.4, x1 = f.x + f.w - W - 0.3, y0 = f.y + 0.3, y1 = f.y + row - H - (f.rows ? 0.5 : 0.3);
  const [x, y] = (f.rows ? [[x0, y1]] : [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]).find(([x, y]) => !busy(x, y, W, H)) ?? [x0, f.rows ? y1 : y0]; // crosswords have printed numbers of their own in a corner
  return { x, y: Math.max(f.y, y), w: W, h: H };
}

/** The pages with the numbers on them. */
export async function numbered(sheets: Sheet[], fields: Marked[]): Promise<Blob[]> {
  const out: Blob[] = [];
  for (const [p, s] of sheets.entries()) {
    const b = await createImageBitmap(s.picture), W = Math.min(b.width, 1600), k = W / s.w, c = document.createElement('canvas'), ctx = c.getContext('2d')!, mine = fields.filter((q) => q.page === p);
    c.width = W; c.height = Math.round(k * s.h);
    ctx.drawImage(b, 0, 0, c.width, c.height); b.close();
    ctx.textAlign = 'center';
    for (const f of mine) { ctx.fillStyle = 'rgba(53,80,200,.12)'; ctx.fillRect(f.x * k, f.y * k, f.w * k, f.h * k); }
    for (const f of mine) {
      const l = labelSpot(f, f.nr, s.busy, 1, mine);
      ctx.fillStyle = BLUE; ctx.beginPath(); ctx.roundRect(l.x * k, l.y * k, l.w * k, l.h * k, 0.28 * l.h * k); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `600 ${0.8 * l.h * k}px system-ui, sans-serif`; ctx.fillText(String(f.nr), (l.x + l.w / 2) * k, (l.y + 0.79 * l.h) * k);
    }
    out.push(await jpeg(c, 0.85));
  }
  return out;
}

const SIZE = 27, LINE = 36, EDGE = 50; // px of the prompt in the picture, about 10 pt on A4
const AREA = 16e6; // an iPad gives no picture of a canvas above 16.7 million px (as in import/load.ts)
/** Writes the prompt at x, y; dry: only measures. Returns where it ends. */
function write(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, dry: boolean) {
  for (const para of text.split('\n')) {
    ctx.font = `${/^[A-ZÄÖÜ]{5,}$/.test(para) ? 700 : 400} ${SIZE}px Arial, system-ui, sans-serif`;
    const hang = para.startsWith('- ') ? ctx.measureText('- ').width : 0;
    let line = '', in_ = 0;
    const put = () => { y += line ? LINE : LINE / 2; if (!dry) ctx.fillText(line, x + in_, y); in_ = hang; };
    for (const word of para.split(' ')) { const more = line ? `${line} ${word}` : word; if (line && ctx.measureText(more).width > w - hang) { put(); line = word; } else line = more; }
    put();
  }
  return y;
}

/** One picture: the prompt on the left, the page beside it, the way a chat read it best (2027-01-02). Further pages are pictures of their own. */
export async function packPictures(pages: Blob[], prompt: string): Promise<File[]> {
  const b = await createImageBitmap(pages[0]), c = document.createElement('canvas'), ctx = c.getContext('2d')!;
  let w = 1200; // wider for a long prompt, so that the picture stays wide and the page is not shrunk
  while (w < 2400 && write(ctx, prompt, EDGE, EDGE / 2, w, true) + EDGE > Math.max(b.height, 2000)) w += 100;
  const left = w + 2 * EDGE;
  const W = left + b.width, H = Math.ceil(Math.max(b.height, write(ctx, prompt, EDGE, EDGE / 2, w, true) + EDGE)), k = Math.min(1, Math.sqrt(AREA / (W * H))); // k: very many fields, all a little smaller
  c.width = Math.floor(k * W); c.height = Math.floor(k * H);
  ctx.scale(k, k);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#111'; write(ctx, prompt, EDGE, EDGE / 2, w, false); ctx.fillRect(left - 8, 0, 8, H);
  ctx.drawImage(b, left, 0); b.close();
  return [await jpeg(c, 0.88), ...pages.slice(1)].map((q, i, all) => new File([q], `Arbeitsblatt für die KI${all.length > 1 ? ` ${i + 1}` : ''}.jpg`, { type: 'image/jpeg' }));
}
