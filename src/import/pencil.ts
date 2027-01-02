import { clearDraft, draftSets, loadDraft, moveDraft, saveDraft } from '../glyphstore/db';
import { GUIDES, MM, PAGE, TEMPLATE_PAGES, quickBoxes, type Box } from '../template/layout';
import type { Variant } from '../glyphstore/types';
import type { PenStroke } from './ink';
import { pagesOf } from './load';
import { drawGuides } from './guides';
import { fitBox, heightsOf, inside, nameOf, onlyTouched, pace, proof, restAfter, sizeFactor, stages, strayDot, timeText } from './auto';

/** A pen stroke in template pixels (MM px/mm): x, y, width per point. */
type Stroke = number[];
/** A filled-in page of the template and the pen strokes on it (px of the picture). */
export interface Sheet { img: ImageData; ink(): Promise<PenStroke[]> }
const INK = '#15151c';

// Also kept on the device (saveDraft) until it is imported: an iPad closes apps in the background without asking.
const blank = () => TEMPLATE_PAGES.map((): Stroke[] => []);
let strokes = blank(); // of the handwriting that is open right now
let page = 0, zoom = 1, penSeen = false;

async function templatePage(p: number): Promise<ImageData> {
  const { buildTemplatePdf } = await import('../template/pdf');
  const pdf = await buildTemplatePdf([p]);
  for await (const { img } of pagesOf(new File([pdf as BlobPart], 'vorlage.pdf', { type: 'application/pdf' }))) return img;
  throw new Error('Vorlage konnte nicht erzeugt werden.');
}

export function paint(ctx: CanvasRenderingContext2D, s: Stroke, from = 0) {
  ctx.strokeStyle = ctx.fillStyle = INK;
  ctx.lineCap = ctx.lineJoin = 'round';
  if (s.length === 3) { ctx.beginPath(); ctx.arc(s[0], s[1], s[2] / 2, 0, 2 * Math.PI); ctx.fill(); return; }
  for (let i = Math.max(3, from); i < s.length; i += 3) {
    ctx.lineWidth = (s[i - 1] + s[i + 2]) / 2;
    ctx.beginPath(); ctx.moveTo(s[i - 3], s[i - 2]); ctx.lineTo(s[i], s[i + 1]); ctx.stroke();
  }
}

/** The box a stroke belongs to: the one it starts in (x, y in template px). */
export const boxAt = (boxes: Box[], x: number, y: number) => boxes.find((b) => inside(b, x, y));
/** A mere tap is a full stop or an i-dot: one round dot, big enough to be found when the letters are cut out. Other strokes stay as they are. */
export function tapToDot(s: number[]): number[] {
  const span = (o: number) => { const v = s.filter((_, i) => i % 3 === o); return Math.max(...v) - Math.min(...v); };
  return Math.hypot(span(0), span(1)) < 0.4 * MM ? [s[0], s[1], Math.max(0.64 * MM, ...s.filter((_, i) => i % 3 === 2))] : s;
}

/** The stroke as the exports know it. */
export const penStroke = (s: Stroke): PenStroke => ({ pts: Array.from({ length: s.length / 3 }, (_, i) => [s[3 * i], s[3 * i + 1]]), w: s.reduce((n, v, i) => n + (i % 3 === 2 ? v : 0), 0) / (s.length / 3) });

/** Every page that has writing on it, as the template with the strokes on top (one page in memory at a time), and the strokes themselves. */
async function* written(strokes: Stroke[][], have: Variant[]): AsyncGenerator<Sheet> {
  const chars = TEMPLATE_PAGES.flatMap((bs, p) => bs.map((b) => ({ b, key: b.key, ink: strokes[p].filter((s) => inside(b, s[0], s[1])) })).filter((c) => c.ink.length));
  const f = sizeFactor(chars, heightsOf(have), Number(localStorage.getItem('boxScale')) || 1);
  try { localStorage.setItem('boxScale', String(f)); } catch { /* only for a page of signs */ }
  for (let p = 0; p < strokes.length; p++) {
    if (!strokes[p].length) continue;
    const bg = await templatePage(p);
    const c = document.createElement('canvas');
    c.width = bg.width; c.height = bg.height;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.putImageData(bg, 0, 0);
    const all: PenStroke[] = [];
    for (const { b, ink } of chars) {
      if (b.page !== p) continue;
      ctx.save(); // a stroke that runs out of its box must not become a letter of the next one
      ctx.beginPath(); ctx.rect(b.x * MM, b.y * MM, b.w * MM, b.h * MM); ctx.clip();
      for (const s of fitBox(b, ink, f)) { paint(ctx, s); all.push(penStroke(s)); }
      ctx.restore();
    }
    yield { img: ctx.getImageData(0, 0, c.width, c.height), ink: async () => all };
    c.width = 0;
  }
}

/** Shown when the stored draft cannot be read: nothing is written over it. */
const UNREAD = 'Dein gespeicherter Zwischenstand lässt sich gerade nicht laden, deshalb wird nichts überschrieben und nichts Neues gespeichert. Schließ die App und öffne sie neu.';

/**
 * Fill in the template right here with the Apple Pencil (or mouse / finger), then import it like an exported PDF.
 * Pen draws and a finger moves the page; without a pen one finger draws and two fingers move.
 * nameNow: the handwriting it is written for; what is begun stays with that name.
 * have: what the handwriting already has. While basic ones are missing it opens as the quick start: one box at a time, in small stages (auto.ts).
 */
export function setupPencil(onImport: (pages: AsyncIterable<Sheet>) => Promise<boolean>, have: (name: string) => Promise<Variant[]>, nameNow: () => string, toast: (m: string) => void, onClose: () => void) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const overlay = $('pencil'), scroller = $('pencilScroll'), canvas = $<HTMLCanvasElement>('pencilCanvas');
  const ctx = canvas.getContext('2d')!;
  canvas.width = PAGE.w * MM; canvas.height = PAGE.h * MM; // page-sized while the first page renders
  let bg: ImageData | null = null;
  let extra = false; // only these characters are asked for, for a handwriting that is in use already
  let lots: Box[][] = [], single: Box[] = []; // what is missing, in stages and as one row
  let quick: Box[] = [], at1 = 0; // quick start: the boxes to fill and the one on screen; empty = the whole template

  type Book = { strokes: Stroke[][]; ready: Promise<void>; unread: boolean }; // unread: what is stored could not be read. Saving would overwrite it
  let owner = '', warned = false;
  const books = new Map<string, Book>();
  const named = moveDraft(undefined, nameNow()).catch(() => {}); // begun before drafts had a name: it was for the one in the form
  /** What is begun for this handwriting, read from the device the first time. */
  const book = (name: string) => {
    const old = books.get(name);
    if (old) return old;
    const b: Book = { strokes: blank(), unread: false, ready: named.then(() => loadDraft(b.strokes.length, name)).then((ps) => ps.forEach((s, p) => { if (s) b.strokes[p].unshift(...s); }), () => { b.unread = true; toast(UNREAD); }) };
    books.set(name, b);
    return b;
  };
  const saved = (text: string, bad = false) => { $('pencilSaved').textContent = text; $('pencilSaved').classList.toggle('bad', bad); };
  const turnTo = (name: string) => { const b = book(name); if (owner !== name) saved(''); owner = name; strokes = b.strokes; $('pencilName').textContent = name; return b.ready; };
  const store = (p: number, name = owner) => { const b = book(name); return b.ready.then(() => { if (b.unread) throw new Error(UNREAD); return saveDraft(p, b.strokes[p], name); }); };
  let stored = Promise.resolve(true); // did the last save arrive
  const keep = (p = page, b?: Box) => {
    const said = b ? `✓ „${b.key}“ ${inkOf(b).length ? 'gespeichert' : 'gelöscht'}` : '✓ Gespeichert', { unread } = book(owner);
    stored = store(p).then(() => { saved(said); return true; }, (e) => { saved('Nicht gespeichert', true); if (!warned) toast(unread ? UNREAD : `Nicht gespeichert: ${(e as Error).message}`); warned = true; return false; });
  };
  const inkOf = (b: Box, of = strokes) => of[b.page].filter((s) => inside(b, s[0], s[1]));
  const filled = (b: Box, of = strokes) => { const ink = inkOf(b, of); return ink.length > 0 && !onlyTouched(b.key, ink); };
  /** Quick start: where the view begins on the template page (mm) and screen px per mm. */
  const view = { x: 0, y: 0, z: 1 };

  const fit = () => {
    if (quick.length) return; // drawn to fit in drawBox
    canvas.style.width = `${scroller.clientWidth * zoom}px`;
  };
  // Screen only: written() builds the import from the plain template, so these guides never reach the glyphs.
  /** Quick start: only this box, drawn in the screen's own resolution (the template page would be a blur at this size). */
  const drawBox = (b: Box) => {
    const w = scroller.clientWidth, h = scroller.clientHeight, dpr = Math.min(3, devicePixelRatio || 1);
    view.z = Math.min(w / 17, h / 23.5, 26);
    view.x = b.x + b.w / 2 - w / view.z / 2; view.y = b.y + b.h / 2 - h / view.z / 2;
    canvas.width = w * dpr; canvas.height = h * dpr;
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    const k = view.z * dpr / MM;
    ctx.setTransform(k, 0, 0, k, -view.x * MM * k, -view.y * MM * k); // from here on in template px, like the strokes
    drawGuides(ctx, b.x * MM, b.y * MM, b.w * MM, MM, b.key);
    ctx.strokeStyle = '#c3cce2'; ctx.lineWidth = MM * 0.12;
    ctx.strokeRect(b.x * MM, b.y * MM, b.w * MM, b.h * MM);
    if ((w - b.w * view.z) / 2 > 60) {
      const px = MM / view.z; // one screen px
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.font = `${11 * px}px system-ui, sans-serif`;
      for (const [mm, name, color] of [[GUIDES.xh, 'Mittellinie', '#5a6fc0'], [GUIDES.base, 'Grundlinie', '#3550c8']] as const) { ctx.fillStyle = color; ctx.fillText(name, b.x * MM - 6 * px, (b.y + mm) * MM); }
    }
    for (const s of inkOf(b)) paint(ctx, s);
  };
  /** What is written so far, side by side on one line: the handwriting grows before your eyes. */
  const drawRow = () => {
    const c = $<HTMLCanvasElement>('pencilRow'), w = c.clientWidth, h = c.clientHeight, dpr = Math.min(3, devicePixelRatio || 1), k = 2.2 / MM;
    c.width = w * dpr; c.height = h * dpr;
    const r = c.getContext('2d')!;
    r.scale(dpr, dpr);
    r.fillStyle = '#b9cde0'; r.fillRect(0, 28, w, 1);
    const done = quick.filter((b) => filled(b));
    if (!done.length) { r.fillStyle = '#6b7282'; r.font = '13px system-ui, sans-serif'; r.textAlign = 'center'; r.fillText('Hier sammelt sich deine Handschrift', w / 2, 23); return; }
    let x = w - 12; // the newest at the right end, the older ones run out at the left; a short row starts at the left
    const row = done.reverse().map((b) => {
      const ink = inkOf(b), xs = ink.flatMap((s) => s.filter((_, i) => i % 3 === 0)), x0 = Math.min(...xs), x1 = Math.max(...xs);
      x -= (x1 - x0) * k + 7;
      return { b, ink, x: x + 7, x0 };
    });
    const shift = Math.min(0, 12 - x - 7);
    for (const g of row) {
      if (g.x + shift < 2) break;
      r.save(); r.translate(g.x + shift, 28); r.scale(k, k); r.translate(-g.x0, -(g.b.y + GUIDES.base) * MM);
      for (const s of g.ink) paint(r, s);
      r.restore();
    }
  };
  const redraw = () => {
    if (quick.length) return drawBox(quick[at1]);
    if (!bg) return;
    ctx.putImageData(bg, 0, 0);
    const k = canvas.width / PAGE.w;
    for (const b of TEMPLATE_PAGES[page]) drawGuides(ctx, b.x * k, b.y * k, b.w * k, k);
    for (const s of strokes[page]) paint(ctx, s);
  };
  async function show(p: number) {
    page = p;
    $('pencilPage').textContent = `Seite ${p + 1} von ${strokes.length}`;
    $<HTMLButtonElement>('pencilPrev').disabled = p === 0;
    $<HTMLButtonElement>('pencilNext').disabled = p === strokes.length - 1;
    bg = null;
    const img = await templatePage(p);
    if (page !== p || quick.length) return; // flipped on or back to single characters meanwhile
    canvas.width = img.width; canvas.height = img.height;
    bg = img;
    redraw();
  }

  const progress = () => {
    const open = openIn(quick), of = quick.length, done = of - open, here = lots.length > 1 ? openIn(lots[stageAt(at1)]) : 0; // the near goal counts down, the whole time is told between the stages
    $('pencilPage').replaceChildren(lots.length > 1 ? `Etappe ${stageAt(at1) + 1} von ${lots.length}` : `${done} von ${of}`, Object.assign(document.createElement('span'), { textContent: here ? ` noch ${here} Zeichen` : open && lots.length < 2 ? ` noch ${timeText(open, pace(gaps))}` : '' }));
    $('pencilDone').classList.toggle('primary', !open);
    $('pencilNextBox').classList.toggle('primary', open > 0);
    $<HTMLProgressElement>('pencilProgress').max = of;
    $<HTMLProgressElement>('pencilProgress').value = done;
    drawRow();
  };
  /** Quick start: show box i. */
  function step(i: number) {
    stay();
    const t = performance.now();
    if (i > at1 && wroteAt === at1 && shownAt) {
      gaps = [...gaps, Math.round(t - shownAt)].slice(-20);
      try { localStorage.setItem('tempo', JSON.stringify(gaps)); } catch { /* only for the time shown */ }
    }
    shownAt = t;
    at1 = i;
    const b = quick[i];
    page = b.page;
    $('pencilKind').textContent = nameOf(b.key);
    $('pencilKey').textContent = b.key;
    $<HTMLButtonElement>('pencilPrev').disabled = i === 0;
    progress();
    redraw();
  }
  // The next character comes by itself once the pen has rested, if this one can be finished (auto.ts). Any touch stops it.
  const auto = $<HTMLInputElement>('pencilAuto');
  let timer = 0, wroteAt = -1, movedAt = -1e9; // wroteAt: the box written in last; movedAt: when it last moved on by itself
  let gaps: number[] = JSON.parse(localStorage.getItem('tempo') ?? '[]'), shownAt = 0; // ms per character as measured; shownAt: when the one on screen came up
  const LATE = 250; // ms: nobody reacts to a new character faster than this
  auto.checked = localStorage.getItem('pencilAuto') !== '0';
  auto.onchange = () => { stay(); try { localStorage.setItem('pencilAuto', auto.checked ? '1' : '0'); } catch { /* storage full: it holds until the app is closed */ } };
  function stay() { clearTimeout(timer); $('pencilNextBox').classList.remove('soon'); }
  /** The next empty box after this one, -1 if there is none: nobody should write blindly over a character that is already there. */
  const nextOpen = () => quick.findIndex((b, i) => i > at1 && !filled(b));
  const moveOn = () => {
    stay();
    const { key } = quick[at1], ink = inkOf(quick[at1]);
    if (onlyTouched(key, ink)) { // it would not count, and nobody could tell why
      timer = window.setTimeout(() => toast('Das ist sehr klein. Schreib so groß wie der graue Buchstabe.'), 1500);
      return;
    }
    const ms = auto.checked ? restAfter(key, ink) : 0;
    if (!ms) return;
    $('pencilNextBox').style.setProperty('--rest', `${ms}ms`);
    $('pencilNextBox').classList.add('soon'); // the button fills up, so the change is no surprise
    timer = window.setTimeout(() => { movedAt = performance.now(); nextBox(); }, ms);
  };
  const setQuick = (boxes: Box[]) => {
    stay();
    quick = boxes; wroteAt = -1; shownAt = at1 = 0;
    $('pencilPrev').ariaLabel = quick.length ? 'Voriges Zeichen' : 'Vorige Seite';
    $('pencilOne').hidden = quick.length > 0 || !single.length;
    overlay.classList.toggle('quick', quick.length > 0);
    $('pencilNextBox').classList.toggle('primary', quick.length > 0);
    canvas.style.height = '';
    scroller.scrollTo(0, 0);
    if (quick.length) $('pencilNextBox').hidden = false; else { $('pencilDone').classList.add('primary'); setZoom(1); }
  };
  const one = () => { if (!single.length) return; setQuick(single); return step(Math.max(0, quick.findIndex((b) => !filled(b)))); };
  $('pencilOne').onclick = one;
  const keysOf = (name: string) => have(name).then((vs) => new Set(vs.map((v) => v.key)), () => new Set<string>());
  const openIn = (boxes: Box[], of = strokes) => boxes.filter((b) => !filled(b, of)).length;
  /** The stage box i belongs to, from 0. */
  const stageAt = (i: number) => { let n = 0; while (n + 1 < lots.length && i >= lots[n].length) i -= lots[n++].length; return n; };
  let endAt = 0;
  /** One line in the strokes written so far, nothing borrowed; false if they do not make one yet. */
  const drawLine = (c: HTMLCanvasElement) => {
    const of = new Map(single.filter((b) => filled(b)).map((b) => [b.key, b])), text = proof((k) => of.has(k));
    c.hidden = !text;
    if (!text) return;
    c.ariaLabel = `In deiner Schrift: ${text}`;
    let x = 0; // mm
    const line = [...text].flatMap((k) => {
      if (k === ' ') { x += 3; return []; }
      const b = of.get(k)!, ink = inkOf(b), xs = ink.flatMap((s) => s.filter((_, i) => i % 3 === 0)), x0 = Math.min(...xs), at = x;
      x += (Math.max(...xs) - x0) / MM + 1.2;
      return [{ b, ink, x0, at }];
    });
    const w = c.clientWidth, h = c.clientHeight, dpr = Math.min(3, devicePixelRatio || 1), k = Math.min((w - 32) / x, h / 19), base = h * 0.66, r = c.getContext('2d')!;
    c.width = w * dpr; c.height = h * dpr;
    r.scale(dpr, dpr);
    r.fillStyle = '#b9cde0'; r.fillRect(0, base, w, 1);
    for (const g of line) {
      r.save(); r.translate((w - x * k) / 2 + g.at * k, base); r.scale(k / MM, k / MM); r.translate(-g.x0, -(g.b.y + GUIDES.base) * MM);
      for (const s of g.ink) paint(r, s);
      r.restore();
    }
  };
  /** A stage or everything is done: the own line, what comes next (blue), and the other way. */
  const celebrate = (title: string, text: string, next: [string, () => unknown], other: [string, () => unknown]) => {
    $('pencilEndTitle').textContent = title; $('pencilEndText').textContent = text;
    $('pencilEndTake').textContent = next[0]; $('pencilEndTake').onclick = ending(next[1]);
    $('pencilEndBack').textContent = other[0]; $('pencilEndBack').onclick = ending(other[1]);
    $('pencilEnd').hidden = false;
    drawLine($<HTMLCanvasElement>('pencilEndLine'));
    endAt = performance.now();
  };
  const finish = () => celebrate(extra ? 'Geschafft' : 'Geschafft, deine Handschrift ist fertig', 'Alles ist gespeichert.', [extra ? 'Fertig' : 'Text in deiner Schrift ansehen', () => takeOver()], ['Zurück zum letzten Zeichen', () => step(at1)]);
  /** The window comes by itself while the pen may still be writing: a stroke that lands on a button in the first moment is none. */
  const ending = (then: () => unknown) => () => { if (performance.now() - endAt < 700) return; $('pencilEnd').hidden = true; void then(); };
  const ZOOM = PAGE.w / 66; // about four boxes side by side
  $('pencilAll').onclick = () => { setQuick([]); void show(page).then(() => { if (!quick.length && scroller.clientWidth < 760) setZoom(ZOOM); }); }; // a whole page on a phone: boxes too small to write in
  $('pencilOpen').onclick = async () => {
    overlay.hidden = false;
    const name = nameNow(), [got] = await Promise.all([keysOf(name), turnTo(name)]);
    lots = stages(quickBoxes(got)); single = lots.flat(); extra = false;
    if (single.length) return one();
    setQuick([]);
    void show(page);
    toast('Schreib mit Stift oder Finger. Seite verschieben: mit dem Pencil ein Finger, sonst zwei Finger. „Größer zeigen“ macht die Kästchen groß.');
  };
  $('pencilClose').onclick = () => {
    stay();
    overlay.hidden = true;
    const { unread } = book(owner);
    if (strokes.some((s) => s.length)) void stored.then((ok) => toast(unread ? UNREAD : ok ? 'Gespeichert. Unter „Meine Schrift“ geht es mit „Weitermachen“ weiter.' : 'Nicht gespeichert: Was du geschrieben hast, bleibt nur da, solange die Seite offen ist.'));
    onClose();
  };
  const flip = async (p: number) => { await show(p); if (zoom > 1) goTo(spot = 0); else scroller.scrollTop = 0; };
  $('pencilPrev').onclick = () => void (quick.length ? step(at1 - 1) : flip(page - 1));
  $('pencilNext').onclick = () => void flip(page + 1);
  $('pencilUndo').onclick = () => {
    stay();
    if (drawing) return;
    const back = wroteAt < 0 ? at1 - 1 : wroteAt;
    if (back >= 0 && quick.length && !inkOf(quick[at1]).length && filled(quick[back])) return step(back); // it had already moved on: back to what was written last
    const b = quick[at1], i = strokes[page].map((s) => !b || inside(b, s[0], s[1])).lastIndexOf(true);
    if (i < 0) return;
    strokes[page].splice(i, 1);
    keep(page, b);
    redraw();
    if (b) progress();
  };
  // Box view: about four boxes fill the screen; "Weiter" moves on to the next four (and the next page at the end).
  const VIEW_MM = 66;
  let spot = 0;
  const spots = () => {
    const out: number[] = [];
    TEMPLATE_PAGES[page].forEach((b, i, bs) => { const s = bs[out.at(-1) ?? -1]; if (!s || b.y !== s.y || b.x + b.w - s.x > VIEW_MM - 4) out.push(i); });
    return out;
  };
  const goTo = (i: number) => {
    const b = TEMPLATE_PAGES[page][spots()[i]], k = canvas.clientWidth / PAGE.w;
    scroller.scrollTo({ left: (b.x - 2) * k, top: (b.y - 7) * k, behavior: 'smooth' });
  };
  const setZoom = (z: number) => {
    zoom = z;
    $('pencilZoom').textContent = z === 1 ? 'Größer zeigen' : 'Ganze Seite';
    $('pencilNextBox').hidden = z === 1;
    fit();
    if (z > 1) goTo(spot = 0);
  };
  $('pencilZoom').onclick = () => setZoom(zoom === 1 ? ZOOM : 1);
  const nextBox = () => {
    stay();
    const next = nextOpen();
    if (next > 0) {
      const now = stageAt(at1), left = lots.length - stageAt(next), open = openIn(quick);
      if (stageAt(next) === now || openIn(lots[now])) return step(next); // skipped some: not done yet
      return celebrate(`Etappe ${now + 1} von ${lots.length} geschafft`, `Noch ${left === 1 ? 'eine Etappe' : `${left} Etappen`}, ${timeText(open, pace(gaps))} Alles ist gespeichert.`, ['Weiter', () => step(next)], ['Erst meinen Text ansehen', () => takeOver()]);
    }
    const open = quick.findIndex((b) => !filled(b));
    if (open < 0) return finish();
    toast('Das war das letzte Zeichen. Hier fehlt noch eins – oder tippe auf „Übernehmen“.');
    step(open);
  };
  $('pencilNextBox').onclick = async () => {
    if (quick.length) return performance.now() - movedAt < 600 ? undefined : nextBox(); // tapped just as it moved on by itself: not two at once
    if (spot + 1 < spots().length) return goTo(++spot);
    if (page + 1 >= strokes.length) return toast('Das war das letzte Kästchen – jetzt „Übernehmen“.');
    await show(page + 1);
    goTo(spot = 0);
  };
  $('pencilDone').onclick = () => {
    stay();
    if (!strokes.some((s) => s.length)) { toast('Noch nichts geschrieben.'); return; }
    const written = new Set(TEMPLATE_PAGES.flat().filter((b) => filled(b)).map((b) => b.key));
    const gone = extra ? [] : single.filter((b) => !written.has(b.key)).map((b) => b.key), open = gone.length;
    if (!open) return takeOver();
    $('pencilFewTitle').textContent = open === 1 ? 'Ein Zeichen fehlt noch' : `${open} Zeichen fehlen noch, ${timeText(open, pace(gaps))}`;
    $('pencilFewList').textContent = gone.join(' '); $('pencilFewList').hidden = open > 15; // a wall of letters says less than the number
    $('pencilFew').hidden = false;
    $('pencilFewOn').focus();
  };
  $('pencilFewOn').onclick = () => { $('pencilFew').hidden = true; if (quick.length) step(Math.max(0, quick.findIndex((b) => !filled(b)))); };
  $('pencilFewTake').onclick = () => { $('pencilFew').hidden = true; void takeOver(); };
  const takeOver = async () => {
    overlay.hidden = true;
    toast('Deine Zeichen werden übernommen …');
    const mine = strokes, set = owner, { unread } = book(set), taken = new Set(mine.flat()); // another one may be opened meanwhile
    if (!await onImport(written(mine, await have(set).catch(() => [])))) return onClose(); // everything stays, also on the device
    // what was written while the import ran is not in it: that stays
    mine.forEach((s) => s.splice(0, s.length, ...s.filter((x) => !taken.has(x))));
    if (!unread) await clearDraft(set).catch(() => { /* an old draft only means boxes that are already filled */ });
    mine.forEach((s, p) => { if (s.length) store(p, set).catch(() => {}); });
    onClose();
  };
  addEventListener('resize', () => { if (overlay.hidden) return; fit(); if (quick.length) { progress(); redraw(); } });

  // ---------- input ----------
  const touches = new Map<number, { x: number; y: number }>();
  let drawing: { id: number; s: Stroke; p: number } | null = null; // p: the page may be turned before the pen is lifted
  const at = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect(), k = quick.length ? MM / view.z : canvas.width / r.width;
    const [ox, oy] = quick.length ? [view.x * MM, view.y * MM] : [0, 0];
    // ~0.5 mm pen like on paper; mouse and finger report pressure 0.5 (or 0 for some pens at touch-down).
    return [ox + (e.clientX - r.left) * k, oy + (e.clientY - r.top) * k, (0.3 + 0.45 * (e.pressure || 0.5)) * MM];
  };
  const pan = () => {
    const pts = [...touches.values()];
    return { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length };
  };
  let panAt: { x: number; y: number } | null = null;
  /** The line being drawn was none: a hand or the start of a pan. */
  const drop = () => { strokes[page].pop(); drawing = null; redraw(); };

  canvas.addEventListener('pointerdown', (e) => {
    if (!bg && !quick.length) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    if (e.pointerType === 'pen') {
      penSeen = true;
      if (drawing && touches.has(drawing.id)) { strokes[page].pop(); drawing = null; redraw(); } // the palm came down before the pen: its line goes, the pen writes
    }
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (penSeen || touches.size > 1) {
        if (drawing && touches.has(drawing.id)) drop(); // first finger began a pan, not a line
        panAt = pan();
        return;
      }
    }
    if (drawing && e.pointerType === 'pen' && touches.has(drawing.id)) drop(); // the hand was down before the pen
    if (drawing) return;
    if (quick.length && wroteAt >= 0 && performance.now() - movedAt < LATE) step(wroteAt); // still writing as it moved on: this stroke belongs to the character before
    const p = at(e);
    if (quick.length && !inside(quick[at1], p[0], p[1])) return toast('Schreib bitte in das Kästchen.'); // beside the box: nothing there would be read
    stay();
    drawing = { id: e.pointerId, s: p, p: page };
    strokes[page].push(drawing.s);
    paint(ctx, drawing.s);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      // A palm resting while the pen writes must not move the page.
      if (panAt && !drawing) { const p = pan(); scroller.scrollLeft -= p.x - panAt.x; scroller.scrollTop -= p.y - panAt.y; panAt = p; return; }
    }
    if (!drawing || drawing.id !== e.pointerId) return;
    const from = drawing.s.length;
    const all = e.getCoalescedEvents?.() ?? []; // finer pen path where supported; can be empty
    for (const c of all.length ? all : [e]) drawing.s.push(...at(c));
    paint(ctx, drawing.s, from);
  });
  const end = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    panAt = touches.size ? pan() : null;
    if (drawing?.id !== e.pointerId) return;
    if (e.type === 'pointercancel' && e.pointerType === 'touch') return drop(); // the system took it for a hand or a gesture
    const { s, p } = drawing, dot = tapToDot(s);
    if (dot !== s) { s.splice(0, s.length, ...dot); redraw(); }
    drawing = null;
    const b = boxAt(TEMPLATE_PAGES[p], s[0], s[1]);
    if (b && strayDot(b.key, s)) { strokes[p].splice(strokes[p].indexOf(s), 1); redraw(); if (quick.length) moveOn(); return; }
    keep(p, b);
    if (quick.length) { wroteAt = at1; progress(); moveOn(); }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  /** any: something is written for it and not taken over yet (written: how many characters); open, time: basic characters still to be written, 0 when they are all there. */
  const stateOf = async (name: string) => {
    const b = book(name), [got] = await Promise.all([keysOf(name), b.ready]), open = openIn(quickBoxes(got), b.strokes);
    return { name, any: b.strokes.some((s) => s.length), written: TEMPLATE_PAGES.flat().filter((x) => filled(x, b.strokes)).length, open, time: timeText(open, pace(gaps)) };
  };
  /** here: the handwriting named in the form; begun: one with something not taken over yet, that one first. */
  const started = async () => {
    await named;
    const here = await stateOf(nameNow());
    if (here.any) return { here, begun: here };
    const held = [...books].filter(([, b]) => b.strokes.some((s) => s.length)).map(([n]) => n), other = [...held, ...await draftSets().catch(() => [])].find((n) => n !== here.name);
    const begun = other === undefined ? null : await stateOf(other);
    return { here, begun: begun?.any ? begun : null };
  };
  /** The handwriting has another name now: what is begun for it goes along. */
  const renamed = async (from: string, to: string) => {
    const old = books.get(from), safe = await stored, moved = await moveDraft(from, to).then(() => true, () => false);
    if (old && !(safe && moved)) books.set(to, old); else books.delete(to); // what is not on the device stays at least in memory
    books.delete(from);
  };
  /** The handwriting is deleted: what is begun for it goes too, or it would stand in the boxes of the next one with this name. */
  const forget = async (name: string) => { await stored; books.delete(name); await clearDraft(name); };
  /** Only these boxes, one at a time (layout moreBoxes): further samples for a handwriting that has its basic characters. */
  const more = async (boxes: Box[]) => { overlay.hidden = false; await turnTo(nameNow()); single = boxes; lots = [boxes]; extra = true; one(); };
  return { started, stateOf, renamed, forget, more, time: (n: number) => timeText(n, pace(gaps)) };
}
