import './sheet.css';
import { countExport } from '../count';
import { download, shareFiles } from '../export/png';
import { ANSWER_MAX, parseAnswers } from './answers';
import { order, type Rule, type Spot } from './detect';
import { free, isPdf, jpeg, loadSheet, type Sheet } from './load';
import { sheetPdf } from './pdf';
import { evenSize, isTick, place, roomOf, type Pen, type Written } from './place';
import { PROMPT_END, sheetPrompt } from './prompt';

const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };
const svg = (tag: string, at: Record<string, string | number>, ...kids: (Node | string)[]) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v)); e.append(...kids); return e; };
const plain = (e: unknown, otherwise: string) => ((e as Error | null)?.constructor === Error ? (e as Error).message : otherwise); // the app's own errors say what to do, a library's do not

export interface Host { toast: (msg: string) => void; pen: () => Pen | null; name: () => string }
/** skip: the AI says it stays empty. ink: the answer as written, made again whenever text, size or handwriting change. full: how big its letters could be (mm). */
interface Field extends Spot { page: number; nr: number; text: string; unsure?: boolean; skip?: boolean; ink?: Written; full?: number }

interface Pdf { file: Promise<File>; ready?: File; asked?: boolean }

const BLUE = '#3550c8', REACH = 22; // px around a field that still count as it: a finger needs 44
const STEPS = ['Felder', 'KI', 'Antwort', 'Fertig'];

// ---------- the sheet survives a restart: an iPad ends web apps in the background, and that is where this one is while the AI works ----------
const KEEP = 'blatt-wartet', OPEN = 'blatt-offen', DAYS = 7 * 864e5;
interface Kept { at: number; name: string; type: string; step: number; sent: boolean; fields: Omit<Field, 'ink'>[] }
const keepFile = async (f: File) => { if ('caches' in window) { await caches.delete(KEEP); await (await caches.open(KEEP)).put(`./${KEEP}`, new Response(f)); } };
const keptFile = async (k: Kept) => { const r = await (await caches.open(KEEP)).match(`./${KEEP}`); return r ? new File([await r.blob()], k.name, { type: k.type }) : null; };
const forget = () => { localStorage.removeItem(KEEP); if ('caches' in window) caches.delete(KEEP).catch(() => {}); };

/** Where a field's number goes (mm): into the empty field itself; next to a box that is too small for it, where nothing is printed. */
export function labelSpot(f: Spot, nr: number, busy: Sheet['busy'], size = 1) {
  const w = (1.6 + 1.9 * String(nr).length) * size, h = 3.6 * size, row = f.rows ? f.h / f.rows : f.h;
  if (f.w >= w + 3 * size && row >= h) return { x: f.x + 0.4, y: f.rows ? f.y + row - h - 0.5 : f.y + 0.4, w, h };
  const mx = f.x + f.w / 2 - w / 2, my = f.y + f.h / 2 - h / 2, spots = [[f.x - w - 0.7, my], [f.x + f.w + 0.7, my], [mx, f.y - h - 0.7], [mx, f.y + f.h + 0.7]];
  const [x, y] = spots.find(([x, y]) => !busy(x, y, w, h)) ?? [f.x, f.y];
  return { x, y, w, h };
}

let ui: ReturnType<typeof build> | null = null;
/** Opens the worksheet screen; the last sheet is still there. */
export const openSheet = (host: Host) => (ui ??= build(host)).open();

function build(host: Host) {
  let file: File | null = null, sheets: Sheet[] = [], fields: Field[] = [], step = 1, sent = false, sel: Field | null = null, adding = false, pen: Pen | null = null;
  let job = 0, working = '', wrong = '', note = '', manual = false, pending = false, pictures: File[] | null = null, text = '';
  let pdf: Pdf | null = null;

  const close = mk('button', { type: 'button', textContent: 'Schließen' }), title = mk('strong', { textContent: 'Arbeitsblatt' }), sub = mk('span', { className: 'muted small' });
  const pick = (label: string, cls = '') => {
    const i = mk('input', { type: 'file', accept: 'application/pdf,image/png,image/jpeg' });
    i.onchange = () => { const f = i.files?.[0]; i.value = ''; if (f) void load(f); };
    return mk('label', { className: `button ${cls}` }, label, i);
  };
  const other = pick('Anderes Blatt'), nav = mk('ol', { className: 'ws-steps' }), body = mk('div', { className: 'ws-body' }), view = mk('div', { className: 'ws-view' }), panel = mk('aside', { className: 'ws-panel' }, nav, body);
  const root = mk('div', { id: 'ws', className: 'overlay', hidden: true, tabIndex: -1 }, mk('header', { className: 'ws-bar' }, close, mk('div', {}, title, sub), other), mk('div', { className: 'ws-main' }, view, panel));
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Arbeitsblatt ausfüllen');
  document.body.append(root);

  // ---------- state ----------
  let later = 0;
  const save = () => {
    clearTimeout(later);
    later = window.setTimeout(() => {
      if (!file) return;
      const k: Kept = { at: Date.now(), name: file.name, type: file.type, step, sent, fields: fields.map(({ ink: _, ...f }) => f) };
      try { localStorage.setItem(KEEP, JSON.stringify(k)); } catch { /* storage full: then the sheet is picked again after a restart */ }
    }, 300);
  };
  const ink = (f: Field, max?: number) => { f.ink = f.text && pen ? place(f.text, f, pen, pen.s.seed * 1000 + f.nr, max) : undefined; };
  /** Writes these answers, then sets all of their pages in one size. */
  const write = (...of: Field[]) => {
    for (const f of of) { ink(f); f.full = f.ink?.xh; }
    for (const p of new Set(of.map((f) => f.page))) {
      const all = fields.filter((f) => f.page === p && f.ink?.strokes.length && !isTick(f)), max = evenSize(all.map((f) => f.full!));
      for (const f of all) if (Math.abs(f.ink!.xh - Math.min(f.full!, max)) > 0.01) ink(f, max);
    }
  };
  /** In reading order. Numbers the AI already has stay; a field added after that gets the next free one. */
  const number = (fresh = !sent) => {
    fields = sheets.flatMap((_, p) => order(fields.filter((f) => f.page === p)));
    if (fresh) fields.forEach((f, i) => { f.nr = i + 1; }); else for (const f of fields) f.nr ||= Math.max(...fields.map((q) => q.nr)) + 1;
  };
  /** Fields or texts are different now: what was made from them is out of date. */
  const changed = (f?: Field) => { pictures = null; pdf = null; if (f) write(f); number(); save(); paint(); };
  const go = (n: number) => { step = n; sel = null; adding = false; note = ''; save(); paint(); show(); };

  async function load(f: File, kept?: Kept) {
    const my = ++job;
    free(sheets);
    file = null; sheets = []; fields = []; sel = null; adding = false; sent = false; manual = false; step = 1; wrong = note = text = ''; pictures = null; pdf = null;
    working = 'Das Blatt wird geöffnet …';
    paint(); show();
    try {
      const got = await loadSheet(f, (p) => { if (my === job) { working = p > 1 ? `Seite ${p} wird gelesen …` : 'Die App sucht die freien Stellen …'; show(); } });
      if (my !== job) return free(got);
      sheets = got; file = f;
      if (kept) { fields = kept.fields.filter((q) => q.page < got.length); step = kept.step; sent = kept.sent; write(...fields); }
      else { fields = got.flatMap((s, page) => s.spots.map((q) => ({ ...q, page, nr: 0, text: '' }))); number(); keepFile(f).catch(() => {}); }
    } catch (e) {
      if (my !== job) return;
      wrong = plain(e, 'Diese Datei lässt sich nicht öffnen. Nimm eine PDF oder ein Foto.');
      if (kept) forget();
    }
    working = '';
    save(); paint(); show();
  }

  // ---------- the pages ----------
  const perMm = (p: number) => (view.querySelector<HTMLElement>(`.ws-page[data-p="${p}"]`)?.clientWidth || 600) / sheets[p].w; // CSS px
  const spot = (f: Spot, s: Sheet) => `left:${(f.x / s.w) * 100}%;top:${(f.y / s.h) * 100}%;width:${(f.w / s.w) * 100}%;height:${(f.h / s.h) * 100}%`;
  function layer(s: Sheet, p: number) {
    const g: Node[] = [], size = Math.min(1.7, Math.max(1, 13 / (3.6 * perMm(p))));
    for (const f of fields) {
      if (f.page !== p) continue;
      if (f.ink?.strokes.length) g.push(svg('g', { transform: `translate(${f.x} ${f.y})` }, ...f.ink.strokes.map((q) => svg('path', { d: `M${q.pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}${q.pts.length > 1 ? '' : 'h.01'}`, 'stroke-width': q.w.toFixed(3), stroke: q.missing ? '#d11' : pen!.ink }))));
      else if (!(step === 4 && f.skip)) {
        const l = labelSpot(f, f.nr, s.busy, size);
        g.push(svg('rect', { x: l.x, y: l.y, width: l.w, height: l.h, rx: l.h * 0.28, class: f.ink && !f.ink.fits ? 'bad' : 'nr' }), svg('text', { x: l.x + l.w / 2, y: l.y + l.h * 0.78, 'font-size': l.h * 0.78 }, String(f.nr)));
      }
    }
    return svg('svg', { viewBox: `0 0 ${s.w} ${s.h}`, 'aria-hidden': 'true' }, ...g);
  }
  const frames = new Map<Field, HTMLElement>();
  /** Draws fields and writing; the pictures of the pages stay where they are. */
  function paint() {
    view.hidden = !sheets.length; root.classList.toggle('start', !sheets.length); root.classList.toggle('adding', adding); root.classList.toggle('done', step === 4);
    other.hidden = !sheets.length;
    sub.textContent = file?.name ?? '';
    if (view.childElementCount !== sheets.length || (sheets[0] && view.querySelector('img')?.src !== sheets[0].url)) view.replaceChildren(...sheets.map((s, p) => {
      const page = mk('div', { className: 'ws-page' }, mk('img', { src: s.url, alt: `Seite ${p + 1}`, draggable: false }));
      page.dataset.p = String(p); page.style.aspectRatio = `${s.w} / ${s.h}`;
      return page;
    }));
    const at = document.activeElement?.closest('.ws-field') ? sel : null;
    frames.clear();
    sheets.forEach((s, p) => {
      const page = view.children[p], list = fields.filter((f) => f.page === p).map((f) => {
        const b = mk('button', { type: 'button', className: `ws-field${f.rows ? ' line' : ''}${f === sel ? ' sel' : ''}${f.ink && !f.ink.fits ? ' bad' : ''}${f.text || f.skip ? ' full' : ''}` });
        b.style.cssText = spot(f, s);
        b.setAttribute('aria-label', `Feld ${f.nr}${f.text ? `: ${f.text}` : ', leer'}`);
        if (f === sel) for (const h of ['tl', 'br']) { const i = mk('i'); i.dataset.h = h; b.append(i); }
        b.onclick = (e) => { if (!e.detail) select(f); }; // the keyboard; fingers go through the pointer events below
        frames.set(f, b);
        return b;
      });
      page.replaceChildren(page.firstElementChild!, layer(s, p), ...list);
    });
    if (at) frames.get(at)?.focus({ preventScroll: true });
  }
  const select = (f: Field | null, scroll = false) => { sel = f; adding = false; paint(); show(); if (f && scroll) frames.get(f)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  const remove = (f: Field) => { fields = fields.filter((q) => q !== f); sel = null; changed(); show(); };

  // ---------- tap, move, resize, add ----------
  const keepIn = (f: Spot, s: Sheet) => { f.w = Math.min(f.w, s.w); f.h = Math.min(f.h, s.h); f.x = Math.min(Math.max(0, f.x), s.w - f.w); f.y = Math.min(Math.max(0, f.y), s.h - f.h); };
  const over = (r: Rule, f: Spot) => Math.min(r.x1, f.x + f.w) - Math.max(r.x0, f.x);
  /** A field drawn or tapped by hand sits down on the printed lines it covers. */
  function byHand(p: number, a: Spot, tap: boolean): Spot {
    const rules = sheets[p].rules, line = tap ? rules.filter((r) => a.x > r.x0 - 1 && a.x < r.x1 + 1 && r.y > a.y - 2 && r.y < a.y + 10).sort((q, r) => q.y - r.y)[0] : null;
    if (line) return { x: line.x0, y: line.y - 8, w: line.x1 - line.x0, h: 8, rows: 1 };
    if (tap) return { x: a.x - 20, y: a.y - 5, w: 40, h: 8, rows: 1 };
    const ys = rules.filter((r) => r.y > a.y + 2 && r.y < a.y + a.h + 2 && over(r, a) > 0.5 * a.w).map((r) => r.y).sort((q, r) => q - r).filter((y, i, l) => !i || y - l[i - 1] > 3);
    if (!ys.length) return a;
    const n = ys.length, h = n > 1 ? ((ys[n - 1] - ys[0]) / (n - 1)) * n : Math.max(4, ys[0] - a.y);
    return { ...a, y: ys[n - 1] - h, h, rows: n };
  }
  let drag: { how: 'tap' | 'move' | 'tl' | 'br' | 'new'; f: Field | null; from: Spot | null; p: number; x: number; y: number; moved: boolean; ghost?: HTMLElement } | null = null;
  const where = (e: PointerEvent, p: number): [number, number] => { const r = view.children[p].getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * sheets[p].w, ((e.clientY - r.top) / r.height) * sheets[p].h]; };
  view.onpointerdown = (e) => {
    const t = e.target as HTMLElement, page = t.closest<HTMLElement>('.ws-page');
    if (!page || e.button || !e.isPrimary) return;
    const p = Number(page.dataset.p), [x, y] = where(e, p), mine = !adding && !!t.closest('.ws-field.sel');
    const near = adding ? null : fields.filter((f) => f.page === p).map((f) => ({ f, d: Math.hypot(Math.max(f.x - x, 0, x - f.x - f.w), Math.max(f.y - y, 0, y - f.y - f.h)) * perMm(p) })).filter((q) => q.d < REACH).sort((a, b) => a.d - b.d || a.f.w * a.f.h - b.f.w * b.f.h)[0]?.f ?? null;
    // right on another field: that one is meant, not the zone around the selected one
    const how = mine && (t.dataset.h || near === sel || !near) ? (t.dataset.h as 'tl' | 'br' | undefined) ?? 'move' : adding || (e.pointerType === 'mouse' && !near) ? 'new' : 'tap';
    const f = how === 'tap' ? near : how === 'new' ? null : sel;
    drag = { how, f, from: f && { ...f }, p, x, y, moved: false };
    if (how !== 'tap') { e.preventDefault(); view.setPointerCapture(e.pointerId); }
  };
  view.onpointermove = (e) => {
    if (!drag) return;
    const { how, f, from, p } = drag, s = sheets[p], [x, y] = where(e, p), dx = x - drag.x, dy = y - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) * perMm(p) < 7) return;
    drag.moved = true;
    if (how === 'tap') return;
    if (how === 'new') {
      const a = { x: Math.max(0, Math.min(x, drag.x)), y: Math.max(0, Math.min(y, drag.y)), w: Math.abs(dx), h: Math.abs(dy), rows: 0 };
      if (!drag.ghost) view.children[p].append(drag.ghost = mk('div', { className: 'ws-field sel' }));
      drag.ghost.style.cssText = spot(a, s);
      return;
    }
    if (how === 'move') { f!.x = from!.x + dx; f!.y = from!.y + dy; }
    else if (how === 'br') { f!.w = Math.max(3, from!.w + dx); f!.h = Math.max(3, from!.h + dy); }
    else { f!.w = Math.max(3, from!.w - dx); f!.h = Math.max(3, from!.h - dy); f!.x = from!.x + from!.w - f!.w; f!.y = from!.y + from!.h - f!.h; }
    keepIn(f!, s);
    const b = frames.get(f!);
    if (b) b.style.cssText = spot(f!, s);
  };
  view.onpointerup = (e) => {
    const d = drag;
    drag = null;
    if (!d) return;
    d.ghost?.remove();
    const { how, f, from, p } = d, s = sheets[p];
    if (how === 'new' && (d.moved || adding)) {
      const [x, y] = where(e, p), tap = !d.moved || Math.abs(x - d.x) < 3 || Math.abs(y - d.y) < 1.5;
      if (tap && !adding) return select(null); // a slip of the mouse
      const q = byHand(p, { x: Math.min(x, d.x), y: Math.min(y, d.y), w: Math.abs(x - d.x), h: Math.max(3, Math.abs(y - d.y)), rows: 0 }, tap);
      keepIn(q, s);
      const made: Field = { ...q, page: p, nr: 0, text: '' };
      fields.push(made); sel = made; adding = false;
      changed(); show();
    } else if (!d.moved) select(how === 'tap' ? f : how === 'new' ? null : f);
    else if (f && from && how !== 'tap') {
      if (f.rows) {
        if (how !== 'move') f.rows = Math.max(1, Math.round((f.h * from.rows) / from.h)); // taller: more lines, not wider ones
        const line = s.rules.filter((r) => Math.abs(r.y - f.y - f.h) < 1.5 && over(r, f) > 0.5 * f.w).sort((a, b) => Math.abs(a.y - f.y - f.h) - Math.abs(b.y - f.y - f.h))[0];
        if (line) f.y = line.y - f.h;
      }
      changed(f); show();
    }
  };
  view.onpointercancel = () => { if (!drag) return; const { f, from, ghost } = drag; ghost?.remove(); if (f && from) Object.assign(f, from); drag = null; paint(); };
  view.ondragstart = (e) => e.preventDefault();
  view.onkeydown = (e) => {
    if (!sel || !(e.target as HTMLElement).closest('.ws-field')) return;
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (by) { e.preventDefault(); sel.x += by[0]; sel.y += by[1]; keepIn(sel, sheets[sel.page]); changed(sel); } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(sel); }
  };

  // ---------- over to the AI ----------
  const prompt = () => { const room = roomOf(pen!); return sheetPrompt([...fields].sort((a, b) => a.nr - b.nr).map((f) => ({ nr: f.nr, page: f.page + 1, room: room(f) }))); };
  /** The pages as pictures with the numbers on them. Not the PDF: some chatbots only read its text and never see where a field is. */
  async function numbered(): Promise<File[]> {
    const out: File[] = [];
    for (const [p, s] of sheets.entries()) {
      const b = await createImageBitmap(s.picture), W = Math.min(b.width, 1600), k = W / s.w, c = mk('canvas', { width: W, height: Math.round(k * s.h) }), ctx = c.getContext('2d')!;
      ctx.drawImage(b, 0, 0, c.width, c.height); b.close();
      ctx.textAlign = 'center';
      for (const f of fields.filter((q) => q.page === p)) {
        const l = labelSpot(f, f.nr, s.busy);
        ctx.fillStyle = 'rgba(53,80,200,.12)'; ctx.fillRect(f.x * k, f.y * k, f.w * k, f.h * k);
        ctx.fillStyle = BLUE; ctx.beginPath(); ctx.roundRect(l.x * k, l.y * k, l.w * k, l.h * k, k); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = `600 ${2.9 * k}px system-ui, sans-serif`; ctx.fillText(String(f.nr), (l.x + l.w / 2) * k, (l.y + 2.85) * k);
      }
      out.push(new File([await jpeg(c, 0.85)], `arbeitsblatt-seite-${p + 1}.jpg`, { type: 'image/jpeg' }));
    }
    return out;
  }
  /** Made before the tap: the share sheet only opens right after one. */
  const prepare = () => {
    if (pictures) return;
    number(true); paint(); save();
    const mine = fields, my = job;
    numbered().then((got) => { if (my === job && mine === fields && step === 2) { pictures = got; show(); } }, (e) => { if (my === job) { note = plain(e, 'Die Bilder für die KI konnten nicht erstellt werden. Schließ andere Apps und versuch es noch einmal.'); show(); } });
  };
  const canShare = () => navigator.maxTouchPoints > 0 && !!pictures && !!navigator.canShare?.({ files: pictures }); // computers have no AI app to share with
  const isSent = () => { sent = true; go(3); };
  const share = () => {
    const ask = prompt();
    void navigator.clipboard?.writeText(ask).catch(() => {}); // some apps drop the text that comes with pictures
    pending = true;
    navigator.share({ files: pictures!, text: ask }).then(() => { if (pending) isSent(); }, (e: Error) => { if (pending && e.name !== 'AbortError') { manual = true; show(); } }).finally(() => { pending = false; });
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && pending) { pending = false; isSent(); } }); // some AI apps never report back

  // ---------- the answer ----------
  function take(t: string) {
    text = t.slice(0, ANSWER_MAX);
    if (!t.trim()) { note = 'Es ist nichts kopiert. Kopiere zuerst die Antwort der KI.'; return show(); }
    if (t.trim().endsWith(PROMPT_END)) { note = 'Das ist noch der Prompt. Kopiere zuerst die Antwort der KI.'; return show(); }
    const { texts, unsure, complete } = parseAnswers(t), hit = fields.filter((f) => texts.has(f.nr)), strange = [...texts.keys()].filter((n) => !fields.some((f) => f.nr === n)).length;
    if (!hit.length) { note = 'Darin finde ich keine Antworten zu deinen Feldern. Kopiere die ganze Antwort der KI.'; return show(); }
    for (const f of hit) { f.text = texts.get(f.nr)!; f.unsure = unsure.has(f.nr); f.skip = !f.text && !f.unsure; }
    write(...hit);
    sent = true;
    changed();
    go(4);
    if (!complete && fields.some((f) => !f.text && !f.skip && !f.unsure)) note = 'Das Ende der Antwort fehlt. Schreib der KI „weiter“ und füge den Rest unter „Antwort“ auch noch ein.';
    else if (strange) note = `Die KI hat ${strange === 1 ? 'eine Nummer' : `${strange} Nummern`} beantwortet, die es hier nicht gibt. Passt die Antwort zu diesem Blatt?`;
    show();
  }

  // ---------- the finished sheet ----------
  const makePdf = () => pdf ??= (() => {
    const leaves = sheets.map((s, p) => ({ w: s.w, h: s.h, picture: s.picture, strokes: fields.filter((f) => f.page === p).flatMap((f) => (f.ink?.strokes ?? []).map((q) => ({ ...q, pts: q.pts.map(([x, y]): [number, number] => [x + f.x, y + f.y]) }))) }));
    const mine: Pdf = { file: sheetPdf(isPdf(file!) ? file : null, leaves, pen!.ink).then((b) => (mine.ready = new File([b], `${file!.name.replace(/\.[^.]+$/, '')} fertig.pdf`, { type: 'application/pdf' }))) };
    mine.file.catch(() => {});
    return mine;
  })();
  async function give() {
    const mine = makePdf();
    try {
      await shareFiles([mine.ready ?? await mine.file]);
      countExport('pdf', sheets.length);
    } catch (e) {
      const { name } = e as Error;
      if (name === 'AbortError') return;
      if (name === 'NotAllowedError' && mine.ready && !mine.asked) { mine.asked = true; host.toast('Die PDF ist fertig. Tippe bitte noch einmal auf den Knopf.'); } // the tap was too long ago
      else if (mine.ready) { download(mine.ready, mine.ready.name); countExport('pdf', sheets.length); }
      else { pdf = null; host.toast('Die PDF konnte nicht erstellt werden. Versuch es noch einmal.'); }
    }
  }

  // ---------- the panel: always just the one thing that comes next ----------
  const b = (label: string, onclick: () => void, className = '') => mk('button', { type: 'button', textContent: label, onclick, className });
  const p = (t: string, className = '') => mk('p', { textContent: t, className });
  const warn = (t: string) => { const e = p(t, 'note warn'); e.setAttribute('role', 'alert'); return e; };
  const many = (n: number) => `${n} ${n === 1 ? 'Feld' : 'Felder'}`;
  function show() {
    const on = sheets.length > 0;
    nav.hidden = !on || !!sel;
    nav.replaceChildren(...STEPS.map((t, i) => {
      const n = i + 1, k = b(`${n}. ${t}`, () => go(n)), ok = n <= 2 ? n === 1 || fields.length > 0 : n === 3 ? fields.length > 0 : fields.some((f) => f.text);
      k.disabled = !ok;
      if (n === step) k.setAttribute('aria-current', 'step');
      return mk('li', { className: n === step ? 'now' : n < step ? 'done' : '' }, k);
    }));
    body.replaceChildren(...(working ? busyView() : !on ? startView() : sel ? fieldView(sel) : adding ? addView() : [fieldsView, aiView, answerView, doneView][step - 1]()));
  }
  const busyView = () => { const t = p(working, 'ws-big'); t.setAttribute('role', 'status'); return [t, mk('progress', {})]; };
  const startView = () => [
    mk('h2', { textContent: 'Arbeitsblatt ausfüllen' }), p('Die App findet die freien Stellen, deine KI löst die Aufgaben, und die Antworten stehen in deiner Handschrift auf dem Blatt.'),
    ...(wrong ? [warn(wrong)] : []), pick('PDF oder Foto auswählen', 'primary'), p('Beim Foto: Blatt auf einen dunklen Tisch legen, alle vier Ecken ins Bild. Die App rückt es gerade.', 'muted small'),
  ];
  const fieldsView = () => fields.length
    ? [mk('h2', { textContent: `${many(fields.length)} gefunden` }), p('Fehlt eins oder ist eins zu viel? Tippe ein Feld an, dann kannst du es verschieben, größer ziehen oder löschen.'), mk('div', { className: 'ws-row' }, b('Feld hinzufügen', add), b('Weiter', () => go(2), 'primary'))]
    : [mk('h2', { textContent: 'Keine freien Stellen gefunden' }), p('Zeig der App selbst, wo du schreiben willst.'), b('Feld hinzufügen', add, 'primary')];
  const add = () => { adding = true; sel = null; paint(); show(); };
  const addView = () => [mk('h2', { textContent: 'Wo soll das Feld hin?' }), p('Tippe auf eine Schreiblinie oder zieh ein Feld auf.'), b('Abbrechen', () => { adding = false; paint(); show(); })];
  function fieldView(f: Field) {
    const area = mk('textarea', { value: f.text, rows: 2, placeholder: 'Antwort, kommt von der KI oder von dir' }), state = mk('div', { className: 'ws-state' });
    area.setAttribute('aria-label', `Antwort in Feld ${f.nr}`);
    const tell = () => {
      const gone = f.ink?.missing ?? [];
      state.replaceChildren(...(f.ink && !f.ink.fits ? [warn('Zu lang für dieses Feld. Kürze den Text oder zieh das Feld größer.')] : gone.length ? [warn(`Fehlt in deiner Handschrift: ${gone.join(' ')}`)] : f.unsure ? [p('Die KI war sich hier nicht sicher. Prüf die Antwort.', 'note info')] : []));
    };
    let wait = 0;
    area.oninput = () => { f.text = area.value.slice(0, 2000); f.skip = false; clearTimeout(wait); wait = window.setTimeout(() => { changed(f); tell(); }, 250); };
    area.onchange = () => { f.unsure = false; tell(); };
    const lines = (n: number) => { f.rows = n; changed(f); show(); }, less = b('−', () => lines(f.rows - 1)), more = b('+', () => lines(f.rows + 1));
    less.disabled = !f.rows; more.disabled = f.h / (f.rows + 1) < 3.5;
    less.setAttribute('aria-label', 'Eine Schreiblinie weniger'); more.setAttribute('aria-label', 'Eine Schreiblinie mehr');
    tell();
    return [mk('div', { className: 'ws-row head' }, mk('h2', { textContent: `Feld ${f.nr}` }), b('Fertig', () => { if (wait) { clearTimeout(wait); changed(f); } select(null); }, 'primary')), area, state,
      mk('div', { className: 'ws-row' }, mk('div', { className: 'ws-count' }, less, mk('span', { textContent: f.rows ? `${f.rows} ${f.rows === 1 ? 'Linie' : 'Linien'}` : 'ohne Linien' }), more), b('Löschen', () => remove(f), 'danger'))];
  }
  function aiView() {
    prepare();
    const wait = !pictures, easy = !manual && canShare(), one = sheets.length === 1;
    const copy = b('Prompt kopieren', () => { (async () => navigator.clipboard.writeText(prompt()))().then(() => { host.toast('Prompt kopiert.'); isSent(); }, () => host.toast('Kopieren ging nicht. Tippe noch einmal auf den Knopf.')); }, 'primary');
    const keep = b(one ? 'Blatt mit Nummern sichern' : 'Seiten mit Nummern sichern', () => pictures!.forEach((f) => download(f, f.name)));
    keep.disabled = copy.disabled = wait;
    const send = b(wait ? 'Wird vorbereitet …' : 'An KI-App senden', share, 'primary');
    send.disabled = wait;
    return [mk('h2', { textContent: 'An eine KI schicken' }), ...(note ? [warn(note)] : []),
      ...(wait || easy ? [p('Blatt und Prompt (der Auftrag an die KI) gehen zusammen raus. Wähle ChatGPT, Gemini oder Claude und schick beides ab. Steht dort nur das Blatt, füg den Prompt ein: er ist schon kopiert.'), send] : [p(`Die KI braucht beides im selben Chat. Erst ${one ? 'das Blatt' : 'die Seiten'} sichern und in ChatGPT, Gemini oder Claude anhängen. Dann den Prompt (den Auftrag) kopieren, dort einfügen und abschicken.`), mk('div', { className: 'ws-row' }, keep, copy)]),
      p('Das Blatt geht an den Anbieter der KI. Decke Namen und Privates vorher ab.', 'muted small'),
      ...(easy ? [b('Klappt nicht? Selbst einfügen', () => { manual = true; show(); }, 'link')] : [])];
  }
  function answerView() {
    const area = mk('textarea', { value: text, rows: 3, spellcheck: false, placeholder: 'Hier hineintippen und „Einsetzen“ wählen' }), read = !!navigator.clipboard?.readText;
    area.setAttribute('aria-label', 'Antwort der KI');
    area.onpaste = (e) => { const t = e.clipboardData?.getData('text/plain'); if (t) { e.preventDefault(); take(t); } };
    area.oninput = () => { text = area.value.slice(0, ANSWER_MAX); };
    const own = mk('details', { open: !read || !!text }, mk('summary', { textContent: 'Klappt nicht?' }), area, b('Übernehmen', () => take(area.value)));
    return [mk('h2', { textContent: 'Antwort einfügen' }), p('Kopiere die ganze Antwort der KI und komm hierher zurück.'), ...(note ? [warn(note)] : []),
      ...(read ? [b('Antwort einfügen', () => { navigator.clipboard.readText().then(take, () => { note = 'Das Einfügen wurde nicht erlaubt. Tippe noch einmal auf den Knopf und dann auf „Einsetzen“. Oder nimm das Textfeld.'; show(); body.querySelector('details')!.open = true; }); }, 'primary')] : []), own];
  }
  function doneView() {
    if (pen) setTimeout(() => { if (step === 4 && !sel) makePdf(); }, 400); // ready before the tap
    const full = fields.filter((f) => f.ink?.strokes.length).length, gone = [...new Set(fields.flatMap((f) => f.ink?.missing ?? []))];
    const list = (t: string, of: Field[]) => (of.length ? [mk('div', { className: 'ws-check' }, p(t), mk('div', {}, ...of.map((f) => { const k = b(String(f.nr), () => select(f, true), 'chip'); k.setAttribute('aria-label', `Feld ${f.nr} öffnen`); return k; })))] : []);
    return [mk('h2', { textContent: full === fields.length ? 'Alles ausgefüllt' : `${full} von ${fields.length} Feldern ausgefüllt` }), ...(note ? [warn(note)] : []),
      ...list('Zu lang, bleibt leer:', fields.filter((f) => f.ink && !f.ink.fits)), ...list('Die KI war unsicher:', fields.filter((f) => f.unsure && f.ink?.fits !== false)), ...list('Noch leer:', fields.filter((f) => !f.text && !f.skip && !f.unsure)), ...list('Von der KI leer gelassen:', fields.filter((f) => f.skip)),
      ...(gone.length ? [warn(`Fehlt in deiner Handschrift, rot markiert: ${gone.join(' ')}`)] : []),
      p(`Geschrieben mit „${host.name()}“. Tippe eine Antwort an, um sie zu ändern. Prüf alles, auch KIs machen Fehler.`, 'muted small'), b('PDF teilen', () => void give(), 'primary')];
  }

  // ---------- open and close ----------
  const fit = () => { const v = window.visualViewport; root.style.height = v && Math.abs(v.scale - 1) < 0.01 ? `${v.height}px` : ''; }; // above the keyboard
  window.visualViewport?.addEventListener('resize', fit);
  let width = 0;
  new ResizeObserver(() => { if (view.clientWidth !== width && !drag) { width = view.clientWidth; paint(); } }).observe(view); // the numbers keep a readable size
  const shut = () => { root.hidden = true; localStorage.removeItem(OPEN); document.getElementById('sheetOpen')?.focus({ preventScroll: true }); };
  close.onclick = shut;
  addEventListener('keydown', (e) => { if (e.key !== 'Escape' || root.hidden) return; if (sel || adding) select(null); else shut(); });

  return {
    open() {
      pen = host.pen();
      if (!pen) return host.toast('Erst eine Handschrift auswählen oder anlegen.');
      root.hidden = false;
      localStorage.setItem(OPEN, String(Date.now()));
      fit();
      if (sheets.length) { write(...fields); pdf = null; } // another handwriting or size may be chosen now
      else if (!working) {
        let k: Kept | null = null;
        try { k = JSON.parse(localStorage.getItem(KEEP) ?? 'null'); } catch { /* unreadable: start anew */ }
        if (k && Date.now() - k.at < DAYS && 'caches' in window) { const kept = k; keptFile(kept).then((f) => { if (f && !sheets.length && !working) void load(f, kept); else if (!f) forget(); }, forget); } else if (k) forget();
      }
      paint(); show();
      root.focus({ preventScroll: true });
    },
  };
}
