import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { add, BYTES, filesOf, list, mark, MAX, nameOf, oldFiles, sheetFor, stateText, update, victim, type Entry, type Rest } from '../src/sheet/ablage';
import { parseAnswers } from '../src/sheet/answers';
import { sheetPrompt } from '../src/sheet/prompt';

const sheet = (name: string, at: number, texts: string[], sent = false): Rest => ({ name, at, sent, fields: texts.map((text, i) => ({ nr: i + 1, text })) });
const pdf = (s = 'x') => new File([s], 'a.pdf', { type: 'application/pdf' });
const names = async () => (await list()).map((e) => e.kept.name);
const entry = (id: number, kept: Rest): Entry<Rest> => ({ id, size: 1, kept });
const nrs = (t: string) => [...parseAnswers(t).texts.keys()];

beforeEach(async () => {
  await list();
  await new Promise<void>((ok) => { const r = indexedDB.open('handschrift-blaetter'); r.onsuccess = () => { const t = r.result.transaction(['liste', 'dateien'], 'readwrite'); t.objectStore('liste').clear(); t.objectStore('dateien').clear(); t.oncomplete = () => { r.result.close(); ok(); }; }; });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('gives a sheet back as it was: files, step, answers', async () => {
  const kept = { ...sheet('Bio.pdf', 5, ['Zelle', '']), step: 3, files: 2 }, id = await add(kept, [pdf('eins'), new File(['zwei'], 'b.jpg', { type: 'image/jpeg' })]);
  const [e] = await list<typeof kept>(), fs = await filesOf(id);
  expect(e).toMatchObject({ id, size: 8, kept });
  expect(fs.map((f) => [f.name, f.type])).toEqual([['a.pdf', 'application/pdf'], ['b.jpg', 'image/jpeg']]);
  expect(await fs[1].text()).toBe('zwei');
  await update(id, { pic: 'data:,' });
  expect((await list())[0]).toMatchObject({ pic: 'data:,', kept });
});

it('a late change does not bring a deleted sheet back', async () => {
  await update(99, { pic: 'data:,' });
  expect(await list()).toEqual([]);
});

it('keeps eight: the oldest finished one goes first, never one that waits', async () => {
  await add(sheet('wartet', 1, ['', ''], true), [pdf()]);
  await add(sheet('angefangen', 2, ['', '']), [pdf()]);
  await add(sheet('fertig alt', 3, ['a', 'b'], true), [pdf()]);
  await add(sheet('fertig neu', 4, ['a', 'b'], true), [pdf()]);
  for (let i = 5; i <= MAX + 1; i++) await add(sheet(`w${i}`, i, [''], true), [pdf()]);
  expect(await names()).toHaveLength(MAX);
  expect(await names()).not.toContain('fertig alt');
  for (let i = 20; i < 23; i++) await add(sheet(`w${i}`, i, [''], true), [pdf()]);
  expect(await names()).toEqual(['w22', 'w21', 'w20', 'w9', 'w8', 'w7', 'w6', 'w5', 'wartet']); // nine that wait: all stay
  expect(victim(await list())).toBeUndefined();
});

it('a page added later: the same sheet with more files, and no other one has to go for it', async () => {
  const id = await add(sheet('Bio', 1, ['a']), [pdf('eins')]);
  for (let i = 2; i <= MAX; i++) await add(sheet(`w${i}`, i, ['a']), [pdf()]);
  expect(await add(sheet('Bio', 20, ['a', '']), [pdf('eins'), pdf('zwei')], { id })).toBe(id);
  const all = await list();
  expect(all).toHaveLength(MAX);
  expect(all[0]).toMatchObject({ id, size: 8, kept: { name: 'Bio', fields: [{ nr: 1 }, { nr: 2 }] } });
  expect(await filesOf(id)).toHaveLength(2);
});

it('big files make room too', async () => {
  await add(sheet('groß', 1, ['a']), [pdf()]);
  const [e] = await list();
  await update(e.id, { size: BYTES });
  await add(sheet('neu', 2, ['']), [pdf()]);
  expect(await names()).toEqual(['neu']);
});

it('a full storage: finished sheets go, and if only waiting ones are left it says so', async () => {
  await add(sheet('fertig', 1, ['a']), [pdf()]);
  await add(sheet('wartet', 2, [''], true), [pdf()]);
  const put = IDBObjectStore.prototype.put;
  let fails = 1;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...a) { if (fails-- > 0) throw new DOMException('voll', 'QuotaExceededError'); return put.apply(this, a); });
  await add(sheet('neu', 3, [''], true), [pdf()]);
  expect(await names()).toEqual(['neu', 'wartet']);
  fails = 9;
  await expect(add(sheet('noch eins', 4, ['']), [pdf()])).rejects.toThrow(/Speicher auf diesem Gerät ist voll/);
  expect(await names()).toEqual(['neu', 'wartet']);
});

it('says how far a sheet is', () => {
  expect(stateText(sheet('', 0, ['', '']))).toBe('angefangen');
  expect(stateText(sheet('', 0, ['', ''], true))).toBe('wartet auf Antwort');
  expect(stateText(sheet('', 0, ['a', ''], true))).toBe('1 von 2 ausgefüllt');
  expect(stateText({ ...sheet('', 0, []), fields: [{ nr: 1, text: 'a' }, { nr: 2, text: '', skip: true }] })).toBe('fertig');
  expect(['IMG_0412.HEIC', 'image.jpg', 'Foto 3.png', 'Bildung.pdf', 'Mathe 7b.pdf'].map(nameOf)).toEqual(['Foto', 'Foto', 'Foto', 'Bildung', 'Mathe 7b']);
});

it('the number of the sheet stands in the prompt, and an answer with it finds its sheet', () => {
  const ask = mark(sheetPrompt([{ nr: 1, page: 1, room: '1 Zeile' }]), 12);
  expect(ask).toContain('ARBEITSBLATT 12\n');
  const here = entry(13, sheet('offen', 2, ['', ''], true)), bio = entry(12, sheet('Bio', 1, ['', ''], true)), all = [here, bio], of = (t: string, a = all) => sheetFor(t, nrs(t), { id: 13, fields: here.kept.fields }, a);
  expect(of('ARBEITSBLATT 12\n1| a\n2| b\nENDE')).toEqual({ entry: bio, sure: true });
  expect(of('ARBEITSBLATT 12 1| a 2| b ENDE')?.entry).toBe(bio);
  expect(of(`${ask}\nARBEITSBLATT 13\n1| a\n2| b\nENDE`)).toBeNull(); // the whole chat: the prompt's own line does not count
  expect(of('ARBEITSBLATT 13\n1| a\nENDE')).toBeNull();
  expect(of('ARBEITSBLATT 1\n1| a\n2| b\nENDE')).toBeNull(); // sent by an older version
  const done = entry(12, sheet('Bio', 1, ['a', 'b'], true));
  expect(of('ARBEITSBLATT 12\n1| a\n2| b\nENDE', [here, done])).toEqual({ entry: done, sure: false }); // has its answers already: ask
});

it('without that number it asks only when another waiting sheet fits and this one does not', () => {
  const here = { id: 1, fields: sheet('', 0, ['', '', '']).fields }, two = entry(2, sheet('zwei', 1, ['', ''], true)), t = '1| a\n2| b';
  expect(sheetFor(t, nrs(t), here, [two])).toEqual({ entry: two, sure: false });
  expect(sheetFor(`${t}\n3| c`, [1, 2, 3], here, [two])).toBeNull();
  expect(sheetFor(t, nrs(t), here, [entry(2, sheet('zwei', 1, ['a', 'b'], true))])).toBeNull();
  expect(sheetFor('Hallo', [], here, [two])).toBeNull();
});

it('finds the file of the one sheet an older version kept', async () => {
  const kept: Record<string, Response> = { './blatt-wartet': new Response('alt') };
  vi.stubGlobal('caches', { open: async () => ({ match: async (k: string) => kept[k] }) });
  const [f, more] = await oldFiles('blatt-wartet', { name: 'Alt.pdf', type: 'application/pdf' });
  expect([f.name, f.type, await f.text(), more]).toEqual(['Alt.pdf', 'application/pdf', 'alt', undefined]);
});
