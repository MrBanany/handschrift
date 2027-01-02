import type { Straight } from './sheet/detect';

/** The user's own paper (a page of an exercise book, letter paper). All in mm from the top left: where the first and the last line of writing stand, how far apart, and between which edges. */
export interface Ruling { first: number; last: number; pitch: number; left: number; right: number; kind: 'lined' | 'grid' | 'blank' }
export interface Papier extends Ruling { w: number; h: number; bild: Blob; at: number }

const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];

/** Long lines as single numbers: the pieces of a line that is broken somewhere are put together, short ones (a word, a drawing) left out. */
function long(lines: Straight['across'], least: number) {
  const rows: { at: number; len: number; a: number; b: number }[] = [];
  for (const s of [...lines].sort((p, q) => p.at - q.at)) {
    const r = rows[rows.length - 1], len = s.b - s.a;
    if (r && s.at - r.at < 1) { r.at = (r.at * r.len + s.at * len) / (r.len + len); r.len += len; r.a = Math.min(r.a, s.a); r.b = Math.max(r.b, s.b); } else rows.push({ at: s.at, len, a: s.a, b: s.b });
  }
  return rows.filter((r) => r.len >= least);
}

/** The longest row of evenly spaced lines; one that was not seen in between does no harm. null: fewer than four. */
export function even(ys: number[]): { from: number; pitch: number; n: number } | null {
  const gaps = ys.slice(1).map((y, i) => y - ys[i]);
  if (gaps.length < 3) return null;
  const p = middle(gaps);
  let best: [number, number][] = [], run: [number, number][] = [];
  for (const y of ys) {
    const last = run[run.length - 1], steps = last ? (y - last[1]) / p : 0, k = Math.round(steps);
    if (last && k === 0) continue; // a double line
    if (last && k <= 3 && Math.abs(steps - k) < 0.18 * k) run.push([last[0] + k, y]); else run = [[0, y]];
    if (run.length > best.length) best = run;
  }
  const n = best.length;
  if (n < 4) return null;
  const mk = best.reduce((s, [k]) => s + k, 0) / n, my = best.reduce((s, [, y]) => s + y, 0) / n;
  const pitch = best.reduce((s, [k, y]) => s + (k - mk) * (y - my), 0) / best.reduce((s, [k]) => s + (k - mk) ** 2, 0);
  return { from: my - mk * pitch, pitch, n: best[n - 1][0] + 1 };
}

/** Where to write on this paper. Without lines: the largest free part of the page, one line every 8.7 mm. */
export function ruling(s: Straight, w: number, h: number): Ruling {
  const across = long(s.across, 0.45 * w), rows = even(across.map((r) => r.at));
  if (!rows) {
    let top = 30, end = h - 20, most = 40;
    for (let y = 8, a = 8; y <= h - 8; y++) {
      if (y < h - 8 && !s.busy(12, y, w - 24, 1)) continue;
      if (y - a > most) { most = y - a; top = a; end = y; }
      a = y + 1;
    }
    return { first: Math.max(20, top) + 14, last: end - 6, pitch: 8.7, left: Math.min(20, w / 8), right: w - Math.min(20, w / 8), kind: 'blank' };
  }
  const down = long(s.down, 0.45 * h), cols = even(down.map((r) => r.at)), grid = !!cols && Math.abs(cols.pitch - rows.pitch) < 0.2 * rows.pitch;
  const k = rows.pitch < 6.2 ? 2 : 1, pitch = k * rows.pitch, x0 = middle(across.map((r) => r.a)), x1 = middle(across.map((r) => r.b));
  let first = rows.from + (grid ? k * rows.pitch : 0); // squares: the first line of writing needs its squares above it
  while (first < 12) first += rows.pitch;
  const end = Math.min(rows.from + (rows.n - 1) * rows.pitch, h - 7), last = first + Math.floor((end - first) / pitch + 0.01) * pitch;
  let left = Math.max(x0 + 1.5, 12), right = Math.min(x1 - 1.5, w - 10);
  if (grid) left = cols.from + Math.ceil((left - cols.from) / cols.pitch) * cols.pitch; // drawn axes lie on the squares
  else for (const { at } of down) { // the line of the correction margin
    if (at > 8 && at < 0.35 * w) left = Math.max(left, at + 2.5);
    if (at < w - 8 && at > 0.65 * w) right = Math.min(right, at - 2.5);
  }
  return { first, last, pitch, left, right, kind: grid ? 'grid' : 'lined' };
}

const M = 10;
/** How to lay the text out for this paper: on a page just as large as the part to write on, moved to its place afterwards (dx, dy). */
export function paperFrame(p: Ruling) {
  const dy = p.first - M - p.pitch, last = Math.max(p.last, p.first + 2 * p.pitch), right = Math.max(p.right, p.left + 40);
  return { lineH: p.pitch, margin: M, pageW: right - p.left + 2 * M, pageH: last - dy + M + 0.1, dx: p.left - M, dy };
}

/** A cut out sheet without its outermost 1.5 mm, where the table still shows; still taken as A4. */
function inner(img: ImageData) {
  const c = document.createElement('canvas'), ctx = c.getContext('2d')!, e = Math.round(Math.min(img.width, img.height) / 140);
  c.width = img.width; c.height = img.height;
  ctx.putImageData(img, 0, 0);
  const out = ctx.getImageData(e, e, img.width - 2 * e, img.height - 2 * e);
  c.width = 0;
  return out;
}

/** A photo or the first page of a PDF as paper: cut out, set straight, made smaller. */
export async function readPaper(file: File): Promise<Papier> {
  const [{ pagesOf }, { flatPaper }, { straight }, { canvasOf, isPdf, jpeg }] = await Promise.all([import('./import/load'), import('./sheet/paper'), import('./sheet/detect'), import('./sheet/load')]);
  for await (const { img: taken, pxPerMm } of pagesOf(file)) {
    const photo = !isPdf(file), flat = photo && flatPaper(taken), img = flat ? inner(new ImageData(flat.data as Uint8ClampedArray<ArrayBuffer>, flat.width, flat.height)) : taken;
    const px = photo ? img.width / (img.width > img.height ? 297 : 210) : pxPerMm, w = img.width / px, h = img.height / px;
    let found = straight(img, px), c = canvasOf(img);
    if (photo && Math.abs(found.slope) > 0.002) {
      c.width = 0;
      c = canvasOf(img, Math.atan(found.slope));
      found = straight(c.getContext('2d')!.getImageData(0, 0, c.width, c.height), px);
    }
    const small = document.createElement('canvas'), k = Math.min(1, 1700 / Math.max(1, Math.min(c.width, c.height)));
    small.width = Math.round(c.width * k); small.height = Math.round(c.height * k);
    const ctx = small.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(c, 0, 0, small.width, small.height);
    c.width = 0;
    return { ...ruling(found, w, h), w, h, bild: await jpeg(small, 0.85), at: Date.now() };
  }
  throw new Error('In dieser Datei ist keine Seite.');
}

// One paper, in a database of its own: no upgrade of the one that holds the handwritings.
function store<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const no = (e: DOMException | null) => reject(new Error(e?.name === 'QuotaExceededError' ? 'Der Speicher ist voll. Dein Papier wurde nicht gespeichert.' : 'Dein Papier ließ sich nicht speichern.'));
    const open = indexedDB.open('handschrift-papier', 1);
    open.onupgradeneeded = () => { open.result.createObjectStore('papier'); };
    open.onerror = () => no(open.error);
    open.onsuccess = () => {
      const d = open.result, t = d.transaction('papier', mode), req = fn(t.objectStore('papier'));
      t.oncomplete = () => { d.close(); resolve(req.result); };
      t.onerror = t.onabort = () => { d.close(); no(t.error); };
    };
  });
}
export const savePaper = (p: Papier) => store('readwrite', (s) => s.put(p, 'eins'));
export const loadPaper = (): Promise<Papier | undefined> => store('readonly', (s) => s.get('eins'));
export const dropPaper = () => store('readwrite', (s) => s.delete('eins'));

type Slide = [name: string, min: number, max: number, step: number, get: (p: Papier) => number, set: (p: Papier, v: number) => void];
const SLIDES: (p: Papier) => Slide[] = (p) => [
  ['Erste Linie', 5, p.h / 2, 0.25, (q) => q.first, (q, v) => { q.first = v; }],
  ['Abstand', 5, 20, 0.05, (q) => q.pitch, (q, v) => { q.pitch = v; }],
  ['Letzte Linie', p.h / 2, p.h - 3, 0.5, (q) => q.last, (q, v) => { q.last = v; }],
  ['Rand links', 2, p.w / 2, 0.5, (q) => q.left, (q, v) => { q.left = v; }],
  ['Rand rechts', 2, p.w / 2, 0.5, (q) => q.w - q.right, (q, v) => { q.right = q.w - v; }],
];
function el<K extends keyof HTMLElementTagNameMap>(tag: K, o: object = {}, ...kids: (Node | string)[]) { const e = Object.assign(document.createElement(tag), o) as HTMLElementTagNameMap[K]; e.append(...kids); return e; }

/** The part of the settings that belongs to the own paper: choose a picture, see where the lines were found, move them, delete it. */
export function paperPanel(box: HTMLElement, p: Papier | null, url: string, on: { take(f: File): void; change(p: Papier): void; drop(): void }) {
  const file = el('input', { type: 'file', accept: 'application/pdf,image/png,image/jpeg' });
  file.onchange = () => { const f = file.files?.[0]; file.value = ''; if (f) on.take(f); };
  const pick = el('label', { className: p ? 'button' : 'button primary' }, p ? 'Anderes Bild' : 'Foto oder PDF wählen', file);
  if (!p) return box.replaceChildren(el('p', { className: 'muted small' }, 'Fotografier eine leere Seite gerade von oben, so dass alle vier Ecken zu sehen sind. Von einer PDF gilt die erste Seite. Das Bild bleibt auf diesem Gerät.'), pick);
  const now = { ...p }, lines = el('div', { className: 'eigen-bild' });
  const draw = () => {
    const ys: number[] = [];
    for (let y = now.first; y <= now.last + 0.1; y += now.pitch) ys.push(y);
    lines.innerHTML = `<svg viewBox="0 0 ${now.w} ${now.h}" role="img" aria-label="Dein Papier mit den Schreiblinien"><image href="${url}" width="${now.w}" height="${now.h}" preserveAspectRatio="none"/><path d="${ys.map((y) => `M${now.left} ${y}H${now.right}`).join('')}"/></svg>`;
  };
  draw();
  const slides = SLIDES(p).map(([name, min, max, step, get, set]) => {
    const out = el('output'), input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step) }), say = () => { out.value = `${get(now).toFixed(1).replace('.', ',')} mm`; };
    input.value = String(get(now)); say();
    input.oninput = () => { set(now, Number(input.value)); say(); draw(); };
    input.onchange = () => on.change({ ...now });
    return el('label', { className: 'field' }, el('span', {}, name), input, out);
  });
  const drop = el('button', { type: 'button', className: 'link danger', textContent: 'Löschen' });
  drop.onclick = on.drop;
  const more = el('details', { className: 'more', open: !!box.querySelector('details')?.open }, el('summary', {}, 'Linien nachstellen'), ...slides);
  box.replaceChildren(lines, el('p', { className: 'muted small' }, 'Auf den blauen Linien steht dein Text. Das Bild bleibt auf diesem Gerät.'), el('div', { className: 'row' }, pick, drop), more);
}
