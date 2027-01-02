import type { DrawOpts } from '../renderer/draw';
import type { Page, Settings } from '../renderer/layout';
import type { InkStroke } from './goodnotes';
import { shareFiles } from './png';

// "Als Video": the first lines of the text being written, stroke by stroke, 1080 x 1920. Recorded on the device, nothing is uploaded.

const W = 72, H = 128, PX = 15, M = 5, LINES = 7, HOLD = 2; // video page in mm (x 12 = 1080 x 1920), seconds the finished sheet stays

/** Layout for the video: a narrow page, so the letters are large on a phone, and only as many lines as stay a short video. */
export const filmSet = <S extends Settings>(s: S) => ({ ...s, pageW: W, pageH: 2 * M + LINES * s.lineH, margin: M, dx: 0, dy: 0 });

/** The first of these the browser can record; MP4 first, as Safari and TikTok want it. '' = no video here. */
export function filmType(): string {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return '';
  return ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
}

type Pt = InkStroke['pts'][number];
const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// A scan knows no pen direction: a line starts at its upper left end, and a character's lines go from left to right.
const forward = (s: InkStroke): InkStroke => {
  const a = s.pts[0], b = s.pts[s.pts.length - 1];
  return a[0] + a[1] <= b[0] + b[1] ? s : { ...s, pts: [...s.pts].reverse() };
};
const left = (s: InkStroke) => Math.min(...s.pts.map((p) => p[0]));

/**
 * inkStrokes gives highlighter, letters, joins, missing boxes; `sizes`: how many lines each character has. Written order: character by character,
 * each join right after the stroke it leaves from, the highlighter last (drawn with "multiply", so it may come after the writing).
 */
export function writeOrder(all: InkStroke[], page: Pick<Page, 'marks' | 'connectors' | 'missing'>, sizes: number[]): InkStroke[] {
  const end = all.length - page.missing.length, joins = all.slice(end - page.connectors.length, end);
  let at = page.marks.length;
  const letters = sizes.flatMap((n) => all.slice(at, at += n).map(forward).sort((a, b) => left(a) - left(b)));
  const after: InkStroke[][] = letters.map(() => []);
  for (const j of joins) {
    let best = -1, d = Infinity;
    letters.forEach((s, i) => { for (const p of s.pts) { const n = dist(p, j.pts[0]); if (n < d) { d = n; best = i; } } });
    if (best >= 0) after[best].push(j);
  }
  return [...letters.flatMap((s, i) => [s, ...after[i]]), ...all.slice(end), ...all.slice(0, page.marks.length)];
}

/** When each stroke starts and how long it takes, in "mm of pen travel"; `seconds` is the writing time: longer texts are written faster. */
export function timeline(strokes: InkStroke[]) {
  let t = 0, last: Pt | undefined;
  const steps = strokes.map((s) => {
    if (last) t += 0.8 + Math.min(6, dist(last, s.pts[0])) * 0.3; // pen lifted
    const len = Math.max(0.6, s.pts.slice(1).reduce((n, p, i) => n + dist(s.pts[i], p), 0)), at = t; // a dot takes a moment too
    t += len;
    last = s.pts[s.pts.length - 1];
    return { at, len };
  });
  return { steps, total: t, seconds: Math.max(4, Math.min(9.5, t / 200)) };
}

/** The part of the line between two lengths along it. */
function trace(c: CanvasRenderingContext2D, pts: Pt[], from: number, to: number) {
  c.beginPath();
  if (pts.length === 1) { c.moveTo(...pts[0]); c.lineTo(pts[0][0] + 0.01, pts[0][1]); }
  let run = 0;
  for (let i = 1; i < pts.length && run < to; i++) {
    const a = pts[i - 1], b = pts[i], d = dist(a, b);
    if (run + d > from && d) {
      const at = (l: number): Pt => { const f = Math.max(0, Math.min(1, (l - run) / d)); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
      c.moveTo(...at(from)); c.lineTo(...at(to));
    }
    run += d;
  }
  c.stroke();
}

export interface FilmInput {
  page: Page; // laid out with filmSet()
  strokes: InkStroke[]; // inkStrokes() of that page
  sizes: number[]; // lines per character of that page (glyphLines)
  paper: (o: Pick<DrawOpts, 'pageW' | 'pageH' | 'margin' | 'pxPerMm' | 'crop'>) => HTMLCanvasElement; // the empty paper
  lineH: number;
  ink: string; head: string; mark: string;
  name: string; // without ending
  done: () => void; // a video was shared or saved
}

/** Opens the dialog, records while showing what is recorded, then offers the file (a fresh tap: iPad only shares right after one). */
export function openFilm(input: FilmInput) {
  const type = filmType(), box = document.createElement('dialog');
  box.className = 'film';
  box.setAttribute('aria-label', 'Video');
  box.innerHTML = '<div class="film-view"></div><p class="muted small" aria-live="polite">Wird aufgenommen …</p><progress max="1" value="0"></progress><div class="actions"><button type="button">Abbrechen</button></div>';
  const view = box.querySelector<HTMLElement>('.film-view')!, note = box.querySelector('p')!, bar = box.querySelector('progress')!;
  const actions = box.querySelector<HTMLElement>('.actions')!, quit = actions.querySelector('button')!;

  const canvas = document.createElement('canvas');
  canvas.width = W * PX; canvas.height = H * PX;
  const c = canvas.getContext('2d')!;
  const paper = input.paper({ pageW: W, pageH: H, margin: M, pxPerMm: PX, crop: false });
  c.drawImage(paper, 0, 0);
  paper.width = 0;

  // The writing in the middle of the tall picture, moved by whole lines so it stays on them.
  const strokes = writeOrder(input.strokes, input.page, input.sizes);
  const ys = strokes.flatMap((s) => s.pts.map((p) => p[1]));
  const dy = Math.max(0, Math.round((H / 2 - (Math.min(...ys) + Math.max(...ys)) / 2) / input.lineH) * input.lineH);
  const { steps, total, seconds } = timeline(strokes);
  c.setTransform(PX, 0, 0, PX, 0, dy * PX);
  c.lineCap = c.lineJoin = 'round';
  let next = 0, drawn = 0; // first unfinished stroke, how much of it is there
  const write = (u: number) => {
    for (; next < strokes.length && steps[next].at <= u; next++, drawn = 0) {
      const s = strokes[next], to = Math.min(steps[next].len, u - steps[next].at);
      c.strokeStyle = s.missing ? '#d22' : s.mark ? input.mark : s.accent ? input.head : input.ink;
      c.globalCompositeOperation = s.mark ? 'multiply' : 'source-over';
      c.lineCap = s.mark ? 'butt' : 'round';
      c.lineWidth = s.mark ? s.w : s.w * 1.2; // a little bolder: phones show the video small
      // the highlighter is see-through: drawn once, whole, or the joints would show
      if (!s.mark) trace(c, s.pts, drawn, to);
      else if (to >= steps[next].len) trace(c, s.pts, 0, Infinity);
      if (to < steps[next].len) { drawn = to; return; }
    }
  };

  view.append(canvas);
  document.body.append(box);
  box.showModal();

  const stream = canvas.captureStream(30);
  const chunks: Blob[] = [];
  let raf = 0, url = '', closed = false;
  const halt = () => { cancelAnimationFrame(raf); stream.getTracks().forEach((t) => t.stop()); document.removeEventListener('visibilitychange', hidden); };
  // in the background the browser stops drawing: the video would stand still, so it ends here
  const hidden = () => { if (document.hidden) fail('Abgebrochen, weil die App im Hintergrund war. Tippe noch einmal auf „Als Video“.'); };
  const fail = (why: string) => { if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop(); } halt(); note.textContent = why; view.replaceChildren(); bar.hidden = true; quit.textContent = 'Schließen'; };
  box.onclose = () => { closed = true; if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop(); } halt(); if (url) URL.revokeObjectURL(url); box.remove(); };
  quit.onclick = () => box.close();

  let rec: MediaRecorder | undefined;
  try {
    rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 });
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onerror = () => fail('Das Video ließ sich nicht aufnehmen.');
    rec.onstop = () => {
      halt();
      if (closed) return;
      const mime = type.split(';')[0], file = new File(chunks, `${input.name}.${mime === 'video/mp4' ? 'mp4' : 'webm'}`, { type: mime });
      if (!file.size) return fail('Das Video ließ sich nicht aufnehmen.');
      const video = document.createElement('video');
      video.src = url = URL.createObjectURL(file);
      video.controls = video.loop = video.muted = video.autoplay = video.playsInline = true;
      view.replaceChildren(video);
      bar.hidden = true;
      note.textContent = 'Fertig. Das Video ist nur auf diesem Gerät.';
      const give = document.createElement('button');
      give.type = 'button'; give.className = 'primary'; give.textContent = 'Teilen oder speichern';
      give.onclick = () => shareFiles([file]).then(input.done, (e: Error) => { if (e.name !== 'AbortError') note.textContent = 'Das Teilen ging nicht. Versuch es noch einmal.'; });
      quit.textContent = 'Schließen';
      actions.prepend(give);
    };
    rec.start();
  } catch { return fail('Dieser Browser kann kein Video aufnehmen.'); }
  document.addEventListener('visibilitychange', hidden);

  let start = 0;
  const tick = (now: number) => {
    const t = (now - (start ||= now)) / 1000 - 0.3; // a moment of empty paper first
    write(t >= seconds ? Infinity : (total * Math.max(0, t)) / seconds);
    // a canvas that does not change sends no frames: paint it onto itself, so the finished sheet is in the video too
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'copy'; c.drawImage(canvas, 0, 0); c.restore();
    bar.value = (t + 0.3) / (seconds + HOLD + 0.3);
    if (t < seconds + HOLD) raf = requestAnimationFrame(tick);
    else rec!.stop();
  };
  raf = requestAnimationFrame(tick);
}
