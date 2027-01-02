import './ohne-speicher';
import './style.css';
import { foreign, grow, stance } from './glyphstore/grow';
import { hardToRead, readable } from './glyphstore/legible';
import { MORE, isDerived } from './scan/derive';
import { removeMade } from './glyphstore/db';
import { makeMore, readDone } from './glyphstore/varianten';
import { DEFAULT_SET, deleteSet, exportAll, exportBackup, freeName, importBackup, isDirty, listSets, loadSet as loadAll, markDirty, markSaved, remove, renameSet, saveMany, staleSets } from './glyphstore/db';
import { penWidth } from './glyphstore/pen';
import { DEFAULT_LETTER_GAP, lazy, merge, optimize, reviewKeys, type Decision, type Tuned } from './glyphstore/optimize';
import { SAMPLE_SET, SAMPLE_VERSION, SAMPLES, isSample, sampleOf, sampleVariants } from './glyphstore/sample';
import { GREEK, SCHOOL, SYMBOLS, symbolVariants } from './glyphstore/symbols';
import type { Variant } from './glyphstore/types';
import { copyPng, download, shareFiles, toPng } from './export/png';
import { toPdf } from './export/pdf';
import { forEachPage } from './export/pages';
import { fileName, pageName } from './export/name';
import { fitSize, smallest } from './renderer/fit';
import { dropPaper, loadPaper, paperFrame, paperPanel, readPaper, savePaper, type Papier } from './eigenpapier';
import { moved, randAt, type Rand } from './renderer/rand';
import { LOOK, START, change, type Look, type Looks } from './fach';
import { GN_A4, glyphLines, gnFrame, gnHint, gnPaper, goodnotesFile, inkStrokes } from './export/goodnotes';
import { filmSet, filmType, openFilm } from './export/film';
import { loadPdfjs, pagesOf } from './import/load';
import { showResult, sift } from './import/ergebnis';
import { paint, penStroke, setupPencil, type Sheet } from './import/pencil';
import { drawGuides } from './import/guides';
import { sampleLine, setupScan } from './scan/ui';
import { betaGate } from './beta';
import { ersatz, isErsatz } from './glyphstore/ersatz';
import { setupAccess } from './zugang';
import { breather } from './breathe';
import { installFirst, openStart } from './start';
import { lengthNote, openFiles, slipNote } from './schreibhilfe';
import { drawPage, type Background, type DrawOpts } from './renderer/draw';
import { DEFAULT_WORD_GAP, glyphAt, layout, profile, swapVariant, type Page, type Settings } from './renderer/layout';
import { extractBox, extractPage, isSpeck } from './segmentation/extract';
import { clean } from './renderer/clean';
import { loadMolecules, moleculesReady } from './renderer/structure';
import { fromClipboard } from './renderer/paste';
import { measureLines, mergeStyles, penOf, summarize, type LineMeasure, type TextStyle, WIDE } from './segmentation/style';
import { AI_PROMPT } from './prompt';
import { explainPrompt, NOTES_PROMPT } from './verstehen';
import { isScanAnswer, isSheetAnswer, TEXT_MAX, takeShared, takeText } from './handover';
import { iosSafariHint } from './install';
import { count, countExport } from './count';
import { CELL, CURSIVE_KEYS, CURSIVE_PAGES, MM, PAIRS, QUICK_KEYS, SINGLES, SYMBOL_KEYS, SYMBOL_PAGE, TEMPLATE_PAGES, WORDS, moreBoxes, quickBoxes } from './template/layout';
import { FULL, UNDO, ask, clearToast, dropUndo, keep, savedNote, toast, tooSoon } from './melden';
import { add as addSheet, parse as parseSheets, title as sheetTitle, trim, when } from './verlauf';

const FORMATS: Record<string, { w: number; h: number }> = { a4: { w: 210, h: 297 }, a4q: { w: 297, h: 210 }, a5: { w: 148, h: 210 } };
type Own = { p: Papier; url: string; draw: ImageBitmap };
let own: Own | null = null; // the user's own paper, loaded when it is asked for
/** The paper on show; the own one only once there is a picture. */
const paperNow = () => { const v = $<HTMLInputElement>('background').value as Background; return v === 'eigen' && !own ? 'lined' : v; };
const pageSize = () => paperNow() === 'eigen' ? own!.p : FORMATS[$<HTMLInputElement>('page').value] ?? FORMATS.a4;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const EXPORT_PX_PER_MM = 12; // ~300 dpi

// storage that fails where nobody waits for it (start, deleting, switching): never silently
addEventListener('unhandledrejection', (e) => { if (e.reason?.name === 'Speicher') toast(e.reason.message); });

/** The app's own errors say what to do; the browser's are English. */
const plain = (e: unknown, otherwise: string) => ((e as Error | null)?.constructor === Error ? (e as Error).message : otherwise);

// ---------- handwriting sets ----------
let sets: string[] = [];
let active = localStorage.getItem('set') ?? '';
/** Dots saved as letters before 2027-01-02 are left out here, so the letter counts as missing; the stored handwriting (backup, renaming) keeps them.
 *  So are Greek letters and rare signs made up before then: drawn fresh they look better. */
const loadSet = async (set: string) => (await loadAll(set)).filter((v) => !isSpeck(v) && !(isDerived(v) && RARE.includes(v.key)));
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
  strongest = demo = null;
  const d = decisions(), auto = optimize(raw, n('optimize'));
  tuned = merge(raw, auto, Object.values(d).includes('accept') ? strong() : auto, d);
  // Symbols the set lacks (arrows, +, =, ✓ …) are drawn as pen strokes, so pasted AI answers come out complete.
  // A sample's ² ³ are its font's printed exponents (tiny, in Druckschrift a mere tick): left out, so they are written from its own digits like every other exponent.
  const own = readable(sampleOf(active) ? tuned.variants.filter((v) => !'²³'.includes(v.key)) : tuned.variants);
  const basic = [...own, ...ersatz(raw)]; // the basic characters it lacks are borrowed until they are written
  const all = [...basic, ...symbolVariants(basic, 3, stance(raw.filter((v) => !isDerived(v))).slant), ...foreign(basic, raw)];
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
  const my = ++moreNo;
  let i = 0;
  warming = window.setInterval(() => {
    for (const end = performance.now() + 8; i < all.length && performance.now() < end; i++) { void all[i].prof; glyphLines(all[i]); }
    if (i >= all.length) { clearInterval(warming); void addMore(my); }
  }, 40);
}
let moreNo = 0, touched = 0;
for (const e of ['pointerdown', 'pointermove', 'keydown', 'input', 'scroll']) addEventListener(e, () => { touched = performance.now(); }, { capture: true, passive: true });
/** Letters written only once or twice get further samples by themselves (glyphstore/varianten), when nobody is writing, typing or scrolling. Any change to the handwriting stops it; it starts over then. */
async function addMore(my: number) {
  const set = active, key = `more:${set}`, was = localStorage.getItem(key);
  if (!set || isSample(set)) return;
  const rest = async () => {
    do await new Promise((ok) => setTimeout(ok, 40)); while (my === moreNo && (making || ready || packed || performance.now() - touched < 1000)); // a finished file waits for its second tap
    return my === moreNo;
  };
  try {
    const made = await makeMore(raw, readDone(was), rest);
    if (!made || !(await rest()) || set !== active || localStorage.getItem(key) !== was) return;
    const clean = !isDirty(set);
    await saveMany(set, made.add, made.gone);
    localStorage.setItem(key, JSON.stringify(made.done));
    if (clean) markSaved([set]); // nothing of the user's own has changed: no reminder to back up
    const got = await loadSet(set), bite = breather(40);
    for (const v of got) { penWidth(v); await bite(); } // as in useSet
    if (my !== moreNo) return;
    raw = got;
    if (made.add.length) rebuild();
  } catch { /* storage full: the handwriting works without them, the next start tries again */ }
}
let gridStale = false;
/** The Zeichen page is hundreds of little pictures: only drawn when it is open. */
function refreshGrid() {
  if (!gridStale || !$('glyphs').classList.contains('on')) return;
  gridStale = false;
  renderGrid();
}

let demo: { lib: typeof lib; by: typeof bySrc; gap: number | null } | null = null; // the first letters of the sample, enough for the start page while the rest is being made
let start: ReturnType<typeof openStart> | null = null; // the first-start page, while it is open

/** Reads the letters of a handwriting anew; false when another one was chosen meanwhile. */
async function reload(set: string) {
  const got = await loadSet(set);
  if (set !== active) return false;
  raw = got;
  return true;
}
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
      const made = await sampleVariants(sample, $<HTMLTextAreaElement>('startText').value, start ? (vs) => {
        const few = optimize(vs, n('optimize')), all = [...few.variants, ...symbolVariants(few.variants, 1, stance(vs).slant, $<HTMLTextAreaElement>('startText').value)], by: typeof lib = new Map();
        for (const v of all) by.set(v.key, [...(by.get(v.key) ?? []), v]);
        demo = { lib: by, by: new Map(all.map((v) => [v.src, v])), gap: few.letterGap };
        start?.ready();
      } : undefined), now = new Set(made.map((v) => v.src));
      await saveMany(name, made, old ? (await loadSet(name)).map((v) => v.src).filter((s) => !s.startsWith('pen:') && !now.has(s)) : []); // letters the user wrote into it stay
      keep(`sample:${name}`, SAMPLE_VERSION);
    }
    catch (e) { if (my !== setNo) return; if (!old) { renderSets(); return toast(plain(e, 'Das Muster konnte nicht erzeugt werden. Lade die Seite neu.')); } } // the one from before still writes
    if (sample.cursive) keep(`cursive:${name}`, '1');
    sets = await listSets();
    if (my !== setNo) return renderSets();
  }
  const next = sets.includes(name) ? name : '', got = next ? await loadSet(next) : [];
  // the pen widths rebuild() needs, measured in bites: all at once they hold up the page for a second on an old iPad
  const rest = breather(40);
  for (const v of got) { penWidth(v); await rest(); }
  if (my !== setNo) return;
  // name and letters change in one go: in between, what is saved or made from the one would land in the other
  const before = active;
  active = next; raw = got;
  overrides.clear();
  keep('set', active);
  if (isSample(active) && !isOwn(active) && got.some((v) => v.src.startsWith('pen:'))) { keep(`geschrieben:${active}`, '1'); markDirty(active); }
  loadStyle();
  if (style && before && before !== active) applyStyle(style); // another person's notes: their size and line spacing
  renderStyle();
  renderSets();
  rebuild();
  void renderDraft();
  freshSheet();
}

/** Another handwriting picked by hand: the name field goes along, or new letters would still go to the one named there ("Weitermachen" puts it in). */
const choose = (name: string) => { $('setName').dataset.auto = '1'; return useSet(name); };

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
    if (isOwn(name)) label.append(Object.assign(document.createElement('span'), { className: 'muted small', textContent: isDirty(name) ? 'nicht gesichert' : 'gesichert' }));
    if (name === active) {
      const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = 'aktiv';
      const check = Object.assign(document.createElement('input'), { type: 'checkbox', checked: cursive() });
      check.onchange = () => {
        if (!keep(`cursive:${name}`, check.checked ? '1' : '0')) { check.checked = !check.checked; return toast(FULL); }
        rebuild();
        toast(check.checked ? 'Gespeichert: Buchstaben werden verbunden.' : 'Gespeichert: Buchstaben stehen einzeln.');
      };
      const lab = document.createElement('label');
      lab.className = 'check';
      lab.append(check, 'Schreibschrift');
      lab.title = 'Buchstaben in einem Wort immer verbinden';
      li.append(tag, lab);
    }
    else li.append(button('Verwenden', () => choose(name).then(() => show('write'))));
    li.append(
      button('Backup speichern', () => backup([name])),
      button('Umbenennen', async () => {
        const to = prompt(`Neuer Name für „${name}“:`, name)?.trim();
        if (!to || to === name) return;
        if (isSample(to)) return toast(`„${to}“ heißt schon eine Muster-Handschrift. Nimm bitte einen anderen Namen.`); // it would be taken for the sample and made anew
        moreNo++;
        try { await renameSet(name, to); } catch (e) { return toast(plain(e, 'Umbenennen ging nicht. Versuch es noch einmal.')); }
        await pencil.renamed(name, to);
        scan.renamed(name, to);
        const field = $<HTMLInputElement>('setName');
        if (field.value.trim() === name) field.value = to;
        sets = await listSets();
        await useSet(name === active ? to : active);
        void renderDraft();
        toast(`Gespeichert: heißt jetzt „${to}“.`);
      }),
      button('Löschen', () => dropSet(name), 'danger'),
    );
    return li;
  }) : [Object.assign(document.createElement('li'), { textContent: 'Noch keine. Leg unten eine an.', className: 'muted' })]));

  const nameField = $<HTMLInputElement>('setName');
  if (!nameField.value || nameField.dataset.auto) {
    nameField.value = active && !isSample(active) ? active : DEFAULT_SET;
    nameField.dataset.auto = '1';
  }
  void fillStrips();
}

/** Has something of one's own in it: every handwriting but a sample nobody wrote a letter into. */
const isOwn = (name: string) => !isSample(name) || localStorage.getItem(`geschrieben:${name}`) !== null;
/** A whole handwriting: cannot be taken back, so the question names it, counts it and offers the backup first. */
async function dropSet(name: string) {
  const label = sampleOf(name)?.label ?? name, title = `„${label}“ löschen?`;
  try {
    const vs = await loadAll(name), keys = new Set(vs.map((v) => v.key)).size, own = !isSample(name) || vs.some((v) => v.src.startsWith('pen:'));
    const begun = own ? (await pencil.stateOf(name)).written : 0;
    const what = `${keys} Zeichen mit ${vs.length} Proben verschwinden von diesem Gerät. Zurückholen kannst du sie nur aus einem Backup.${begun ? ` Dazu ${begun === 1 ? 'kommt ein angefangenes Zeichen aus dem Schreibfeld, das in keinem Backup steht' : `kommen ${begun} angefangene Zeichen aus dem Schreibfeld, die in keinem Backup stehen`}.` : ''}`;
    const yes = await (own ? ask(title, isDirty(name) ? `${what} Diese Handschrift ist noch nicht gesichert.` : what, 'Endgültig löschen',
      async () => (await backup([name]) ? `Schau kurz nach, ob die Datei mit dem Backup da ist. Danach kannst du die ${keys} Zeichen hier löschen.` : ''))
      : ask(title, 'Das ist ein Muster der App. Du kannst es jederzeit oben im Auswahlfeld wieder holen.', 'Löschen'));
    if (!yes) return;
    moreNo++; // nothing made may be saved into it now
    await deleteSet(name);
    localStorage.removeItem(`geschrieben:${name}`); localStorage.removeItem(`more:${name}`);
    if (own) await pencil.forget(name).catch(() => { /* the handwriting itself is gone: go on */ });
    const field = $<HTMLInputElement>('setName');
    if (field.value.trim() === name) field.dataset.auto = '1';
    sets = await listSets();
    await useSet(name === active ? sets[0] ?? '' : active);
    toast(`Gelöscht: „${label}“. ${active ? `Ausgewählt ist „${sampleOf(active)?.label ?? active}“.` : 'Jetzt ist keine Handschrift mehr auf diesem Gerät.'}`);
  } catch (e) { toast((e as Error).message); }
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
  if (!names.length) { toast('Noch keine Handschrift zum Sichern.'); return false; }
  const key = names.join('\n'), again = packed?.names === key;
  try {
    if (!again) packed = { names: key, file: new File([names.length === 1 ? await exportBackup(names[0]) : await exportAll(names)], names.length === 1 ? `${names[0]}.handschrift.json` : 'Alle-Handschriften.handschrift.json', { type: 'application/json' }) };
    const { file } = packed!;
    const shared = await shareFiles([file]).catch((e: Error) => { if (again && e.name === 'NotAllowedError') { download(file, file.name); return false; } throw e; }); // refused right after a tap: no share sheet here at all
    packed = null;
    markSaved(names);
    renderSets();
    $('install').hidden = true;
    toast(shared ? `Backup übergeben: „${file.name}“.` : `Das Backup „${file.name}“ wird heruntergeladen. Du findest sie bei deinen Downloads.`); // whether the file was kept is out of sight here, so this does not claim it
    return true;
  } catch (e) {
    const { name } = e as Error;
    toast(name === 'AbortError' ? 'Nicht gesichert, du hast abgebrochen.' : name === 'NotAllowedError' ? 'Das Backup ist fertig. Tippe bitte noch einmal auf den Knopf.' : plain(e, 'Nicht gesichert. Versuch es noch einmal.'));
    return false;
  }
}
let packed: { names: string; file: File } | null = null; // made, but the share sheet wants another tap (iPad: packing took longer than a tap counts)
/** The note on the writing page with "Backup speichern" in it. */
function backupNote(names: string[], text: string) {
  $('installText').textContent = text;
  $('installBtn').textContent = 'Backup speichern';
  $('installBtn').hidden = false;
  $('installBtn').onclick = () => backup(names);
  $('installClose').onclick = () => { $('install').hidden = true; };
  $('install').classList.add('first');
  $('install').hidden = false;
}
/** Once, right after a handwriting of one's own was made. */
const offerBackup = (name: string) => backupNote([name], `Sichere „${name}“ am besten gleich als Datei. Sie liegt nur in diesem Browser, und der kann seinen Speicher löschen.`);
$('backupAll').onclick = () => backup(sets.filter(isOwn));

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
$<HTMLSelectElement>('set').onchange = (e) => { const name = (e.target as HTMLSelectElement).value; countSample(name); return choose(name); };
/** Switch to the sample and tell a newcomer what to do next. */
const trySample = () => { countSample(SAMPLE_SET); return useSet(SAMPLE_SET).then(() => {
  if (active === SAMPLE_SET) toast('Das Muster ist bereit. Tipp einen Text ein, dann auf „In GoodNotes öffnen“. Andere Muster findest du oben im Auswahlfeld.');
}); };
$('trySample').onclick = trySample;
$('setName').oninput = () => { delete $('setName').dataset.auto; void renderDraft(); };

// ---------- settings (persisted locally) ----------
const NUM = ['hasty', 'xh', 'lineH', 'margin', 'weight', 'seed', 'optimize'] as const;
const saved = JSON.parse(localStorage.getItem('settings') ?? '{}');
let fach: string = saved.fach ?? 'andere', looks: Looks = saved.looks ?? {}; // the subject on show and the looks of the others, see fach.ts
if (saved.v !== 2) delete saved.optimize; // v2: optimizing starts at "leicht" instead of the old default "mittel"
for (const id of [...NUM, 'ink', 'headInk', 'markInk', 'background', 'page', 'rand', 'fach']) if (saved[id] !== undefined) $<HTMLInputElement>(id).value = saved[id];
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
  xh: (v) => `${v.toFixed(1).replace('.', ',')} mm`, lineH: (v) => `${v.toFixed(1).replace('.', ',')} mm`, margin: (v) => `${v} mm`,
  hasty: (v) => (v < 0.25 ? 'sauber' : v < 0.6 ? 'normal' : 'hastig'), weight: (v) => (v ? `+${v}` : 'normal'),
  optimize: (v) => (v < 0.45 ? 'leicht' : v < 0.8 ? 'mittel' : 'stark'),
};

// Line presets (mm): narrow / college / wide ruling; on grid paper a line spans two boxes of 4 / 5 / 6 mm.
const RULES: Record<string, number[]> = { lined: [6.4, 7.1, 8.7], grid: [8, 10, 12], dots: [8, 10, 12] };
const rules = () => RULES[$<HTMLInputElement>('background').value] ?? RULES.lined;
const ruleAt = () => rules().findIndex((v) => Math.abs(v - n('lineH')) < 0.05);
function applyRule(i: number) {
  const lineH = rules()[i];
  $<HTMLInputElement>('lineH').value = String(lineH);
  $<HTMLInputElement>('xh').value = (Math.round(lineH * 3) / 10).toFixed(1); // x-height ~30 % of the line: room for ascenders and descenders
  schedule();
}
document.querySelectorAll<HTMLButtonElement>('[data-rule]').forEach((b) => b.onclick = () => applyRule(Number(b.dataset.rule)));

const randOf = (w: number, margin: number, lineH: number) => randAt(['transparent', 'eigen'].includes(paperNow()) ? '' : $<HTMLInputElement>('rand').value as Rand, w, margin, lineH);
/** Laid out beside the correction margin (s.pageW leaves it out, s.dx is how far it pushes the writing to the right). */
const write = (text: string, s: Settings & { dx: number; dy?: number }) => moved(layout(clean(text, (ch) => lib.has(ch)), lib, s), s.dx, s.dy);

let setStored = true;
function settings() {
  const { x: rand, ...beside } = randOf(pageSize().w, n('margin'), n('lineH'));
  const s: Settings & { dx: number; dy?: number } = {
    xh: n('xh'), lineH: n('lineH'), margin: n('margin'), pageH: pageSize().h, ...beside, ...(paperNow() === 'eigen' ? paperFrame(own!.p) : {}), hasty: n('hasty'), seed: n('seed'),
    letterGap: style?.letterGap ?? tuned.letterGap,
    wordGap: style?.wordGap ?? null,
    pen: style?.pen ?? null,
    cursive: cursive(),
  };
  const o = {
    ink: $<HTMLInputElement>('ink').value, head: $<HTMLInputElement>('headInk').value || undefined, mark: $<HTMLInputElement>('markInk').value || undefined,
    weight: n('weight'), background: paperNow(), rand, eigen: paperNow() === 'eigen' ? { bild: own!.draw, at: own!.p.at } : undefined,
  };
  setStored = keep('settings', JSON.stringify({
    ...s, ...o, optimize: n('optimize'), letterGap: undefined, wordGap: undefined, pen: undefined, cursive: undefined, bridges: undefined, v: 2,
    page: $<HTMLInputElement>('page').value, headInk: $<HTMLInputElement>('headInk').value, markInk: $<HTMLInputElement>('markInk').value, head: undefined, mark: undefined,
    rand: $<HTMLInputElement>('rand').value, dx: undefined, dy: undefined, eigen: undefined, lineH: n('lineH'), margin: n('margin'), background: $<HTMLInputElement>('background').value, fach, looks,
  }));
  return { s, o };
}

// Layout only changes with the text, the settings, the handwriting or a swapped letter – not with the window size.
let laid: { key: string; lib: typeof lib; res: ReturnType<typeof layout> } | null = null;
function laidOut(s: Settings & { dx: number }, text = $<HTMLTextAreaElement>('text').value, swaps = true) {
  const key = JSON.stringify([text, s, swaps ? [...overrides] : null]);
  if (laid?.key !== key || laid.lib !== lib) {
    const res = write(text, s);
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
  const paper: DrawOpts = { ...o, crop: false, pxPerMm, pageW: pageSize().w, pageH: pageSize().h, lineH: s.lineH, margin: s.margin };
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
function schedule() { edits++; ready = packed = null; clearTimeout(timer); timer = window.setTimeout(preview, Math.max(150, Math.min(700, 2 * took * $<HTMLTextAreaElement>('text').value.length))); }
let took = 0; // ms per character the last writing held up the page: a long text on a slow device waits for a longer pause between the keys, so that they do not stick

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
  if (paper.background === 'eigen') return own!.url;
  const key = [paper.background, paper.pageW, paper.pageH, paper.lineH, paper.margin, paper.rand, paper.pxPerMm].join('|');
  if (paperCache?.key !== key) {
    const c = drawPage({ glyphs: [], connectors: [], missing: [], lines: [], marks: [] }, paper, () => { throw new Error('no glyphs'); });
    paperCache = { key, url: c.toDataURL() };
    c.width = 0;
  }
  return paperCache.url;
}

/** Borrowed characters (glyphstore/ersatz) get a blue ground. It lies on the paper, not in the ink: what is copied or exported is clean. */
function lentMarks(p: Page, w: number, h: number) {
  const box = p.glyphs.filter(({ g }) => isErsatz(g)).map(({ g, m }) => `<path d="M0 0H${g.w}V${g.h}H0z" transform="matrix(${m.join(' ')})"/>`);
  return box.length ? `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" fill="#3550c8" fill-opacity=".13">${box.join('')}</svg>`)}` : '';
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
  paperSettings();
  $('fachLabel').textContent = fach === 'andere' ? 'Fach' : $<HTMLSelectElement>('fach').selectedOptions[0].text;
  $('previewBar').dataset.paper = $<HTMLInputElement>('background').value;
  $('previewBar').style.setProperty('--ink', $<HTMLInputElement>('ink').value);
  const rule = ruleAt();
  document.querySelectorAll<HTMLButtonElement>('[data-rule]').forEach((b) => b.classList.toggle('on', Number(b.dataset.rule) === rule));

  $('empty').hidden = raw.length > 0;
  $('previewHint').hidden = !raw.length || !!localStorage.getItem('getauscht'); // gone once a letter was tapped
  const box = $('preview');
  box.hidden = $('previewBar').hidden = !raw.length;
  if (!raw.length) { $('missing').hidden = $('slips').hidden = true; return; }
  lastW = box.clientWidth;
  const px = Math.min(6, Math.max(2, (lastW * devicePixelRatio) / pageSize().w)); // 6 px/mm is sharp enough on screen
  if (!moleculesReady() && $<HTMLTextAreaElement>('text').value.includes('[[')) {
    await loadMolecules().catch(() => {}); // offline before it was ever stored: the formula is written as text
    laid = null;
    if (my !== drawing || lib !== from) return;
  }
  let all: ReturnType<typeof renderAll>;
  const began = performance.now();
  try { all = renderAll(px, 'ink'); } catch { return toast('Dieser Text lässt sich gerade nicht schreiben. Die Seite zeigt noch den alten.'); } // never a silent old page
  const { pages, draw, paper, missing } = all, old = sheets.lib === lib ? sheets.of : new Map<string, HTMLElement>(), look = JSON.stringify([paper, px]);
  // typing at the end of a long text leaves the pages before as they are: kept, not drawn again
  const keys = pages.map((p) => look + JSON.stringify([p.glyphs.map(({ g, m, accent }) => [g.src, m, accent]), p.connectors, p.missing, p.lines, p.marks]));
  // Writing and drawing in bites; the page on show changes only at the end, in one go.
  took = (performance.now() - began) / Math.max(200, $<HTMLTextAreaElement>('text').value.length); // a short text says little about a long one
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
  $('pageCount').textContent = lengthNote(pages.length, $<HTMLTextAreaElement>('text').value);
  slipNote($('slips'), $('text'));
  if (fitted && $<HTMLInputElement>('xh').value !== String(fitted.to)) fitted = null; // size changed by hand: nothing to undo
  // offered only if it works; three pages never fit on one
  clearTimeout(fitTimer);
  if (fitted || pages.length !== 2) $('fit').hidden = !fitted;
  else fitTimer = window.setTimeout(() => { const { s } = settings(); $('fit').hidden = layout(clean($<HTMLTextAreaElement>('text').value, (ch) => lib.has(ch)), lib, { ...s, xh: smallest(s.xh) }).pages.length > 1; }, 400);
  $('fit').textContent = fitted ? 'Rückgängig' : 'Auf 1 Seite';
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
      if (!sheet.isConnected) { ink.width = 0; return; } // replaced meanwhile; an iPad has little room for canvases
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
    const lent = lentMarks(pages[i], paper.pageW, paper.pageH);
    if (url || lent) sheet.style.backgroundImage = [lent, url].filter(Boolean).map((u) => `url("${u}")`).join(', ');
    if (i < EAGER_PAGES) fill(sheet); else io!.observe(sheet);
    return sheet;
  }));
  for (const s of stale) if (!s.isConnected) s.querySelectorAll('img').forEach((img) => URL.revokeObjectURL(img.src));
  missNow = [...missing];
  const fold = document.createElement('details'), chips = document.createElement('span');
  fold.open = !!$('missing').querySelector('details')?.open; // typing on must not fold it
  chips.append(...missNow.map((k) => button(k, () => writeMissing(k), 'chip gone')));
  fold.append(Object.assign(document.createElement('summary'), { textContent: `Alle ${missNow.length} zeigen` }), chips);
  // whoever stopped early: what is not the writer's own yet, and the way on
  const lent = [...new Set(pages.flatMap((p) => p.glyphs.filter(({ g }) => isErsatz(g)).map(({ g }) => g.key)))], left = openBasics();
  $('missing').hidden = !missNow.length && !lent.length;
  $('missing').replaceChildren(...(lent.length ? [
    Object.assign(document.createElement('span'), { textContent: `Diese Zeichen fehlen dir noch: ${lent.join(' ')}. Sie kommen aus einer Muster-Schrift und sind im Blatt blau hinterlegt.` }),
    button(`Weitermachen, noch ${left} Zeichen`, () => { const name = $<HTMLInputElement>('setName'); name.value = active; name.dataset.auto = '1'; $('pencilOpen').click(); })] : []), ...(!missNow.length ? [] : [
    Object.assign(document.createElement('span'), { textContent: missNow.length === 1 ? `„${missNow[0]}“ fehlt dir noch, im Blatt ist es rot.` : `${missNow.length} Zeichen fehlen dir noch, im Blatt sind sie rot.` }),
    button('Jetzt schreiben', () => writeMissing(missNow[0])),
    ...(missNow.length > 1 ? [fold] : [])]));
  if (flashDue) { flashDue = false; setTimeout(flash, 200); } // after the page was drawn again
}

let full = false; // said once
document.querySelectorAll('#write textarea, #settings input').forEach((el) => el.addEventListener('input', () => {
  const stored = keep('text', $<HTMLTextAreaElement>('text').value);
  if (!stored && !full) toast(`${FULL} Dein Text bleibt nur da, solange die Seite offen ist.`);
  full = !stored;
  if (el.id === 'text') { $('explain').hidden = true; overrides.clear(); blankState(); savedNote('textSaved', () => localStorage.getItem('text') === $<HTMLTextAreaElement>('text').value); }
  schedule();
}));
$('optimize').addEventListener('change', rebuild); // on release: rebuilding the review grid is not instant
// Button groups that write into a hidden input: [data attribute, input id]
const SEGS = [['ink', 'ink'], ['head', 'headInk'], ['mark', 'markInk'], ['bg', 'background'], ['format', 'page'], ['rand', 'rand']] as const;
for (const [attr, id] of SEGS) {
  document.querySelectorAll<HTMLButtonElement>(`[data-${attr}]`).forEach((b) => b.onclick = () => {
    const rule = ruleAt(), was = paperNow();
    $<HTMLInputElement>(id).value = b.dataset[attr]!;
    if (attr === 'bg' && rule >= 0) applyRule(rule); // Liniert ↔ Kariert: keep "Eng/Mittel/Weit"
    else if (attr === 'bg' && was === 'eigen') setXh(Math.round(n('lineH') * 3) / 10);
    if (attr === 'bg') void ownReady().then(ownSize);
    schedule();
  });
}

$('fach').onchange = () => setFach($<HTMLSelectElement>('fach').value);
$('lookOpen').onclick = () => { const box = $('look'); box.hidden = !box.hidden; $('lookOpen').setAttribute('aria-expanded', String(!box.hidden)); };

// ---------- own paper: a photo or PDF page behind the text (eigenpapier.ts) ----------
let ownAsked: Promise<void> | null = null, ownShown: Own | 'none' | null = null;
/** Reads the stored paper the first time it is needed; who never uses it never gets that far. */
const ownReady = () => $<HTMLInputElement>('background').value !== 'eigen' ? Promise.resolve() : ownAsked ??= loadPaper().then((p) => setOwn(p ?? null), () => {}).then(schedule);
async function setOwn(p: Papier | null) {
  const bild = p && await createImageBitmap(p.bild), old = own;
  own = p && { p, draw: bild!, url: URL.createObjectURL(p.bild) };
  if (old) { old.draw.close(); setTimeout(() => URL.revokeObjectURL(old.url), 5000); } // the page on show still has it until the next one is drawn
}
/** Letters as large as the lines of the own paper want them, as applyRule does for the others. */
const ownSize = () => { if (paperNow() === 'eigen') setXh(Math.round(own!.p.pitch * 3) / 10); };
function paperSettings() {
  const on = $<HTMLInputElement>('background').value === 'eigen', used = paperNow() === 'eigen';
  void ownReady();
  $('eigen').hidden = !on;
  for (const id of ['rule', 'rand', 'format', 'lineH', 'margin']) $(id).closest<HTMLElement>('.field')!.hidden = used; // the paper itself says so
  const show = on ? own ?? 'none' : null;
  if (!on || show === ownShown) return;
  ownShown = show;
  paperPanel($('eigen'), own?.p ?? null, own?.url ?? '', {
    take: (f) => {
      toast('Dein Papier wird gelesen …');
      readPaper(f).then(async (p) => {
        await savePaper(p); await setOwn(p); ownSize(); schedule();
        toast(p.kind === 'blank' ? 'Gespeichert. Linien sind keine zu sehen: Stell Anfang und Abstand ein, falls es nicht passt.' : 'Gespeichert. Dein Text steht jetzt auf den Linien deines Papiers.');
      }).catch((e: Error) => toast(e.message));
    },
    change: (p) => { const q = { ...p, at: Date.now() }; own = ownShown = { ...own!, p: q }; schedule(); savePaper(q).catch((e: Error) => toast(e.message)); },
    drop: async () => {
      if (!await ask('Dein Papier löschen?', 'Es verschwindet von diesem Gerät. Deine Texte bleiben.', 'Löschen')) return;
      dropPaper().then(() => { document.querySelector<HTMLButtonElement>('#paper [data-bg=lined]')!.click(); toast('Dein Papier ist gelöscht.'); return setOwn(null); }).catch((e: Error) => toast(e.message));
    },
  });
}
/** Another subject: its look comes back; what was set so far stays with the one before. */
function setFach(to: string) {
  if (to === fach) return;
  const el = (id: string) => $<HTMLInputElement>(id), rule = ruleAt();
  const next = change(looks, fach, to, Object.fromEntries(LOOK.map((id) => [id, el(id).value])) as Look);
  looks = next.looks; fach = el('fach').value = to; fitted = null;
  for (const id of LOOK) el(id).value = next.look[id] ?? el(id).defaultValue;
  if (next.fresh) {
    if (rule >= 0) applyRule(rule); // as between Liniert and Kariert
    toast(`${START[to].name}: ${START[to].says}. Was du jetzt änderst, merkt sich die App für ${START[to].name}.`);
  }
  schedule();
}
for (const ev of ['input', 'click']) $('opts').addEventListener(ev, (e) => { if (ev === 'input' || (e.target as HTMLElement).closest('button')) savedNote('setSaved', () => { settings(); return setStored; }); });
$('dice').onclick = () => { $<HTMLInputElement>('seed').value = String(Math.floor(Math.random() * 1e6)); schedule(); };
addEventListener('resize', () => { if ($('preview').clientWidth !== lastW) schedule(); }); // height alone (iPad address bar) changes nothing

$('clearText').onclick = () => {
  const area = $<HTMLTextAreaElement>('text'), old = area.value, swaps = [...overrides];
  area.focus();
  if (!old.trim()) return;
  const kept = remember(); // still there under "Verlauf"
  putText('');
  toast(kept ? 'Text gelöscht. Im Verlauf steht er noch.' : 'Text gelöscht.', [[UNDO, () => { putText(old); for (const [i, o] of swaps) overrides.set(i, o); }]]);
};
$('aiPrompt').onclick =() => navigator.clipboard.writeText(AI_PROMPT).then(
  () => toast('Kopiert. Füge es in Gemini oder ChatGPT ein und schreib deine Frage dahinter. Einmal pro Chat reicht.'),
  () => toast('Kopieren ging nicht.'),
);
$('aiNotes').onclick = () => navigator.clipboard.writeText(NOTES_PROMPT).then(
  () => toast('Kopiert. Füge es in Gemini oder ChatGPT ein, häng ein Foto deiner Mitschrift an und füg die Antwort dann hier ein.'),
  () => toast('Kopieren ging nicht.'),
);
$('explain').onclick = () => navigator.clipboard.writeText(explainPrompt(exportText().text)).then(
  () => toast('Kopiert. Füge es in den Chat mit der KI ein, sie fragt dich dann ab.'),
  () => toast('Kopieren ging nicht.'),
);

// ---------- history: the last texts that were sent somewhere, to send them again ----------
const history = () => parseSheets(localStorage.getItem('history'));
/** link: a text from a link takes the place of this one, so one that came with a link itself was not used. */
function remember(link = false) {
  const t = $<HTMLTextAreaElement>('text').value;
  const kept = trim(addSheet(history(), t, Date.now(), link && t === localStorage.getItem('handed')), (json) => keep('history', json)).length > 0; // short of room the oldest go first
  renderHistory();
  return kept;
}
/** The list under the text box: tap a sheet to get it back, the bin removes one, "Alle löschen" the lot. */
function renderHistory() {
  const box = $('history'), list = history(), now = Date.now();
  $('historyOpen').hidden = !list.length;
  if (!list.length) box.hidden = true;
  $('historyOpen').setAttribute('aria-expanded', String(!box.hidden));
  if (box.hidden) return box.replaceChildren();
  const drop = (gone: (t: string) => boolean) => {
    const was = history().filter((h) => gone(h.t)), put = (l: typeof was) => { if (!keep('history', JSON.stringify(l))) toast(FULL); renderHistory(); };
    put(history().filter((h) => !gone(h.t)));
    toast(was.length === 1 ? `Aus dem Verlauf gelöscht: „${sheetTitle(was[0].t, was[0].at)}“.` : `${was.length} Texte aus dem Verlauf gelöscht.`,
      [[UNDO, () => put([...history().filter((h) => !gone(h.t)), ...was].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)))]]);
  };
  const ul = document.createElement('ul');
  ul.append(...list.map((h) => {
    const li = document.createElement('li'), name = sheetTitle(h.t, h.at);
    const open = button('', () => { box.hidden = true; setText(h.t); }, 'history-item');
    open.append(Object.assign(document.createElement('b'), { textContent: name }),
      Object.assign(document.createElement('span'), { textContent: [when(h.at, now), `${h.t.length} Zeichen`].filter(Boolean).join(' · ') }));
    const del = button('', () => { if (!tooSoon()) drop((t) => t === h.t); }, 'tool');
    del.setAttribute('aria-label', `„${name}“ aus dem Verlauf löschen`);
    del.append($('clearText').firstElementChild!.cloneNode(true));
    li.append(open, del);
    return li;
  }));
  const foot = document.createElement('p');
  foot.className = 'muted small';
  foot.append('Bleibt nur auf diesem Gerät.', button('Alle löschen', async () => {
    const all = history().map((h) => h.t);
    if (!tooSoon() && await ask('Verlauf löschen?', `${all.length === 1 ? 'Ein Text verschwindet' : `${all.length} Texte verschwinden`} von diesem Gerät. Was im Textfeld steht, bleibt.`, 'Löschen')) drop((t) => all.includes(t));
  }, 'link danger'));
  box.replaceChildren(ul, foot);
}
$('historyOpen').onclick = () => { $('history').hidden = !$('history').hidden; renderHistory(); };
renderHistory();

// ---------- text from outside: copied AI answer, or handed over in the address by a link / iOS shortcut ----------
const putText = (t: string) => {
  const area = $<HTMLTextAreaElement>('text');
  area.value = t;
  area.dispatchEvent(new Event('input')); // saves it, clears letter swaps, redraws
};
$('text').addEventListener('input', (e) => { if (e.isTrusted) dropUndo(); }); // typed on: nothing to take back any more
/** Replaces the text; the previous one stays under "Verlauf" and one tap brings it back. */
function setText(t: string, link = false, note = '') {
  const area = $<HTMLTextAreaElement>('text'), old = area.value;
  remember(link);
  putText(t);
  const say = full ? `${FULL} Der Text bleibt nur da, solange die Seite offen ist.` : 'Gespeichert.', undo: [string, () => unknown] = [UNDO, () => { remember(); putText(old); }];
  if (!old.trim() || old.trim() === t.trim()) toast(`${say}${note}`);
  else toast(`${say} Der neue Text ersetzt den alten.${note}`, [['Dahinter', () => { putText(`${old.trimEnd()}\n\n${t}`); toast('Der neue Text steht jetzt hinter dem alten.', [undo]); }], undo]);
  area.scrollTop = 0; // the two lines that stay are the first ones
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
const setLong = (t: string, link = false) => { setText(t.slice(0, TEXT_MAX), link, t.length > TEXT_MAX ? ` Er ist sehr lang, nur die ersten ${TEXT_MAX.toLocaleString('de-DE')} Zeichen sind eingefügt.` : ''); if (link) keep('handed', $<HTMLTextAreaElement>('text').value); };
$('pasteText').onclick = () => readClipboard().then(
  (t) => { if (t.trim()) setLong(t); else toast('In der Zwischenablage ist kein Text.'); },
  () => toast('Einfügen ging nicht. Tippe ins Textfeld und wähle dort „Einsetzen“.'),
);
openFiles($('text').parentElement!, setLong, toast);
function handover(starting: boolean) {
  const handed = takeText(location.href);
  if (handed.text !== null) window.history.replaceState(null, '', handed.rest); // a reload must not bring it back
  if (!handed.text?.trim()) return;
  handed.text = fromClipboard(handed.text);
  if (!starting) { setText(handed.text, true); return keep('handed', $<HTMLTextAreaElement>('text').value); }
  remember(true); // the text from last time stays under "Verlauf"
  // no input event while the page is still starting: the first preview comes with the handwriting
  $<HTMLTextAreaElement>('text').value = handed.text;
  const t = $<HTMLTextAreaElement>('text').value; // as the field gives it back
  keep('text', t); keep('handed', t);
}
handover(true);
addEventListener('hashchange', () => handover(false)); // page already open: a new #text= does not reload it
/** Android: takes in what another app shared with this one. False when nothing was. */
async function shared() {
  const got = await takeShared();
  if (!got) return false;
  if (got.files.length && SHEETS) {
    if (start) toast('Richte erst deine Handschrift ein. Teile das Blatt danach noch einmal.');
    else show('sheet', { files: got.files });
  } else if (got.link) toast('Geteilt wurde nur ein Link, nicht die Antwort. Kopiere die Antwort und füg sie hier ein.');
  else if (!got.text) toast('Das Geteilte ist nicht angekommen. Kopiere den Text und füg ihn hier ein.');
  else if (isScanAnswer(got.text) && await scan.answer(got.text)) { /* the window with the letters is open now */ }
  else if (SHEETS && raw.length && isSheetAnswer(got.text) && (localStorage.getItem('blatt-wartet') || (await import('./sheet/ablage').then((m) => m.list()).catch(() => [])).length)) show('sheet', { answer: got.text });
  else { show('write'); setLong(fromClipboard(got.text), true); } // any page can send such a form: counts like a link, or it could push the own texts out of the history
  return true;
}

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
const touch = navigator.maxTouchPoints > 0; // iPad, phone: there is a share sheet, whatever it refused before
async function shareAs(kind: 'pdf' | 'gn' | 'bild', make: () => Promise<File[]>) {
  if (making || nothingYet()) return;
  remember();
  const btn = $({ gn: 'shareGn', pdf: 'share', bild: 'copy' }[kind]);
  const done = (files: File[], shared: boolean, before = '') => {
    countExport(kind === 'gn' ? 'goodnotes' : kind, exportPages);
    $('explain').hidden = false;
    const what = files.length === 1 ? `„${files[0].name}“` : `${files.length} Dateien`;
    if (shared && kind === 'gn' && gnNote) return; // the tip about this file stays readable
    before += kind === 'gn' ? gnNote && `${gnNote} ` : missHint();
    toast(shared ? `${before}Übergeben. Das Blatt steht hier im Verlauf, falls du es noch einmal brauchst.`
      : `${before}${what} gespeichert, zu finden bei deinen Downloads.${kind === 'gn' ? ` Öffne ${files.length === 1 ? 'sie' : 'sie alle'} in GoodNotes.` : ''}`);
  };
  const fresh = ready?.kind !== kind;
  try {
    if (fresh) {
      making = true;
      btn.classList.add('busy'); btn.setAttribute('aria-busy', 'true');
      await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok))); // one frame, so the button shows it before a long text keeps the page busy
      const at = edits, files = await make().finally(() => { making = false; btn.classList.remove('busy'); btn.removeAttribute('aria-busy'); });
      if (at !== edits) return toast('Der Text hat sich geändert. Tippe bitte noch einmal auf den Knopf.');
      ready = { kind, files }; refused = 0;
    }
    const files = ready!.files, shared = !noShare && await shareFiles(files);
    if (noShare) files.forEach((f) => download(f, f.name));
    ready = null; refused = 0;
    done(files, shared);
  } catch (e) {
    const err = e as Error, soft = !!ready && (err.name === 'NotAllowedError' || err.name === 'AbortError');
    // iPad only opens the share sheet right after a tap; rendering can take longer than that.
    const closed = err.name === 'AbortError' && touch; // put away on purpose: never save anything then
    if (closed) refused = 0;
    if (soft && (closed || !refused++)) toast(err.name === 'AbortError' ? 'Nicht geteilt. Die Datei ist noch da: einfach noch einmal tippen.' : 'Die Datei ist fertig. Tippe bitte noch einmal auf den Knopf.');
    // no share sheet again (some browsers never open one): save the files instead of asking forever, and say so
    else if (soft) { const files = ready!.files; noShare = !touch && !fresh && err.name === 'NotAllowedError'; files.forEach((f) => download(f, f.name)); ready = null; refused = 0; done(files, false, err.name === 'AbortError' ? '' : 'Das Teilen-Menü geht hier nicht. '); }
    else if (err.name !== 'AbortError') { ready = null; toast(err instanceof DOMException ? 'Das Teilen ging nicht. Schließ das Teilen-Menü und versuch es noch einmal.' : plain(err, 'Die Datei ließ sich nicht erstellen. Versuch es noch einmal.')); } // the browser's own messages are English
  }
}
/** What the GoodNotes file is laid out with: its own A4 paper; lined and squared: the writing on its lines (so its line spacing, not the settings'). */
function gnSetup(s: Settings & { dx: number }, background: Background) {
  const paper = background === 'eigen' ? own!.p.kind : background === 'transparent' ? 'blank' : background === 'dots' ? 'grid' : background; // no transparent paper in a notebook, and no A4 dots we know of (docs/gn-papier.md)
  const fit = gnPaper(paper, s.lineH, s.margin), size = GN_A4, { x: rand, ...beside } = randOf(size.w, s.margin, s.lineH);
  const lacks = [background === 'eigen' ? `Dein eigenes Papier geht nur als PDF. In GoodNotes steht der Text auf ${{ lined: 'liniertem', grid: 'kariertem', blank: 'weißem' }[own!.p.kind]} Papier.` : '', background === 'dots' ? 'Punktpapier ist in GoodNotes kariert.' : '', rand === undefined ? '' : 'Der Korrekturrand bleibt in GoodNotes frei, nur die Linie fehlt.'].filter(Boolean).join(' ');
  return { paper, fit, size, lacks, set: { ...s, ...gnFrame(fit, { ...s, ...beside }), dy: 0 } };
}
$('share').onclick = () => shareAs('pdf', async () => {
  const { pages, draw, missing } = renderAll(EXPORT_PX_PER_MM, 'page');
  exportPages = pages.length; missOut = [...missing];
  const { w, h } = pageSize();
  return [new File([await toPdf(pages.length, draw, w, h, paperNow() === 'eigen')], `${fileName(exportText().text, fach)}.pdf`, { type: 'application/pdf' })];
});
// Real GoodNotes ink: laid out on the template's page size, one file per page – or all pages in one file.
// Off until such a file has opened on the iPad (docs/gn-mehrseitig.md).
const GN_ONE_FILE: boolean = false;
let gnNote = ''; // said again on the second tap, when the first one only rendered
$('shareGn').onclick = () => {
  if (ready?.kind === 'gn' && gnNote) toast(gnNote);
  return shareAs('gn', async () => {
    const { s, o } = settings();
    const { paper, fit, size, set, lacks } = gnSetup(s, o.background), { margin, lineH } = fit;
    const { text, whole } = exportText();
    const res = write(text, set);
    if (whole) applyOverrides(res.pages);
    exportPages = res.pages.length;
    gnNote = [lacks, gnHint(res.missing, o.background === 'eigen' ? 'a4' : $<HTMLInputElement>('page').value, res.pages.length, whole ? laidOut(s).pages.length : undefined), res.pages.length > 1 && !GN_ONE_FILE ? `Jede Seite ist eine eigene Datei, zusammen ${res.pages.length}.` : ''].filter(Boolean).join(' '); // a marked part has no preview of its own
    if (gnNote) toast(gnNote);
    const get = (src: string) => bySrc.get(src)!, title = fileName(text, fach);
    const thumbOpts: DrawOpts = { ...o, background: paper, rand: undefined, crop: false, pxPerMm: 2, pageW: size.w, pageH: size.h, lineH, margin };
    // one page after the other: thumbnail drawn, encoded, freed before the next page starts
    return forEachPage(GN_ONE_FILE ? 1 : res.pages.length, (i) => drawPage(res.pages[i], thumbOpts, get), async (thumb, i) => {
      const small = await new Promise<Blob | null>((ok) => thumb.toBlob(ok, 'image/jpeg', 0.8)), jpg = small ? new Uint8Array(await small.arrayBuffer()) : undefined; // the file is good without its little picture
      const name = `${pageName(title, i, GN_ONE_FILE ? 1 : res.pages.length)}.goodnotes`;
      return new File([(await goodnotesFile(GN_ONE_FILE ? res.pages : res.pages[i], get, o.ink, jpg, o.head ?? o.ink, o.weight, fit.paper, o.mark)) as BlobPart], name, { type: 'application/octet-stream' });
    });
  });
};
let copying = false; // a second tap would break off the first copy
$('copy').onclick = () => {
  if (copying || nothingYet()) return;
  copying = true;
  remember();
  let more = false;
  // Clipboard call must happen inside the tap; the rendering runs inside the promise it waits for.
  const blob = Promise.resolve().then(() => {
    const { pages, draw, missing } = renderAll(EXPORT_PX_PER_MM, 'clip');
    more = pages.length > 1; missOut = [...missing];
    const first = draw(0); // only page 1 goes onto the clipboard
    return toPng(first).finally(() => { first.width = 0; });
  });
  copyPng(blob).finally(() => { copying = false; }).then(
    () => { ready = null; refused = 0; countExport('bild', 1); $('explain').hidden = false; toast(missHint() + (more ? 'Seite 1 kopiert – für längere Texte „PDF“ nutzen.' : 'Kopiert – in GoodNotes auf die Seite tippen → Einsetzen.')); },
    // not allowed or not possible here: the share sheet has its own "Kopieren"; where there is none the picture is saved
    // all pages: a file with only the first looks like everything
    () => void shareAs('bild', () => {
      const { pages, draw } = renderAll(EXPORT_PX_PER_MM, 'clip'), title = fileName(exportText().text, fach);
      exportPages = pages.length;
      return forEachPage(pages.length, draw, async (c, i) => new File([i ? await toPng(c) : await blob], `${pageName(title, i, pages.length)}.png`, { type: 'image/png' }));
    }),
  );
};

// ---------- the text being written, as a short video ----------
$('film').hidden = !filmType();
$('film').onclick = () => {
  if (nothingYet()) return;
  remember();
  const { s, o } = settings(), { text, whole } = exportText(), set = filmSet(s);
  const res = write(text, set);
  if (whole) applyOverrides(res.pages);
  const page = res.pages[0], get = (src: string) => bySrc.get(src)!;
  if (res.pages.length > 1) toast('Das Video zeigt den Anfang deines Textes, damit es kurz bleibt.');
  const background: Background = o.background === 'eigen' ? own!.p.kind : o.background === 'transparent' ? 'blank' : o.background;
  openFilm({
    page, strokes: inkStrokes(page, get, o.weight), sizes: page.glyphs.map((p) => glyphLines(get(p.g.src)).length), lineH: set.lineH, ink: o.ink, head: o.head ?? o.ink, mark: o.mark ?? 'rgba(255, 212, 0, 0.42)', name: fileName(text),
    paper: (size) => drawPage({ glyphs: [], connectors: [], missing: [], lines: [], marks: [] }, { ...o, ...size, background, lineH: set.lineH, rand: undefined, eigen: undefined }, get),
    done: () => countExport('video', 1),
  });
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
function show(tab: string, got?: Parameters<typeof openSheet>[0]) {
  const go = () => {
    document.querySelectorAll('.tab').forEach((el) => el.classList.toggle('on', el.id === tab));
    document.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === (tab === 'glyphs' ? 'manage' : tab))); // Zeichen is a page of Meine Schrift
    scrollTo(0, 0);
  };
  // a short cross-fade where the browser has view transitions; older ones and "less motion" switch at once
  if (document.startViewTransition && !$(tab).classList.contains('on') && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(go).ready.catch(() => {}); else go(); // a fade that is skipped (window hidden, second tap) changes the page all the same
  if (tab === 'write') schedule(); else { // back here the page has the room again
    $('text').parentElement!.classList.remove('open');
    if (innerWidth < 1024) $('text').scrollTop = 0; // compact: its first lines
  }
  if (tab === 'sheet') void openSheet(got); else localStorage.removeItem('blatt-offen');
  if (tab === 'manage') renderSets(); // „gesichert“ may have changed
  if (tab === 'glyphs') setTimeout(refreshGrid, 30); // the tab itself shows at once
}
document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.onclick = () => { clearToast(); show(b.dataset.tab!); });
$('settingsOpen').onclick = () => {
  $('settings').hidden = false;
  // the page is the preview: the sheet leaves it in view (style.css), so bring it up where the text box is above it
  if ($('write').classList.contains('on') && innerWidth < 1024) document.querySelector('.paper-col')!.scrollIntoView({ block: 'start' });
};
const closeSettings = () => { $('settings').hidden = true; freshSheet(); };
$('settingsClose').onclick = closeSettings;
$('settings').onclick = (e) => { if (e.target === $('settings')) closeSettings(); };
document.querySelectorAll<HTMLButtonElement>('[data-goto]').forEach((b) => b.onclick = () => show(b.dataset.goto!));

// ---------- capture ----------
const log = (msg: string) => { $('log').textContent += msg + '\n'; };

/** Through the share sheet where there is one: from a download the iPad finds no way into GoodNotes. */
async function giveTemplate(name: string, ...pages: Parameters<typeof import('./template/pdf').buildTemplatePdf>) {
  try {
    const pdf = await (await import('./template/pdf')).buildTemplatePdf(...pages), file = new File([pdf as BlobPart], name, { type: 'application/pdf' });
    const shared = await shareFiles([file]).catch((e: Error) => { if (e.name === 'AbortError') throw e; download(file, name); return false; });
    if (!shared) toast(`„${name}“ wird heruntergeladen. Du findest die Datei bei deinen Downloads.`);
  } catch (e) { if ((e as Error).name !== 'AbortError') toast('Die Vorlage ließ sich nicht laden. Schließ die App und öffne sie neu.'); }
}
$('template').onclick = () => giveTemplate('handschrift-vorlage.pdf');
$('templateSymbols').onclick = () => giveTemplate('handschrift-symbole.pdf', [SYMBOL_PAGE]);
$('templateCursive').onclick = () => giveTemplate('handschrift-schreibschrift.pdf', CURSIVE_PAGES);

let moreRun = false; // the fill-in field is open for "Häufige Buchstaben nachschreiben"
/** Cut out and save every page of the given sources into the set named in the form; false if nothing was found. */
async function importInto(sources: [label: string, pages: () => AsyncIterable<Sheet>][], inApp = false): Promise<boolean> {
  const name = $<HTMLInputElement>('setName').value.trim() || DEFAULT_SET;
  $('log').textContent = '';
  if (isSample(name)) { log(`Bitte einen anderen Namen als „${name}“ wählen. So heißt schon eine Muster-Handschrift.`); return false; }
  const fresh = !sets.includes(name);
  let total = 0, failed = 0, kept = false;
  const unclear: Variant[] = [], problems: string[] = [], before = await loadSet(name), had = new Set(before.map((v) => v.key)), old = new Set(before.map((v) => v.src));
  $('readResult').hidden = true;
  for (const [label, pages] of sources) {
    let n = 0;
    try {
      for await (const { img, ink } of pages()) {
        n++;
        try {
          if (!inApp) { toast(`Seite ${n} wird gelesen …`); await new Promise((ok) => setTimeout(ok, 30)); }
          const { page, variants, doubt } = extractPage(img, await ink()), twice = !inApp && variants.some((v) => old.has(v.src));
          // the same page once more would put its letters in place of the ones that are there
          const swap = twice && await ask('Neue Zeichen nehmen?', `Seite ${page + 1} der Vorlage ist in „${name}“ schon drin. Mit „Abbrechen“ bleiben deine alten, und nur was noch fehlt, kommt dazu.`, 'Alte ersetzen');
          kept ||= twice && !swap;
          const fresh = twice && !swap ? variants.filter((v) => !old.has(v.src)) : variants, { keep: vs, ask: unsure } = inApp ? { keep: fresh, ask: [] } : sift(fresh, doubt, had);
          await saveMany(name, vs);
          unclear.push(...unsure);
          total += vs.length;
          log(`Seite ${page + 1} der Vorlage: ${vs.length} Zeichen übernommen${vs.length < fresh.length ? `, ${fresh.length - vs.length} misslungene weggelassen` : ''}${twice && !swap ? ', die alten behalten' : ''}.`);
        } catch (e) { failed++; problems.push(`${label}, Seite ${n}: ${plain(e, 'Diese Seite ließ sich nicht lesen.')}`); if (inApp) log(problems.at(-1)!); }
      }
    } catch (e) { failed++; problems.push(`${label}: ${plain(e, 'Die Datei ließ sich nicht lesen.')}`); if (inApp) log(problems.at(-1)!); }
  }
  sets = await listSets();
  if (total) { inApp ? count('vorlage-in-app', 'Vorlage in der App ausgefüllt') : count('vorlage-eingelesen', 'Vorlage eingelesen (Handschrift angelegt/ergänzt)'); await useSet(name); if (fresh) offerBackup(name); log(`Fertig. „${name}“ ist jetzt ausgewählt.`); if (moreRun) toast(`${total} Zeichen übernommen und gespeichert.`); else if (inApp) { show('write'); toast('Gespeichert. Das ist jetzt deine Handschrift.'); setTimeout(() => $('preview').scrollIntoView({ block: 'start' }), 400); /* the own writing, not the notes above it */ } else toast(`„${name}“ ist jetzt ausgewählt.`); } // from the pad straight to the own writing; after a file the result below says what is missing
  else if (!kept && !problems.length) { problems.push('Keine Zeichen gefunden. Hast du mit dunklem Stift in die Kästchen geschrieben? Nimm die Vorlage aus dieser App.'); if (inApp) log(problems[0]); }
  if (!inApp) showResult($('readResult'), total, unclear, total ? openBasics() : 0, problems, {
    frame: (v) => frame(v), line: (w) => sampleLine(raw, w), write: (k) => openLetter(k), missing: () => $('pencilOpen').click(), done: () => show('write'),
  });
  if (inApp && failed) toast('Nicht alles konnte übernommen werden. Was du geschrieben hast, bleibt gespeichert. Versuch es noch einmal.');
  return total > 0 && !failed; // the pad only forgets what is safely in the handwriting
}

$<HTMLInputElement>('file').onchange = async (ev) => {
  const input = ev.target as HTMLInputElement;
  await importInto([...input.files ?? []].map((f) => [f.name, () => pagesOf(f)]));
  input.value = '';
};
$<HTMLInputElement>('setName').value = active && !isSample(active) ? active : DEFAULT_SET; $('setName').dataset.auto = '1'; // known before the handwritings are loaded
const pencil = setupPencil((pages) => importInto([['In der App ausgefüllt', () => pages]], true),
  loadSet, () => $<HTMLInputElement>('setName').value.trim() || DEFAULT_SET, toast, () => { moreRun = false; void renderDraft(); });
/** Letters written in the app but not taken over yet: without this line they looked lost after "Schließen". */
async function renderDraft() {
  const { here, begun } = await pencil.started();
  $('mine').hidden = !isSample(active) || !sets.every(isSample); // only until there is an own handwriting
  $('mineText').textContent = begun ? `${begun.written} Zeichen von dir ${begun.written === 1 ? 'ist' : 'sind'} gespeichert${begun.open ? `, noch ${begun.open}` : ''}.` : 'Das ist noch die Muster-Schrift.';
  $('mineGo').textContent = begun ? 'Weitermachen' : 'Eigene anlegen';
  $('draft').hidden = !begun;
  $('pencilOpen').classList.toggle('primary', !begun); // one blue button: then it is "Weitermachen"
  if (begun) {
    $('draftText').textContent = `Für „${begun.name}“ ${begun.written === 1 ? 'ist' : 'sind'} ${begun.written} Zeichen geschrieben und gespeichert.${begun.open ? ` Noch ${begun.open}, ${begun.time}` : ' Tippe noch auf „Übernehmen“.'}`;
    $('draftGo').onclick = () => { const field = $<HTMLInputElement>('setName'); field.value = begun.name; delete field.dataset.auto; $('pencilOpen').click(); };
  }
  $('pencilOpenText').textContent = here.open ? `Noch ${here.open} Zeichen, je einmal, mit Stift oder Finger. In kleinen Etappen, ${here.time} Pause geht jederzeit.` : 'Alle wichtigen Zeichen sind da. Hier kannst du die Vorlage ganz ausfüllen.';
}
$('mineGo').onclick = () => { if (!$('draft').hidden) return $('draftGo').click(); start = openStart(startHost, 'own'); start.ready(); };
void renderDraft();

const scan = setupScan({
  name: () => $<HTMLInputElement>('setName').value.trim() || DEFAULT_SET,
  load: loadSet,
  refuse: (name) => (isSample(name) ? `Bitte oben einen anderen Namen als „${name}“ wählen. So heißt schon eine Muster-Handschrift.` : null),
  save: async (name, vs, got) => {
    const fresh = !sets.includes(name);
    await saveMany(name, vs);
    sets = await listSets();
    if (got) {
      // pages of unknown size (a photo with its edges cut off) tell only the gaps
      const old: TextStyle | null = JSON.parse(localStorage.getItem(`style:${name}`) ?? 'null');
      keep(`style:${name}`, JSON.stringify(mergeStyles(old, { ...got, xh: got.xh ?? old?.xh ?? n('xh'), lineH: got.lineH ?? old?.lineH ?? n('lineH') })));
      markDirty(name);
    }
    const field = $<HTMLInputElement>('setName');
    field.value = name; field.dataset.auto = '1'; // the pad below asks for the letters this one lacks
    await useSet(name);
    if (got && style) { applyStyle(style); renderStyle(); schedule(); }
    if (fresh) offerBackup(name);
    const left = openBasics();
    toast(`Gespeichert: ${vs.length} Proben zu „${name}“.${left ? ` Jetzt noch ${left === 1 ? 'das fehlende Zeichen' : `die ${left} fehlenden Zeichen`} schreiben.` : ''}`);
    if (left) $('pencilOpen').click(); else openSetup(); // the pad asks for the missing ones only
  },
  frame: (v) => frame(v),
  toast,
});

/** Worksheets: false takes their tab away. */
const SHEETS: boolean = true;
// Loaded on the first tap.
const openSheet = (got?: { files?: File[]; answer?: string }) => { $('sheetEmpty').hidden = raw.length > 0; const mol = loadMolecules().catch(() => {}); return Promise.all([import('./sheet/ui'), got || localStorage.getItem('blatt-wartet') ? mol : null]).then(([m]) => { $('sheetWait').hidden = true; return m.openSheet({ // an empty page needs no molecules yet
  toast, name: () => sampleOf(active)?.label ?? active, fach: () => fach,
  pen: () => { if (!raw.length) return null; const { s, o } = settings(); return { lib, get: (src) => bySrc.get(src)!, s, ink: o.ink, weight: o.weight }; },
}, got); }, () => toast('Das ließ sich nicht laden. Schließ die App und öffne sie neu.')); };
/** Another handwriting or size, chosen while the worksheet is on show: its answers are written again. */
function freshSheet() { if ($('sheet').classList.contains('on')) void openSheet(); }
if (!SHEETS) document.querySelector('[data-tab=sheet]')!.remove();

/** Ruling preset (index into rules()) the learned line spacing matches: within 0.35 mm, the notes were written on it. */
const ruleOf = (lineH: number) => rules().findIndex((v) => Math.abs(v - lineH) <= 0.35);
/** Measured size and line spacing go into the sliders (they stay adjustable); a spacing close to a preset snaps to it. */
function applyStyle(st: TextStyle) {
  const i = ruleOf(st.lineH);
  $<HTMLInputElement>('lineH').value = String(i >= 0 ? rules()[i] : Math.round(st.lineH * 10) / 10);
  $<HTMLInputElement>('xh').value = String(Math.round(st.xh * 10) / 10);
  if (st.margin !== undefined) $<HTMLInputElement>('margin').value = String(Math.round(st.margin));
  for (const id of ['xh', 'lineH', 'margin']) $<HTMLInputElement>(id).value = String(n(id)); // clamp to the slider limits
}

function renderStyle() {
  const r = $('styleResult');
  r.hidden = !style;
  $('styleReset').hidden = !style;
  if (style) {
    r.textContent = `Gelernt für „${active}“ aus ${style.lines} Zeilen${style.pages ? ` auf ${style.pages} Seite${style.pages > 1 ? "n" : ""}` : ""}: Schriftgröße ${style.xh.toFixed(1)} mm, Zeilenabstand ${style.lineH.toFixed(1)} mm${style.pen ? `, Strichdicke ${style.pen.toFixed(2)} mm` : ''}`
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
  const lines: LineMeasure[] = [], strokes: Parameters<typeof penOf>[0] = [];
  let page = 0, first: { img: ImageData; px: number; base: number } | null = null;
  const files = [...input.files ?? []], failed: string[] = [];
  toast('Deine Notizen werden gelesen …');
  // one unreadable file must not throw away the pages of all the others
  for (const file of files) {
    try {
      for await (const { img, pxPerMm, ink } of pagesOf(file)) {
        strokes.push({ ink: await ink(), pxPerMm });
        toast(`Deine Notizen werden gelesen … Seite ${page + 1}`);
        const found = measureLines(img, pxPerMm, page++);
        if (!first && found.length >= 3) first = { img, px: pxPerMm, base: found[0].baseline }; // kept for the comparison
        lines.push(...found);
      }
    } catch { failed.push(file.name); }
  }
  input.value = '';
  const skipped = failed.length ? ` Nicht lesbar und übersprungen: ${failed.join(', ')}.` : '';
  if (failed.length === files.length) return toast(`Die Notizen ließen sich nicht lesen.${skipped}`);
  const found = summarize(lines);
  if (!found) {
    return toast((lines.length ? `Nur ${lines.length} Zeilen Text gefunden. Nimm Seiten, auf denen mehr steht.` : 'Keine Schrift gefunden. Nimm Seiten, die du beschrieben hast.') + skipped);
  }
  // Measure our own rendering at known settings the same way; the ratios cancel what the measurement adds (stroke width, rounding).
  const ref = probeStyle();
  if (ref) {
    found.xh *= PROBE_XH / ref.xh;
    if (found.wordGap && ref.wordGap) found.wordGap *= DEFAULT_WORD_GAP / ref.wordGap;
    if (found.letterGap && ref.letterGap) found.letterGap *= DEFAULT_LETTER_GAP / ref.letterGap;
  }
  found.pages = page;
  found.pen = penOf(strokes);
  // every upload adds to what was learned before (found is calibrated above, the stored style was calibrated when it was made)
  const learned = mergeStyles(style, found);
  const more = !!style;
  style = learned;
  const stored = keep(`style:${active}`, JSON.stringify(learned));
  markDirty(active);
  count('notizen-hochgeladen', 'Notizen für Schreibstil hochgeladen');
  renderCompare(first, learned);
  applyStyle(learned);
  renderStyle();
  schedule();
  toast((stored ? 'Gespeichert: ' : `${FULL} Bis zum Schließen gilt: `) + (more ? `Schreibstil ergänzt, jetzt aus ${learned.lines} Zeilen.` : found.wordGap ? 'Schreibstil übernommen.' : 'Größe und Zeilenabstand übernommen. Die Abstände zwischen den Wörtern waren nicht zu erkennen.') + skipped);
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
  const s: Settings = { ...cur, xh: st.xh, lineH: st.lineH, margin: top, pageW: 210, pageH: Hmm + st.lineH + top, wordGap: st.wordGap, letterGap: st.letterGap, pen: st.pen };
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
$('styleReset').onclick = () => {
  const set = active, old = localStorage.getItem(`style:${set}`), after = () => { loadStyle(); renderStyle(); schedule(); };
  localStorage.removeItem(`style:${set}`); after();
  toast('Gelernter Schreibstil gelöscht.', old === null ? [] : [[UNDO, () => { if (!keep(`style:${set}`, old)) toast(FULL); after(); }]]);
};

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
    const { sets: got, count, broken } = await importBackup(f, (name, existing) => { const to = ask(name, existing)?.trim(); return to && isSample(to) ? freeName(to, existing) : to ?? null; });
    if (!broken) markSaved(got.filter((x) => !sets.includes(x))); // new here, and the file it came from is its backup
    sets = await listSets();
    if (!got.length) return;
    start?.close(); start = null; // a handwriting loaded from the first-start window counts as set up
    await choose(got[0]);
    toast((got.length === 1 ? `Gespeichert: „${got[0]}“ geladen (${count} Proben).` : `Gespeichert: ${got.length} Handschriften geladen.`) + (broken ? ` ${broken} ${broken === 1 ? 'Probe war' : 'Proben waren'} in der Datei beschädigt und ${broken === 1 ? 'fehlt' : 'fehlen'}. Schau unter „Meine Schrift“, was du neu schreiben musst.` : ''));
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
  keep('getauscht', '1');
  flash();
  openSwap();
});

/** One dialog for a letter: from the preview (n >= 0: tap a variant to use it here) or from the
 *  Handschriften grid (n = -1: tap a variant to delete it). The pencil pad is open right away. */
function openSwap(keepInk = false) {
  const { pi, gi, n, key } = swapAt!, inText = n >= 0, cur = inText ? shown[pi].glyphs[gi].g.src : '';
  $('swapTitle').textContent = inText ? `„${key}“ austauschen` : `„${key}“`;
  $('swapHint').textContent = !active ? 'Tippe eine andere Variante an.'
    : inText ? 'Tippe eine andere Variante an oder schreib den Buchstaben unten neu.'
    : raw.some((v) => v.key === key) ? 'Schreib unten eine neue Variante. Die alten bleiben, bis du sie löschst.'
    : `Schreib das Zeichen unten und tippe auf „Speichern“.${missRun && missNow.length > 1 ? ' Danach kommt das nächste.' : ''}`;
  $('swapVariants').replaceChildren(...(inText ? lib.get(key) ?? [] : raw.filter((v) => v.key === key)).map((v, i) => {
    const box = frame(raw.find((r) => r.src === v.src) ?? v, bySrc.get(v.src) ?? v);
    box.classList.toggle('on', v.src === cur);
    if (inText) {
      box.tabIndex = 0; box.setAttribute('role', 'button'); box.ariaLabel = `Variante ${i + 1} nehmen`; box.ariaPressed = String(v.src === cur);
      box.onclick = () => { overrides.set(n, { key, src: v.src }); flashDue = true; schedule(); closeSwap(); };
      return box;
    }
    const cell = document.createElement('div'), del = button('', () => { if (!tooSoon()) void dropVariant(v); }, 'tool');
    del.setAttribute('aria-label', `Variante ${i + 1} löschen`);
    del.append($('clearText').firstElementChild!.cloneNode(true));
    cell.append(box, del);
    return cell;
  }));
  for (const id of ['swapPaper', 'swapSave', 'swapWrite']) $(id).hidden = !active;
  if (active && !keepInk) clearPad();
  $('swap').hidden = false;
}
/** One sample goes at once and can be taken back; what is on the writing pad stays there. */
async function dropVariant(v: Variant) {
  const set = active, redo = async () => { if (!await reload(set)) return; rebuild(); if (!$('swap').hidden && swapAt?.key === v.key) openSwap(true); };
  try { await remove(set, v.src); await redo(); } catch (e) { return toast((e as Error).message); }
  const left = raw.filter((x) => x.key === v.key).length;
  toast(`Variante von „${v.key}“ gelöscht. ${left ? `${left} ${left === 1 ? 'ist' : 'sind'} noch da.` : 'Jetzt fehlt das Zeichen.'}`,
    [[UNDO, async () => { try { await saveMany(set, [v]); await redo(); } catch (e) { toast((e as Error).message); } }]]);
}
const openLetter = (key: string) => { swapAt = { pi: -1, gi: -1, n: -1, key }; openSwap(); };
const closeSwap = () => { $('swap').hidden = true; missRun = false; };
/** Brings a written but not saved letter back onto its pad. */
const inkBack = (): [string, () => unknown] => { const at = swapAt, ink = pad, run = missRun; return [UNDO, () => { swapAt = at; missRun = run; openSwap(); pad = ink; drawPad(); }]; };
$('swapClose').onclick = async () => {
  if (!active || !pad.length || await ask(`„${swapAt!.key}“ nicht speichern?`, 'Was du gerade geschrieben hast, ist dann weg.', 'Verwerfen')) closeSwap();
};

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
$('swapWrite').onclick = () => { if (pad.length) toast('Schreibfeld geleert.', [inkBack()]); clearPad(); };
{
  const c = $<HTMLCanvasElement>('swapPad');
  const at = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height, (0.3 + 0.45 * (e.pressure || 0.5)) * MM * padPen]; };
  let by: { id: number; touch: boolean } | null = null, penSeen = false; // who draws the line; where a pen writes, a touch is the hand resting
  c.onpointerdown = (e) => {
    const touch = e.pointerType === 'touch';
    if (e.pointerType === 'pen') penSeen = true;
    if (touch ? penSeen || by : by && !by.touch) return;
    if (by) pad.pop(); // the hand came down before the pen
    try { c.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    by = { id: e.pointerId, touch }; pad.push(at(e)); drawPad();
  };
  c.onpointermove = (e) => { if (by?.id === e.pointerId && pad.length) { pad.at(-1)!.push(...at(e)); drawPad(); } };
  c.onpointerup = c.onpointercancel = (e) => { if (by?.id !== e.pointerId) return; if (by.touch && e.type === 'pointercancel') { pad.pop(); drawPad(); } by = null; };
}
$('swapSave').onclick = async () => {
  const { n, key } = swapAt!, set = active;
  const b = boxFor(key), img = padInk();
  const was = pad;
  clearPad(); // a second tap finds an empty pad instead of saving the letter twice
  const v = extractBox(img, [MM, 0, 0, 0, MM, 0], { ...b, x: 0, y: 0 }, was.map(penStroke));
  if (!v) return toast('Da ist noch nichts geschrieben.');
  const src = `pen:${key}:${Date.now()}`;
  try { await saveMany(set, [{ ...v, src }]); } catch (e) { pad = was; drawPad(); return toast(`Nicht gespeichert: ${plain(e, 'Versuch es noch einmal.')}`); }
  if (isSample(set)) keep(`geschrieben:${set}`, '1');
  if (!await reload(set)) return;
  if (n >= 0) { overrides.set(n, { key, src }); flashDue = true; }
  const next = missRun && missNow.find((k) => k !== key && !raw.some((v) => v.key === k));
  rebuild();
  if (n >= 0 || (missRun && !next)) closeSwap(); else if (next) writeMissing(next); else openSwap(); // in the grid: stay open for the next variant
  toast(`Gespeichert: neues „${key}“. Die App benutzt es ab jetzt.`);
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
  if (tuned.excluded.has(v.src)) { box.classList.add('out'); box.title = 'beim Verbessern weggelassen'; }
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
  const vs = raw.filter((v) => v.key === key && !isDerived(v));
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
  if (!keep(`review:${active}`, JSON.stringify(all))) return toast(FULL);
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
  if (!keep(`review:${active}`, JSON.stringify(all))) return 0;
  markDirty(active);
  return open.length;
}

$('reviewOpen').onclick = openReview;
$('reviewClose').onclick = closeReview;
$('reviewBack').onclick = () => { rAt = Math.max(0, rAt - 1); renderReview(); };
$('reviewAccept').onclick = () => decide('accept');
$('reviewReject').onclick = () => decide('reject');
$('reviewAll').onclick = () => { const count = acceptOpen(); closeReview(); toast(count ? `Gespeichert: ${count} Zeichen übernommen.` : FULL); };
$('acceptAll').onclick = () => { const count = acceptOpen(); rebuild(); toast(count ? `Gespeichert: ${count} Zeichen übernommen.` : FULL); };

// The layout always draws these as pen strokes (renderer/layout ARROWS), a handwritten one is never used: never ask for them.
const DRAWN = /^[→←⇒⇔↔⇌]$/;
/** Greek letters and rare signs: drawn as strokes when a text has them, never asked for. Who likes to writes them. */
const RARE = [...new Set([...SYMBOL_KEYS, ...Object.keys(SYMBOLS)])].filter((k) => !SCHOOL.has(k) && !DRAWN.test(k) && !'²³'.includes(k));
const GREEK_GROUP = 'Griechische Buchstaben (freiwillig)', RARE_GROUP = 'Seltene Zeichen (freiwillig)';
const GROUPS: [string, string[]][] = [
  ['Kleinbuchstaben', SINGLES.filter((k) => /\p{Ll}/u.test(k))],
  ['Großbuchstaben', SINGLES.filter((k) => /\p{Lu}/u.test(k))],
  ['Ziffern', SINGLES.filter((k) => /\p{N}/u.test(k))],
  ['Satzzeichen', SINGLES.filter((k) => !/\p{L}|\p{N}/u.test(k))],
  ['Paare & Dreier (freiwillig)', PAIRS],
  ['Wörter (freiwillig)', WORDS],
  ['Pfeile & Symbole', SYMBOL_KEYS.filter((k) => !RARE.includes(k))],
  [GREEK_GROUP, RARE.filter((k) => GREEK.test(k))],
  [RARE_GROUP, RARE.filter((k) => !GREEK.test(k))],
];
/** Extras: an empty one is fine, the layout then uses the single letters (² ³: the writer's own digits). */
const OPTIONAL = new Set([...PAIRS, ...WORDS, ...CURSIVE_KEYS, ...RARE, '²', '³']);
const KNOWN = new Set([...GROUPS.flatMap(([, keys]) => keys), ...CURSIVE_KEYS]);
// Most frequent letters in German text: with few variants the same shapes repeat visibly.
const FREQUENT = [...'enisratdhulgmocbfkwz'];

/** Single characters worth having, most important first (arrows, maths signs, digits, umlauts, punctuation, letters). */
const rank = (k: string) => /[→←↑↓⇒⇔↔]/.test(k) ? 0 : /[+=≠≈<>≤≥±×÷]/.test(k) ? 1 : /\p{N}/u.test(k) ? 2 : /[äöüÄÖÜß]/.test(k) ? 3 : /\p{L}/u.test(k) ? 5 : 4;
/** How many of the basic characters are missing: counted the same way everywhere (pad, setup, messages). */
const openBasics = () => quickBoxes(new Set(raw.map((v) => v.key))).length;
const missingKeys = () => {
  const have = new Set(raw.map((v) => v.key));
  return [...new Set([...SINGLES, ...SYMBOL_KEYS])].filter((k) => !have.has(k) && !DRAWN.test(k) && !OPTIONAL.has(k)).sort((a, b) => rank(a) - rank(b));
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
      ...(keys.length > SHOWN ? [`… und ${keys.length - SHOWN} weitere (unter „Alle Zeichen ansehen“)`] : []));
    return p;
  };
  const note = (text: string) => Object.assign(document.createElement('p'), { className: 'muted small', textContent: text });
  const gone = miss.filter((k) => !lib.has(k)), stand = miss.filter((k) => lib.has(k));
  card.append(Object.assign(document.createElement('h2'), { textContent: 'Diese Zeichen fehlen noch' }),
    note('Antippen und schreiben. Rechenzeichen und Ziffern zuerst, sie kommen oft vor.'),
    ...(gone.length ? [part(gone, 'gone')] : []),
    ...(stand.length ? [note('Diese zeichnet die App gerade aus einfachen Strichen. Besser, du schreibst sie selbst:'), part(stand, 'sub')] : []));
  return card;
}

/** Written, but no sample of it can be read for certain (ä with a line for its dots). */
function unclearCard() {
  const keys = hardToRead(raw);
  if (!keys.length) return null;
  const card = Object.assign(document.createElement('div'), { className: 'card missing-card' }), p = Object.assign(document.createElement('p'), { className: 'note info need' });
  p.append(...keys.map((k) => button(k, () => openLetter(k), 'chip')));
  card.append(Object.assign(document.createElement('h2'), { textContent: 'Schwer zu lesen' }),
    Object.assign(document.createElement('p'), { className: 'muted small', textContent: 'Hier fehlt ein Punkt oder er hängt am Buchstaben. Antippen und neu schreiben.' }), p);
  return card;
}

/** A big row button: picture, name and one line of what it does (the look of the ways on Meine Schrift). */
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
/** "Häufige Buchstaben nachschreiben", "Paare schreiben": the fill-in field asks for those only, each in a box this handwriting has not used. */
function writeMore(keys: string[]) {
  const name = $<HTMLInputElement>('setName');
  name.value = active; name.dataset.auto = '1'; // the field takes over into the handwriting named there
  moreRun = true;
  void pencil.more(moreBoxes(keys, new Set(raw.map((v) => v.src))));
}
/** The most common joined pairs this handwriting has no sample of: from them the app learns how this hand joins its letters. */
const pairsOf = () => ['en', 'er', 'ch', 'te', 'de', 'ie', 'ei', 'un', 'nd', 'in', 'be', 'or', 've', 'wi', 'ro', 'on'].filter((k) => !raw.some((v) => v.key === k));
/** What the app made up, in the words used everywhere: new characters and further samples of written ones. */
const madeCount = () => { const l = raw.filter(isDerived), more = l.filter((v) => v.src.startsWith(MORE)).length; const keys = new Set(l.filter((v) => !v.src.startsWith(MORE)).map((v) => v.key)).size; return { all: l.length, text: [keys && `${keys} Zeichen`, more && `${more} weitere ${more === 1 ? 'Variante' : 'Varianten'}`].filter(Boolean).join(' und ') }; };

/** Zeichen, on top: "Aus deiner Schrift erzeugen" (glyphstore/grow makes what the handwriting lacks and further samples) and "Häufige Buchstaben nachschreiben". */
function growCard() {
  const card = document.createElement('div'), made = raw.filter(isDerived);
  card.className = 'card grow-card';
  const after = async (work: (set: string) => Promise<unknown>, done: () => string) => {
    const set = active;
    moreNo++; // what is being made in the background does not fit any more
    try { await work(set); if (!await reload(set)) return; rebuild(); if (done()) toast(done()); } catch (e) { toast(plain(e, 'Das ging nicht. Versuch es noch einmal.')); }
  };
  const make = entry('<path d="M5 19 15.5 8.5M14 7l3 3M18 3v4M16 5h4M7 4v3M5.5 5.5h3M19 14v3M17.5 15.5h3" />', 'Aus deiner Schrift erzeugen',
    made.length ? (made.every((v) => v.src.startsWith(MORE)) ? 'Mehr Varianten sind schon da. Antippen erzeugt auch fehlende Zeichen.' : `Erzeugt: ${madeCount().text}. Antippen erzeugt sie neu.`) : 'Fehlende Zeichen und mehr Varianten, in deiner Strichdicke, Höhe und Neigung.', () => {
    let bad = '';
    toast('Wird erzeugt …');
    // made anew each time: what was written since takes the place of what was made up for it
    setTimeout(() => after(async (set) => { const no = new Set<string>(), add = grow(raw, undefined, undefined, (k) => no.add(k)); for (const v of [...raw, ...add]) no.delete(v.key); bad = [...no].join(' '); await removeMade(set, add); localStorage.removeItem(`more:${set}`); }, () => (madeCount().all ? `Gespeichert: ${madeCount().text} erzeugt.` : 'Hier gibt es nichts zu erzeugen.') + (bad && ` Nicht gut genug geworden: ${bad}. Schreib sie lieber selbst.`)), 30);
  }, made.length ? '' : 'primary');
  const few = isSample(active) ? [] : fewOf();
  card.append(make, ...(few.length ? [entry('<path d="M4 20c3-1 5-4 7-7l6-6a2 2 0 0 0-3-3l-6 6c-3 2-6 4-7 7z" /><path d="M14 20h6" />', 'Häufige Buchstaben nachschreiben',
    `${few.join(' ')} – je einmal mehr, ${pencil.time(few.length)} Dann wiederholt sich die Schrift weniger.`, () => writeMore(fewOf()))] : []));
  const joined = !active || isSample(active) || openBasics() ? [] : pairsOf();
  if (joined.length) card.append(entry('<path d="M3 15c3 0 4-7 6-7s-1 8 2 8 4-8 6-8-1 8 4 7" />', 'Schreibschrift: Paare schreiben',
    `Nur wenn du verbunden schreibst: ${joined.join(' ')}. Daran lernt die App deine Übergänge.`, () => writeMore(joined)));
  if (made.length) {
    // written next to made, a few of each kind
    const keys = [...new Set([...made.filter((v) => v.src.startsWith(MORE)).map((v) => v.key).slice(0, 12), ...'äé=+(?'])].filter((k) => made.some((v) => v.key === k)).slice(0, 8);
    const pairs = Object.assign(document.createElement('div'), { className: 'pairs' });
    pairs.append(...keys.map((k) => { const d = Object.assign(document.createElement('div'), { className: 'variants' }); d.append(...raw.filter((v) => v.key === k).map(thumb)); return d; }));
    const drop = button('Erzeugte löschen', () => {
      const set = active, old = raw.filter(isDerived), what = madeCount().text;
      const key = `more:${set}`, was = localStorage.getItem(key);
      keep(key, '0'); // they don't come back by themselves
      void after(async () => { await removeMade(set); }, () => '').then(() => { if (!raw.some(isDerived)) toast(`${what} gelöscht. Was du selbst geschrieben hast, ist noch da.`, [[UNDO, () => after(async () => { await saveMany(set, old); if (was === null) localStorage.removeItem(key); else keep(key, was); }, () => `Gespeichert: ${what} wieder da.`)]]); });
    });
    const what = Object.assign(document.createElement('details'), { className: 'more' });
    what.append(Object.assign(document.createElement('summary'), { textContent: 'Was erzeugt wurde' }),
      Object.assign(document.createElement('p'), { className: 'muted small', textContent: 'Mit gestricheltem Rahmen: von der App erzeugt. Was du selbst schreibst, bleibt unberührt und hat immer Vorrang.' }), pairs);
    card.append(what, drop);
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

  const gone = missingCard(), faint = unclearCard();
  // Alle / Fehlt / Erzeugt: the grid is hundreds of tiles, the filter leaves the ones to look at (style.css hides the rest)
  const filter = Object.assign(document.createElement('div'), { className: 'seg grid-filter' });
  filter.setAttribute('role', 'group'); filter.ariaLabel = 'Zeichen zeigen';
  const pick = (show: string) => { gridShow = show; $('grid').dataset.show = show; filter.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b.dataset.show === show); b.ariaPressed = String(b.dataset.show === show); }); };
  filter.append(...[['', 'Alle'], ['missing', 'Fehlt'], ['made', 'Erzeugt']].map(([show, name]) => { const b = button(name, () => pick(show)); b.dataset.show = show; return b; }));

  const add = document.createElement('form');
  add.className = 'add-part';
  const field = Object.assign(document.createElement('input'), { placeholder: 'z. B. sch, ung, der, dein Name', ariaLabel: 'Eigener Wortteil', maxLength: 12, autocomplete: 'off' });
  add.append(field, Object.assign(document.createElement('button'), { type: 'submit', textContent: 'Schreiben' }));
  add.onsubmit = (e) => {
    e.preventDefault();
    const k = field.value.trim();
    if (/\s/.test(k)) return toast('Bitte ein Wort oder Wortteil ohne Leerzeichen.');
    if (k) openLetter(k);
  };

  $('grid').replaceChildren(...(!active ? [] : [growCard(), ...(gone ? [gone] : []), ...(faint ? [faint] : []), filter, ...groups.map(([title, keys]) => {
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
      info.textContent = !vs.length ? (lib.has(key) ? 'gezeichnet' : OPTIONAL.has(key) ? 'leer, geht auch' : 'fehlt') : `${vs.length}×${joined ? ` · ${joined} verbunden` : ''}${vs.some(isDerived) ? (vs.every(isDerived) ? ' erzeugt' : ` · ${vs.filter(isDerived).length} erzeugt`) : ''}`;
      head.append(info);
      const row = document.createElement('div');
      row.className = 'variants';
      row.append(...vs.map(thumb));
      el.append(head, row);
      el.tabIndex = 0; el.setAttribute('role', 'button'); el.ariaLabel = `${key}: ${info.textContent}`;
      return el;
    }));
    const part = (...els: HTMLElement[]) => { const s = document.createElement('section'); s.append(...els); return s; };
    if (title.endsWith('(freiwillig)') && title.startsWith('Paare')) return part(h, Object.assign(document.createElement('p'), { className: 'muted small', textContent: 'Paare und Wörter sind nur ein Extra. Leer lassen ist in Ordnung: Dann setzt die App die einzelnen Buchstaben zusammen. Wo es sie gibt, wechselt sie zwischen Paar und Einzelbuchstaben ab.' }), group);
    if (title === GREEK_GROUP || title === RARE_GROUP) {
      const fold = document.createElement('details'), own = keys.filter((k) => byKey.has(k)).length, head = document.createElement('summary');
      head.append(h, own ? `${own} selbst geschrieben` : '');
      fold.open = rareOpen.has(title);
      fold.ontoggle = () => { if (fold.open) rareOpen.add(title); else rareOpen.delete(title); };
      fold.append(head, Object.assign(document.createElement('p'), { className: 'muted small', textContent: 'Brauchst du nicht: Kommen sie im Text vor, zeichnet die App sie mit deiner Strichdicke. Antippen, wenn du eins lieber selbst schreibst.' }), group);
      return part(fold);
    }
    if (title !== 'Eigene Wortteile') return part(h, group);
    const hint = Object.assign(document.createElement('p'), { className: 'muted small', textContent: 'So, wie du sie schreibst. Sie ersetzen im Text die einzelnen Buchstaben (bis 5 Buchstaben, längere nur als ganzes Wort).' });
    return part(h, hint, add, group);
  })]));
  const has = ['.glyph', '.glyph.missing', '.glyph.made'].map((q) => !!$('grid').querySelector(q));
  filter.querySelectorAll('button').forEach((b, i) => { b.disabled = !has[i]; });
  filter.hidden = !has[1] && !has[2];
  pick(has[['', 'missing', 'made'].indexOf(gridShow)] ? gridShow : '');
}
const rareOpen = new Set<string>(); // the folded groups left open: saving a sign draws the grid anew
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
document.querySelectorAll<HTMLButtonElement>('#theme button').forEach((b) => b.onclick = () => { if (!keep('theme', b.dataset.theme!)) toast(FULL); applyTheme(); });
lightQuery.addEventListener('change', applyTheme);
applyTheme();

// ---------- install hint: the home-screen app keeps its own storage, so it matters which one people use ----------
const standalone = matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone;
if (!standalone && !localStorage.getItem('installHidden')) {
  if (iosSafariHint(navigator.userAgent, navigator.platform, navigator.maxTouchPoints, standalone)) {
    $('installText').textContent = 'Tipp: Tippe in Safari auf Teilen, dann auf „Zum Home-Bildschirm“. Dann startet die App wie eine echte App, auch ohne Internet. Wichtig: Die App auf dem Home-Bildschirm hat einen eigenen Speicher. Hast du schon eine Handschrift? Dann sichere sie vorher unter „Meine Schrift“ mit „Alle Handschriften sichern“. In der neuen App holst du sie dort mit „Backup laden“.';
    $('install').hidden = false;
  }
  addEventListener('beforeinstallprompt', (e) => {
    if ($('install').classList.contains('first')) return; // something more important stands there
    e.preventDefault();
    if (localStorage.getItem('installHidden')) return; // the start page has told it meanwhile
    $('installText').textContent = 'Installier die App, dann startet sie schneller und geht auch ohne Internet.';
    $('installBtn').hidden = false;
    $('install').hidden = false;
    $('installBtn').onclick = () => { (e as Event & { prompt(): void }).prompt(); $('install').hidden = true; };
  });
}
$('installClose').onclick = () => { keep('installHidden', '1'); $('install').hidden = true; };

navigator.storage?.persist?.();
// Renamed or deleted in another tab: what is written here would start a second handwriting under the old name.
document.addEventListener('visibilitychange', async () => {
  const now = document.hidden || !active ? [] : await listSets().catch(() => []), set = localStorage.getItem('set') ?? '';
  if (!now.length || now.includes(active)) return;
  sets = now;
  await useSet(now.includes(set) ? set : now[0]);
  toast(`Die Handschrift wurde in einem anderen Fenster geändert. Ausgewählt ist jetzt „${sampleOf(active)?.label ?? active}“.`);
});
// Safari may wipe a site's storage after a week of not using it: nudge towards a backup once something has been unsaved for 3 days.
function backupReminder() {
  const stale = staleSets(3).filter((n) => isOwn(n) && sets.includes(n));
  if (!stale.length) return;
  backupNote(stale, `Seit Tagen nicht gesichert: ${stale.join(', ')}. Sichere sie im Teilen-Menü in „Dateien“ oder iCloud, falls der Browser seinen Speicher einmal löscht.`);
}
/** Everything else comes once the first page stands: the files for later use (sw.js) and the unpacking would hold it up.
 *  The parts come before anyone needs them: the share sheet only opens right after a tap, and a page left open over an update would no longer find its old files.
 *  One after the other and only while nobody types or taps: unpacking one takes up to half a second on an old phone. */
async function later() {
  if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js').catch(() => {});
  for (const part of [...(SHEETS ? [() => import('./sheet/ui')] : []), loadMolecules, () => import('pdf-lib'), () => import('./template/pdf'), () => import('./scan/run'), () => import('./tour'), loadPdfjs]) {
    do await new Promise((ok) => setTimeout(ok, 400)); while (performance.now() - touched < 1500);
    await part().catch(() => {});
  }
}
setupAccess();
const midSheet = SHEETS && Date.now() - Number(localStorage.getItem('blatt-offen')) < 36e5; // the iPad ended the app while the AI was working on a worksheet
betaGate().then(listSets).then((s) => {
  sets = s;
  if (sets.every(isSample) && !localStorage.getItem('welcomed')) { // the samples are stored too: looking around once must not end the first start
    start = openStart(startHost);
    return useSet(SAMPLE_SET).then(() => start?.ready());
  }
  if (sets.every(isSample)) void pencil.started().then(({ begun }) => { if (begun && !midSheet && !document.querySelector('.overlay:not([hidden]), .pencil:not([hidden])')) show('manage'); }); // begun and not finished: „Weitermachen“ is there
  return useSet(sets.includes(active) ? active : sets[0] ?? '');
}).then(backupReminder).then(async () => { if (!await shared() && midSheet) show('sheet'); }).catch((e: Error) => { // no storage: stays on the page, or the handwriting would just look gone
  if (e.name !== 'Speicher') throw e;
  start?.close(); start = null;
  $('installText').textContent = e.message;
  $('installBtn').textContent = 'Neu laden';
  $('installBtn').hidden = false;
  $('installBtn').onclick = () => location.reload();
  $('install').classList.add('first'); $('install').hidden = false;
}).finally(later);
const startHost: Parameters<typeof openStart>[0] = { standalone, toast, write: writeDemo, plan: () => ({ n: QUICK_KEYS.length, time: pencil.time(QUICK_KEYS.length) }), begin: (how, text, sheet) => {
  start = null;
  if (text !== null) putText(text); // typed on the start page: goes on here
  if (sheet) return show('sheet', { files: [sheet] });
  if (how === 'sample') { countSample(SAMPLE_SET); return show('write'); }
  show('manage');
  $(how === 'own' ? 'pencilOpen' : 'scanOpen').click();
} };
// Who only tried the sample meets the home screen step here, before the first own letter: the app there has its own storage.
for (const [id, how] of [['pencilOpen', 'own'], ['scanOpen', 'notes']] as const) $(id).addEventListener('click', (e) => {
  if (!installFirst(standalone) || !$('draft').hidden || !sets.every(isSample)) return;
  e.stopImmediatePropagation();
  start = openStart(startHost, how);
  start.ready();
}, true);
/** The page beside the start text: lined paper, the sample handwriting, the same layout as everywhere. */
function writeDemo(c: HTMLCanvasElement, text: string, part: number, lines: number) {
  const from = demo ?? { lib, by: bySrc, gap: tuned.letterGap };
  if (!from.lib.size) return false;
  const size = { pageW: 100, pageH: 10 * lines + 2, lineH: 10, margin: 6 }, cssW = c.parentElement!.clientWidth;
  const res = layout(clean(text, (ch) => from.lib.has(ch)), from.lib, { ...size, xh: 3.3, hasty: 0.3, seed: 1, letterGap: from.gap, cursive: false });
  if (demo && res.missing.size) return false; // typed a letter that is still being made: a moment later it is there
  const p = res.pages.at(-1)!, k = part < 1 ? Math.round(p.glyphs.length * part) : Infinity;
  // fraction bars and roots come with the character next to them, not all at the end
  const due = (x: number, y: number) => part >= 1 || p.glyphs.reduce((best, { m }, i) => { const d = Math.hypot(m[4] - x, m[5] - y); return d < best[0] ? [d, i] : best; }, [Infinity, 0])[1] < k;
  const done = drawPage({ ...p, glyphs: p.glyphs.slice(0, k), connectors: p.connectors.filter((c) => due(...c.p[3])), marks: p.marks.filter((m) => due(m.x1, m.y1)) },
    { ...size, pxPerMm: (cssW * Math.min(2, devicePixelRatio)) / size.pageW, ink: '#1c2340', weight: 0, background: 'lined', crop: false }, (src) => from.by.get(src)!);
  c.width = done.width; c.height = done.height;
  c.getContext('2d')!.drawImage(done, 0, 0);
  return true;
}
const howto = (on: boolean) => { $('howto').hidden = !on; };
$('howtoOpen').onclick = () => howto(true);
$('howtoClose').onclick = () => howto(false);
$('howtoTour').onclick = $('introTour').onclick = () => { count('kurz-video', 'Kurz-Video geöffnet'); void import('./tour').then((m) => m.openTour(), () => toast('Das Kurz-Video ließ sich nicht laden. Bist du online?')); };
// Setup checklist: shown after an import (what is missing now?) and any time from Meine Schrift.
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
  const data = { title: 'Handschrift', text: 'Diese App schreibt getippten Text in deiner eigenen Handschrift, auf iPad und Handy: als Bild, PDF oder für GoodNotes. Deine Handschrift liegt nur auf deinem Gerät.', url: 'https://mrbanany.github.io/handschrift/' };
  try {
    if (navigator.share) await navigator.share(data);
    else { await navigator.clipboard.writeText(data.url); toast('Link kopiert.'); }
  } catch (e) { if ((e as Error).name !== 'AbortError') toast('Link: ' + data.url); }
};
