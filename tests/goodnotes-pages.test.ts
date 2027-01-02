import { createHash } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { goodnotesFile } from '../src/export/goodnotes';
import { fields, readGoodnotes, unzip, type Field } from './gn-reader';

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); vi.resetModules(); });

const line = (x: number, y: number, len: number) => ({ p: [[x, y], [x + len / 3, y - 3], [x + (2 * len) / 3, y + 3], [x + len, y]] as [number, number][], w0: 0.354, w1: 0.354 });
const page = (...lens: number[]) => ({ glyphs: [], missing: [], lines: [], marks: [], connectors: lens.map((l, i) => line(20, 30 + 10 * i, l)) }) as never;

it('writes one page exactly as before the multi-page files', async () => {
  vi.resetModules(); // the stroke counter starts anew
  vi.useFakeTimers({ now: 1_800_000_000_000, toFake: ['Date'] });
  vi.spyOn(crypto, 'randomUUID').mockReturnValue('01234567-89ab-4cde-8f01-23456789abcd');
  vi.spyOn(Math, 'random').mockReturnValue(0.25);
  const { goodnotesFile: fresh } = await import('../src/export/goodnotes');
  const file = await fresh(page(30, 60), () => null as never, '#203040', new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), '#c02010', 1, 'narrow');
  const hash = createHash('sha256');
  for (const [name, data] of unzip(file)) hash.update(name).update(data); // names, their order and every byte; not the deflate stream, which depends on Node's zlib
  expect(hash.digest('hex')).toBe('1111456e9c8a19632eb53fbba4cdccf08696538293c9c8b543455d8e8227fdac'); // strokes 0.354 mm wide, straight pieces as curves with the control in their middle
});

const big = (u: string) => BigInt('0x' + u.replace(/-/g, ''));
const sub = (fs: Field[], f: number) => fields(fs.find((x) => x[0] === f)![2] as Uint8Array);
const str = (fs: Field[], f: number) => new TextDecoder().decode(fs.find((x) => x[0] === f)![2] as Uint8Array);

it('writes several pages into one file, built like the two-page file GoodNotes wrote (record.goodnotes)', async () => {
  const N = 12, thumb = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const gn = readGoodnotes(await goodnotesFile(Array.from({ length: N }, (_, i) => page(...Array(i + 1).fill(30))), () => null as never, '#203040', thumb, '#203040', 0, 'squared'));
  const kind = (k: number) => gn.events.filter((e) => e.kind === k), pages = kind(54);

  // page count, in every place that lists pages
  expect([gn.notes.length, pages.length, kind(102).length]).toEqual([N, N, N]);
  expect([...gn.files.keys()].filter((k) => k.startsWith('notes/'))).toEqual(gn.notes.map((n) => `notes/${n.id}`));
  for (const e of [...gn.notes, ...gn.attachments, ...gn.search]) expect(gn.files.has(e.path)).toBe(true);
  // order: page i has i + 1 strokes; GoodNotes sorts by the order key, as text
  expect(gn.notes.map((n) => gn.strokes(n.path).length)).toEqual(Array.from({ length: N }, (_, i) => i + 1));
  const keys = pages.map((e) => str(sub(e.body, 4), 1));
  expect([...new Set(keys)].sort()).toEqual(keys);
  for (const k of keys) expect(k).toMatch(/^[0-9A-Za-z]{5}$/); // five characters, like the real ones
  // pairs: the ink's id is the page's id + 1, for each page
  pages.forEach((e, i) => {
    expect(big(gn.notes[i].id)).toBe(big(e.id) + 1n);
    expect(gn.text(e, 2)).toBe(e.id);
    expect([kind(102)[i].id, gn.text(kind(102)[i], 1)]).toEqual([gn.notes[i].id, gn.notes[i].id]);
  });
  // one paper and one attachment for all pages, everything in the same document
  expect([kind(2).length, kind(6).length, gn.attachments.length, kind(30).length]).toEqual([1, 1, 1, 1]);
  for (const e of pages) { expect(str(sub(e.body, 3), 1)).toBe(kind(2)[0].id); expect(gn.text(e, 1)).toBe(kind(30)[0].id); }
  for (const e of kind(102)) expect(gn.text(e, 16)).toBe(kind(30)[0].id);
  expect(gn.text(kind(10)[0], 2)).toBe(pages[0].id); // opens on page 1
  expect(gn.files.get('thumbnail.jpg')).toEqual(thumb);
  // added events have the fields of the template's own
  for (const e of [...pages, ...kind(102)]) expect(e.body.map((f) => f.slice(0, 2))).toEqual((e.kind === 54 ? pages : kind(102))[0].body.map((f) => f.slice(0, 2)));

  // ids: pages, strokes and events are all different; the log's running number only goes up
  const own = [...gn.notes.map((n) => n.id), ...pages.map((e) => e.id), ...gn.notes.flatMap((n) => gn.strokes(n.path).map((s) => s.id)), ...gn.events.map((e) => gn.text(e, 11))];
  expect(new Set(own).size).toBe(own.length);
  const seq = gn.events.map((e) => gn.num(e, { 6: 15, 2: 16, 104: 18 }[e.kind] ?? 14));
  expect(seq).toEqual([...new Set(seq)].sort((a, b) => a - b));
});

it('treats a list with one page like the page itself, and gives every file ids of its own', async () => {
  const make = async (p: never) => readGoodnotes(await goodnotesFile(p, () => null as never, '#203040'));
  const [one, list, two, again] = [await make(page(30)), await make([page(30)] as never), await make([page(30), page(40)] as never), await make([page(30), page(40)] as never)];
  expect([...list.files].map(([n, b]) => [n.replace(/[0-9A-F-]{36}/, ''), n.startsWith('notes/') ? 0 : b.length])).toEqual([...one.files].map(([n, b]) => [n.replace(/[0-9A-F-]{36}/, ''), n.startsWith('notes/') ? 0 : b.length]));
  expect(list.events.map((e) => e.kind)).toEqual(one.events.map((e) => e.kind));
  const ids = (g: typeof two) => [...g.notes, ...g.attachments, ...g.events].map((x) => x.id);
  expect(ids(two).filter((u) => ids(again).includes(u))).toEqual([]);
});
