import { isDerived, settle } from '../scan/derive';
import type { Variant } from './types';

/** Samples imported before handwriting sets existed belong to this set. */
export const DEFAULT_SET = 'Meine Handschrift';
const STORE = 'glyphs';
/** One database: opened when first needed, and anew when the connection is gone. */
function connect(name: string, version: number, upgrade: (req: IDBOpenDBRequest, from: number) => void) {
  let p: Promise<IDBDatabase> | null = null;
  const open = () => p ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(name, version); // throws where the browser allows no storage
    req.onupgradeneeded = (e) => upgrade(req, e.oldVersion);
    // Safari drops the connection of an app that was in the background for long: the next access opens a new one
    req.onsuccess = () => { req.result.onclose = () => { p = null; }; resolve(req.result); };
    req.onerror = () => reject(req.error);
  }).catch((e) => { p = null; throw said(`Der Speicher für deine Handschriften lässt sich nicht öffnen. Schließ die App ganz und öffne sie neu. In einem privaten Fenster geht es oft nicht. Gelöscht wurde nichts.${why(e)}`); });
  return async <T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> => {
    const what = mode === 'readonly' ? 'Lesen' : 'Speichern';
    let t: IDBTransaction;
    try { t = (await open()).transaction(store, mode); } catch (e) {
      if ((e as Error).name !== 'InvalidStateError') throw e;
      p = null; // closed without telling (onclose never came)
      t = (await open()).transaction(store, mode);
    }
    return new Promise<T>((resolve, reject) => {
      let req: IDBRequest<T> | void;
      // a full storage aborts the transaction without a complete: without this the promise never settled. Not onerror: it comes before the reason is known
      t.onabort = () => { if (t.error?.name === 'UnknownError') p = null; reject(storageError(t.error, what)); }; // Safari: "Connection to Indexed Database server lost"
      try { req = fn(t.objectStore(store)); } catch (e) { reject(storageError(e, what)); return t.abort(); } // all or nothing: what was asked for before the error would be stored otherwise
      t.oncomplete = () => resolve(req ? req.result : (undefined as T));
    });
  };
}

/** name "Speicher": main.ts shows these even where nobody waits for the result. */
const said = (message: string) => Object.assign(new Error(message), { name: 'Speicher' });
const why = (e: unknown) => { const r = (e as Error | null)?.message || (e as Error | null)?.name; return r ? ` (${r})` : ''; };
/** A storage failure as a sentence the user can act on (full storage is the common one on iPads). */
export const storageError = (e: unknown, what = 'Speichern') => said(
  (e as Error | null)?.name === 'QuotaExceededError' ? 'Speicher voll – Backup speichern, dann eine alte Handschrift löschen.'
    : `${what} fehlgeschlagen${why(e) || ' (abgebrochen)'}. Was schon gespeichert war, ist unverändert. Versuch es noch einmal, sonst schließ die App und öffne sie neu.`);

const glyphs = connect('handschrift', 2, (req, from) => {
  const d = req.result;
  const store = d.createObjectStore(STORE, { keyPath: ['set', 'src'] });
  store.createIndex('set', 'set');
  if (from < 1) return;
  // v1 had one unnamed set keyed by box id: move it into DEFAULT_SET.
  const old = req.transaction!.objectStore('variants');
  old.openCursor().onsuccess = (ev) => {
    const c = (ev.target as IDBRequest<IDBCursorWithValue | null>).result;
    if (c) { store.put({ ...c.value, set: DEFAULT_SET }); c.continue(); } else d.deleteObjectStore('variants');
  };
});
const tx = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void) => glyphs<T>(STORE, mode, fn);

export async function listSets(): Promise<string[]> {
  const keys = await tx<IDBValidKey[]>('readonly', (s) => s.index('set').getAllKeys());
  return [...new Set(keys.map((k) => (k as [string, string])[0]))].sort((a, b) => a.localeCompare(b, 'de'));
}
/** All samples of a handwriting. Characters put together by the app step back as soon as there is a written one. */
export const loadSet = async (set: string) => settle(await tx<Variant[]>('readonly', (s) => s.index('set').getAll(set)));
// Per-set settings kept in localStorage as `<name>:<set>`; they travel with the set (backup, rename, delete).
const PREFS = ['style', 'cursive', 'review', 'more'];
const DIRTY = 'dirty'; // ms timestamp of the first change since the last backup (not part of a backup)
const prefsOf = (set: string) => Object.fromEntries(PREFS.flatMap((p) => { const v = localStorage.getItem(`${p}:${set}`); return v === null ? [] : [[p, v]]; }));
/** A full localStorage must not turn a handwriting that is safely stored into a failure. */
const setPref = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* only the setting is missing then */ } };
const markDirty = (set: string) => { if (!localStorage.getItem(`${DIRTY}:${set}`)) setPref(`${DIRTY}:${set}`, String(Date.now())); };
/** Names of handwritings changed more than `days` ago and not backed up since. Math.abs: the clock may have been ahead then. */
export const staleSets = (days: number) => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter((k) => k.startsWith(`${DIRTY}:`) && Math.abs(Date.now() - Number(localStorage.getItem(k))) > days * 864e5).map((k) => k.slice(DIRTY.length + 1));
/** Changed since the last backup (or never backed up since it was made here). */
export const isDirty = (set: string) => localStorage.getItem(`${DIRTY}:${set}`) !== null;
export const markSaved = (sets: string[]) => sets.forEach((s) => localStorage.removeItem(`${DIRTY}:${s}`));
export { markDirty };

// What is being written into the template right now, one record per handwriting and page: [name, page] (before, only the page, for whichever name stood in the form). A database of its own: no upgrade of the one that holds the handwritings.
const drafts = connect('handschrift-entwurf', 1, (req) => { req.result.createObjectStore('pages'); });
const draft = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => drafts<T>('pages', mode, fn);
const pageKey = (page: number, set?: string) => (set === undefined ? page : [set, page]);
const pagesOf = (set?: string) => (set === undefined ? IDBKeyRange.upperBound(Infinity) : IDBKeyRange.bound([set], [set, Infinity])); // numbers sort before lists
export const saveDraft = (page: number, strokes: number[][], set?: string) => draft('readwrite', (s) => s.put(strokes, pageKey(page, set)));
export const loadDraft = async (pages: number, set?: string) => Promise.all(Array.from({ length: pages }, (_, p) => draft<number[][] | undefined>('readonly', (s) => s.get(pageKey(p, set)))));
export const clearDraft = (set?: string) => draft('readwrite', (s) => s.delete(pagesOf(set)));
/** Handwritings something is begun for. */
export async function draftSets(): Promise<string[]> {
  const keys = await draft('readonly', (s) => s.getAllKeys()), pages = await Promise.all(keys.map((k) => draft<number[][]>('readonly', (s) => s.get(k))));
  return [...new Set(keys.flatMap((k, i) => (Array.isArray(k) && pages[i]?.length ? [k[0] as string] : [])))];
}
/** What is begun goes along to another name; added to what is begun there. from undefined: a draft from before they had names. */
export const moveDraft = (from: string | undefined, to: string) => draft('readwrite', (s) => {
  const all = s.openCursor(pagesOf(from));
  all.onsuccess = () => {
    const c = all.result;
    if (!c) return;
    const key = pageKey(Array.isArray(c.key) ? c.key[1] as number : c.key as number, to), ink = c.value as number[][], there = s.get(key);
    there.onsuccess = () => { s.put([...there.result ?? [], ...ink], key); };
    c.delete(); c.continue();
  };
  return all;
});

/** put() keyed by set + box id: re-importing a page replaces its old samples instead of duplicating them. */
/** gone: sources that are deleted in the same go, so nothing is lost when saving fails or the app is closed in between. */
export const saveMany = async (set: string, vs: Variant[], gone: string[] = []) => { await tx<void>('readwrite', (s) => { for (const src of gone) s.delete([set, src]); for (const v of vs) s.put({ ...v, set }); }); markDirty(set); };
export const remove = async (set: string, src: string) => { await tx<undefined>('readwrite', (s) => s.delete([set, src])); markDirty(set); };
/** Everything the app made up for a handwriting goes, also what is stepping back behind a written sample right now. Written samples stay. add: what takes its place, in the same go, so nothing is lost when there is no room for it. */
export const removeMade = async (set: string, add: Variant[] = []) => {
  await tx<void>('readwrite', (s) => {
    s.index('set').openCursor(set).onsuccess = (ev) => {
      const c = (ev.target as IDBRequest<IDBCursorWithValue | null>).result;
      if (c) { if (isDerived(c.value)) c.delete(); c.continue(); } else for (const v of add) s.put({ ...v, set });
    };
  });
  markDirty(set);
};
export const deleteSet = async (set: string) => {
  await tx<void>('readwrite', (s) => {
    s.index('set').openCursor(set).onsuccess = (ev) => {
      const c = (ev.target as IDBRequest<IDBCursorWithValue | null>).result;
      if (c) { c.delete(); c.continue(); }
    };
  });
  [...PREFS, DIRTY].forEach((p) => localStorage.removeItem(`${p}:${set}`));
};

/** First "name (2)", "name (3)" … not yet taken. */
export function freeName(name: string, taken: string[]) {
  let n = 2;
  while (taken.includes(`${name} (${n})`)) n++;
  return `${name} (${n})`;
}

export async function renameSet(from: string, to: string) {
  to = to.trim();
  if (!to) throw new Error('Der Name darf nicht leer sein.');
  if (to === from) return;
  let taken = false;
  // in one go: nothing half renamed, and nothing lost that a second tab adds meanwhile
  await tx<void>('readwrite', (s) => {
    const n = s.index('set').count(to);
    n.onsuccess = () => {
      if (n.result) { taken = true; return; }
      s.index('set').openCursor(from).onsuccess = (ev) => {
        const c = (ev.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (c) { s.put({ ...c.value, set: to }); c.delete(); c.continue(); }
      };
    };
  });
  if (taken) throw new Error(`„${to}“ gibt es schon. Nimm bitte einen anderen Namen.`);
  for (const p of [...PREFS, DIRTY]) { const v = localStorage.getItem(`${p}:${from}`); localStorage.removeItem(`${p}:${from}`); if (v !== null) setPref(`${p}:${to}`, v); }
}

// Backup file: JSON with base64 bitmaps. One handwriting: { set, variants, prefs } (as before, so old app versions still read it);
// all of them: { sets: [{ set, variants, prefs }] }.
const b64 = (a: Uint8Array) => { let s = ''; for (const c of a) s += String.fromCharCode(c); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pack(set: string) {
  const all = await loadSet(set);
  return { set, variants: all.map(({ prof: _p, ...v }) => ({ ...v, alpha: b64(v.alpha) })), prefs: prefsOf(set) };
}
const asBlob = (o: object) => new Blob([JSON.stringify({ format: 'handschrift', version: 3, ...o })], { type: 'application/json' });

export const exportBackup = async (set: string) => asBlob(await pack(set));
export const exportAll = async (sets: string[]) => asBlob({ sets: await Promise.all(sets.map(pack)) });

const OTHER = 'Nimm ein anderes Backup oder speichere auf dem alten Gerät noch einmal eins.';
const NO_BACKUP = 'Kein gültiges Handschrift-Backup.', WHICH = `${NO_BACKUP} Wähle die Datei, die auf „.handschrift.json“ endet.`;
const bad = (what: string): never => { throw new Error(`Backup beschädigt (${what}). ${OTHER}`); };
/** Finite number within [lo, hi], else the file is refused. */
const num = (x: unknown, lo: number, hi: number, what: string) => (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? x : bad(what));
const MAX_SIDE = 2000;

function cleanAnchor(a: unknown, w: number, h: number, what: string): Variant['entry'] {
  if (a === null || a === undefined) return null;
  const o = a as Record<string, unknown>;
  if (typeof a !== 'object') return bad(what);
  // a joined letter's end may lie a little outside its own bitmap (less than a small letter, 50 px)
  return { x: num(o.x, -40, w + 40, `${what}.x`), y: num(o.y, -40, h + 40, `${what}.y`), dx: num(o.dx, -2, 2, `${what}.dx`), dy: num(o.dy, -2, 2, `${what}.dy`), w: num(o.w, 0, MAX_SIDE, `${what}.w`) };
}

/** Files from other people are untrusted: every field is checked and copied; unknown fields and `prof` are dropped. */
function cleanVariant(raw: unknown): Variant {
  if (typeof raw !== 'object' || raw === null) return bad('Probe');
  const v = raw as Record<string, unknown>;
  if (typeof v.src !== 'string' || !v.src || v.src.length > 200) bad('src');
  if (typeof v.key !== 'string' || !v.key || v.key.length > 40) bad('key');
  if (typeof v.alpha !== 'string') bad('alpha');
  const w = num(v.w, 1, MAX_SIDE, 'w'), h = num(v.h, 1, MAX_SIDE, 'h');
  if (!Number.isInteger(w) || !Number.isInteger(h)) bad('Größe');
  const b = v.alpha as string;
  if (b.length > (w * h * 4) / 3 + 8) bad('Bild'); // before decoding, so a huge string costs no memory
  let alpha: Uint8Array;
  try { alpha = unb64(b); } catch { return bad('Bild'); }
  if (alpha.length !== w * h) bad('Bild');
  const out: Variant = {
    src: v.src as string, key: v.key as string, w, h, alpha,
    // real glyphs can sit above their baseline (dash, quotes): it may lie below the bitmap (or above it: a low comma), so only the sane range is checked
    baseline: num(v.baseline, -MAX_SIDE, 2 * MAX_SIDE, `„${v.key}“ baseline`),
    entry: cleanAnchor(v.entry, w, h, `„${v.key}“ entry`), exit: cleanAnchor(v.exit, w, h, `„${v.key}“ exit`),
    strokeW: num(v.strokeW, 0, MAX_SIDE, `„${v.key}“ strokeW`),
  };
  if (v.connected !== undefined) { if (typeof v.connected !== 'boolean') bad('connected'); out.connected = v.connected as boolean; }
  if (v.cut !== undefined) { if (v.cut !== 'l' && v.cut !== 'r' && v.cut !== 'lr') bad('cut'); out.cut = v.cut as Variant['cut']; }
  if (v.scale !== undefined) out.scale = num(v.scale, 0.2, 5, `„${v.key}“ scale`);
  if (v.ink !== undefined) {
    if (!Array.isArray(v.ink) || !v.ink.length || v.ink.length > 200) return bad('Striche');
    out.ink = v.ink.map((s) => {
      if (!Array.isArray(s?.pts) || !s.pts.length || s.pts.length > 5000) return bad('Striche');
      return { w: num(s.w, 0, MAX_SIDE, 'Striche'), pts: s.pts.map((p: unknown): [number, number] => (Array.isArray(p) ? [num(p[0], -40, w + 40, 'Striche'), num(p[1], -40, h + 40, 'Striche')] : bad('Striche'))) };
    });
  }
  return out;
}

/** Per-set settings from a file: rebuilt from known fields, or null if unusable (the defaults then apply). */
function cleanPref(name: string, text: unknown): string | null {
  if (typeof text !== 'string' || text.length > 200_000) return null;
  try {
    const v = JSON.parse(text);
    if (name === 'cursive') return v === 0 || v === 1 ? text : null;
    if (name === 'more' && v === 0) return text; // further samples were deleted: none are made again
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
    if (name === 'more') return JSON.stringify(Object.fromEntries(Object.entries(v).filter(([k, d]) => k.length <= 2 && Number.isInteger(d))));
    if (name === 'review') return JSON.stringify(Object.fromEntries(Object.entries(v).filter(([k, d]) => k.length <= 40 && (d === 'accept' || d === 'reject'))));
    const ok = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x > 0 && x < 1000;
    if (!ok(v.xh) || !ok(v.lineH) || !ok(v.lines)) return null; // style: TextStyle
    return JSON.stringify({ xh: v.xh, lineH: v.lineH, lines: v.lines, ...(ok(v.wordGap) && { wordGap: v.wordGap }), ...(ok(v.letterGap) && { letterGap: v.letterGap }), ...(ok(v.pages) && { pages: v.pages }), ...(ok(v.margin) && { margin: v.margin }), ...(ok(v.pen) && { pen: v.pen }) });
  } catch { return null; }
}

/** The file as an object, or a sentence that says what is wrong with it. */
async function readBackup(file: File) {
  if (!file.size) throw new Error(`${NO_BACKUP} Die Datei ist leer. ${OTHER}`);
  let text: string;
  try {
    if (file.size > 5e7 && !(await file.slice(0, 200).text()).includes('"handschrift"')) throw new Error(WHICH); // a video picked by mistake would end the app on an iPad
    text = await file.text();
  } catch (e) { throw (e as Error).message === WHICH ? e : new Error('Die Datei ließ sich nicht lesen. Liegt sie in iCloud, öffne sie erst in „Dateien“ und versuch es dann noch einmal.'); }
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(text.slice(0, 200).includes('"handschrift"') ? `${NO_BACKUP} Die Datei ist unvollständig. ${OTHER}` : WHICH); } // the browser's own message is English
  if (data?.format !== 'handschrift') throw new Error(WHICH);
  return data;
}

/** `pick` chooses the name each handwriting is stored under (e.g. to ask on a clash); returning null skips it. `broken`: samples left out because they are damaged. */
export async function importBackup(file: File, pick: (name: string, existing: string[]) => string | null = (n) => n): Promise<{ sets: string[]; count: number; broken: number }> {
  const data = await readBackup(file);
  const entries: { set?: unknown; variants?: unknown; prefs?: unknown }[] = Array.isArray(data.sets) ? data.sets : [data];
  if (entries.length > 100) bad('zu viele Handschriften');
  let broken = 0, first: unknown;
  const parsed = entries.map((e) => {
    if (!Array.isArray(e?.variants)) throw new Error(`${NO_BACKUP} ${OTHER}`);
    // one damaged sample must not cost the whole handwriting
    const vs = e.variants.flatMap((v) => { try { return [cleanVariant(v)]; } catch (err) { broken++; first ??= err; return []; } });
    const name = typeof e.set === 'string' && e.set.trim() ? e.set.trim().slice(0, 100) : DEFAULT_SET;
    return { name, vs, prefs: (e.prefs ?? {}) as Record<string, unknown> };
  }).filter((e) => e.vs.length);
  if (!parsed.length) throw first ?? new Error(`In diesem Backup ist keine Handschrift. ${OTHER}`);
  const before = await listSets(), names = [...before];
  const jobs = parsed.flatMap(({ name, vs, prefs }) => {
    const to = pick(name, names)?.trim();
    if (!to) return [];
    if (!names.includes(to)) names.push(to);
    return [{ to, vs, prefs, added: 0 }];
  });
  // Everything is checked before anything is written, and all of it is written in one go or not at all.
  // Into an existing handwriting the file only adds: samples and settings already there are newer than the backup
  // (re-imported pages, rewritten letters) and are never overwritten.
  if (jobs.length) await tx<void>('readwrite', (s) => {
    const next = (i: number) => {
      const job = jobs[i];
      if (!job) return;
      const keys = s.index('set').getAllKeys(job.to);
      keys.onsuccess = () => {
        const have = new Set((keys.result as [string, string][]).map((k) => k[1]));
        for (const v of job.vs) if (!have.has(v.src)) { have.add(v.src); job.added++; s.put({ ...v, set: job.to }); }
        next(i + 1);
      };
    };
    next(0);
  });
  for (const { to, prefs, added } of jobs) {
    if (added) markDirty(to);
    for (const p of PREFS) {
      const v = cleanPref(p, prefs[p]);
      if (v !== null && !(before.includes(to) && localStorage.getItem(`${p}:${to}`) !== null)) setPref(`${p}:${to}`, v);
    }
  }
  return { sets: jobs.map((j) => j.to), count: jobs.reduce((n, j) => n + j.added, 0), broken };
}
