import './style.css';
import { foreign, grow } from './glyphstore/grow';
import { MORE, isDerived } from './scan/derive';
import { removeMade } from './glyphstore/db';
import { DEFAULT_SET, deleteSet, exportAll, exportBackup, freeName, importBackup, isDirty, listSets, loadSet as loadAll, markDirty, markSaved, remove, renameSet, saveMany, staleSets } from './glyphstore/db';
import { penWidth } from './glyphstore/pen';
import { DEFAULT_LETTER_GAP, lazy, merge, optimize, reviewKeys, type Decision, type Tuned } from './glyphstore/optimize';
import { SAMPLE_SET, SAMPLE_VERSION, SAMPLES, isSample, sampleOf, sampleVariants } from './glyphstore/sample';
import { symbolVariants } from './glyphstore/symbols';
import type { Variant } from './glyphstore/types';
import { copyPng, download, shareFiles, toPng } from './export/png';
import { toPdf } from './export/pdf';
import { forEachPage } from './export/pages';
import { fileName } from './export/name';
import { fitSize, smallest } from './renderer/fit';
import { GN_A4, glyphLines, gnHint, gnPaper, goodnotesFile } from './export/goodnotes';
import { loadPdfjs, pagesOf } from './import/load';
import { paint, setupPencil } from './import/pencil';
import { drawGuides } from './import/guides';
import { sampleLine, setupScan } from './scan/ui';
import { betaGate } from './beta';
import { breather } from './breathe';
import { openStart } from './start';
import { drawPage, type Background, type DrawOpts } from './renderer/draw';
import { DEFAULT_WORD_GAP, glyphAt, layout, profile, swapVariant, type Page, type Settings } from './renderer/layout';
import { extractBox, extractPage, isSpeck } from './segmentation/extract';
import { clean } from './renderer/clean';
import { fromClipboard } from './renderer/paste';
import { measureLines, mergeStyles, summarize, type LineMeasure, type TextStyle, WIDE } from './segmentation/style';
import { AI_PROMPT } from './prompt';
import { TEXT_MAX, takeText } from './handover';
import { iosSafariHint } from './install';
import { count, countExport } from './count';
import { CELL, CURSIVE_KEYS, CURSIVE_PAGES, MM, PAIRS, QUICK_KEYS, SINGLES, SYMBOL_KEYS, SYMBOL_PAGE, TEMPLATE_PAGES, WORDS, moreBoxes, quickBoxes } from './template/layout';
import { add as addSheet, parse as parseSheets, title as sheetTitle, when } from './verlauf';

const FORMATS: Record<string, { w: number; h: number }> = { a4: { w: 210, h: 297 }, a4q: { w: 297, h: 210 }, a5: { w: 148, h: 210 } };
const pageSize = () => FORMATS[$<HTMLInputElement>('page').value] ?? FORMATS.a4;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const EXPORT_PX_PER_MM = 12; // ~300 dpi

/** localStorage.setItem that survives a full storage: writing and exporting must go on. false = not stored. */
function keep(key: string, value: string) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}

let toastTimer = 0;
function toast(msg: string) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), Math.max(3500, msg.length * 70)); // long tips stay long enough to read
}

// ---------- handwriting sets ----------
let sets: string[] = [];
let active = localStorage.getItem('set') ?? '';
/** Dots saved as letters before 2027-01-02 are left out here, so the letter counts as missing; the stored handwriting (backup, renaming) keeps them. */
const loadSet = async (set: string) => (await loadAll(set)).filter((v) => !isSpeck(v));
let raw: Variant[] = []; // active set as imported
let tuned: Tuned = { variants: [], excluded: new Set(), letterGap: null };
let bySrc = new Map<string, Variant>();
let lib = new Map<string, Variant[]>();
let style: TextStyle | null = null; // learned from free-text notes, per handwriting

const loadStyle = () => {
  style = active ? JSON.parse(localStorage.getItem(`style:${active}`) ?? 'null') : null;
  if (style?.wordGap && style.wordGap >= WIDE) { delete style.wordGap; delete style.letterGap; } // learned wrong before 2027
};

let strongest: Tuned | null = null;
/** Strongest pass, shown in the review sheet. Made when first needed: it costs as much as the normal one. */
const strong = () => (strongest ??= optimize(raw, 1.5));
const decisions = (): Record<string, Decision> => JSON.parse(localStorage.getItem(`review:${active}`) ?? '{}');

function rebuild() {
  strongest = null;
  const d = decisions(), auto = optimize(raw, n('optimize'));
  tuned = merge(raw, auto, Object.values(d).includes('accept') ? strong() : auto, d);
  // Symbols the set lacks (arrows, +, =, ✓ …) are drawn as pen strokes, so pasted AI answers come out complete.
  // A sample's ² ³ are its font's printed exponents (tiny, in Druckschrift a mere tick): left out, so they are written from its own digits like every other exponent.
  const own = sampleOf(active) ? tuned.variants.filter((v) => !'²³'.includes(v.key)) : tuned.variants;
  const all = [...own, ...symbolVariants(own), ...foreign(own, raw)];
  for (const v of all) lazy(v, 'prof', () => profile(v.alpha, v.w, v.h, v.baseline));
  bySrc = new Map(all.map((v) => [v.src, v]));
  lib = new Map();
  for (const v of all) lib.set(v.key, [...(lib.get(v.key) ?? []), v]);
  drawPick();
  schedule();
  warm(own); // not the drawn signs: hundreds, and a text uses a handful
  const gone = missingCard();
  $('missingManage').replaceChildren(...(gone ? [gone] : []));
  gridStale = true;
  refreshGrid();
}
let warming = 0;
/** The letters' centre lines and outlines, a few at a time while nothing else happens: else the first long text works them all out at once, and the page hangs. */
function warm(all: Variant[]) {
  clearInterval(warming);
  let i = 0;
  warming = window.setInterval(() => {
    for (const end = performance.now() + 8; i < all.length && performance.now() < end; i++) { void all[i].prof; glyphLines(all[i]); }
    if (i >= all.length) clearInterval(warming);
  }, 40);
}
let gridStale = false;
/** The Zeichen tab is hundreds of little pictures: only drawn when it is open. */
function refreshGrid() {
  if (!gridStale || !$('glyphs').classList.contains('on')) return;
  gridStale = false;
  renderGrid();
}

let start: ReturnType<typeof openStart> | null = null; // the first-start page, while it is open

let setNo = 0; // the last handwriting asked for wins, also over a sample that is still being made
async function useSet(name: string) {
  const my = ++setNo;
  const sample = sampleOf(name);
  const old = sets.includes(name) && localStorage.getItem(`sample:${name}`) !== SAMPLE_VERSION;
  if (sample && (old || !sets.includes(name))) {
    if (!start) toast(`${sample.label} wird erzeugt …`); // at the first start it is made behind the start page
    // takes a few seconds: don't keep saying "Keine ausgewählt" / "Noch keine Handschrift" meanwhile
    if (!active) { $('setLabel').textContent = 'Muster wird erzeugt …'; $('empty').hidden = true; }
    try {
      const made = await sampleVariants(sample), now = new Set(made.map((v) => v.src));
      await saveMany(name, made, old ? (await loadSet(name)).map((v) => v.src).filter((s) => !s.startsWith('pen:') && !now.has(s)) : []); // letters the user wrote into it stay
      localStorage.setItem(`sample:${name}`, SAMPLE_VERSION);
    }
    catch (e) { if (my !== setNo) return; if (!old) { renderSets(); return toast(`Muster konnte nicht erzeugt werden: ${(e as Error).message}`); } } // the one from before still writes
    if (sample.cursive) localStorage.setItem(`cursive:${name}`, '1');
    sets = await listSets();
    if (my !== setNo) return renderSets();
  }
  const before = active;
  active = sets.includes(name) ? name : '';
  overrides.clear();
  localStorage.setItem('set', active);
  const got = active ? await loadSet(active) : [];
  // the pen widths rebuild() needs, measured in bites: all at once they hold up the page for a second on an old iPad
  const rest = breather(40);
  for (const v of got) { penWidth(v); await rest(); }
  if (my !== setNo) return;
  raw = got;
  loadStyle();
  if (style && before && before !== active) applyStyle(style); // another person's notes: their size and line spacing
  renderStyle();
  renderSets();
  rebuild();
}

function renderSets() {
  const sel = $<HTMLSelectElement>('set');
  const names = [...sets, ...SAMPLES.map((x) => x.name).filter((x) => !sets.includes(x))];
  sel.replaceChildren(...(active ? [] : [new Option('Keine ausgewählt', '', true, true)]),
    ...names.map((n) => new Option(sampleOf(n)?.label ?? n, n, false, n === active)));
  if (!active) sel.options[0].disabled = true;
  $('setLabel').textContent = sel.selectedOptions[0]?.text ?? '';

  $('sets').replaceChildren(...(sets.length ? sets.map((name) => {
    const li = document.createElement('li');
    const label = document.createElement('span');
    label.className = 'name';
    label.textContent = sampleOf(name)?.label ?? name;
    const strip = document.createElement('div');
    strip.className = 'strip';
    strip.dataset.set = name;
    li.append(strip, label);
    if (name === active) {
      const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = 'aktiv';
      const check = Object.assign(document.createElement('input'), { type: 'checkbox', checked: cursive() });
      check.onchange = () => { localStorage.setItem(`cursive:${name}`, check.checked ? '1' : '0'); rebuild(); };
      const lab = document.createElement('label');
      lab.className = 'check';
      lab.append(check, 'Schreibschrift');
      lab.title = 'Buchstaben in einem Wort immer verbinden';
      li.append(tag, lab);
    }
    else li.append(button('Verwenden', () => useSet(name).then(() => show('write'))));
    li.append(
      button('Backup speichern', () => backup([name])),
      button('Umbenennen', async () => {
        const to = prompt(`Neuer Name für „${name}“:`, name)?.trim();
        if (!to || to === name) return;
        if (isSample(to)) return toast(`„${to}“ heißt schon eine Muster-Handschrift. Nimm bitte einen anderen Namen.`); // it would be taken for the sample and made anew
        try { await renameSet(name, to); } catch (e) { return toast((e as Error).message); }
        sets = await listSets();
        await useSet(name === active ? to : active);
      }),
      button('Löschen', async () => {
        // unsaved work: offer the backup first, and only go on if it was actually saved or the user declines it
        if (!isSample(name) && isDirty(name) && confirm(`„${name}“ ist noch nicht gesichert. Erst Backup speichern?
(OK = Backup, Abbrechen = ohne Backup weiter)`)) {
          await backup([name]);
          if (isDirty(name)) return;
        }
        if (!confirm(`„${name}“ von diesem Gerät löschen? Vorher sichern, falls du sie noch brauchst.`)) return;
        await deleteSet(name);
        sets = await listSets();
        await useSet(name === active ? sets[0] ?? '' : active);
      }, 'danger'),
    );
    return li;
  }) : [Object.assign(document.createElement('li'), { textContent: 'Noch keine – leg unten eine an.', className: 'muted' })]));

  const nameField = $<HTMLInputElement>('setName');
  if (!nameField.value || nameField.dataset.auto) {
    nameField.value = active && !isSample(active) ? active : DEFAULT_SET;
    nameField.dataset.auto = '1';
  }
  void fillStrips();
}

/** A line in each handwriting of the list. Only while the list is open: every handwriting has to be read for it. */
async function fillStrips() {
  if (!$('manage').classList.contains('on')) return;
  for (const strip of document.querySelectorAll<HTMLElement>('.strip:empty')) {
    try { const c = sampleLine(await loadSet(strip.dataset.set!), 280, ['So schreibe ich.', 'so schreibe ich', 'hallo', 'abc']); if (c && !strip.firstChild) strip.append(c); } catch { /* only an extra */ }
  }
}

/** The picker shows the handwriting itself, not only its name. */
function drawPick() {
  const c = $<HTMLCanvasElement>('setInk'), text = ['Hallo', 'hallo', 'abc'].find((t) => [...t].every((ch) => lib.has(ch)));
  c.hidden = !text;
  if (!text) return;
  const page = layout(text, lib, { xh: 3, lineH: 10, margin: 2, pageW: 60, pageH: 16, hasty: 0.2, seed: 1, letterGap: tuned.letterGap, cursive: cursive() }).pages[0];
  const ink = drawPage(page, { pxPerMm: 12, ink: '#1c2340', weight: 0, background: 'transparent', pageW: 60, pageH: 16, lineH: 10, margin: 2, crop: true }, (src) => bySrc.get(src)!);
  c.width = ink.width; c.height = ink.height;
  c.getContext('2d')!.drawImage(ink, 0, 0);
}

/** Backup file(s) via the share sheet (Dateien, iCloud, AirDrop, Mail …); a plain download where sharing isn't available. */
async function backup(names: string[]) {
  if (!names.length) return toast('Noch keine Handschrift zum Sichern.');
  try {
    const blob = names.length === 1 ? await exportBackup(names[0]) : await exportAll(names);
    await shareFiles([new File([blob], names.length === 1 ? `${names[0]}.handschrift.json` : 'Alle-Handschriften.handschrift.json', { type: 'application/json' })]);
    markSaved(names);
    $('install').hidden = true;
  } catch (e) { if ((e as Error).name !== 'AbortError') toast(`Sichern fehlgeschlagen: ${(e as Error).message}`); }
}
$('backupAll').onclick = () => backup(sets.filter((n) => !isSample(n)));

/** Joined-up writing for the active handwriting: as ticked, else guessed from the pairs (mostly joined → on). */
function cursive() {
  const v = localStorage.getItem(`cursive:${active}`);
  if (v !== null) return v === '1';
  // only pairs and word parts tell joined-up writing; single letters carry a "connected" value too
  const pairs = raw.filter((x) => x.connected !== undefined && /^\p{L}{2,}$/u.test(x.key));
  return pairs.length >= 5 && pairs.filter((x) => x.connected).length >= pairs.length / 2;
}

function button(text: string, onclick: () => unknown, cls = '') {
  const b = document.createElement('button');
  b.textContent = text;
  b.className = cls;
  b.onclick = () => { onclick(); };
  return b;
}

/** A sample handwriting picked by the user (the sample names are the app's own, nothing personal). */
const countSample = (name: string) => { const x = sampleOf(name); if (x) count(`muster-${x.name}`, `Muster gewählt: ${x.label}`); };
$<HTMLSelectElement>('set').onchange = (e) => { const name = (e.target as HTMLSelectElement).value; countSample(name); return useSet(name); };
/** Switch to the sample and tell a newcomer what to do next. */
const trySample = () => { countSample(SAMPLE_SET); return useSet(SAMPLE_SET).then(() => {
  if (active === SAMPLE_SET) toast('Das Muster ist bereit. Tipp einen Text ein, dann auf „In GoodNotes öffnen“. Andere Muster findest du oben im Auswahlfeld.');
}); };
$('trySample').onclick = trySample;
$('setName').oninput = () => { delete $('setName').dataset.auto; };

// ---------- settings (persisted locally) ----------
const NUM = ['hasty', 'xh', 'lineH', 'margin', 'weight', 'seed', 'optimize'] as const;
const saved = JSON.parse(localStorage.getItem('settings') ?? '{}');
if (saved.v !== 2) delete saved.optimize; // v2: optimizing starts at "leicht" instead of the old default "mittel"
for (const id of [...NUM, 'ink', 'headInk', 'markInk', 'background', 'page']) if (saved[id] !== undefined) $<HTMLInputElement>(id).value = saved[id];
if (localStorage.getItem('text') === null) $('text').addEventListener('focus', (e) => (e.target as HTMLTextAreaElement).select(), { once: true }); // typing replaces the example
$<HTMLTextAreaElement>('text').value = localStorage.getItem('text') ?? 'Hallo, das ist ein Test meiner Handschrift.\nEs sieht hoffentlich echt aus!';

// Clamp to the input's limits: a stored 0 line spacing once froze the page for good.
function n(id: string) {
  const el = $<HTMLInputElement>(id), v = Number(el.value);
  if (el.value === '' || !Number.isFinite(v)) return Number(el.defaultValue);
  return Math.min(el.max === '' ? Infinity : Number(el.max), Math.max(el.min === '' ? -Infinity : Number(el.min), v));
}
for (const id of NUM) {
  const el = $<HTMLInputElement>(id);
  el.value = String(n(id));
  el.addEventListener('change', () => { el.value = String(n(id)); });
}

const FORMAT: Record<string, (v: number) => string> = {
  xh: (v) => `${v.toFixed(1)} mm`, lineH: (v) => `${v.toFixed(1)} mm`, margin: (v) => `${v} mm`,
  hasty: (v) => (v < 0.25 ? 'sauber' : v < 0.6 ? 'normal' : 'hastig'), weight: (v) => (v ? `+${v}` : 'normal'),
  optimize: (v) => (v < 0.45 ? 'leicht' : v < 0.8 ? 'mittel' : 'stark'),
};

// Line presets (mm): narrow / college / wide ruling; on grid paper a line spans two boxes of 4 / 5 / 6 mm.
const RULES: Record<string, number[]> = { lined: [6.4, 7.1, 8.7], grid: [8, 10, 12] };
const rules = () => RULES[$<HTMLInputElement>('background').value] ?? RULES.lined;
const ruleAt = () => rules().findIndex((v) => Math.abs(v - n('lineH')) < 0.05);
function applyRule(i: number) {
  const lineH = rules()[i];
  $<HTMLInputElement>('lineH').value = String(lineH);
  $<HTMLInputElement>('xh').value = (Math.round(lineH * 3) / 10).toFixed(1); // x-height ~30 % of the line: room for ascenders and descenders
  schedule();
}
document.querySelectorAll<HTMLButtonElement>('[data-rule]').forEach((b) => b.onclick = () => applyRule(Number(b.dataset.rule)));

function settings() {
  const s: Settings = {
    xh: n('xh'), lineH: n('lineH'), margin: n('margin'), pageW: pageSize().w, pageH: pageSize().h, hasty: n('hasty'), seed: n('seed'),
    letterGap: style?.letterGap ?? tuned.letterGap,
    wordGap: style?.wordGap ?? null,
    cursive: cursive(),
    bridges: !sampleOf(active)?.cursive, // the joined-up sample font joins by itself: extra bridges came out as blobs
  };
  const o = {
    ink: $<HTMLInputElement>('ink').value, head: $<HTMLInputElement>('headInk').value || undefined, mark: $<HTMLInputElement>('markInk').value || undefined,
    weight: n('weight'), background: $<HTMLInputElement>('background').value as Background,
  };
  keep('settings', JSON.stringify({
    ...s, ...o, optimize: n('optimize'), letterGap: undefined, wordGap: undefined, cursive: undefined, bridges: undefined, v: 2,
    page: $<HTMLInputElement>('page').value, headInk: $<HTMLInputElement>('headInk').value, markInk: $<HTMLInputElement>('markInk').value, head: undefined, mark: undefined,
  }));
  return { s, o };
}

// Layout only changes with the text, the settings, the handwriting or a swapped letter – not with the window size.
let laid: { key: string; lib: typeof lib; res: ReturnType<typeof layout> } | null = null;
function laidOut(s: Settings, text = $<HTMLTextAreaElement>('text').value, swaps = true) {
  const key = JSON.stringify([text, s, swaps ? [...overrides] : null]);
  if (laid?.key !== key || laid.lib !== lib) {
    const res = layout(clean(text, (ch) => lib.has(ch)), lib, s);
    if (swaps) applyOverrides(res.pages);
    laid = { key, lib, res };
  }
  return laid.res;
}

// Marked text in the field: only that is exported (the preview keeps showing everything).
// shortcut: letter swaps are counted from the start of the whole text, so a marked part gets none, until swaps are stored per word.
function exportText() {
  const a = $<HTMLTextAreaElement>('text'), part = a.value.slice(a.selectionStart, a.selectionEnd);
  return part.trim() && part !== a.value ? { text: part, whole: false } : { text: a.value, whole: true };
}
let lastSel = '';
function selectionNote() {
  const { text, whole } = exportText();
  if (text !== lastSel) { lastSel = text; ready = null; } // a finished export belongs to the text it was made from
  $('selNote').hidden = whole;
  $('selNote').textContent = whole ? '' : `Nur der markierte Text wird exportiert (${text.trim().length} Zeichen). Markierung aufheben, dann kommt wieder alles.`;
}
for (const ev of ['select', 'keyup', 'pointerup', 'input']) $('text').addEventListener(ev, selectionNote);

/** page: paper + ink for export · ink: transparent full page (preview) · clip: transparent, cut to the text (copy) */
function renderAll(pxPerMm: number, mode: 'page' | 'ink' | 'clip') {
  const { s, o } = settings();
  const part = mode === 'ink' ? null : exportText(); // the preview shows everything
  const res = part?.whole === false ? laidOut(s, part.text, false) : laidOut(s);
  const paper: DrawOpts = { ...o, crop: false, pxPerMm, pageW: s.pageW, pageH: s.pageH, lineH: s.lineH, margin: s.margin };
  const opts: DrawOpts = {
    ...paper,
    background: mode === 'page' ? o.background : 'transparent',
    crop: mode === 'clip', // PDF pages keep the full page size, otherwise GoodNotes would stretch a cropped image
  };
  // draw(i) is lazy: the export draws, encodes and frees one page at a time (see export/pages.ts)
  return { ...res, paper, draw: (i: number) => drawPage(res.pages[i], opts, (src) => bySrc.get(src)!) };
}

let timer = 0;
let sheets: { lib: typeof lib; of: Map<string, HTMLElement> } = { lib, of: new Map() }; // the pages on show, by what is on them
let making = false; // one at a time: a second tap while the file is made would share twice
let ready: { kind: string; files: File[] } | null = null; // rendered export, kept if the share sheet needs a second tap
let edits = 0;
function schedule() { edits++; ready = null; clearTimeout(timer); timer = window.setTimeout(preview, 150); }

const EAGER_PAGES = 2;
/** The size before the last fit, so the same button can undo it. */
let fitTimer = 0;
let fitted: { from: number; to: number } | null = null;
const mm = (v: number) => String(v).replace(".", ",");
let io: IntersectionObserver | null = null, lastW = 0;
let paperCache: { key: string; url: string } | null = null;
/** The ruled/grid paper is the same on every page: draw it once per format and line type. */
function paperUrl(paper: DrawOpts) {
  if (paper.background === 'transparent') return '';
  const key = [paper.background, paper.pageW, paper.pageH, paper.lineH, paper.margin, paper.pxPerMm].join('|');
  if (paperCache?.key !== key) {
    const c = drawPage({ glyphs: [], connectors: [], missing: [], lines: [], marks: [] }, paper, () => { throw new Error('no glyphs'); });
    paperCache = { key, url: c.toDataURL() };
    c.width = 0;
  }
  return paperCache.url;
}

/** Empty text box: pasting is the one main button, and the export buttons step back. */
function blankState() {
  const blank = !$<HTMLTextAreaElement>('text').value.trim();
  $('write').classList.toggle('blank', blank);
  $('pasteText').classList.toggle('primary', blank);
}
$('text').addEventListener('focus', () => $('text').parentElement!.classList.add('open')); // small screens: the box is compact until it is edited
for (const [id, d] of [['sizeDown', -0.2], ['sizeUp', 0.2]] as const) $(id).onclick = () => {
  const xh = $<HTMLInputElement>('xh');
  xh.value = (n('xh') + d).toFixed(1); // the slider clamps it
  xh.dispatchEvent(new Event('input'));
};

let drawing = 0; // the last preview asked for wins
async function preview() {
  const my = ++drawing, from = lib, rest = breather();
  blankState();
  for (const out of document.querySelectorAll<HTMLOutputElement>('output[data-for]')) out.value = FORMAT[out.dataset.for!](n(out.dataset.for!));
  for (const [attr, id] of SEGS) {
    const v = $<HTMLInputElement>(id).value;
    document.querySelectorAll<HTMLButtonElement>(`[data-${attr}]`).forEach((b) => b.classList.toggle('on', b.dataset[attr] === v));
  }
  const rule = ruleAt();
  document.querySelectorAll<HTMLButtonElement>('[data-rule]').forEach((b) => b.classList.toggle('on', Number(b.dataset.rule) === rule));

  $('empty').hidden = raw.length > 0;
  $('styleNote').hidden = !style;
  $('styleNote').textContent = style ? `Abstände aus deinen Notizen gelernt (${style.lines} Zeilen).` : '';
  const box = $('preview');
  box.hidden = $('previewBar').hidden = !raw.length;
  if (!raw.length) $('fitNote').hidden = true;
  if (!raw.length) { $('missing').hidden = true; return; }
  lastW = box.clientWidth;
  const px = Math.min(6, Math.max(2, (lastW * devicePixelRatio) / pageSize().w)); // 6 px/mm is sharp enough on screen
  let all: ReturnType<typeof renderAll>;
  try { all = renderAll(px, 'ink'); } catch { return toast('Dieser Text lässt sich gerade nicht schreiben. Die Seite zeigt noch den alten.'); } // never a silent old page
  const { pages, draw, paper, missing } = all, old = sheets.lib === lib ? sheets.of : new Map<string, HTMLElement>(), look = JSON.stringify([paper, px]);
  // typing at the end of a long text leaves the pages before as they are: kept, not drawn again
  const keys = pages.map((p) => look + JSON.stringify([p.glyphs.map(({ g, m, accent }) => [g.src, m, accent]), p.connectors, p.missing, p.lines, p.marks]));
  // Writing and drawing in bites; the page on show changes only at the end, in one go.
  const url = paperUrl(paper), inks: HTMLCanvasElement[] = [];
  for (let i = 0; i < Math.min(EAGER_PAGES, pages.length); i++) {
    if (old.get(keys[i])?.firstChild) continue;
    await rest();
    if (my !== drawing || lib !== from) return inks.forEach((c) => { c.width = 0; }); // a newer preview is under way
    inks[i] = draw(i);
  }
  await rest();
  if (my !== drawing || lib !== from) return inks.forEach((c) => { c.width = 0; });
  shown = pages;
  $('pageCount').textContent = pages.length === 1 ? '1 Seite' : `${pages.length} Seiten`;
  if (fitted && $<HTMLInputElement>('xh').value !== String(fitted.to)) fitted = null; // size changed by hand: nothing to undo
  // offered only if it works; three pages never fit on one
  clearTimeout(fitTimer);
  if (fitted || pages.length !== 2) $('fitNote').hidden = !fitted;
  else fitTimer = window.setTimeout(() => { const { s } = settings(); $('fitNote').hidden = layout(clean($<HTMLTextAreaElement>('text').value, (ch) => lib.has(ch)), lib, { ...s, xh: smallest(s.xh) }).pages.length > 1; }, 400);
  $('fitText').textContent = fitted ? `Eingepasst: Schrift ${mm(fitted.from)} → ${mm(fitted.to)} mm.` : 'Der Text braucht 2 Seiten.';
  $('fit').textContent = fitted ? 'Rückgängig' : 'Auf eine Seite einpassen';
  const stale = [...sheets.of.values()];
  sheets = { lib, of: new Map() };
  io?.disconnect();
  io = new IntersectionObserver((hits) => hits.forEach((h) => {
    if (h.isIntersecting) { io!.unobserve(h.target); fill(h.target as HTMLElement); }
  }), { rootMargin: '600px 0px' });
  // Paper underneath (one shared image), ink on top as its own transparent layer. The first pages are drawn now,
  // the others only when they get near the screen.
  const fill = (sheet: HTMLElement) => {
    const i = Number(sheet.dataset.i), ink = inks[i] ?? draw(i);
    delete inks[i];
    sheet.append(ink);
    // As an image the ink can be long-pressed → Kopieren, or dragged into GoodNotes, on the iPad.
    toPng(ink).then((b) => {
      if (!sheet.isConnected) return; // replaced meanwhile
      const img = new Image();
      img.src = URL.createObjectURL(b);
      img.alt = pages[i].lines.map((l) => l.text).join('\n');
      img.onload = () => { ink.replaceWith(img); ink.width = 0; };
    }, () => {}); // the canvas stays visible
  };
  box.replaceChildren(...pages.map((_, i) => {
    const key = keys[i], kept = old.get(key);
    if (kept) {
      old.delete(key);
      sheets.of.set(key, kept);
      kept.dataset.i = String(i);
      if (!kept.firstChild) { if (i < EAGER_PAGES) fill(kept); else io!.observe(kept); }
      return kept;
    }
    const sheet = document.createElement('div');
    sheets.of.set(sheets.of.has(key) ? `${key}${i}` : key, sheet); // two equal pages
    sheet.className = paper.background === 'transparent' ? 'page-view clear' : 'page-view';
    sheet.dataset.i = String(i);
    sheet.style.aspectRatio = `${paper.pageW} / ${paper.pageH}`;
    if (url) sheet.style.backgroundImage = `url(${url})`;
    if (i < EAGER_PAGES) fill(sheet); else io!.observe(sheet);
    return sheet;
  }));
  for (const s of stale) if (!s.isConnected) s.querySelectorAll('img').forEach((img) => URL.revokeObjectURL(img.src));
  missNow = [...missing];
  const fold = document.createElement('details'), chips = document.createElement('span');
  fold.open = !!$('missing').querySelector('details')?.open; // typing on must not fold it
  chips.append(...missNow.map((k) => button(k, () => writeMissing(k), 'chip gone')));
  fold.append(Object.assign(document.createElement('summary'), { textContent: `Alle ${missNow.length} zeigen` }), chips);
  $('missing').hidden = !missNow.length;
  $('missing').replaceChildren(
    Object.assign(document.createElement('span'), { textContent: missNow.length === 1 ? `„${missNow[0]}“ hast du noch nicht geschrieben. Im Blatt ist es rot.` : `${missNow.length} Zeichen aus diesem Text hast du noch nicht geschrieben. Im Blatt sind sie rot.` }),
    button(missNow.length === 1 ? 'Jetzt schreiben' : 'Der Reihe nach schreiben', () => writeMissing(missNow[0])),
    ...(missNow.length > 1 ? [fold] : []));
  if (flashDue) { flashDue = false; setTimeout(flash, 200); } // after the page was drawn again
}

let full = false; // said once
document.querySelectorAll('#write textarea, #settings input').forEach((el) => el.addEventListener('input', () => {
  const stored = keep('text', $<HTMLTextAreaElement>('text').value);
  if (!stored && !full) toast('Der Speicher im Browser ist voll. Dein Text bleibt nur da, solange die Seite offen ist.');
  full = !stored;
  if (el.id === 'text') { overrides.clear(); blankState(); }
  schedule();
}));
$('optimize').addEventListener('change', rebuild); // on release: rebuilding the review grid is not instant
// Button groups that write into a hidden input: [data attribute, input id]
const SEGS = [['ink', 'ink'], ['head', 'headInk'], ['mark', 'markInk'], ['bg', 'background'], ['format', 'page']] as const;
for (const [attr, id] of SEGS) {
  document.querySelectorAll<HTMLButtonElement>(`[data-${attr}]`).forEach((b) => b.onclick = () => {
    const rule = ruleAt();
    $<HTMLInputElement>(id).value = b.dataset[attr]!;
    if (attr === 'bg' && rule >= 0) applyRule(rule); // Liniert ↔ Kariert: keep "Eng/Mittel/Weit"
    schedule();
  });
}
$('dice').onclick = () => { $<HTMLInputElement>('seed').value = String(Math.floor(Math.random() * 1e6)); schedule(); };
addEventListener('resize', () => { if ($('preview').clientWidth !== lastW) schedule(); }); // height alone (iPad address bar) changes nothing

$('clearText').onclick = () => {
  const area = $<HTMLTextAreaElement>('text');
  remember(); // still there under "Verlauf"
  area.value = '';
  area.dispatchEvent(new Event('input')); // saves it, clears letter swaps, redraws
  area.focus();
};
$('aiPrompt').onclick =() => navigator.clipboard.writeText(AI_PROMPT).then(
  () => toast('Kopiert. Füge es in Gemini oder ChatGPT ein und schreib deine Frage dahinter. Einmal pro Chat reicht.'),
  () => toast('Kopieren ging nicht.'),
);

// ---------- history: the last texts that were sent somewhere, to send them again ----------
const history = () => parseSheets(localStorage.getItem('history'));
function remember() {
  keep('history', JSON.stringify(addSheet(history(), $<HTMLTextAreaElement>('text').value, Date.now())));
  renderHistory();
  pasted = null; pasteNote(); // sent or cleared: the offer to take the paste back is over
}
/** The list under the text box: tap a sheet to get it back, the bin removes one, "Alle löschen" the lot. */
function renderHistory() {
  const box = $('history'), list = history(), now = Date.now();
  $('historyOpen').hidden = !list.length;
  if (!list.length) box.hidden = true;
  $('historyOpen').setAttribute('aria-expanded', String(!box.hidden));
  if (box.hidden) return box.replaceChildren();
  const drop = (gone: (t: string) => boolean) => { keep('history', JSON.stringify(history().filter((h) => !gone(h.t)))); renderHistory(); };
  const ul = document.createElement('ul');
  ul.append(...list.map((h) => {
    const li = document.createElement('li'), name = sheetTitle(h.t);
    const open = button('', () => { box.hidden = true; setText(h.t); }, 'history-item');
    open.append(Object.assign(document.createElement('b'), { textContent: name }),
      Object.assign(document.createElement('span'), { textContent: [when(h.at, now), `${h.t.length} Zeichen`].filter(Boolean).join(' · ') }));
    const del = button('', () => drop((t) => t === h.t), 'tool');
    del.setAttribute('aria-label', `„${name}“ aus dem Verlauf löschen`);
    del.append($('clearText').firstElementChild!.cloneNode(true));
    li.append(open, del);
    return li;
  }));
  const foot = document.createElement('p');
  foot.className = 'muted small';
  foot.append('Bleibt nur auf diesem Gerät.', button('Alle löschen', () => { if (confirm('Den ganzen Verlauf auf diesem Gerät löschen?')) drop(() => true); }, 'link danger'));
  box.replaceChildren(ul, foot);
}
$('historyOpen').onclick = () => { $('history').hidden = !$('history').hidden; renderHistory(); };
renderHistory();

// ---------- text from outside: copied AI answer, or handed over in the address by a link / iOS shortcut ----------
let pasted: { old: string; neu: string; behind: boolean } | null = null; // the last text that replaced another one
function pasteNote() {
  $('pasteNote').hidden = !pasted;
  if (!pasted) return;
  $('pasteNoteText').textContent = pasted.behind ? 'Der neue Text steht hinter dem alten.' : 'Der neue Text hat den alten ersetzt.';
  $('pasteMode').textContent = pasted.behind ? 'Ersetzen' : 'Dahinter';
}
const putText = (t: string) => {
  const area = $<HTMLTextAreaElement>('text');
  area.value = t;
  area.dispatchEvent(new Event('input')); // saves it, clears letter swaps, redraws
};
$('text').addEventListener('input', (e) => { if (e.isTrusted) { pasted = null; pasteNote(); } }); // typed on: nothing to take back any more
$('pasteMode').onclick = () => { if (!pasted) return; pasted.behind = !pasted.behind; putText(pasted.behind ? `${pasted.old.trimEnd()}\n\n${pasted.neu}` : pasted.neu); pasteNote(); };
$('pasteUndo').onclick = () => { if (!pasted) return; const { old } = pasted; remember(); putText(old); }; // remember() drops `pasted`
/** Replaces the text; the previous one stays under "Verlauf" and one tap brings it back. */
function setText(t: string) {
  const area = $<HTMLTextAreaElement>('text'), old = area.value;
  remember();
  putText(t);
  pasted = old.trim() && old.trim() !== t.trim() ? { old, neu: t, behind: false } : null;
  pasteNote();
  area.parentElement!.classList.remove('open'); // the box gets compact and the written page comes into view
  $('preview').parentElement!.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
$('exampleText').onclick = () => setText('Aufgabe 3\n2x + 4 = 10 | -4\n2x = 6 | :2\nx = 3\nProbe: 2 · 3 + 4 = 10');
$('pasteText').hidden = !navigator.clipboard?.readText;
// Only on a tap: browsers ask before a page may read the clipboard (iPad shows a small "Einsetzen" bubble).
/** The clipboard as Markdown; its HTML may still know the formulas of an answer that was marked by hand in the chat. */
async function readClipboard() {
  if (!navigator.clipboard.read) return fromClipboard(await navigator.clipboard.readText());
  const items = await navigator.clipboard.read();
  const get = async (type: string) => (await items.find((x) => x.types.includes(type))?.getType(type))?.text() ?? '';
  return fromClipboard(await get('text/plain'), await get('text/html').catch(() => ''));
}
$('text').addEventListener('paste', (e) => {
  const plain = e.clipboardData?.getData('text/plain') ?? '', t = fromClipboard(plain, e.clipboardData?.getData('text/html'));
  if (!t || t === plain.replace(/\r\n?/g, '\n')) return; // nothing to repair: the browser pastes as always
  e.preventDefault();
  if (document.execCommand('insertText', false, t)) return; // keeps "undo" working
  const area = $<HTMLTextAreaElement>('text');
  area.setRangeText(t, area.selectionStart, area.selectionEnd, 'end');
  area.dispatchEvent(new Event('input'));
});
$('pasteText').onclick = () => readClipboard().then(
  (t) => { if (t.trim()) setText(t.slice(0, TEXT_MAX)); else toast('In der Zwischenablage ist kein Text.'); if (t.length > TEXT_MAX) toast(`Der Text ist sehr lang. Nur die ersten ${TEXT_MAX.toLocaleString('de-DE')} Zeichen sind eingefügt.`); },
  () => toast('Einfügen ging nicht. Tippe ins Textfeld und wähle dort „Einsetzen“.'),
);
function handover(starting: boolean) {
  const handed = takeText(location.href);
  if (handed.text !== null) window.history.replaceState(null, '', handed.rest); // a reload must not bring it back
  if (!handed.text?.trim()) return;
  handed.text = fromClipboard(handed.text);
  if (!starting) return setText(handed.text);
  remember(); // the text from last time stays under "Verlauf"
  // no input event while the page is still starting: the first preview comes with the handwriting
  keep('text', $<HTMLTextAreaElement>('text').value = handed.text);
}
handover(true);
addEventListener('hashchange', () => handover(false)); // page already open: a new #text= does not reload it

let exportPages = 1; // pages of the file being made, for the usage count
/** Nothing to hand over yet: says what is missing. */
const nothingYet = () => {
  const why = !raw.length ? 'Erst eine Handschrift auswählen oder anlegen.' : !exportText().text.trim() ? 'Schreib erst einen Text oder füge einen ein.' : '';
  if (why) toast(why);
  return !!why;
};
let missOut: string[] = []; // what the picture or PDF made last lacks: red boxes there, which nobody should find only at school
const missHint = () => (missOut.length ? `Achtung, rot im Blatt: ${missOut.slice(0, 8).join(' ')}${missOut.length > 8 ? ' …' : ''} ${missOut.length === 1 ? 'fehlt' : 'fehlen'} noch in deiner Handschrift. ` : '');
let refused = 0; // share sheets that did not open in a row: the next tap saves the file instead of asking again
let noShare = false; // this browser refused a finished file right after a tap: it has no share sheet, so files are saved
async function shareAs(kind: 'pdf' | 'gn' | 'bild', make: () => Promise<File[]>) {
  if (making || nothingYet()) return;
  remember();
  const btn = $({ gn: 'shareGn', pdf: 'share', bild: 'copy' }[kind]);
  const done = (files: File[], shared: boolean, before = '') => {
    countExport(kind === 'gn' ? 'goodnotes' : kind, exportPages);
    const what = files.length === 1 ? `„${files[0].name}“` : `${files.length} Dateien`;
    if (shared && kind === 'gn' && gnNote) return; // the tip about this file stays readable
    if (kind !== 'gn') before += missHint();
    toast(shared ? `${before}Übergeben. Das Blatt steht hier im Verlauf, falls du es noch einmal brauchst.`
      : `${before}${what} gespeichert, zu finden bei deinen Downloads.${kind === 'gn' ? ' GoodNotes öffnet die Datei.' : ''}`);
  };
  const fresh = ready?.kind !== kind;
  try {
    if (fresh) {
      making = true;
      btn.classList.add('busy'); btn.setAttribute('aria-busy', 'true');
      await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok))); // one frame, so the button shows it before a long text keeps the page busy
      const at = edits, files = await make().finally(() => { making = false; btn.classList.remove('busy'); btn.removeAttribute('aria-busy'); });
      if (at !== edits) return toast('Der Text hat sich geändert. Tippe bitte noch einmal auf den Knopf.');
      ready = { kind, files };
    }
    const files = ready!.files, shared = !noShare && await shareFiles(files);
    if (noShare) files.forEach((f) => download(f, f.name));
    ready = null; refused = 0;
    done(files, shared);
  } catch (e) {
    const err = e as Error, soft = !!ready && (err.name === 'NotAllowedError' || err.name === 'AbortError');
    // iPad only opens the share sheet right after a tap; rendering can take longer than that.
    if (soft && !refused++) toast(err.name === 'AbortError' ? 'Nicht geteilt. Die Datei ist noch da: einfach noch einmal tippen.' : 'Die Datei ist fertig. Tippe bitte noch einmal auf den Knopf.');
    // no share sheet again (some browsers never open one): save the files instead of asking forever, and say so
    else if (soft) { const files = ready!.files; noShare = !fresh && err.name === 'NotAllowedError'; files.forEach((f) => download(f, f.name)); ready = null; refused = 0; done(files, false, err.name === 'AbortError' ? '' : 'Das Teilen-Menü geht hier nicht. '); }
    else if (err.name !== 'AbortError') { ready = null; toast(err instanceof DOMException ? 'Das Teilen ging nicht. Schließ das Teilen-Menü und versuch es noch einmal.' : err.message); } // the browser's own messages are English
  }
}
/** What the GoodNotes file is laid out with: its own A4 paper; lined and squared: the writing on its lines (so its line spacing and margin, not the settings'). */
function gnSetup(s: Settings, background: Background) {
  const paper = background === 'transparent' ? 'blank' : background; // no transparent paper in a notebook
  const fit = gnPaper(paper, s.lineH, s.margin), size = GN_A4;
  return { paper, fit, size, set: { ...s, pageW: size.w, pageH: size.h, margin: fit.margin, lineH: fit.lineH } };
}
$('share').onclick = () => shareAs('pdf', async () => {
  const { pages, draw, missing } = renderAll(EXPORT_PX_PER_MM, 'page');
  exportPages = pages.length; missOut = [...missing];
  const { w, h } = pageSize();
  return [new File([await toPdf(pages.length, draw, w, h)], `${fileName(exportText().text)}.pdf`, { type: 'application/pdf' })];
});
// Real GoodNotes ink: laid out on the template's page size, one file per page – or all pages in one file.
// Off until such a file has opened on the iPad (docs/gn-mehrseitig.md).
const GN_ONE_FILE: boolean = false;
let gnNote = ''; // said again on the second tap, when the first one only rendered
$('shareGn').onclick = () => {
  if (ready?.kind === 'gn' && gnNote) toast(gnNote);
  return shareAs('gn', async () => {
    const { s, o } = settings();
    const { paper, fit, size, set } = gnSetup(s, o.background), { margin, lineH } = fit;
    const { text, whole } = exportText();
    const res = layout(clean(text, (ch) => lib.has(ch)), lib, set);
    if (whole) applyOverrides(res.pages);
    exportPages = res.pages.length;
    gnNote = gnHint(res.missing, $<HTMLInputElement>('page').value, res.pages.length, whole ? laidOut(s).pages.length : undefined); // a marked part has no preview of its own
    if (gnNote) toast(gnNote);
    const get = (src: string) => bySrc.get(src)!, title = fileName(text);
    const thumbOpts: DrawOpts = { ...o, background: paper, crop: false, pxPerMm: 2, pageW: size.w, pageH: size.h, lineH, margin };
    // one page after the other: thumbnail drawn, encoded, freed before the next page starts
    return forEachPage(GN_ONE_FILE ? 1 : res.pages.length, (i) => drawPage(res.pages[i], thumbOpts, get), async (thumb, i) => {
      const jpg = new Uint8Array(await (await new Promise<Blob>((ok) => thumb.toBlob((b) => ok(b!), 'image/jpeg', 0.8))).arrayBuffer());
      const name = res.pages.length > 1 && !GN_ONE_FILE ? `${title}-${String(i + 1).padStart(String(res.pages.length).length, '0')}.goodnotes` : `${title}.goodnotes`;
      return new File([(await goodnotesFile(GN_ONE_FILE ? res.pages : res.pages[i], get, o.ink, jpg, o.head ?? o.ink, o.weight, fit.paper, o.mark)) as BlobPart], name, { type: 'application/octet-stream' });
    });
  });
};
$('copy').onclick = () => {
  if (nothingYet()) return;
  remember();
  let more = false;
  // Clipboard call must happen inside the tap; the rendering runs inside the promise it waits for.
  const blob = Promise.resolve().then(() => {
    const { pages, draw, missing } = renderAll(EXPORT_PX_PER_MM, 'clip');
    more = pages.length > 1; missOut = [...missing];
    const first = draw(0); // only page 1 goes onto the clipboard
    return toPng(first).finally(() => { first.width = 0; });
  });
  copyPng(blob).then(
    () => { countExport('bild', 1); toast(missHint() + (more ? 'Seite 1 kopiert – für längere Texte „PDF“ nutzen.' : 'Kopiert – in GoodNotes auf die Seite tippen → Einsetzen.')); },
    // not allowed or not possible here: the share sheet has its own "Kopieren"; where there is none the picture is saved
    () => { exportPages = 1; void shareAs('bild', async () => [new File([await blob], `${fileName(exportText().text)}.png`, { type: 'image/png' })]); },
  );
};

// ---------- fit the text on one page: smaller letters, the line spacing stays ----------
const setXh = (v: number) => { const el = $<HTMLInputElement>('xh'); el.value = String(v); el.dispatchEvent(new Event('input')); };
$('fit').onclick = () => {
  if (fitted) { const { from } = fitted; fitted = null; setXh(from); return toast('Größe zurückgesetzt.'); }
  if (!raw.length) return toast('Erst eine Handschrift auswählen oder anlegen.');
  const { s, o } = settings(), text = clean($<HTMLTextAreaElement>('text').value, (ch) => lib.has(ch));
  const pagesIn = (xh: number, gn: boolean) => { const t = { ...s, xh }; return layout(text, lib, gn ? gnSetup(t, o.background).set : t).pages.length; };
  // The GoodNotes file has its own page and, on lined or squared paper, the line spacing of that paper: it has to fit there too.
  const both = fitSize(s.xh, (xh) => Math.max(pagesIn(xh, false), pagesIn(xh, true)));
  const xh = both ?? fitSize(s.xh, (v) => pagesIn(v, false));
  if (xh === null) return toast('Dafür ist der Text zu lang, es bleiben 2 Seiten.');
  const gnPages = pagesIn(xh, true), gnNote = `in GoodNotes sind es wegen der Papierlinien ${gnPages} Seiten`;
  if (xh === s.xh) return toast(gnPages <= 1 ? 'Passt schon auf eine Seite.' : `Als Bild und PDF passt es schon auf eine Seite, ${gnNote}.`);
  fitted = { from: s.xh, to: xh };
  setXh(xh);
  toast(gnPages <= 1 ? `Auf eine Seite eingepasst (Größe ${mm(xh)} mm, Zeilenabstand unverändert).` : `Eingepasst, aber ${gnNote}.`);
};

// ---------- tabs ----------
function show(tab: string) {
  const go = () => {
    document.querySelectorAll('.tab').forEach((el) => el.classList.toggle('on', el.id === tab));
    document.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    scrollTo(0, 0);
  };
  // a short cross-fade where the browser has view transitions; older ones and "less motion" switch at once
  if (document.startViewTransition && !$(tab).classList.contains('on') && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(go); else go();
  if (tab === 'write') schedule();
  if (tab === 'manage') void fillStrips();
  if (tab === 'glyphs') setTimeout(refreshGrid, 30); // the tab itself shows at once
}
document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.onclick = () => { $('toast').classList.remove('show'); show(b.dataset.tab!); });
$('settingsOpen').onclick = () => {
  $('settings').hidden = false;
  // the page is the preview: the sheet leaves it in view (style.css), so bring it up where the text box is above it
  if ($('write').classList.contains('on') && innerWidth < 1024) document.querySelector('.paper-col')!.scrollIntoView({ block: 'start' });
};
$('settingsClose').onclick = () => { $('settings').hidden = true; };
$('settings').onclick = (e) => { if (e.target === $('settings')) $('settings').hidden = true; };
document.querySelectorAll<HTMLButtonElement>('[data-goto]').forEach((b) => b.onclick = () => show(b.dataset.goto!));

// ---------- capture ----------
const log = (msg: string) => { $('log').textContent += msg + '\n'; };

$('template').onclick = async () => {
  const pdf = await (await import('./template/pdf')).buildTemplatePdf();
  download(new Blob([pdf as BlobPart], { type: 'application/pdf' }), 'handschrift-vorlage.pdf');
};
$('templateSymbols').onclick = async () => {
  const pdf = await (await import('./template/pdf')).buildTemplatePdf([SYMBOL_PAGE]);
  download(new Blob([pdf as BlobPart], { type: 'application/pdf' }), 'handschrift-symbole.pdf');
};
$('templateCursive').onclick = async () => {
  const pdf = await (await import('./template/pdf')).buildTemplatePdf(CURSIVE_PAGES);
  download(new Blob([pdf as BlobPart], { type: 'application/pdf' }), 'handschrift-schreibschrift.pdf');
};

let moreRun = false; // the fill-in field is open for "Häufige Buchstaben nachschreiben"
/** Cut out and save every page of the given sources into the set named in the form; false if nothing was found. */
async function importInto(sources: [label: string, pages: () => AsyncIterable<{ img: ImageData }>][], inApp = false): Promise<boolean> {
  const name = $<HTMLInputElement>('setName').value.trim() || DEFAULT_SET;
  $('log').textContent = '';
  if (isSample(name)) { log(`Bitte einen anderen Namen als „${name}“ wählen – so heißt eine Muster-Handschrift.`); return false; }
  let total = 0, failed = 0;
  for (const [label, pages] of sources) {
    let n = 0;
    try {
      for await (const { img } of pages()) {
        n++;
        try {
          const { page, variants: vs } = extractPage(img);
          await saveMany(name, vs);
          total += vs.length;
          log(`${label}, Seite ${n}: Vorlagenseite ${page + 1} erkannt, ${vs.length} Zeichen übernommen.`);
        } catch (e) { failed++; log(`${label}, Seite ${n}: ${(e as Error).message}`); }
      }
    } catch (e) { failed++; log(`${label}: konnte nicht gelesen werden (${(e as Error).message})`); }
  }
  sets = await listSets();
  if (total) { inApp ? count('vorlage-in-app', 'Vorlage in der App ausgefüllt') : count('vorlage-eingelesen', 'Vorlage eingelesen (Handschrift angelegt/ergänzt)'); await useSet(name); log(`Fertig – „${name}“ ist jetzt aktiv.`); if (moreRun) toast(`${total} neue ${total === 1 ? 'Variante' : 'Varianten'} übernommen.`); else { const open = openBasics(); if (!open) toast(`„${name}“ ist fertig und ausgewählt.`); openSetup(); } } // with gaps the checklist says so itself, a toast would cover its title
  else log('Keine Zeichen gefunden. Hast du mit dunklem Stift in die Kästchen geschrieben? Nimm die Vorlage aus dieser App.');
  if (inApp && failed) toast('Nicht alles konnte übernommen werden. Was du geschrieben hast, bleibt gespeichert. Versuch es noch einmal.');
  return total > 0 && !failed; // the pad only forgets what is safely in the handwriting
}

$<HTMLInputElement>('file').onchange = async (ev) => {
  const input = ev.target as HTMLInputElement;
  await importInto([...input.files ?? []].map((f) => [f.name, () => pagesOf(f)]));
  input.value = '';
};
const pencil = setupPencil((pages) => importInto([['In der App ausgefüllt', () => pages]], true),
  async () => new Set((await loadSet($<HTMLInputElement>('setName').value.trim() || DEFAULT_SET)).map((v) => v.key)), toast, () => { moreRun = false; void renderDraft(); });
/** Letters written in the app but not taken over yet: without this line they looked lost after "Schließen". */
async function renderDraft() {
  const { any, done, of } = await pencil.started();
  $('draft').hidden = !any;
  $('draftText').textContent = `Angefangen: ${done} von ${of} Zeichen geschrieben`;
}
$('draftGo').onclick = () => $('pencilOpen').click();
void renderDraft();

setupScan({
  name: () => $<HTMLInputElement>('setName').value.trim() || DEFAULT_SET,
  load: loadSet,
  refuse: (name) => (isSample(name) ? `Bitte oben einen anderen Namen als „${name}“ wählen – so heißt eine Muster-Handschrift.` : null),
  save: async (name, vs) => {
    await saveMany(name, vs);
    sets = await listSets();
    await useSet(name);
    const left = openBasics();
    toast(`${vs.length} Proben zu „${name}“ übernommen.${left ? ` Jetzt noch ${left === 1 ? 'das fehlende Zeichen' : `die ${left} fehlenden Zeichen`} schreiben.` : ''}`);
    if (left) $('pencilOpen').click(); else openSetup(); // the pad asks for the missing ones only
  },
  frame: (v) => frame(v),
  toast,
});

/** Worksheets: switched off for now (2027-01-01). true brings the button back. */
const SHEETS: boolean = false;
// Loaded on the first tap.
const openSheet = () => import('./sheet/ui').then((m) => m.openSheet({
  toast, name: () => sampleOf(active)?.label ?? active,
  pen: () => { if (!raw.length) return null; const { s, o } = settings(); return { lib, get: (src) => bySrc.get(src)!, s, ink: o.ink, weight: o.weight }; },
}), () => toast('Das ließ sich nicht laden. Schließ die App und öffne sie neu.'));
if (SHEETS) { $('sheetOpen').hidden = false; $('sheetOpen').onclick = openSheet; }

/** Ruling preset (index into rules()) the learned line spacing matches: within 0.35 mm, the notes were written on it. */
const ruleOf = (lineH: number) => rules().findIndex((v) => Math.abs(v - lineH) <= 0.35);
/** Measured size and line spacing go into the sliders (they stay adjustable); a spacing close to a preset snaps to it. */
function applyStyle(st: TextStyle) {
  const i = ruleOf(st.lineH);
  $<HTMLInputElement>('lineH').value = String(i >= 0 ? rules()[i] : Math.round(st.lineH * 10) / 10);
  $<HTMLInputElement>('xh').value = String(Math.round(st.xh * 10) / 10);
  for (const id of ['xh', 'lineH']) $<HTMLInputElement>(id).value = String(n(id)); // clamp to the slider limits
}

function renderStyle() {
  const r = $('styleResult');
  r.hidden = !style;
  $('styleReset').hidden = !style;
  if (style) {
    r.textContent = `Gelernt für „${active}“ aus ${style.lines} Zeilen${style.pages ? ` auf ${style.pages} Seite${style.pages > 1 ? "n" : ""}` : ""}: Schriftgröße ${style.xh.toFixed(1)} mm, Zeilenabstand ${style.lineH.toFixed(1)} mm`
      + (style.wordGap && style.letterGap ? `, Wortabstand ${style.wordGap.toFixed(2)} × und Buchstabenabstand ${style.letterGap.toFixed(2)} × x-Höhe.` : '.');
    const i = ruleOf(style.lineH), names = ['Eng', 'Mittel', 'Weit'];
    r.textContent += i >= 0
      ? ` Der Zeilenabstand passt zu den Linien „${names[i]}“ (${rules()[i]} mm).`
      : ` Der Zeilenabstand passt zu keiner Linien-Vorgabe (${rules().map((v, k) => `${names[k]} ${v}`).join(' / ')} mm), deshalb ist genau dein Abstand eingestellt.`;
    r.textContent = r.textContent.replace(/(\d)\.(\d)/g, '$1,$2'); // German decimal comma
  }
}

$<HTMLInputElement>('notes').onchange = async (ev) => {
  const input = ev.target as HTMLInputElement;
  if (!active) { toast('Erst eine Handschrift auswählen.'); input.value = ''; return; }
  const lines: LineMeasure[] = [];
  let page = 0, first: { img: ImageData; px: number; base: number } | null = null;
  const files = [...input.files ?? []], failed: string[] = [];
  toast('Notizen werden analysiert …');
  // one unreadable file must not throw away the pages of all the others
  for (const file of files) {
    try {
      for await (const { img, pxPerMm } of pagesOf(file)) {
        toast(`Notizen werden analysiert … Seite ${page + 1}`);
        const found = measureLines(img, pxPerMm, page++);
        if (!first && found.length >= 3) first = { img, px: pxPerMm, base: found[0].baseline }; // kept for the comparison
        lines.push(...found);
      }
    } catch { failed.push(file.name); }
  }
  input.value = '';
  const skipped = failed.length ? ` Nicht lesbar und übersprungen: ${failed.join(', ')}.` : '';
  if (failed.length === files.length) return toast(`Konnte nicht gelesen werden.${skipped}`);
  const found = summarize(lines);
  if (!found) {
    return toast((lines.length ? `Nur ${lines.length} Textzeilen erkannt – bitte Seiten mit mehr Fließtext wählen.` : 'Keine Schrift erkannt – bitte beschriebene Seiten wählen.') + skipped);
  }
  // Measure our own rendering at known settings the same way; the ratios cancel what the measurement adds (stroke width, rounding).
  const ref = probeStyle();
  if (ref) {
    found.xh *= PROBE_XH / ref.xh;
    if (found.wordGap && ref.wordGap) found.wordGap *= DEFAULT_WORD_GAP / ref.wordGap;
    if (found.letterGap && ref.letterGap) found.letterGap *= DEFAULT_LETTER_GAP / ref.letterGap;
  }
  found.pages = page;
  // every upload adds to what was learned before (found is calibrated above, the stored style was calibrated when it was made)
  const learned = mergeStyles(style, found);
  const more = !!style;
  style = learned;
  localStorage.setItem(`style:${active}`, JSON.stringify(learned));
  markDirty(active);
  count('notizen-hochgeladen', 'Notizen für Schreibstil hochgeladen');
  renderCompare(first, learned);
  applyStyle(learned);
  renderStyle();
  schedule();
  toast((more ? `Schreibstil ergänzt – jetzt aus ${learned.lines} Zeilen.` : found.wordGap ? 'Schreibstil übernommen.' : 'Größe und Zeilenabstand übernommen – die Abstände waren nicht messbar.') + skipped);
};

/** Side by side: a few lines of the uploaded page and the same amount of text written by the app with the learned style. */
function renderCompare(first: { img: ImageData; px: number; base: number } | null, st: TextStyle) {
  const box = $('styleCompare');
  box.hidden = !first;
  if (!first) return;
  const W = 900, top = 10, Hmm = top + 4.6 * st.lineH, y0 = Math.max(0, first.base - st.lineH - top);
  const mine = document.createElement('canvas');
  mine.width = first.img.width; mine.height = first.img.height;
  mine.getContext('2d')!.putImageData(first.img, 0, 0);
  const crop = document.createElement('canvas');
  crop.width = W; crop.height = Math.round((W * Hmm) / 210);
  crop.getContext('2d')!.drawImage(mine, 0, y0 * first.px, mine.width, Hmm * first.px, 0, 0, W, crop.height);
  mine.width = 0;
  const { s: cur, o: look } = settings();
  const s: Settings = { ...cur, xh: st.xh, lineH: st.lineH, margin: top, pageW: 210, pageH: Hmm + st.lineH + top, wordGap: st.wordGap, letterGap: st.letterGap };
  const text = [...PROBE.repeat(3)].filter((ch) => ch === ' ' || lib.has(ch)).join('');
  const o: DrawOpts = { pxPerMm: W / 210, ink: look.ink, weight: look.weight, background: 'lined', pageW: 210, pageH: Hmm, lineH: st.lineH, margin: top, crop: false };
  const app = drawPage(layout(text, lib, s).pages[0], o, (src) => bySrc.get(src)!);
  const fig = (c: HTMLCanvasElement, cap: string) => {
    const f = document.createElement('figure');
    const img = new Image(); img.src = c.toDataURL('image/png'); img.alt = cap;
    const t = document.createElement('figcaption'); t.textContent = cap;
    f.append(t, img);
    return f;
  };
  box.replaceChildren(fig(crop, 'Deine Seite'), fig(app, 'So schreibt die App jetzt'));
}

const PROBE_XH = 3;
const PROBE = 'Die Zellatmung findet in den Mitochondrien statt. Dabei wird Traubenzucker mit Sauerstoff zu Wasser und Kohlenstoffdioxid abgebaut, die Zelle gewinnt Energie. ';
function probeStyle() {
  const s: Settings = {
    xh: PROBE_XH, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: n('hasty'), seed: 1, letterGap: DEFAULT_LETTER_GAP, wordGap: DEFAULT_WORD_GAP,
  };
  const text = [...PROBE.repeat(8)].filter((ch) => ch === ' ' || lib.has(ch)).join('');
  const o: DrawOpts = { pxPerMm: 10, ink: '#000', weight: 0, background: 'blank', pageW: 210, pageH: 297, lineH: 10, margin: 15, crop: false };
  const c = drawPage(layout(text, lib, s).pages[0], o, (src) => bySrc.get(src)!);
  return summarize(measureLines(c.getContext('2d')!.getImageData(0, 0, c.width, c.height), 10));
}
$('styleReset').onclick = () => { localStorage.removeItem(`style:${active}`); style = null; renderStyle(); schedule(); };

async function restoreFrom(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const f = input.files?.[0];
  input.value = '';
  if (!f) return;
  try {
    // a name already in use: ask for another one ("Name (2)" suggested); the same name merges into the existing handwriting
    const ask = (name: string, existing: string[]) => existing.includes(name)
      ? prompt(`„${name}“ gibt es auf diesem Gerät schon. Unter welchem Namen laden?
(Derselbe Name ergänzt die vorhandene Handschrift, ihre Proben bleiben unverändert.)`, freeName(name, existing)) : name;
    // never under a sample's own name: it would be taken for the sample and made anew
    const { sets: got, count } = await importBackup(f, (name, existing) => { const to = ask(name, existing)?.trim(); return to && isSample(to) ? freeName(to, existing) : to ?? null; });
    sets = await listSets();
    if (!got.length) return;
    start?.close(); start = null; // a handwriting loaded from the first-start window counts as set up
    await useSet(got[0]);
    toast(got.length === 1 ? `„${got[0]}“ geladen (${count} Zeichen).` : `${got.length} Handschriften geladen.`);
  } catch (e) { toast((e as Error).message); }
}
$('restore').onchange = restoreFrom;
$('welcomeRestore').onchange = restoreFrom;

// ---------- swap one letter in the written text: tap it in the preview ----------
// n-th letter of the text (across pages, so any page size keeps it) -> variant src. Typing clears it.
const overrides = new Map<number, { key: string; src: string }>();
let shown: Page[] = [];
let swapAt: { pi: number; gi: number; n: number; key: string } | null = null;
let tapAt: { pi: number; x: number; y: number } | null = null, flashDue = false;
function flash() {
  const sheet = tapAt && $('preview').children[tapAt.pi];
  if (!sheet?.firstChild) return; // an empty sheet is still to be drawn, and is told apart by having no child
  const ring = document.createElement('i');
  ring.className = 'flash';
  ring.style.left = `${tapAt!.x * 100}%`; ring.style.top = `${tapAt!.y * 100}%`;
  sheet.append(ring);
  setTimeout(() => ring.remove(), 1300);
}
let missNow: string[] = []; // signs of the text on show that nobody wrote yet
let missRun = false; // writing them one after the other
const writeMissing = (k: string) => { missRun = true; openLetter(k); };
let pad: number[][] = [];

function applyOverrides(pages: Page[]) {
  let n = 0;
  for (const page of pages) page.glyphs.forEach((p, i) => {
    const o = overrides.get(n++), g = o && bySrc.get(o.src);
    if (g && p.g.key === o.key) page.glyphs[i] = swapVariant(p, g);
  });
}

$('preview').addEventListener('click', (e) => {
  const el = e.target as HTMLElement, sheet = el.closest('.page-view');
  if (!sheet || !(el instanceof HTMLImageElement || el instanceof HTMLCanvasElement)) return;
  const pi = [...$('preview').children].indexOf(sheet), r = el.getBoundingClientRect(), { w, h } = pageSize();
  const gi = shown[pi] ? glyphAt(shown[pi], ((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h) : -1;
  if (gi < 0) return;
  swapAt = { pi, gi, n: shown.slice(0, pi).reduce((s, p) => s + p.glyphs.length, gi), key: shown[pi].glyphs[gi].g.key };
  tapAt = { pi, x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  flash();
  openSwap();
});

/** One dialog for a letter: from the preview (n >= 0: tap a variant to use it here) or from the
 *  Handschriften grid (n = -1: tap a variant to delete it). The pencil pad is open right away. */
function openSwap() {
  const { pi, gi, n, key } = swapAt!, inText = n >= 0, cur = inText ? shown[pi].glyphs[gi].g.src : '';
  $('swapTitle').textContent = inText ? `„${key}“ austauschen` : `„${key}“`;
  $('swapHint').textContent = !active ? 'Tippe eine andere Variante an.'
    : inText ? 'Tippe eine andere Variante an – oder schreib den Buchstaben unten neu.'
    : raw.some((v) => v.key === key) ? 'Schreib unten eine neue Variante. Eine vorhandene antippen löscht sie.'
    : `Schreib das Zeichen unten und tippe auf „Speichern“.${missRun && missNow.length > 1 ? ' Danach kommt das nächste.' : ''}`;
  $('swapVariants').replaceChildren(...(inText ? lib.get(key) ?? [] : raw.filter((v) => v.key === key)).map((v) => {
    const box = frame(raw.find((r) => r.src === v.src) ?? v, bySrc.get(v.src) ?? v);
    box.classList.toggle('on', v.src === cur);
    box.onclick = inText ? () => { overrides.set(n, { key, src: v.src }); flashDue = true; schedule(); closeSwap(); } : async () => {
      if (!confirm(`Diese Variante von „${key}“ löschen?`)) return;
      await remove(active, v.src);
      raw = await loadSet(active);
      rebuild();
      openSwap();
    };
    return box;
  }));
  for (const id of ['swapPaper', 'swapSave', 'swapWrite']) $(id).hidden = !active;
  if (active) clearPad();
  $('swap').hidden = false;
}
const openLetter = (key: string) => { swapAt = { pi: -1, gi: -1, n: -1, key }; openSwap(); };
const closeSwap = () => { $('swap').hidden = true; missRun = false; };
$('swapClose').onclick = closeSwap;

// Write the letter anew in a template box (same guides), cut out like a filled-in template.
/** Pen of the pad: as thick as the letters already there, or the new one stands out in every word. */
let padPen = 1;
const boxFor = (key: string) => TEMPLATE_PAGES.flat().find((b) => b.key === key) ?? { ...TEMPLATE_PAGES[0][0], key, w: CELL.w * Math.min(6, Math.max(1, [...key].length)) };
function drawPad() {
  const c = $<HTMLCanvasElement>('swapPad'), ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  drawGuides(ctx, 0, 0, c.width, MM, swapAt!.key);
  for (const s of pad) paint(ctx, s);
}
/** The pad as it gets cut out: white paper and ink only, no guides. */
function padInk() {
  const c = document.createElement('canvas'), pc = $<HTMLCanvasElement>('swapPad');
  c.width = pc.width; c.height = pc.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  for (const s of pad) paint(ctx, s);
  return ctx.getImageData(0, 0, c.width, c.height);
}
function clearPad() {
  const b = boxFor(swapAt!.key), c = $<HTMLCanvasElement>('swapPad');
  c.width = b.w * MM; c.height = b.h * MM;
  const ws = raw.filter((v) => v.key.length === 1).slice(0, 40).map((v) => penWidth(v) * (v.scale ?? 1)).filter((w) => w > 0).sort((x, y) => x - y);
  padPen = ws.length ? Math.min(2.5, Math.max(0.6, ws[ws.length >> 1] / (0.525 * MM))) : 1;
  pad = [];
  drawPad();
}
$('swapWrite').onclick = clearPad;
{
  const c = $<HTMLCanvasElement>('swapPad');
  const at = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height, (0.3 + 0.45 * (e.pressure || 0.5)) * MM * padPen]; };
  c.onpointerdown = (e) => { try { c.setPointerCapture(e.pointerId); } catch { /* synthetic events */ } pad.push(at(e)); drawPad(); };
  c.onpointermove = (e) => { if (e.buttons && pad.length) { pad.at(-1)!.push(...at(e)); drawPad(); } };
}
$('swapSave').onclick = async () => {
  const { n, key } = swapAt!;
  const b = boxFor(key), img = padInk();
  const was = pad;
  clearPad(); // a second tap finds an empty pad instead of saving the letter twice
  const v = extractBox(img, [MM, 0, 0, 0, MM, 0], { ...b, x: 0, y: 0 });
  if (!v) return toast('Da ist noch nichts geschrieben.');
  const src = `pen:${key}:${Date.now()}`;
  try { await saveMany(active, [{ ...v, src }]); } catch (e) { pad = was; drawPad(); return toast((e as Error).message); }
  raw = await loadSet(active);
  if (n >= 0) { overrides.set(n, { key, src }); flashDue = true; }
  const next = missRun && missNow.find((k) => k !== key && !raw.some((v) => v.key === k));
  rebuild();
  if (n >= 0 || (missRun && !next)) closeSwap(); else if (next) writeMissing(next); else openSwap(); // in the grid: stay open for the next variant
  toast(`Neues „${key}“ gespeichert – es wird ab jetzt auch sonst verwendet.`);
};

// ---------- review grid ----------
const ABOVE = 2.5 * 50, BELOW = 1.1 * 50; // frame around the baseline (glyph px, template x-height = 50 px)

/** A raw variant drawn into a fixed frame (with tuned baseline/scale t, if given), so all variants share one baseline. */
function frame(v: Variant, t?: Variant) {
  const g = t ?? v, k = t?.scale ?? 1;
  const c = document.createElement('canvas');
  c.width = Math.ceil(v.w * k); c.height = ABOVE + BELOW;
  const ctx = c.getContext('2d')!;
  const src = document.createElement('canvas');
  src.width = v.w; src.height = v.h;
  const img = new ImageData(v.w, v.h);
  for (let i = 0; i < v.alpha.length; i++) img.data[i * 4 + 3] = v.alpha[i];
  src.getContext('2d')!.putImageData(img, 0, 0);
  ctx.strokeStyle = '#a9c3e0';
  ctx.beginPath(); ctx.moveTo(0, ABOVE); ctx.lineTo(c.width, ABOVE); ctx.stroke();
  ctx.setTransform(k, 0, 0, k, 0, ABOVE - g.baseline * k);
  ctx.drawImage(src, 0, 0);
  c.style.width = `${c.width * 0.45}px`; // one common scale, so a dash stays a short dash
  const box = document.createElement('div');
  box.className = isDerived(v) ? 'thumb made' : 'thumb'; // made by the app: says so under the picture
  box.append(c);
  return box;
}

function thumb(v: Variant) {
  const box = frame(v, bySrc.get(v.src));
  if (tuned.excluded.has(v.src)) { box.classList.add('out'); box.title = 'beim Optimieren weggelassen'; }
  else box.title = v.connected === undefined ? '' : v.connected ? 'verbunden' : 'getrennt';
  return box;
}

// ---------- review sheet: approve the strong optimisation per character ----------
let rKeys: string[] = [], rAt = 0;

function openReview() {
  const d = decisions();
  rKeys = reviewKeys(raw, strong());
  rAt = Math.max(0, rKeys.findIndex((k) => !d[k]));
  if (!rKeys.length) return toast('Hier gibt es nichts zu prüfen.');
  $('review').hidden = false;
  renderReview();
}

function renderReview() {
  if (rAt >= rKeys.length) { closeReview(); toast('Alles geprüft.'); return; }
  const key = rKeys[rAt], d = decisions()[key];
  const vs = raw.filter((v) => v.key === key);
  const strongBy = new Map(strong().variants.map((v) => [v.src, v]));
  $('reviewKey').replaceChildren(key, Object.assign(document.createElement('small'), {
    textContent: d === 'accept' ? 'übernommen' : d === 'reject' ? 'Original behalten' : 'noch offen',
  }));
  $('reviewProgress').textContent = `${rAt + 1} / ${rKeys.length}`;
  $('reviewBefore').replaceChildren(...vs.map((v) => frame(v)));
  $('reviewAfter').replaceChildren(...vs.map((v) => {
    const box = frame(v, strongBy.get(v.src));
    if (strong().excluded.has(v.src)) box.classList.add('out');
    return box;
  }));
  $<HTMLButtonElement>('reviewBack').disabled = rAt === 0;
  const all = decisions(), left = rKeys.filter((k) => !all[k]).length;
  $('reviewAll').hidden = !left;
  $('reviewAll').textContent = `Alle ${left} offenen übernehmen`;
}

function decide(d: Decision, keys = [rKeys[rAt]]) {
  const all = decisions();
  for (const k of keys) all[k] = d;
  localStorage.setItem(`review:${active}`, JSON.stringify(all));
  markDirty(active);
  rAt += keys.length;
  renderReview();
}

// Close first, rebuild after the sheet is gone: on the iPad the rebuild takes a moment, and a second tap
// during that time used to land on a glyph below (which asks to delete it).
function closeReview() { $('review').hidden = true; setTimeout(rebuild, 50); }

/** Strong optimisation for every character not decided yet; returns how many. */
function acceptOpen() {
  const all = decisions(), open = reviewKeys(raw, strong()).filter((k) => !all[k]);
  for (const k of open) all[k] = 'accept';
  localStorage.setItem(`review:${active}`, JSON.stringify(all));
  markDirty(active);
  return open.length;
}

$('reviewOpen').onclick = openReview;
$('reviewClose').onclick = closeReview;
$('reviewBack').onclick = () => { rAt = Math.max(0, rAt - 1); renderReview(); };
$('reviewAccept').onclick = () => decide('accept');
$('reviewReject').onclick = () => decide('reject');
$('reviewAll').onclick = () => { const count = acceptOpen(); closeReview(); toast(`${count} Zeichen übernommen.`); };
$('acceptAll').onclick = () => { const count = acceptOpen(); rebuild(); toast(`${count} Zeichen übernommen.`); };
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('review').hidden) closeReview(); });

const GROUPS: [string, string[]][] = [
  ['Kleinbuchstaben', SINGLES.filter((k) => /\p{Ll}/u.test(k))],
  ['Großbuchstaben', SINGLES.filter((k) => /\p{Lu}/u.test(k))],
  ['Ziffern', SINGLES.filter((k) => /\p{N}/u.test(k))],
  ['Satzzeichen', SINGLES.filter((k) => !/\p{L}|\p{N}/u.test(k))],
  ['Paare & Dreier (freiwillig)', PAIRS],
  ['Wörter (freiwillig)', WORDS],
  ['Pfeile & Symbole', SYMBOL_KEYS],
];
/** Extras: an empty one is fine, the layout then uses the single letters. */
const OPTIONAL = new Set([...PAIRS, ...WORDS, ...CURSIVE_KEYS]);
const KNOWN = new Set([...GROUPS.flatMap(([, keys]) => keys), ...CURSIVE_KEYS]);
// Most frequent letters in German text: with few variants the same shapes repeat visibly.
const FREQUENT = [...'enisratdhulgmocbfkwz'];

/** Single characters worth having, most important first (arrows, maths signs, digits, umlauts, punctuation, letters). */
const rank = (k: string) => /[→←↑↓⇒⇔↔]/.test(k) ? 0 : /[+=≠≈<>≤≥±×÷]/.test(k) ? 1 : /\p{N}/u.test(k) ? 2 : /[äöüÄÖÜß]/.test(k) ? 3 : /\p{L}/u.test(k) ? 5 : 4;
// The layout always draws these as pen strokes (renderer/layout ARROWS), a handwritten one is never used: never ask for them.
const DRAWN = /^[→←⇒⇔↔⇌]$/;
/** How many of the basic characters are missing: counted the same way everywhere (pad, setup, messages). */
const openBasics = () => quickBoxes(new Set(raw.map((v) => v.key))).length;
const missingKeys = () => {
  const have = new Set(raw.map((v) => v.key));
  return [...new Set([...SINGLES, ...SYMBOL_KEYS])].filter((k) => !have.has(k) && !DRAWN.test(k)).sort((a, b) => rank(a) - rank(b));
};
const SHOWN = 36;

/** "Diese Zeichen fehlen noch": not written at all (red) or only drawn as stand-in strokes (dashed). A tap opens the writing pad. */
function missingCard() {
  const miss = missingKeys();
  if (!active || !miss.length) return null;
  const card = document.createElement('div');
  card.className = 'card missing-card';
  const part = (keys: string[], cls: string) => {
    const p = document.createElement('p');
    p.className = 'note info need';
    p.append(...keys.slice(0, SHOWN).map((k) => button(k, () => openLetter(k), `chip ${cls}`)),
      ...(keys.length > SHOWN ? [`… und ${keys.length - SHOWN} weitere (Reiter Zeichen)`] : []));
    return p;
  };
  const note = (text: string) => Object.assign(document.createElement('p'), { className: 'muted small', textContent: text });
  const gone = miss.filter((k) => !lib.has(k)), stand = miss.filter((k) => lib.has(k));
  card.append(Object.assign(document.createElement('h2'), { textContent: 'Diese Zeichen fehlen noch' }),
    note('Antippen und schreiben. Rechenzeichen und Ziffern zuerst – sie kommen in Texten oft vor.'),
    ...(gone.length ? [part(gone, 'gone')] : []),
    ...(stand.length ? [note('Ersatz – wird gerade aus einfachen Strichen gezeichnet, besser selbst schreiben:'), part(stand, 'sub')] : []));
  return card;
}

/** A big row button: picture, name and one line of what it does (the look of the ways on the Handschriften page). */
function entry(icon: string, title: string, text: string, onclick: () => unknown, cls = '') {
  const b = button('', onclick, `scan-entry ${cls}`);
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span><b></b><span class="small"></span></span>`;
  b.querySelector('b')!.textContent = title;
  b.querySelector('.small')!.textContent = text;
  return b;
}
// e n i s r a t and the digits fill most of a school text: one written sample more of each shows at once
const OFTEN = [...FREQUENT.slice(0, 7), ...'0123456789'];
const fewOf = () => OFTEN.filter((k) => raw.filter((v) => v.key === k && !isDerived(v)).length < 3);
/** "Häufige Buchstaben nachschreiben": the fill-in field asks for those only, each in a box this handwriting has not used. */
function writeOften() {
  const name = $<HTMLInputElement>('setName');
  name.value = active; name.dataset.auto = '1'; // the field takes over into the handwriting named there
  moreRun = true;
  void pencil.more(moreBoxes(fewOf(), new Set(raw.map((v) => v.src))));
}
/** What the app made up, in the words used everywhere: new characters and further samples of written ones. */
const madeCount = () => { const l = raw.filter(isDerived), more = l.filter((v) => v.src.startsWith(MORE)).length; const keys = new Set(l.filter((v) => !v.src.startsWith(MORE)).map((v) => v.key)).size; return { all: l.length, text: [keys && `${keys} Zeichen`, more && `${more} weitere ${more === 1 ? 'Variante' : 'Varianten'}`].filter(Boolean).join(' und ') }; };

/** Zeichen, on top: "Aus deiner Schrift erzeugen" (glyphstore/grow makes what the handwriting lacks and further samples) and "Häufige Buchstaben nachschreiben". */
function growCard() {
  const card = document.createElement('div'), made = raw.filter(isDerived);
  card.className = 'card grow-card';
  const after = async (work: () => Promise<unknown>, done: () => string) => {
    try { await work(); raw = await loadSet(active); rebuild(); toast(done()); } catch (e) { toast((e as Error).message); }
  };
  const make = entry('<path d="M5 19 15.5 8.5M14 7l3 3M18 3v4M16 5h4M7 4v3M5.5 5.5h3M19 14v3M17.5 15.5h3" />', 'Aus deiner Schrift erzeugen',
    made.length ? `Erzeugt: ${madeCount().text}. Antippen erzeugt sie neu.` : 'Fehlende Zeichen und mehr Varianten, in deiner Strichdicke, Höhe und Neigung.', () => {
    toast('Wird erzeugt …');
    // made anew each time: what was written since takes the place of what was made up for it
    setTimeout(() => after(async () => { const add = grow(raw); await removeMade(active); await saveMany(active, add); }, () => (madeCount().all ? `${madeCount().text} erzeugt.` : 'Hier gibt es nichts zu erzeugen.')), 30);
  }, made.length ? '' : 'primary');
  const few = isSample(active) ? [] : fewOf();
  card.append(make, ...(few.length ? [entry('<path d="M4 20c3-1 5-4 7-7l6-6a2 2 0 0 0-3-3l-6 6c-3 2-6 4-7 7z" /><path d="M14 20h6" />', 'Häufige Buchstaben nachschreiben',
    `${few.join(' ')} – je einmal mehr, etwa ${Math.ceil(few.length / 9)} ${few.length > 9 ? 'Minuten' : 'Minute'}. Dann wiederholt sich die Schrift weniger.`, writeOften)] : []));
  if (made.length) {
    // written next to made, a few of each kind
    const keys = [...new Set([...made.filter((v) => v.src.startsWith(MORE)).map((v) => v.key).slice(0, 12), ...'äéαβπΣ('])].filter((k) => made.some((v) => v.key === k)).slice(0, 8);
    const pairs = Object.assign(document.createElement('div'), { className: 'pairs' });
    pairs.append(...keys.map((k) => { const d = Object.assign(document.createElement('div'), { className: 'variants' }); d.append(...raw.filter((v) => v.key === k).map(thumb)); return d; }));
    const drop = button('Erzeugte löschen', () => {
      if (confirm(`${madeCount().text} löschen? Was du selbst geschrieben hast, bleibt.`)) void after(() => removeMade(active), () => 'Erzeugte Zeichen gelöscht.');
    });
    const what = Object.assign(document.createElement('details'), { className: 'more' });
    what.append(Object.assign(document.createElement('summary'), { textContent: 'Was erzeugt wurde' }),
      Object.assign(document.createElement('p'), { className: 'muted small', textContent: 'Mit gestricheltem Rahmen: von der App erzeugt. Was du selbst schreibst, bleibt unberührt und hat immer Vorrang.' }), pairs, drop);
    card.append(what);
  }
  return card;
}

function renderGrid() {
  const byKey = new Map<string, Variant[]>();
  for (const v of raw) byKey.set(v.key, [...(byKey.get(v.key) ?? []), v]);
  const extra = [...byKey.keys()].filter((k) => !KNOWN.has(k)), made = extra.filter((k) => byKey.get(k)!.every(isDerived)), own = extra.filter((k) => !made.includes(k));
  const groups: [string, string[]][] = [
    ...GROUPS,
    ...(cursive() || CURSIVE_KEYS.some((k) => byKey.has(k)) ? [['Schreibschrift', CURSIVE_KEYS] as [string, string[]]] : []),
    ...(made.length ? [['Erzeugte Zeichen', made] as [string, string[]]] : []),
    ['Eigene Wortteile', own],
  ];
  const all = groups.flatMap(([title, keys]) => (title === 'Erzeugte Zeichen' ? [] : keys));
  $('glyphsTitle').textContent = active ? `Zeichen von „${active}“` : 'Keine Handschrift ausgewählt';
  const wanted = all.filter((k) => !DRAWN.test(k) && !OPTIONAL.has(k)); // arrows are always drawn; pairs and words are extras
  const written = wanted.filter((k) => byKey.get(k)?.some((v) => !isDerived(v))).length, lacking = wanted.filter((k) => !byKey.has(k)).length, madeOnly = wanted.length - written - lacking;
  $('coverage').textContent = active ? `${written} von ${wanted.length} selbst geschrieben${madeOnly ? `, ${madeOnly} erzeugt` : ''}${lacking ? `, ${lacking} ${lacking === 1 ? 'fehlt' : 'fehlen'}` : ''}.` : '';
  const d = decisions(), toReview = active ? reviewKeys(raw, strong()) : [], open = toReview.filter((k) => !d[k]).length;
  $('review-row').hidden = !toReview.length;
  $('reviewName').textContent = open ? `Verbesserungen prüfen (${open} offen)` : 'Verbesserungen erneut prüfen';
  $('acceptAll').hidden = !open;

  const gone = missingCard();
  // Alle / Fehlt / Erzeugt: the grid is hundreds of tiles, the filter leaves the ones to look at (style.css hides the rest)
  const filter = Object.assign(document.createElement('div'), { className: 'seg grid-filter' });
  filter.setAttribute('role', 'group'); filter.ariaLabel = 'Zeichen zeigen';
  const pick = (show: string) => { gridShow = show; $('grid').dataset.show = show; filter.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.show === show)); };
  filter.append(...[['', 'Alle'], ['missing', 'Fehlt'], ['made', 'Erzeugt']].map(([show, name]) => { const b = button(name, () => pick(show)); b.dataset.show = show; return b; }));

  const add = document.createElement('form');
  add.className = 'add-part';
  const field = Object.assign(document.createElement('input'), { placeholder: 'z. B. sch, ung, der, dein Name', maxLength: 12, autocomplete: 'off' });
  add.append(field, Object.assign(document.createElement('button'), { type: 'submit', textContent: 'Schreiben' }));
  add.onsubmit = (e) => {
    e.preventDefault();
    const k = field.value.trim();
    if (/\s/.test(k)) return toast('Bitte ein Wort oder Wortteil ohne Leerzeichen.');
    if (k) openLetter(k);
  };

  $('grid').replaceChildren(...(!active ? [] : [growCard(), ...(gone ? [gone] : []), filter, ...groups.map(([title, keys]) => {
    const h = document.createElement('h3');
    h.textContent = title;
    const group = document.createElement('div');
    group.className = 'group';
    group.append(...keys.map((key) => {
      const vs = byKey.get(key) ?? [];
      const el = document.createElement('div');
      el.className = `glyph${vs.length || DRAWN.test(key) || OPTIONAL.has(key) ? '' : ' missing'}${vs.some(isDerived) ? ' made' : ''}`;
      el.onclick = () => openLetter(key);
      const head = document.createElement('b');
      head.textContent = key;
      const info = document.createElement('small');
      // Word parts are used whether joined or not; mention joins only when there are some (print writers saw "0/3 verbunden" as "not recognised").
      const joined = [...key].length > 1 ? vs.filter((v) => v.connected).length : 0;
      info.textContent = !vs.length ? (lib.has(key) ? 'gezeichnet' : OPTIONAL.has(key) ? 'leer – geht auch' : 'fehlt') : `${vs.length}×${joined ? ` · ${joined} verbunden` : ''}${vs.some(isDerived) ? (vs.every(isDerived) ? ' erzeugt' : ` · ${vs.filter(isDerived).length} erzeugt`) : ''}`;
      head.append(info);
      const row = document.createElement('div');
      row.className = 'variants';
      row.append(...vs.map(thumb));
      el.append(head, row);
      return el;
    }));
    const part = (...els: HTMLElement[]) => { const s = document.createElement('section'); s.append(...els); return s; };
    if (title.endsWith('(freiwillig)') && title.startsWith('Paare')) return part(h, Object.assign(document.createElement('p'), { className: 'muted small', textContent: 'Paare und Wörter sind nur ein Extra. Leer lassen ist in Ordnung: Dann setzt die App die einzelnen Buchstaben zusammen. Wo es sie gibt, wechselt sie zwischen Paar und Einzelbuchstaben ab.' }), group);
    if (title !== 'Eigene Wortteile') return part(h, group);
    const hint = Object.assign(document.createElement('p'), { className: 'muted small', textContent: 'So, wie du sie schreibst. Sie ersetzen im Text die einzelnen Buchstaben (bis 5 Buchstaben, längere nur als ganzes Wort).' });
    return part(h, hint, add, group);
  })]));
  const has = ['.glyph', '.glyph.missing', '.glyph.made'].map((q) => !!$('grid').querySelector(q));
  filter.querySelectorAll('button').forEach((b, i) => { b.disabled = !has[i]; });
  filter.hidden = !has[1] && !has[2];
  pick(has[['', 'missing', 'made'].indexOf(gridShow)] ? gridShow : '');
}
let gridShow = ''; // what the grid shows: '' all | 'missing' | 'made'

// ---------- appearance (the inline script in index.html applies it before first paint) ----------
const lightQuery = matchMedia('(prefers-color-scheme: light)');
function applyTheme() {
  const t = localStorage.getItem('theme') || 'auto';
  const eff = t === 'auto' ? (lightQuery.matches ? 'light' : 'dark') : t;
  document.documentElement.dataset.theme = eff;
  document.querySelector('meta[name=theme-color]')!.setAttribute('content', eff === 'light' ? '#eceff4' : '#12151d');
  document.querySelectorAll<HTMLButtonElement>('#theme button').forEach((b) => b.classList.toggle('on', b.dataset.theme === t));
}
document.querySelectorAll<HTMLButtonElement>('#theme button').forEach((b) => b.onclick = () => { localStorage.setItem('theme', b.dataset.theme!); applyTheme(); });
lightQuery.addEventListener('change', applyTheme);
applyTheme();

// ---------- install hint: the home-screen app keeps its own storage, so it matters which one people use ----------
const standalone = matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone;
if (!standalone && !localStorage.getItem('installHidden')) {
  if (iosSafariHint(navigator.userAgent, navigator.platform, navigator.maxTouchPoints, standalone)) {
    $('installText').textContent = 'Tipp: Tippe in Safari auf Teilen, dann auf „Zum Home-Bildschirm“. Dann startet die App wie eine echte App, auch ohne Internet. Wichtig: Die App auf dem Home-Bildschirm hat einen eigenen Speicher. Hast du schon eine Handschrift? Dann sichere sie vorher unter „Handschriften“ mit „Alle Handschriften sichern“. In der neuen App holst du sie dort mit „Backup laden“.';
    $('install').hidden = false;
  }
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    if (localStorage.getItem('installHidden')) return; // the start page has told it meanwhile
    $('installText').textContent = 'Als App installieren – startet schneller und funktioniert offline.';
    $('installBtn').hidden = false;
    $('install').hidden = false;
    $('installBtn').onclick = () => { (e as Event & { prompt(): void }).prompt(); $('install').hidden = true; };
  });
}
$('installClose').onclick = () => { localStorage.setItem('installHidden', '1'); $('install').hidden = true; };

navigator.storage?.persist?.();
// Safari may wipe a site's storage after a week of not using it: nudge towards a backup once something has been unsaved for 3 days.
function backupReminder() {
  const stale = staleSets(3).filter((n) => !isSample(n) && sets.includes(n));
  if (!stale.length) return;
  $('installText').textContent = `Seit Tagen nicht gesichert: ${stale.join(', ')}. Sichere sie im Teilen-Menü in „Dateien“ oder iCloud – falls der Speicher einmal gelöscht wird.`;
  $('installBtn').textContent = 'Jetzt sichern';
  $('installBtn').hidden = false;
  $('installBtn').onclick = () => backup(stale);
  $('installClose').onclick = () => { $('install').hidden = true; };
  $('install').hidden = false;
}
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js');
// The PDF parts come after the start, but before anyone needs them: the share sheet only opens right after a tap, and a page
// left open over an update would no longer find its old files.
// One after the other: unpacked all at once they would hold up the page.
setTimeout(async () => { for (const part of [() => import('pdf-lib'), () => import('./template/pdf'), ...(SHEETS ? [() => import('./sheet/ui')] : []), () => import('./scan/run'), () => import('./tour'), loadPdfjs]) await part().catch(() => {}); }, 3000);
betaGate().then(listSets).then((s) => {
  sets = s;
  if (sets.every(isSample) && !localStorage.getItem('welcomed')) { // the samples are stored too: looking around once must not end the first start
    start = openStart({ standalone, toast, write: writeDemo, begin: (how, text) => {
      start = null;
      if (text) setText(text); // typed on the start page: goes on here
      if (how === 'sample') return void trySample();
      show('manage');
      $(how === 'own' ? 'pencilOpen' : 'scanOpen').click();
    } });
    return useSet(SAMPLE_SET).then(() => start?.ready());
  }
  return useSet(sets.includes(active) ? active : sets[0] ?? '');
}).then(backupReminder).then(() => { if (SHEETS && Date.now() - Number(localStorage.getItem('blatt-offen')) < 36e5) void openSheet(); }); // the iPad ended the app while the AI was working on a worksheet
/** The page beside the start text: lined paper, the sample handwriting, the same layout as everywhere. */
function writeDemo(c: HTMLCanvasElement, text: string, part: number) {
  if (!lib.size) return false;
  const size = { pageW: 130, pageH: 92, lineH: 10, margin: 9 }, cssW = c.parentElement!.clientWidth;
  const res = layout(clean(text, (ch) => lib.has(ch)), lib, { ...size, xh: 3.3, hasty: 0.3, seed: 1, letterGap: tuned.letterGap, cursive: false });
  const p = res.pages[0], k = part < 1 ? Math.round(p.glyphs.length * part) : Infinity;
  // fraction bars and roots come with the character next to them, not all at the end
  const due = (x: number, y: number) => part >= 1 || p.glyphs.reduce((best, { m }, i) => { const d = Math.hypot(m[4] - x, m[5] - y); return d < best[0] ? [d, i] : best; }, [Infinity, 0])[1] < k;
  const done = drawPage({ ...p, glyphs: p.glyphs.slice(0, k), connectors: p.connectors.filter((c) => due(...c.p[3])), marks: p.marks.filter((m) => due(m.x1, m.y1)) },
    { ...size, pxPerMm: (cssW * Math.min(2, devicePixelRatio)) / size.pageW, ink: '#1c2340', weight: 0, background: 'lined', crop: false }, (src) => bySrc.get(src)!);
  c.width = done.width; c.height = done.height;
  c.getContext('2d')!.drawImage(done, 0, 0);
  return true;
}
const howto = (on: boolean) => { $('howto').hidden = !on; };
$('howtoOpen').onclick = () => howto(true);
$('howtoClose').onclick = () => howto(false);
$('howtoTour').onclick = $('introTour').onclick = () => { count('kurz-video', 'Kurz-Video geöffnet'); void import('./tour').then((m) => m.openTour(), () => toast('Das Kurz-Video ließ sich nicht laden. Bist du online?')); };
// Setup checklist: shown after an import (what is missing now?) and any time from the Handschriften tab.
function openSetup() {
  const own = sets.some((n) => !isSample(n)), mine = active && !isSample(active), open = mine ? openBasics() : 0, miss = mine ? missingKeys().length : 0;
  $('setup1').textContent = !own ? 'noch offen' : open ? 'angefangen' : 'erledigt';
  $('setup2').textContent = !own ? '' : open ? open <= 8 ? `Es ${open === 1 ? 'fehlt' : 'fehlen'} noch: ${quickBoxes(new Set(raw.map((v) => v.key))).map((b) => b.key).join(' ')}` : `${open} von ${QUICK_KEYS.length} fehlen noch` : miss ? `Buchstaben und Ziffern sind da, ${miss} Sonderzeichen fehlen` : 'alles da';
  $('setupPencil').classList.toggle('primary', !own || open > 0); // the next step is the blue one
  $('setupWrite').classList.toggle('primary', own && !open);
  $('setup').hidden = false;
}
const closeSetup = () => { $('setup').hidden = true; };
$('setupOpen').onclick = openSetup;
$('setupClose').onclick = closeSetup;
$('setupPencil').onclick = () => { closeSetup(); show('manage'); $('pencilOpen').click(); };
$('setupPdf').onclick = () => { closeSetup(); show('manage'); $<HTMLDetailsElement>('viaPdf').open = true; $('template').scrollIntoView({ block: 'center' }); };
$('setupMissing').onclick = () => { closeSetup(); show('glyphs'); };
$('setupWrite').onclick = () => { closeSetup(); show('write'); };
$('shareApp').onclick = async () => {
  const data = { title: 'Handschrift', text: 'Mit dieser App schreibt dein iPad getippten Text in deiner eigenen Handschrift – zum Einfügen in GoodNotes. Alles bleibt auf deinem Gerät.', url: 'https://mrbanany.github.io/handschrift/' };
  try {
    if (navigator.share) await navigator.share(data);
    else { await navigator.clipboard.writeText(data.url); toast('Link kopiert.'); }
  } catch (e) { if ((e as Error).name !== 'AbortError') toast('Link: ' + data.url); }
};
