import { when } from '../verlauf';
import { PROMPT_END } from './prompt';

/** What the worksheet screen remembers of a sheet, as far as the list has to understand it. */
export interface Rest { id?: number; at: number; name: string; sent: boolean; fields: { nr: number; text: string; skip?: boolean; unsure?: boolean }[] }
/** A sheet in "Zuletzt": pic is a small picture (data URL), size the bytes of its files. The id also stands in the prompt, so an answer finds its sheet. */
export interface Entry<K extends Rest> { id: number; size: number; pic?: string; kept: K }
interface Raw { name: string; type: string; data: ArrayBuffer }

export const MAX = 8, BYTES = 100e6; // more could make the browser clear everything of this app, the handwritings too
const FULL = 'Der Speicher auf diesem Gerät ist voll. Dieses Blatt bleibt nur da, solange die App offen ist. Lösch unter „Anderes Blatt“ alte Blätter oder schaff Platz auf dem Gerät.';
const BROKEN = 'Dieses Blatt ließ sich nicht speichern. Es bleibt nur da, solange die App offen ist.';

// ---------- storage: only on this device, a database of its own (no upgrade of the one that holds the handwritings) ----------
let dbp: Promise<IDBDatabase> | null = null;
async function tx<T>(mode: IDBTransactionMode, fn: (list: IDBObjectStore, files: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const open = () => dbp ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('handschrift-blaetter', 1);
    req.onupgradeneeded = () => { req.result.createObjectStore('liste', { keyPath: 'id', autoIncrement: true }); req.result.createObjectStore('dateien'); };
    req.onsuccess = () => { req.result.onclose = () => { dbp = null; }; resolve(req.result); };
    req.onerror = () => reject(req.error);
  }).catch((e) => { dbp = null; throw e; });
  const both = ['liste', 'dateien'];
  let t: IDBTransaction;
  try { t = (await open()).transaction(both, mode); } catch (e) {
    if ((e as Error).name !== 'InvalidStateError') throw e;
    dbp = null; // Safari drops the connection of an app that was in the background, and does not always say so (as in glyphstore/db.ts)
    t = (await open()).transaction(both, mode);
  }
  return new Promise<T>((resolve, reject) => {
    let req: IDBRequest<T>;
    try { req = fn(t.objectStore('liste'), t.objectStore('dateien')); } catch (e) { reject(e); return t.abort(); } // all or nothing
    t.oncomplete = () => resolve(req.result);
    t.onerror = t.onabort = () => { if (t.error?.name === 'UnknownError') dbp = null; reject(t.error ?? req.error); };
  });
}

/** Last used first. */
export const list = async <K extends Rest>() => (await tx<Entry<K>[]>('readonly', (l) => l.getAll())).sort((a, b) => b.kept.at - a.kept.at);
export const filesOf = async (id: number) => ((await tx<Raw[] | undefined>('readonly', (_, f) => f.get(id))) ?? []).map((r) => new File([r.data], r.name, { type: r.type }));
/** Only what is still in the list: a late picture must not bring a deleted sheet back. */
export const update = <K extends Rest>(id: number, part: Partial<Entry<K>>) => tx<unknown>('readwrite', (l) => { const r = l.get(id); r.onsuccess = () => { if (r.result) l.put({ ...r.result, ...part }); }; return r; });
const drop = (id: number) => tx<undefined>('readwrite', (l, f) => { f.delete(id); return l.delete(id); });

export type State = 'wartet' | 'fertig' | 'teils' | 'neu';
const filled = (k: Rest) => k.fields.filter((f) => f.text || f.skip || f.unsure).length;
export const stateOf = (k: Rest): State => { const n = filled(k); return n ? (n === k.fields.length ? 'fertig' : 'teils') : k.sent ? 'wartet' : 'neu'; };
export const stateText = (k: Rest) => ({ wartet: 'wartet auf Antwort', fertig: 'fertig', teils: `${filled(k)} von ${k.fields.length} ausgefüllt`, neu: 'angefangen' })[stateOf(k)];

/** The sheet that goes first when room is needed: the oldest finished one, then one just begun, then one partly filled. One waiting for its answer never goes. */
export function victim<K extends Rest>(all: Entry<K>[]): Entry<K> | undefined {
  const rank = { fertig: 0, neu: 1, teils: 2, wartet: 3 };
  return all.filter((e) => stateOf(e.kept) !== 'wartet').sort((a, b) => rank[stateOf(a.kept)] - rank[stateOf(b.kept)] || a.kept.at - b.kept.at)[0];
}

/** Puts a sheet with its files into the list (old: in its place) and makes room for it. Others only go in the same step in which it is stored: when it does not fit, all of them are still there. Throws a sentence for the user. */
export async function add<K extends Rest>(kept: K, files: File[], old?: Pick<Entry<K>, 'id' | 'pic'>): Promise<number> {
  try {
    const raw: Raw[] = await Promise.all(files.map(async (f) => ({ name: f.name, type: f.type, data: await f.arrayBuffer() }))), size = raw.reduce((n, r) => n + r.data.byteLength, 0);
    const all = (await list<K>()).filter((e) => e.id !== old?.id), gone: number[] = [], counts = (n: number) => (n > BYTES ? 0 : n); // one that is too big by itself does not push the others out, that would not help
    for (;;) {
      const out = victim(all), much = all.length >= MAX || all.reduce((n, e) => n + counts(e.size), counts(size)) > BYTES;
      if (!much || !out) try {
        return await tx<IDBValidKey>('readwrite', (l, f) => { const r = l.put({ ...old, size, kept }); r.onsuccess = () => { f.put(raw, r.result); for (const id of gone) { l.delete(id); f.delete(id); } }; return r; }) as number;
      } catch (e) { if (!out || (e as Error | null)?.name !== 'QuotaExceededError') throw e; }
      gone.push(out!.id);
      all.splice(all.indexOf(out!), 1);
    }
  } catch (e) { throw new Error((e as Error | null)?.name === 'QuotaExceededError' ? FULL : BROKEN); }
}

/** The files of the one sheet that versions before "Zuletzt" kept in a cache. */
export async function oldFiles(cache: string, k: { name: string; type?: string; files?: { name: string; type: string }[] }): Promise<File[]> {
  if (!('caches' in globalThis)) return [];
  const c = await caches.open(cache), got = await Promise.all((k.files ?? [{ name: k.name, type: k.type ?? '' }]).map(async ({ name, type }, i) => { const r = await c.match(`./${cache}${i ? `-${i}` : ''}`); return r && new File([await r.blob()], name, { type }); }));
  return got.filter((f) => !!f);
}

// ---------- which sheet does an answer belong to? ----------
const NAME = /\bARBEITSBLATT\W{1,4}(\d+)/g;
/** The AI repeats this line, and with it the number of the sheet. 0: not in the list. */
export const mark = (prompt: string, id: number) => prompt.replace('ARBEITSBLATT 1\n', `ARBEITSBLATT ${id}\n`);

/** Another sheet the answer is for, or null: it is for the open one. sure: the answer names a waiting sheet; otherwise the user has to say. */
export function sheetFor<K extends Rest>(raw: string, nrs: number[], here: { id: number; fields: { nr: number }[] }, all: Entry<K>[]): { entry: Entry<K>; sure: boolean } | null {
  const said = Number([...raw.slice(raw.lastIndexOf(PROMPT_END) + 1).matchAll(NAME)].pop()?.[1] ?? 0), others = all.filter((e) => e.id !== here.id);
  const fit = (fs: { nr: number }[]) => { const have = new Set(fs.map((f) => f.nr)), both = nrs.filter((n) => have.has(n)).length; return both / (have.size + nrs.length - both || 1); };
  if (said && said === here.id) return null;
  const named = others.find((e) => e.id === said && fit(e.kept.fields) > 0);
  if (named) return { entry: named, sure: stateOf(named.kept) === 'wartet' };
  if (fit(here.fields) === 1) return null;
  const exact = others.find((e) => stateOf(e.kept) === 'wartet' && fit(e.kept.fields) === 1);
  return exact ? { entry: exact, sure: false } : null;
}

// ---------- pictures and names ----------
/** The first page with its answers, small. */
export async function thumb(s: { w: number; h: number; picture: Blob }, fields: { x: number; y: number; ink?: { strokes: { pts: [number, number][]; w: number }[] } }[], ink: string): Promise<string> {
  const b = await createImageBitmap(s.picture), c = document.createElement('canvas'), ctx = c.getContext('2d')!, k = 150 / s.w;
  c.width = 150; c.height = Math.round(k * s.h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(b, 0, 0, c.width, c.height); b.close();
  ctx.strokeStyle = ink; ctx.lineCap = ctx.lineJoin = 'round';
  for (const f of fields) for (const q of f.ink?.strokes ?? []) {
    ctx.lineWidth = Math.max(0.8, q.w * k);
    ctx.beginPath(); q.pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo']((f.x + x) * k, (f.y + y) * k)); ctx.stroke();
  }
  return c.toDataURL('image/jpeg', 0.8);
}
/** A camera's file name says nothing: "IMG_0412.HEIC" is a photo. */
export const nameOf = (file: string) => { const n = file.replace(/\.[^.]+$/, ''); return /^(?:img|image|bild|foto|photo|dsc[fn]?|pxl|scan)?[\W_\d]*$/i.test(n) ? 'Foto' : n; };

// ---------- "Zuletzt" in the start step ----------
const mk = <T extends keyof HTMLElementTagNameMap>(tag: T, props: Partial<HTMLElementTagNameMap[T]> = {}, ...kids: (Node | string)[]) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };

/** open: a sheet was tapped. draw: the list looks different now. */
export function recent<K extends Rest>(open: (e: Entry<K>) => void, draw: () => void, toast: (msg: string) => void) {
  let all: Entry<K>[] = [], gone: { entry: Entry<K>; files: File[]; at: number } | null = null, timer = 0;
  const load = async () => { all = await list<K>().catch(() => []); draw(); };
  const forget = () => { clearTimeout(timer); gone = null; };
  async function remove(entry: Entry<K>) {
    try {
      const files = await filesOf(entry.id);
      await drop(entry.id);
      forget();
      gone = { entry, files, at: all.indexOf(entry) };
    } catch { return toast('Das Blatt ließ sich nicht löschen. Versuch es noch einmal.'); }
    timer = window.setTimeout(() => { forget(); draw(); }, 8000);
    await load();
    document.querySelector<HTMLElement>('.ws-gone button')?.focus({ preventScroll: true });
  }
  async function back() {
    if (!gone) return;
    const { entry, files } = gone;
    forget();
    await add(entry.kept, files, entry).catch(() => toast('Das Blatt ließ sich nicht zurückholen, der Speicher ist voll.'));
    await load();
  }
  const row = (e: Entry<K>) => {
    const name = nameOf(e.kept.name), state = stateOf(e.kept);
    const del = mk('button', { type: 'button', className: 'ws-del', onclick: () => void remove(e) });
    del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>';
    del.setAttribute('aria-label', `${name} löschen`);
    return mk('li', {}, mk('button', { type: 'button', className: 'ws-sheet', onclick: () => open(e) }, e.pic ? mk('img', { src: e.pic, alt: '' }) : mk('i'),
      mk('span', {}, mk('b', { textContent: name }), mk('span', { className: state, textContent: `${stateText(e.kept)} · ${when(e.kept.at, Date.now())}` }))), del);
  };
  return {
    load, get all() { return all; },
    view(): HTMLElement[] {
      if (!all.length && !gone) return [];
      const rows = all.map(row);
      if (gone) {
        const say = mk('span', { textContent: `„${nameOf(gone.entry.kept.name)}“ gelöscht.` });
        say.setAttribute('role', 'status');
        rows.splice(gone.at, 0, mk('li', { className: 'ws-gone' }, say, mk('button', { type: 'button', className: 'link', textContent: 'Rückgängig', onclick: () => void back() })));
      }
      return [mk('h3', { textContent: 'Zuletzt' }), mk('ul', { className: 'ws-recent' }, ...rows)];
    },
  };
}
