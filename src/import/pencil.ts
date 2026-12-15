import { clearDraft, loadDraft, saveDraft } from '../glyphstore/db';
import { MM, PAGE, TEMPLATE_PAGES, quickBoxes, type Box } from '../template/layout';
import { pagesOf } from './load';
import { drawGuides } from './guides';

/** A pen stroke in template pixels (MM px/mm): x, y, width per point. */
type Stroke = number[];
const INK = '#15151c';

// Also kept on the device (saveDraft) until it is imported: an iPad closes apps in the background without asking.
const strokes = TEMPLATE_PAGES.map((): Stroke[] => []);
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

/** Every page that has writing on it, as the template with the strokes on top (one page in memory at a time). */
async function* written(): AsyncGenerator<{ img: ImageData }> {
  for (let p = 0; p < strokes.length; p++) {
    if (!strokes[p].length) continue;
    const bg = await templatePage(p);
    const c = document.createElement('canvas');
    c.width = bg.width; c.height = bg.height;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.putImageData(bg, 0, 0);
    for (const s of strokes[p]) paint(ctx, s);
    yield { img: ctx.getImageData(0, 0, c.width, c.height) };
    c.width = 0;
  }
}

/**
 * Fill in the template right here with the Apple Pencil (or mouse / finger), then import it like an exported PDF.
 * Pen draws and a finger moves the page; without a pen one finger draws and two fingers move.
 * have: the characters the handwriting already has. While basic ones are missing it opens as the quick start, one box at a time.
 */
export function setupPencil(onImport: (pages: AsyncIterable<{ img: ImageData }>) => Promise<boolean>, have: () => Promise<Set<string>>, toast: (m: string) => void) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const overlay = $('pencil'), scroller = $('pencilScroll'), canvas = $<HTMLCanvasElement>('pencilCanvas');
  const ctx = canvas.getContext('2d')!;
  canvas.width = PAGE.w * MM; canvas.height = PAGE.h * MM; // page-sized while the first page renders
  let bg: ImageData | null = null;
  let quick: Box[] = [], at1 = 0; // quick start: the boxes to fill and the one on screen; empty = the whole template

  const restored = loadDraft(strokes.length).then((ps) => ps.forEach((s, p) => { if (s) strokes[p].unshift(...s); }), () => toast('Der Zwischenstand konnte nicht geladen werden.'));
  let warned = false;
  const keep = () => {
    saveDraft(page, strokes[page]).catch((e) => { if (!warned) toast(`Zwischenstand nicht gesichert: ${(e as Error).message}`); warned = true; });
  };
  const inside = (b: Box, x: number, y: number) => x >= b.x * MM && x <= (b.x + b.w) * MM && y >= b.y * MM && y <= (b.y + b.h) * MM;
  const filled = (b: Box) => strokes[b.page].some((s) => inside(b, s[0], s[1]));

  const fit = () => {
    // quick start: one box as large as the screen allows, with its letter above it
    if (quick.length) zoom = Math.min(scroller.clientWidth / 24, scroller.clientHeight / 34) * PAGE.w / scroller.clientWidth;
    canvas.style.width = `${scroller.clientWidth * zoom}px`;
  };
  // Screen only: written() builds the import from the plain template, so these guides never reach the glyphs.
  const redraw = () => {
    if (!bg) return;
    ctx.putImageData(bg, 0, 0);
    const k = canvas.width / PAGE.w;
    for (const b of TEMPLATE_PAGES[page]) drawGuides(ctx, b.x * k, b.y * k, b.w * k, k);
    for (const s of strokes[page]) paint(ctx, s);
    const b = quick[at1];
    if (b) { // only the box to fill stands out
      ctx.beginPath();
      ctx.rect(0, 0, canvas.width, canvas.height);
      ctx.rect(b.x * k, (b.y - 4) * k, b.w * k, (b.h + 4) * k);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fill('evenodd');
    }
  };
  async function show(p: number) {
    page = p;
    if (!quick.length) {
      $('pencilPage').textContent = `Seite ${p + 1} von ${strokes.length}`;
      $<HTMLButtonElement>('pencilPrev').disabled = p === 0;
      $<HTMLButtonElement>('pencilNext').disabled = p === strokes.length - 1;
    }
    bg = null;
    const img = await templatePage(p);
    if (page !== p) return; // flipped on meanwhile
    canvas.width = img.width; canvas.height = img.height;
    bg = img;
    redraw();
  }

  const progress = () => {
    const done = quick.filter(filled).length;
    $('pencilPage').textContent = `${done} von ${quick.length}`;
    $('pencilDone').classList.toggle('primary', done === quick.length);
    $('pencilNextBox').classList.toggle('primary', done < quick.length);
    $<HTMLProgressElement>('pencilProgress').max = quick.length;
    $<HTMLProgressElement>('pencilProgress').value = done;
  };
  /** Quick start: show box i. */
  async function step(i: number) {
    at1 = i;
    const b = quick[i];
    $('pencilKey').textContent = b.key;
    $<HTMLButtonElement>('pencilPrev').disabled = i === 0;
    progress();
    if (!bg || page !== b.page) await show(b.page); else redraw();
    if (quick[at1] !== b) return; // moved on meanwhile
    const k = canvas.clientWidth / PAGE.w;
    // moved, not scrolled: boxes at the page's edge can be in the middle too, and no finger can push them away
    canvas.style.transform = `translate(${scroller.clientWidth / 2 - (b.x + b.w / 2) * k}px, ${(6 - b.y) * k}px)`;
  }
  const setQuick = (boxes: Box[]) => {
    quick = boxes;
    overlay.classList.toggle('quick', quick.length > 0);
    $('pencilNextBox').classList.toggle('primary', quick.length > 0);
    canvas.style.transform = '';
    scroller.scrollTo(0, 0);
    if (quick.length) { $('pencilNextBox').hidden = false; $('pencilZoom').textContent = 'Alle Kästchen'; fit(); } else { $('pencilDone').classList.add('primary'); setZoom(1); }
  };
  $('pencilOpen').onclick = async () => {
    overlay.hidden = false;
    const [got] = await Promise.all([have().catch(() => new Set<string>()), restored]);
    setQuick(quickBoxes(got));
    if (quick.length) return step(Math.max(0, quick.findIndex((b) => !filled(b))));
    void show(page);
    toast('Schreib mit Stift oder Finger. Seite verschieben: mit dem Pencil ein Finger, sonst zwei Finger. „Kästchen-Ansicht“ zeigt die Kästchen groß.');
  };
  $('pencilClose').onclick = () => { overlay.hidden = true; };
  const flip = async (p: number) => { await show(p); if (zoom > 1) goTo(spot = 0); else scroller.scrollTop = 0; };
  $('pencilPrev').onclick = () => void (quick.length ? step(at1 - 1) : flip(page - 1));
  $('pencilNext').onclick = () => void flip(page + 1);
  $('pencilUndo').onclick = () => {
    const b = quick[at1], i = strokes[page].map((s) => !b || inside(b, s[0], s[1])).lastIndexOf(true);
    if (i < 0) return;
    strokes[page].splice(i, 1);
    keep();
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
    $('pencilZoom').textContent = z === 1 ? 'Kästchen-Ansicht' : 'Ganze Seite';
    $('pencilNextBox').hidden = z === 1;
    fit();
    if (z > 1) goTo(spot = 0);
  };
  $('pencilZoom').onclick = () => {
    if (!quick.length) return setZoom(zoom === 1 ? PAGE.w / VIEW_MM : 1);
    setQuick([]);
    void show(page);
  };
  $('pencilNextBox').onclick = async () => {
    if (quick.length) {
      if (at1 + 1 < quick.length) return step(at1 + 1);
      const open = quick.findIndex((b) => !filled(b));
      toast(open < 0 ? 'Geschafft – jetzt „Übernehmen“.' : 'Das war das letzte Zeichen. Hier fehlt noch eins – oder tippe auf „Übernehmen“.');
      return open < 0 ? undefined : step(open);
    }
    if (spot + 1 < spots().length) return goTo(++spot);
    if (page + 1 >= strokes.length) return toast('Das war das letzte Kästchen – jetzt „Übernehmen“.');
    await show(page + 1);
    goTo(spot = 0);
  };
  $('pencilDone').onclick = async () => {
    if (!strokes.some((s) => s.length)) { toast('Noch nichts geschrieben.'); return; }
    overlay.hidden = true;
    if (!await onImport(written())) return;
    strokes.forEach((s) => (s.length = 0));
    await clearDraft().catch(() => { /* an old draft only means boxes that are already filled */ });
  };
  addEventListener('resize', () => { if (overlay.hidden) return; fit(); if (quick.length) void step(at1); });

  // ---------- input ----------
  const touches = new Map<number, { x: number; y: number }>();
  let drawing: { id: number; s: Stroke } | null = null;
  const at = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect(), k = canvas.width / r.width;
    // ~0.5 mm pen like on paper; mouse and finger report pressure 0.5 (or 0 for some pens at touch-down).
    return [(e.clientX - r.left) * k, (e.clientY - r.top) * k, (0.3 + 0.45 * (e.pressure || 0.5)) * MM];
  };
  const pan = () => {
    const pts = [...touches.values()];
    return { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length };
  };
  let panAt: { x: number; y: number } | null = null;

  canvas.addEventListener('pointerdown', (e) => {
    if (!bg) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    if (e.pointerType === 'pen') penSeen = true;
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (penSeen || touches.size > 1) {
        if (drawing && touches.has(drawing.id)) { strokes[page].pop(); drawing = null; redraw(); } // first finger began a pan, not a line
        panAt = pan();
        return;
      }
    }
    if (drawing) return;
    const p = at(e);
    if (quick.length && !inside(quick[at1], p[0], p[1])) return; // beside the box: nothing there would be read
    drawing = { id: e.pointerId, s: p };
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
    drawing = null;
    keep();
    if (quick.length) progress();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
}
