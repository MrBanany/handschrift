import './sheet.css';
import { add as keep, filesOf, mark, nameOf, oldFiles, recent, sheetFor, thumb, update, type Entry } from './ablage';
import { countExport } from '../count';
import { sheetName } from '../export/name';
import { download, shareFiles } from '../export/png';
import { pruefe } from '../renderer/pruefen';
import { hochladen } from '../hochladen';
import { ANSWER_MAX, parseAnswers } from './answers';
import { order, type Rule, type Spot } from './detect';
import { free, inOrder, isPdf, loadSheet, PAGES_MAX, type Sheet, type Source } from './load';
import { packFile, pageText } from './pack';
import { explainPrompt, sheetContent } from '../verstehen';
import { sheetBooks } from './book';
import { sheetPdf } from './pdf';
import { inRow, labelSpot, numbered, numberFields, packPictures } from './picture';
import { evenSize, isTick, place, roomOf, type Pen, type Written } from './place';
import { zeichnen, type Line } from './zeichnen';
import { BLIND, PROMPT_END, SAY, SAY_MORE, SAY_PDF, sheetPrompt } from './prompt';

const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };
const svg = (tag: string, at: Record<string, string | number>, ...kids: (Node | string)[]) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v)); e.append(...kids); return e; };
const plain = (e: unknown, otherwise: string) => ((e as Error | null)?.constructor === Error ? (e as Error).message : otherwise); // the app's own errors say what to do, a library's do not

export interface Host { toast: (msg: string) => void; pen: () => Pen | null; name: () => string; fach?: () => string }
/** skip: the AI says it stays empty. ink: the answer as written, made again whenever text, size or handwriting change. full: how big its letters could be (mm). */
interface Field extends Spot { page: number; nr: number; text: string; unsure?: boolean; skip?: boolean; ink?: Written; full?: number }

interface Out { files: Promise<File[]>; ready?: File[]; asked?: boolean }
type Kind = 'pdf' | 'goodnotes';
/** What goes to the AI: prompt and sheet as pictures, which chats take without an account, and as one PDF, which needs one. */
interface Pack { pictures?: File[]; pdf?: File; failed?: string }

const REACH = 22; // px around a field that still count as it: a finger needs 44
const OPENED = 'Das Teilen-Menü ist noch offen. Schließ es und versuch es noch einmal.';
const STEPS = ['Felder', 'KI', 'Antwort', 'Fertig'];

// ---------- the sheet survives a restart: an iPad ends web apps in the background, and that is where this one is while the AI works ----------
const KEEP = 'blatt-wartet', OPEN = 'blatt-offen', DAYS = 7 * 864e5;
/** id: in the list (ablage.ts). files, pages, top: missing in a sheet begun before 2027, that was one file with all of its pages. */
interface Kept { id?: number; at: number; name: string; type: string; step: number; sent: boolean; tries?: number; words?: string; fields: Omit<Field, 'ink'>[]; files?: { name: string; type: string }[]; pages?: Source[]; top?: number; drawn?: Line[] }
/** This screen comes back by itself when the app starts again. Not while a sheet is being opened: one that is too big for the device would end the app every time. */
const stay = () => { try { localStorage.setItem(OPEN, String(Date.now())); } catch { /* storage full: then it is opened by hand */ } };
/** The file an app from before the list kept for the sheet in KEEP. It must not wait for a later sheet, or it would open under that one's fields. */
const dropOld = () => { if ('caches' in window) caches.delete(KEEP).catch(() => {}); };
const forget = () => { localStorage.removeItem(KEEP); dropOld(); };

/** Tasks that want lines or drawings; the app only writes. */
const DRAW = /^(?:verbinde[nt]?|zeichne[nt]?|skizzier\w*|male[nt]?|unterstreiche\w*|markiere\w*|umkreise\w*|draw|underline|circle|connect)[.,:;!]?$/i;

interface Got { files?: File[]; answer?: string }
let ui: ReturnType<typeof build> | null = null;
/** Opens the worksheet screen; the last sheet is still there. got: shared by another app, the files of a new sheet or the AI's answer to the last one. */
export const openSheet = (host: Host, got?: Got) => (ui ??= build(host)).open(got);

function build(host: Host) {
  let file: File | null = null, sheets: Sheet[] = [], fields: Field[] = [], step = 1, sent = false, top = 0, sel: Field | null = null, adding = false, pen: Pen | null = null;
  let id = 0, ask: { entry: Entry<Kept>; text: string } | null = null; // id: of the open sheet in the list, 0 when there is no room for it
  let job = 0, working = '', wrong = '', note = '', blind = false, pending = false, pack: Pack | null = null, text = '', words = SAY;
  let outs: Partial<Record<Kind, Out>> = {}, draw = false; // draw: "Selbst zeichnen" is on
  let files: File[] = [], leaf: Sheet | null = null, done: string[] = [], back: (() => void) | null = null; // leaf: the page being looked at; done: pictures of the pages read so far; back: undoes taking a page out

  const title = mk('strong', { textContent: 'Arbeitsblatt' }), sub = mk('span', { className: 'muted small' });
  const PICK = 'application/pdf,image/png,image/jpeg';
  /** What was picked or dropped, if the app can open all of it; otherwise says which file it cannot, and the open sheet stays. */
  const usable = (then: (fs: File[]) => Promise<void>) => (fs: File[]) => {
    const bad = fs.find((f) => !isPdf(f) && !f.type.startsWith('image/'));
    if (!bad) return void then(inOrder(fs));
    const say = `„${bad.name}“ geht hier nicht. Nimm eine PDF oder ein Foto.`;
    if (sheets.length) host.toast(say); else { wrong = say; show(); }
  };
  const pick = (label: string, cls = '', then: (fs: File[]) => Promise<void> = load) => {
    const i = mk('input', { type: 'file', accept: PICK, multiple: true });
    i.onchange = () => { const fs = [...i.files ?? []]; i.value = ''; if (fs.length) usable(then)(fs); };
    return mk('label', { className: `button ${cls}` }, label, i);
  };
  const other = mk('button', { type: 'button', textContent: 'Anderes Blatt', onclick: () => void leave().then((ok) => { if (ok) { void load(null); body.querySelector('input')?.focus({ preventScroll: true }); } }) }), nav = mk('ol', { className: 'ws-steps' }), body = mk('div', { className: 'ws-body' }), view = mk('div', { className: 'ws-view' }), panel = mk('aside', { className: 'ws-panel' }, nav, body);
  const root = mk('div', { id: 'ws', hidden: true }, mk('header', { className: 'ws-bar' }, mk('div', {}, title, sub), other), mk('div', { className: 'ws-main' }, view, panel));
  const tab = document.getElementById('sheet')!, away = () => root.hidden || !tab.classList.contains('on');
  tab.append(root);
  const pad = zeichnen<Sheet>({ view, sheets: () => sheets, ink: () => pen!.ink, changed: () => { changed(); show(); },
    width: () => { const w = fields.flatMap((f) => f.ink?.strokes.filter((q) => !q.missing).map((q) => q.w) ?? []).sort((a, b) => a - b); return w[w.length >> 1] ?? 0.5; } }); // as thick as the writing
  const drawing = (on: boolean) => { draw = on; if (!on) pad.stop(); sel = null; adding = false; paint(); show(); };

  // ---------- state ----------
  let later = 0;
  const save = () => {
    clearTimeout(later);
    later = window.setTimeout(saveNow, 300);
  };
  const asKept = (): Kept => ({ ...(id && { id }), at: Date.now(), name: file!.name, type: file!.type, step, sent, fields: fields.map(({ ink: _, ...f }) => f), files: files.map(({ name, type }) => ({ name, type })), pages: sheets.map((s) => s.from), top, words, drawn: pad.keep() });
  function saveNow() {
    clearTimeout(later);
    if (!file) return;
    const k = asKept();
    if (id) update<Kept>(id, { kept: k }).catch(() => {}); // the line below still has it
    try { localStorage.setItem(KEEP, JSON.stringify(k)); } catch { /* storage full: then the sheet is picked again after a restart */ }
  }
  // ---------- the other sheets (ablage.ts) ----------
  const last = recent<Kept>((e) => void reopen(e), () => { if (!sheets.length && !working) show(); }, host.toast);
  /** Into the list, or there with other files. Files first: a restart in between must not look for pages that are not stored. */
  async function store() {
    const my = job;
    try { const now = await keep(asKept(), files, id ? { id } : undefined); if (my === job) { id = now; saveNow(); } } catch (e) { if (my === job) id = 0; host.toast((e as Error).message); }
  }
  const snap = async () => { const my = id; if (my && sheets[0]) await thumb(sheets[0], [...fields.filter((f) => f.page === 0), { x: 0, y: 0, ink: { strokes: pad.of(sheets[0]) } }], pen!.ink).then((pic) => update<Kept>(my, { pic })).catch(() => {}); };
  /** Before another sheet comes: this one goes into the list as it is now. */
  async function leave() {
    if (!sheets.length) return true;
    if (!id) await store();
    saveNow();
    await snap();
    return !!id || confirm('Für dieses Blatt ist kein Platz mehr frei. Wenn du jetzt wechselst, ist es weg. Trotzdem wechseln?');
  }
  async function reopen(e: Entry<Kept>) {
    const fs = await filesOf(e.id).catch(() => []);
    if (!fs.length) { host.toast('Dieses Blatt lässt sich nicht öffnen. Wähle die Datei neu aus.'); return false; }
    if (working || !await leave()) return false;
    await load(fs, { ...e.kept, id: e.id });
    return id === e.id && sheets.length > 0;
  }
  let resuming = false;
  /** After a restart: the sheet that was open. One from before there was a list goes into it first. */
  async function resume(got: Got) {
    if (resuming || (sheets.length && !got.files && !got.answer)) return;
    resuming = true;
    try {
      let k: Kept | null = null, lost = false;
      if (!sheets.length) try { k = JSON.parse(localStorage.getItem(KEEP) ?? 'null'); } catch { /* unreadable: start anew */ }
      const fs = k ? k.id ? await filesOf(k.id) : await oldFiles(KEEP, k) : [];
      if (k && fs.length && !k.id) { const now = await keep(k, fs).catch(() => 0); if (now) { k.id = now; try { localStorage.setItem(KEEP, JSON.stringify(k)); } catch { /* storage full: it is in the list */ } dropOld(); } else lost = k.fields.some((f) => f.text); } // lost: no room in the list, another sheet would take its place
      if (got.files && (!lost || confirm(`Das neue Blatt öffnen? „${k!.name}“ mit seinen Antworten wird dafür geschlossen.`))) { if (await leave()) usable(load)(got.files); return; }
      if (k && (!fs.length || (k.id && Date.now() - k.at >= DAYS))) forget();
      else if (k && (k.tries ?? 0) > 1) wrong = 'Das letzte Blatt ließ sich zweimal nicht wieder öffnen. Wähle es neu aus, am besten nur die Seiten, die du brauchst.';
      else if (k && !sheets.length && !working) await load(fs, k);
      if (got.answer) { await last.load(); if (sheets.length || last.all.length) take(got.answer); if (!sheets.length && !working) host.toast('Zu dieser Antwort finde ich kein Blatt. Öffne das Blatt und füg sie dort ein.'); }
    } catch { /* the storage does not answer: a sheet can still be picked */ } finally { resuming = false; void last.load(); }
  }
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
  const number = () => {
    fields = sheets.flatMap((_, p) => order(fields.filter((f) => f.page === p)));
    numberFields(fields, sent ? top : 0);
  };
  const given = () => { sent = true; top = Math.max(top, ...fields.map((f) => f.nr)); };
  /** Fields or texts are different now: what was made from them is out of date. */
  const changed = (f?: Field) => { back = null; pack = null; outs = {}; if (f) write(f); number(); save(); paint(); };
  const go = (n: number) => { step = n; leaf = null; ask = null; back = null; sel = null; adding = false; draw = false; pad.stop(); note = ''; save(); paint(); show(); };

  const reading = (my: number) => (p: number, read: Sheet[]) => { if (my === job) { done = read.map((s) => s.url); working = p > 1 ? `Seite ${p} wird gelesen …` : 'Die App sucht die freien Stellen …'; show(); } };
  const fieldsOf = (got: Sheet[], first = 0) => got.flatMap((s, i) => s.spots.map((q): Field => ({ ...q, page: first + i, nr: 0, text: '' })));
  async function load(fs: File[] | null, kept?: Kept) {
    const my = ++job;
    saveNow();
    free(sheets);
    files = []; leaf = back = null;
    file = null; sheets = []; fields = []; sel = null; adding = false; sent = false; top = 0; blind = false; words = SAY; step = 1; wrong = note = text = ''; pack = null; outs = {};
    id = kept?.id ?? 0; ask = null; draw = false; pad.stop(); pad.restore([], () => undefined);
    if (!fs) { working = ''; forget(); paint(); show(); return last.load(); }
    working = 'Das Blatt wird geöffnet …'; done = [];
    localStorage.removeItem(OPEN);
    if (kept) try { localStorage.setItem(KEEP, JSON.stringify({ ...kept, tries: (kept.tries ?? 0) + 1 })); } catch { /* storage full */ }
    paint(); show();
    try {
      const got = await loadSheet(fs, reading(my), { want: kept?.pages, old: !!kept });
      if (my !== job) return free(got);
      sheets = got; files = fs; file = fs[got[0].from.file];
      if (kept) {
        for (const q of kept.fields) { const page = kept.pages ? got.findIndex((s) => s.from === kept.pages![q.page]) : q.page; if (got[page]) fields.push({ ...q, page }); }
        pad.restore(kept.drawn, (n) => got[kept.pages ? got.findIndex((s) => s.from === kept.pages![n]) : n]);
        top = kept.top ?? Math.max(0, ...fields.map((q) => q.nr));
        step = kept.step; sent = kept.sent; words = kept.words ?? SAY; write(...fields);
      } else { fields = fieldsOf(got); number(); dropOld(); await store(); if (my !== job) return; }
    } catch (e) {
      if (my !== job) return;
      wrong = plain(e, 'Diese Datei lässt sich nicht öffnen. Nimm eine PDF oder ein Foto.');
      if (kept) forget();
    }
    working = '';
    if (!away()) stay();
    save(); paint(); show();
    await snap(); await last.load();
  }

  // ---------- pages: one more, one less, another order ----------
  /** Does something with the files that takes a moment; the sheet stays as it is if that fails. */
  async function pages(what: (my: number) => Promise<void>) {
    const my = ++job;
    working = 'Das Blatt wird geöffnet …'; done = []; sel = null; adding = false; draw = false; pad.stop(); note = '';
    paint(); show();
    let failed = '';
    try { await what(my); } catch (e) { failed = plain(e, 'Diese Datei lässt sich nicht öffnen. Nimm eine PDF oder ein Foto.'); }
    if (my !== job) return;
    working = '';
    go(1);
    if (failed) { note = failed; show(); }
  }
  const join = (fs: File[]) => pages(async (my) => {
    const got = await loadSheet(fs, reading(my), { room: PAGES_MAX - sheets.length });
    if (my !== job) return free(got);
    for (const s of got) s.from.file += files.length;
    fields.push(...fieldsOf(got, sheets.length));
    files = [...files, ...fs]; sheets = [...sheets, ...got];
    number();
    await store();
    if (my !== job) return;
    changed();
    setTimeout(() => view.children[sheets.length - got.length]?.scrollIntoView({ behavior: 'smooth' }));
  });
  /** A photo turned, or taken as it was: its fields are looked for anew. */
  const again = (s: Sheet, from: Source) => pages(async (my) => {
    const [now] = await loadSheet(files, reading(my), { want: [from] }), p = sheets.indexOf(s);
    if (my !== job) return free([now]);
    fields = [...fields.filter((f) => f.page !== p), ...fieldsOf([now], p)];
    sheets = sheets.map((q) => (q === s ? now : q)); free([s]);
    changed();
  });
  function arrange(now: Sheet[]) {
    const was = sheets, then = fields.map((f) => ({ f, page: f.page })), out = was.filter((s) => !now.includes(s));
    fields = fields.filter((f) => now.includes(was[f.page]));
    for (const f of fields) f.page = now.indexOf(was[f.page]);
    sheets = now; leaf = null;
    changed();
    free(out); // its picture would stay in memory for good
    if (out.length) back = () => { for (const s of out) s.url = URL.createObjectURL(s.picture); sheets = was; fields = then.map(({ f, page }) => Object.assign(f, { page })); changed(); show(); };
    show();
  }

  // ---------- the pages ----------
  const perMm = (p: number) => (view.querySelector<HTMLElement>(`.ws-page[data-p="${p}"]`)?.clientWidth || 600) / sheets[p].w; // CSS px
  const spot = (f: Spot, s: Sheet) => `left:${(f.x / s.w) * 100}%;top:${(f.y / s.h) * 100}%;width:${(f.w / s.w) * 100}%;height:${(f.h / s.h) * 100}%`;
  const path = (q: { pts: [number, number][]; w: number; missing?: boolean }) => svg('path', { d: `M${q.pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}${q.pts.length > 1 ? '' : 'h.01'}`, 'stroke-width': q.w.toFixed(3), stroke: q.missing ? '#d11' : pen!.ink });
  function layer(s: Sheet, p: number) {
    const g: Node[] = [], size = Math.min(1.7, Math.max(1, 13 / (3.6 * perMm(p)))), mine = fields.filter((f) => f.page === p);
    for (const f of mine) {
      if (f.ink?.strokes.length) g.push(svg('g', { transform: `translate(${f.x} ${f.y})` }, ...f.ink.strokes.map(path)));
      else if (!(step === 4 && f.skip)) {
        const l = labelSpot(f, f.nr, s.busy, size, mine);
        g.push(svg('rect', { x: l.x, y: l.y, width: l.w, height: l.h, rx: l.h * 0.28, class: f.ink && !f.ink.fits ? 'bad' : 'nr' }), svg('text', { x: l.x + l.w / 2, y: l.y + l.h * 0.78, 'font-size': l.h * 0.78 }, String(f.nr)));
      }
    }
    return svg('svg', { viewBox: `0 0 ${s.w} ${s.h}`, 'aria-hidden': 'true' }, ...g, ...pad.of(s).map(path));
  }
  const frames = new Map<Field, HTMLElement>();
  /** Draws fields and writing; the pictures of the pages stay where they are. */
  function paint() {
    view.hidden = !sheets.length; root.classList.toggle('start', !sheets.length); root.classList.toggle('adding', adding); root.classList.toggle('done', step === 4); root.classList.toggle('draw', draw);
    other.hidden = !sheets.length;
    sub.textContent = file?.name ?? '';
    if (view.childElementCount !== sheets.length || sheets.some((s, p) => view.children[p].querySelector('img')!.src !== s.url)) view.replaceChildren(...sheets.map((s, p) => {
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
  let drag: { id: number; how: 'tap' | 'move' | 'tl' | 'br' | 'new'; f: Field | null; from: Spot | null; p: number; x: number; y: number; moved: boolean; ghost?: HTMLElement } | null = null;
  const where = (e: PointerEvent, p: number): [number, number] => { const r = view.children[p].getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * sheets[p].w, ((e.clientY - r.top) / r.height) * sheets[p].h]; };
  view.onpointerdown = (e) => {
    if (draw) return pad.down(e);
    const t = e.target as HTMLElement, page = t.closest<HTMLElement>('.ws-page');
    if (!page || e.button || !e.isPrimary || (drag && drag.how !== 'tap' && drag.id !== e.pointerId)) return; // the palm, while the pen moves a field
    const p = Number(page.dataset.p), [x, y] = where(e, p), mine = !adding && !!t.closest('.ws-field.sel');
    const near = adding ? null : fields.filter((f) => f.page === p).map((f) => ({ f, d: Math.hypot(Math.max(f.x - x, 0, x - f.x - f.w), Math.max(f.y - y, 0, y - f.y - f.h)) * perMm(p) })).filter((q) => q.d < REACH).sort((a, b) => a.d - b.d || a.f.w * a.f.h - b.f.w * b.f.h)[0]?.f ?? null;
    // right on another field: that one is meant, not the zone around the selected one
    const how = mine && (t.dataset.h || near === sel || !near) ? (t.dataset.h as 'tl' | 'br' | undefined) ?? 'move' : adding || (e.pointerType === 'mouse' && !near) ? 'new' : 'tap';
    const f = how === 'tap' ? near : how === 'new' ? null : sel;
    drag = { id: e.pointerId, how, f, from: f && { ...f }, p, x, y, moved: false };
    if (how !== 'tap') { e.preventDefault(); view.setPointerCapture(e.pointerId); }
  };
  view.onpointermove = (e) => {
    if (draw) return pad.move(e);
    if (drag?.id !== e.pointerId) return;
    const { how, f, from, p } = drag!, s = sheets[p], [x, y] = where(e, p), dx = x - drag.x, dy = y - drag.y;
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
    if (draw) return pad.up(e);
    const d = drag;
    if (d?.id !== e.pointerId) return;
    drag = null;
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
  view.onpointercancel = (e) => { if (draw) return pad.up(e); if (drag?.id !== e.pointerId) return; const { f, from, ghost } = drag!; ghost?.remove(); if (f && from) Object.assign(f, from); drag = null; paint(); };
  view.ondragstart = (e) => e.preventDefault();
  view.onkeydown = (e) => {
    if (!sel || !(e.target as HTMLElement).closest('.ws-field')) return;
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (by) { e.preventDefault(); sel.x += by[0]; sel.y += by[1]; keepIn(sel, sheets[sel.page]); changed(sel); } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(sel); }
  };

  // ---------- over to the AI ----------
  const prompt = (asPdf = false) => {
    const room = roomOf(pen!), letter = (f: Field) => isTick(f) && inRow(f, fields.filter((q) => q.page === f.page));
    return mark(sheetPrompt([...fields].sort((a, b) => a.nr - b.nr).map((f) => ({ nr: f.nr, page: f.page + 1, room: f.choice && f.choice.length <= 15 ? `genau eins davon: ${f.choice.join(' / ')}` : letter(f) ? 'höchstens 1 Zeichen' : room(f) })), asPdf), id);
  };
  /** Made before the tap: the share sheet only opens right after one. Fields that were sent keep their numbers, an answer may still come for them. */
  const prepare = () => pack ??= (() => {
    number(); paint(); save();
    const mine: Pack = {}, here = () => { if (mine === pack && step === 2 && !sel) show(); };
    const fail = (e: unknown) => { if (!mine.pictures) mine.failed ??= plain(e, 'Das Bild für die KI konnte nicht erstellt werden. Schließ andere Apps und versuch es noch einmal.'); };
    numbered(sheets, fields).then(async (pages) => {
      await packPictures(pages, prompt()).then((made) => { mine.pictures = made; }).catch(fail); // the PDF goes without them
      here();
      mine.pdf = await packFile(sheets.map((s, p) => ({ w: s.w, h: s.h, picture: pages[p], text: pageText(s.words, fields.filter((f) => f.page === p)) })), prompt(true), 'Arbeitsblatt'); // not the file's own name, there is often a pupil's in it
    }).catch(fail).finally(here);
    return mine;
  })();
  const touch = (files: File[]) => navigator.maxTouchPoints > 0 && !/Windows/.test(navigator.userAgent) && !!navigator.canShare?.({ files }); // computers have no AI app to share with
  const isSent = () => { given(); go(3); };
  const copy = (t: string, done: string) => (async () => navigator.clipboard.writeText(t))().then(() => { if (done) host.toast(done); }, () => { if (done) host.toast('Kopieren ging nicht. Tippe noch einmal auf den Knopf.'); });
  const hand = (files: File[], say: string) => {
    words = say;
    void copy(words, ''); // some apps drop the text that comes with a file; and an older answer must not wait there to be pasted
    if (!touch(files)) { files.forEach((f) => download(f, f.name)); return isSent(); }
    pending = true;
    navigator.share({ files, text: words }).then(() => { if (pending) isSent(); pending = false; }, (e: Error) => {
      if (e.name === 'InvalidStateError') return host.toast(OPENED); // the second of two taps, the first one is still waiting
      const was = pending;
      pending = false;
      if (!was || e.name === 'AbortError') return;
      files.forEach((f) => download(f, f.name)); isSent();
    });
  };
  // some AI apps never report back; and the iPad may end this app as soon as it is out of sight
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || away()) return;
    if (pending) { pending = false; isSent(); }
    if (!working) stay();
    saveNow();
  });

  // ---------- the answer ----------
  function take(t: string, here = false) {
    text = t.slice(0, ANSWER_MAX);
    if (!t.trim()) { note = 'Es ist nichts kopiert. Kopiere zuerst die Antwort der KI.'; return show(); }
    if ([SAY, SAY_MORE, SAY_PDF].includes(t.trim()) || t.trim().endsWith(PROMPT_END)) { text = ''; note = 'Das ist noch der Text für die KI. Kopiere zuerst ihre Antwort.'; return show(); }
    const { texts, unsure, complete, loose, lost } = parseAnswers(t), hit = fields.filter((f) => texts.has(f.nr)), strange = [...texts.keys()].filter((n) => !fields.some((f) => f.nr === n)).length;
    const to = here ? null : sheetFor(t, [...texts.keys()], { id, fields }, last.all);
    if (to && (to.sure || !sheets.length)) return void hop(to.entry, t);
    if (to) { ask = { entry: to.entry, text: t }; return show(); }
    if (!hit.length && t.split(PROMPT_END).pop()!.includes(BLIND)) { text = ''; blind = true; go(2); note = 'Die KI konnte das Blatt nicht sehen. Häng es noch einmal an, oder nimm den Weg unter „Klappt nicht?“.'; return show(); }
    if (!hit.length) { note = texts.size ? 'Darin finde ich keine Antworten zu deinen Feldern. Kopiere die ganze Antwort der KI.' : 'Hier sind keine Antworten zu den Feldern. Die KI ist wohl im Lernmodus. Löst die Aufgaben zusammen und bitte sie am Ende um die Liste mit allen Feldern.'; return show(); }
    blind = false;
    for (const f of hit) { f.text = texts.get(f.nr)!; if (isTick(f) && /^(?:[-–—−]|nein)$/i.test(f.text)) f.text = ''; f.unsure = unsure.has(f.nr); f.skip = !f.text && !f.unsure; }
    write(...hit);
    given();
    changed();
    go(4);
    const end = Math.max(...hit.map((f) => f.nr));
    note = [
      complete || loose ? '' : `Das Ende der Antwort fehlt. Prüf, ob Feld ${end} vollständig ist.${fields.some((f) => !f.text && !f.skip && !f.unsure) ? ' Schreib der KI „weiter“ und füge den Rest unter „Antwort“ auch noch ein.' : ''}`,
      lost.length ? `Das gehört zu keinem Feld und steht nicht auf dem Blatt: „${lost[0].slice(0, 60)}${lost[0].length > 60 ? ' …' : ''}“${lost.length > 1 ? ` und ${lost.length - 1} weitere ${lost.length > 2 ? 'Zeilen' : 'Zeile'}` : ''}.` : '',
      loose ? 'Die KI hat anders geantwortet als verlangt. Prüf, ob jede Antwort im richtigen Feld steht.' : '',
      ...hit.flatMap((f) => pruefe(f.text).map((s) => `Rechne Feld ${f.nr} nach: ${s.line}. ${s.says}`)).slice(0, 3),
      strange ? `Die KI hat ${strange === 1 ? 'eine Nummer' : `${strange} Nummern`} beantwortet, die es hier nicht gibt. Passt die Antwort zu diesem Blatt?` : '',
    ].filter(Boolean).join('\n');
    show();
  }

  /** The answer is for another sheet: that one opens and gets it. */
  async function hop(e: Entry<Kept>, t: string) {
    const was = sheets.length > 0;
    if (!await reopen(e)) return;
    take(t, true);
    note = [was ? `Die Antwort gehört zu „${nameOf(e.kept.name)}“, deshalb ist jetzt dieses Blatt offen. Das andere findest du unter „Anderes Blatt“.` : '', note].filter(Boolean).join('\n');
    show();
  }

  // ---------- the finished sheet ----------
  const make = (kind: Kind) => outs[kind] ??= (() => {
    const leaves = sheets.map((s, p) => ({ w: s.w, h: s.h, picture: s.picture, ...(isPdf(files[s.from.file]) && !s.from.slope && { pdf: files[s.from.file], page: s.from.page }), strokes: [...fields.filter((f) => f.page === p).flatMap((f) => (f.ink?.strokes ?? []).map((q) => ({ ...q, pts: q.pts.map(([x, y]): [number, number] => [x + f.x, y + f.y]) }))), ...pad.of(s)] }));
    const name = sheetName(file!.name, sheets.map((s) => pageText(s.words, [])).join('\n'), host.fach?.()), made = kind === 'pdf' ? sheetPdf(files.length === 1 && leaves.every((l) => l.pdf) ? files[0] : null, leaves, pen!.ink).then((b) => [new File([b], `${name}.pdf`, { type: 'application/pdf' })]) : sheetBooks(leaves, pen!.ink, name);
    const mine: Out = { files: made.then((f) => (mine.ready = f)) };
    mine.files.catch(() => {});
    return mine;
  })();
  let giving = false;
  async function give(kind: Kind) {
    if (giving) return; // a double tap
    giving = true;
    const mine = make(kind), what = kind === 'pdf' ? 'PDF' : 'Datei';
    try {
      const files = mine.ready ?? await mine.files;
      setTimeout(() => { giving = false; }, 1000); // not only when the menu closes: an iPad does not always say so
      await shareFiles(files);
      countExport(kind, sheets.length);
    } catch (e) {
      giving = false;
      const { name } = e as Error;
      if (name === 'AbortError') return;
      if (name === 'InvalidStateError') return host.toast(OPENED);
      if (name === 'NotAllowedError' && mine.ready && !mine.asked) { mine.asked = true; host.toast(`Die ${what} ist fertig. Tippe bitte noch einmal auf den Knopf.`); } // the tap was too long ago
      else if (mine.ready) { mine.ready.forEach((f) => download(f, f.name)); countExport(kind, sheets.length); }
      else { delete outs[kind]; host.toast(`Die ${what} konnte nicht erstellt werden. Versuch es noch einmal.`); }
    }
  }

  // ---------- the panel: always just the one thing that comes next ----------
  const b = (label: string, onclick: () => void, className = '') => mk('button', { type: 'button', textContent: label, onclick, className });
  const p = (t: string, className = '') => mk('p', { textContent: t, className });
  const warn = (t: string) => { const e = p(t, 'note warn'); e.setAttribute('role', 'alert'); return e; };
  const many = (n: number) => `${n} ${n === 1 ? 'Feld' : 'Felder'}`;
  function show() {
    const on = sheets.length > 0;
    nav.hidden = !on || !!sel || !!working || draw;
    nav.replaceChildren(...STEPS.map((t, i) => {
      const n = i + 1, k = b(`${n}. ${t}`, () => go(n)), ok = n <= 2 ? n === 1 || fields.length > 0 : n === 3 ? fields.length > 0 : fields.some((f) => f.text);
      k.disabled = !ok;
      if (n === step) k.setAttribute('aria-current', 'step');
      return mk('li', { className: n === step ? 'now' : n < step ? 'done' : '' }, k);
    }));
    body.replaceChildren(...(working ? busyView() : !on ? startView() : sel ? fieldView(sel) : draw ? drawView() : adding ? addView() : [fieldsView, aiView, answerView, doneView][step - 1]()));
  }
  const busyView = () => { const t = p(working, 'ws-big'); t.setAttribute('role', 'status'); return [t, mk('progress', {}), ...(done.length ? [mk('div', { className: 'hochladen-da' }, ...done.map((src) => mk('img', { src, alt: '' })))] : []), p('Gleich siehst du, wo die Antworten hinkommen.', 'muted small')]; };
  /** The whole sheet on a dark table, all four corners in the picture: that is the photo to take. */
  const goodPhoto = () => svg('svg', { class: 'hochladen-bild', viewBox: '0 0 132 100', role: 'img', 'aria-label': 'Gutes Foto: das ganze Blatt mit allen vier Ecken auf einem dunklen Tisch' },
    svg('rect', { x: 1, y: 1, width: 130, height: 98, rx: 10, style: 'fill:#4a4f5e;stroke:none' }), svg('path', { d: 'M43 13L92 10L96 89L38 86Z', style: 'fill:#fff;stroke:none' }),
    svg('path', { d: 'M50 24H72M49 36H86M48.5 47H87M48 58H87M47.5 69H88' }), ...['M36 16V7H45', 'M90 4H99V13', 'M103 86V95H93', 'M31 83V92H41'].map((d) => svg('path', { d, style: 'stroke:#9db0ff;stroke-width:2.5' })));
  const chooser = () => {
    const zone = mk('label', { className: 'hochladen' }, goodPhoto(), mk('span', { className: 'button primary', textContent: 'PDF oder Fotos auswählen' }), mk('small', {}, 'Mehrere Seiten gehen auf einmal.', mk('span', { className: 'ziehen', textContent: ' Oder zieh sie hierher.' })), mk('input', { type: 'file', accept: PICK, multiple: true }));
    hochladen(zone, usable(load));
    return zone;
  };
  const startView = () => [
    mk('figure', { className: 'ws-ex' }, mk('img', { src: new URL('./beispiel.png', import.meta.url).href, width: 900, height: 1040, alt: 'Ein Arbeitsblatt, die Lücken sind in Handschrift ausgefüllt' }), mk('figcaption', { textContent: 'Beispiel' })),
    mk('div', { className: 'ws-say' }, mk('h2', { textContent: 'Arbeitsblatt ausfüllen' }), p('Die App findet die Lücken, deine KI löst sie, und alles steht in deiner Handschrift auf dem Blatt.'),
      chooser(), ...(wrong ? [mk('p', { className: 'hochladen-falsch', role: 'alert', textContent: wrong })] : []),
      ...last.view(),
      b('So geht\'s', () => void import('../tour').then((m) => m.openTour('blatt'), () => host.toast('Das ließ sich nicht laden. Schließ die App und öffne sie neu.')), 'link')),
  ];
  const pagesRow = () => mk('div', { className: 'ws-leaves' }, ...sheets.map((s, i) => {
    const k = mk('button', { type: 'button', onclick: () => { leaf = s; note = ''; back = null; show(); view.children[i].scrollIntoView({ behavior: 'smooth' }); } }, mk('img', { src: s.url, alt: '' }), mk('span', { textContent: String(i + 1) }));
    k.setAttribute('aria-label', `Seite ${i + 1} drehen, verschieben oder löschen`);
    return k;
  }), ...(sheets.length < PAGES_MAX ? [pick('Seite dazu', '', join)] : []));
  function leafView(s: Sheet) {
    const i = sheets.indexOf(s), { turn = 0, raw } = s.from, fresh = !isPdf(files[s.from.file]) && !fields.some((f) => f.page === i && f.text) && !pad.of(s).length; // answers would be lost
    return [mk('div', { className: 'ws-row head' }, mk('h2', { textContent: `Seite ${i + 1}` }), b('Fertig', () => { leaf = null; show(); }, 'primary')),
      mk('div', { className: 'ws-row' }, ...(i ? [b('Nach vorn', () => arrange([...sheets.slice(0, i - 1), s, sheets[i - 1], ...sheets.slice(i + 1)]))] : []), ...(fresh ? [b('Drehen', () => void again(s, { ...s.from, turn: (turn + 1) % 4 }))] : []), ...(sheets.length > 1 ? [b('Seite löschen', () => arrange(sheets.filter((q) => q !== s)), 'danger')] : [])),
      ...(fresh ? [b(raw ? 'Wieder wie gescannt' : 'Sieht falsch aus? Original nehmen', () => void again(s, { ...s.from, raw: !raw }), 'link')] : [])];
  }
  const lying = () => sheets.findIndex((s, i) => s.w > s.h && !isPdf(files[s.from.file]) && !fields.some((f) => f.page === i) && !pad.of(s).length);
  const fieldsView = () => (leaf ? leafView(leaf) : [...foundView(), ...(lying() < 0 ? [] : [p(`Liegt Seite ${lying() + 1} quer? Tippe unten auf ihr kleines Bild und dreh sie.`, 'note info')]), ...(note ? [warn(note)] : []), ...(back ? [mk('div', { className: 'ws-row head' }, p('Seite gelöscht.'), b('Rückgängig', back))] : []), pagesRow()]);
  const foundView = () => fields.length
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
    const { pictures: made, pdf: asPdf, failed } = prepare(), easy = !made || touch(made), more = sheets.length > 1;
    const out = b(failed ? 'Noch einmal versuchen' : made ? 'Für die KI exportieren' : 'Wird vorbereitet …', () => { if (made) hand(made, more ? SAY_MORE : SAY); else { pack = null; show(); } }, 'primary');
    out.disabled = !made && !failed;
    const full = b('Als PDF exportieren', () => hand([asPdf!], SAY_PDF));
    full.disabled = !asPdf;
    const help = mk('details', { open: blind }, mk('summary', { textContent: 'Klappt nicht?' }),
      ...(easy ? [p('Keine ChatGPT-App? Sicher im Teilen-Menü das Bild und häng es auf chatgpt.com an.')] : []), p('Kommt ein Anmeldefenster? Ohne Konto nimmt ChatGPT nur wenige Bilder an. Mit einem kostenlosen Konto geht es weiter, auch in Gemini oder Copilot und auch als PDF.'),
      p('Liest die KI das Bild falsch? Füg den ganzen Auftrag als Text dazu ein.'), mk('div', { className: 'ws-row' }, full, b('Auftrag kopieren', () => void copy(prompt(), 'Auftrag kopiert.'))));
    return [mk('h2', { textContent: 'An eine KI schicken' }), ...(failed ?? note ? [warn(failed ?? note)] : []),
      p(more ? `Blatt und Auftrag stecken in ${sheets.length} Bildern. Schick alle zusammen.` : 'Blatt und Auftrag stecken zusammen in einem Bild.'),
      mk('ol', { className: 'ws-how' }, mk('li', {}, easy ? 'Exportieren und ChatGPT wählen (ohne Konto).' : `Exportieren und ${more ? 'die Bilder' : 'das Bild'} auf chatgpt.com anhängen (ohne Konto).`), mk('li', {}, 'Im Chat den kopierten Satz einfügen und abschicken.'), mk('li', {}, 'Die Antwort kopieren und hierher zurückkommen.')),
      out, p('Das Blatt geht an den Anbieter der KI. Decke Namen und Privates vorher ab.', 'muted small'), help,
      b('Ohne KI selbst ausfüllen', () => { go(4); select(fields.find((f) => !f.text) ?? fields[0], true); }, 'link')];
  }
  const askView = ({ entry, text: t }: NonNullable<typeof ask>) => [mk('h2', { textContent: 'Zu welchem Blatt gehört die Antwort?' }), p(`Ihre Nummern passen besser zu „${nameOf(entry.kept.name)}“ als zu diesem Blatt.`),
    mk('div', { className: 'ws-row' }, b(`Zu „${nameOf(entry.kept.name)}“`, () => { ask = null; void hop(entry, t); }, 'primary'), b('Zu diesem Blatt', () => { ask = null; take(t, true); }))];
  function answerView() {
    if (ask) return askView(ask);
    const area = mk('textarea', { value: text, rows: 3, spellcheck: false, placeholder: 'Hier hineintippen und „Einsetzen“ wählen' }), read = !!navigator.clipboard?.readText;
    area.setAttribute('aria-label', 'Antwort der KI');
    area.onpaste = (e) => { const t = e.clipboardData?.getData('text/plain'); if (t) { e.preventDefault(); take(t); } };
    area.oninput = () => { text = area.value.slice(0, ANSWER_MAX); };
    const own = mk('details', { open: !read || !!text }, mk('summary', { textContent: 'Klappt nicht?' }), area, b('Übernehmen', () => take(area.value)));
    return [mk('h2', { textContent: 'Antwort einfügen' }), p(`${!sent ? '' : file && touch([file]) ? 'Füg im Chat den kopierten Satz ein und schick alles ab. ' : '„Arbeitsblatt für die KI“ liegt bei deinen Downloads. Häng es im Chat an, füg den kopierten Satz ein und schick ab. '}Kopiere dann die ganze Antwort und füg sie hier ein.`), ...(note ? [warn(note)] : []),
      ...(read ? [b('Antwort einfügen', () => { navigator.clipboard.readText().then(take, () => { note = 'Das Einfügen wurde nicht erlaubt. Tippe noch einmal auf den Knopf und dann auf „Einsetzen“. Oder nimm das Textfeld.'; show(); body.querySelector('details')!.open = true; }); }, 'primary')] : []), ...(sent ? [b('Satz noch einmal kopieren', () => void copy(words, 'Satz kopiert.'), 'link')] : []), own];
  }
  function drawView() {
    const back = b('Rückgängig', () => pad.undo());
    back.disabled = !pad.any;
    return [mk('div', { className: 'ws-row head' }, mk('h2', { textContent: 'Selbst zeichnen' }), b('Fertig', () => drawing(false), 'primary')),
      p('Zeichne mit Finger oder Stift aufs Blatt. Zwei Finger verschieben und vergrößern.'), back];
  }
  function doneView() {
    const early = (kind: Kind) => (step === 4 && !sel && !draw && sheets.length ? make(kind).files.catch(() => {}) : null);
    if (pen) setTimeout(async () => { await early('pdf'); void early('goodnotes'); }, 400); // ready before the tap
    const full = fields.filter((f) => f.ink?.strokes.length).length, gone = [...new Set(fields.flatMap((f) => f.ink?.missing ?? []))];
    const list = (t: string, of: Field[]) => (of.length ? [mk('div', { className: 'ws-check' }, p(t), mk('div', {}, ...of.map((f) => { const k = b(String(f.nr), () => select(f, true), 'chip'); k.setAttribute('aria-label', `Feld ${f.nr} öffnen`); return k; })))] : []);
    return [mk('h2', { textContent: full === fields.length ? 'Alles ausgefüllt' : `${full} von ${fields.length} Feldern ausgefüllt` }), ...(note ? [warn(note)] : []),
      ...list('Zu lang, bleibt leer:', fields.filter((f) => f.ink && !f.ink.fits)), ...list('Die KI war unsicher:', fields.filter((f) => f.unsure && f.ink?.fits !== false)), ...list('Noch leer:', fields.filter((f) => !f.text && !f.skip && !f.unsure)), ...list('Von der KI leer gelassen:', fields.filter((f) => f.skip)),
      ...(gone.length ? [warn(`Fehlt in deiner Handschrift, rot markiert: ${gone.join(' ')}`)] : []),
      ...(sheets.some((s) => s.words.some((w) => DRAW.test(w.s))) ? [p('Linien, Zeichnungen und Graphen kann die App nicht. Das machst du mit „Selbst zeichnen“.', 'note info')] : []),
      b('Selbst zeichnen', () => drawing(true)),
      p(`Geschrieben mit „${host.name()}“. Tippe eine Antwort an, um sie zu ändern. Prüf alles, auch KIs machen Fehler.`, 'muted small'), mk('div', { className: 'ws-row' }, b('PDF teilen', () => void give('pdf'), 'primary'), b('In GoodNotes öffnen', () => void give('goodnotes'))), p('In GoodNotes kannst du die Antworten radieren und verschieben.', 'muted small'), ...(fields.some((f) => f.text && !f.skip) ? [b('Kannst du es erklären?', () => void copy(explainPrompt(sheetContent(sheets.map((s, i) => pageText(s.words, fields.filter((f) => f.page === i))), fields.filter((f) => f.text && !f.skip))), 'Kopiert. Füge es in den Chat mit der KI ein, sie fragt dich dann ab.'), 'link')] : [])];
  }

  // ---------- open and close ----------
  const fit = () => { const v = window.visualViewport; root.style.height = v && Math.abs(v.scale - 1) < 0.01 && v.height < innerHeight - 100 ? `${v.height - root.offsetTop}px` : ''; }; // above the keyboard
  window.visualViewport?.addEventListener('resize', fit);
  let width = 0;
  new ResizeObserver(() => { if (view.clientWidth !== width && !drag) { width = view.clientWidth; paint(); } }).observe(view); // the numbers keep a readable size
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !away() && draw) drawing(false); else if (e.key === 'Escape' && !away() && (sel || adding)) select(null); });

  return {
    open(got: Got = {}) {
      pen = host.pen();
      root.hidden = !pen; // without one the page itself says what to do
      if (!pen) return;
      fit();
      if (sheets.length) { write(...fields); outs = {}; pack = null; } // another handwriting or size may be chosen now
      if (!working) { stay(); void resume(got); }
      paint(); show();
    },
  };
}
