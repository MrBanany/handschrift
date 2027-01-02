// Photos of worksheets made up for the tests: in colour, with the light a desk lamp, a window and the hand holding the phone make.
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import { fitHomography, type Raster } from '../src/segmentation/register';

export interface Snap { w?: number; h?: number; q?: [number, number][]; tint?: [number, number, number]; table?: [number, number, number]; bright?: number; fall?: number; shade?: { deep: number; soft: number }; grain?: number; blur?: number }
export const LAMP: [number, number, number] = [1, 0.9, 0.66];
export const KINDS: Record<string, Snap> = {
  'Lampe, weicher Schatten': { tint: LAMP, shade: { deep: 0.35, soft: 60 } },
  'Schatten mit Kante': { tint: [1, 0.96, 0.86], shade: { deep: 0.45, soft: 9 } },
  'abends, dunkel': { tint: LAMP, bright: 0.5, fall: 0.35, grain: 10 },
  'heller Tisch': { table: [205, 200, 195], tint: [1, 0.97, 0.9], shade: { deep: 0.25, soft: 40 } },
};
const mm = 10; // px of the page

/** A picture as in a school book: sky and hill, sun and house, a yellow and a grey box. */
export const PICTURE = { x: 20, y: 185, w: 170, h: 90 };
export function withPicture(page: Raster): Raster {
  const c = createCanvas(page.width, page.height), x = c.getContext('2d'), i = x.createImageData(page.width, page.height), { x: X, y: Y } = PICTURE;
  i.data.set(page.data); x.putImageData(i, 0, 0);
  const box = (f: string, a: number, b: number, w: number, h: number) => { x.fillStyle = f; x.fillRect((X + a) * mm, (Y + b) * mm, w * mm, h * mm); };
  const sky = x.createLinearGradient(0, Y * mm, 0, (Y + 55) * mm); sky.addColorStop(0, '#3f7fd0'); sky.addColorStop(1, '#cfe4f7');
  x.fillStyle = sky; x.fillRect(X * mm, Y * mm, 90 * mm, 55 * mm);
  x.fillStyle = '#5a9a3c'; x.beginPath(); x.ellipse((X + 45) * mm, (Y + 62) * mm, 45 * mm, 24 * mm, 0, Math.PI, 2 * Math.PI); x.fill(); box('#5a9a3c', 0, 55, 90, 7);
  x.fillStyle = '#f5c518'; x.beginPath(); x.arc((X + 15) * mm, (Y + 14) * mm, 8 * mm, 0, 7); x.fill();
  box('#b8402f', 50, 28, 18, 16); box('#f0e0c0', 55, 33, 5, 6);
  box('#fff3b0', 100, 0, 70, 24); box('#dedede', 100, 30, 70, 24); box('#d9ecd0', 0, 68, 170, 20);
  x.fillStyle = '#111'; x.font = `${4.2 * mm}px Arial`;
  x.fillText('Merke: Wolken bestehen aus', (X + 104) * mm, (Y + 10) * mm); x.fillText('winzigen Wassertropfen.', (X + 104) * mm, (Y + 17) * mm);
  x.fillText('Grauer Kasten mit Text', (X + 104) * mm, (Y + 44) * mm); x.fillText('Landschaft im Sommer, grüner Kasten', (X + 6) * mm, (Y + 80) * mm);
  return x.getImageData(0, 0, c.width, c.height) as unknown as Raster;
}

/** The page lying on a table, photographed at an angle. */
export function snap(page: Raster, o: Snap = {}): Canvas {
  const W = o.w ?? 2100, H = o.h ?? 2800, z = W / 2100, q = o.q ?? [[150, 130], [1985, 95], [2030, 2690], [95, 2650]].map(([a, b]): [number, number] => [a * z, b * z]);
  const T = fitHomography(q, [[0, 0], [page.width, 0], [page.width, page.height], [0, page.height]]), c = createCanvas(W, H), x = c.getContext('2d'), img = x.createImageData(W, H), { tint = [1, 1, 1], table = [96, 66, 44], bright = 0.9, fall = 0.18, shade, grain = 5 } = o;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, D = page.data, r = page.width * 4, step = [0, 4, -4, r, -r];
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
    const k = T[6] * u + T[7] * v + T[8], a = (T[0] * u + T[1] * v + T[2]) / k, b = (T[3] * u + T[4] * v + T[5]) / k, on = a >= 1 && b >= 1 && a < page.width - 2 && b < page.height - 2, i = (Math.max(1, b | 0) * page.width + Math.max(1, a | 0)) * 4, at = (v * W + u) * 4;
    const light = bright * (1 - fall * (u / W) * 0.6 - fall * (v / H) * 0.4) * (shade ? 1 - shade.deep / (1 + Math.exp((1500 * z - u - 0.35 * v) / (-shade.soft * z))) : 1), n = (rnd() + rnd() + rnd() - 1.5) * 1.4 * grain;
    for (let s = 0; s < 3; s++) img.data[at + s] = (on ? step.reduce((t, d) => t + D[i + d + s], 0) / 5 : table[s]) * light * tint[s] + n + (rnd() - 0.5) * grain + 4;
    img.data[at + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return c;
}

/** As the app gets it: through JPEG, and 2100 px wide. */
export async function shot(c: Canvas): Promise<Raster> {
  const b = await loadImage(c.toBuffer('image/jpeg', 80)), H = Math.round((2100 * b.height) / b.width), d = createCanvas(2100, H), x = d.getContext('2d');
  x.drawImage(b, 0, 0, 2100, H);
  return x.getImageData(0, 0, 2100, H) as unknown as Raster;
}
export function png(img: Raster) {
  const c = createCanvas(img.width, img.height), x = c.getContext('2d'), i = x.createImageData(img.width, img.height);
  i.data.set(img.data); x.putImageData(i, 0, 0);
  return c.toBuffer('image/png');
}
