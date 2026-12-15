import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { clearDraft, loadDraft, saveDraft } from '../src/glyphstore/db';
import { QUICK_KEYS, TEMPLATE_PAGES, quickBoxes } from '../src/template/layout';

it('the quick start asks for every basic character once and skips the ones already there', () => {
  const all = quickBoxes(new Set());
  expect(all.map((b) => b.key)).toEqual(QUICK_KEYS);
  expect(new Set(QUICK_KEYS).size).toBe(QUICK_KEYS.length);
  for (const b of all) expect(TEMPLATE_PAGES[b.page]).toContain(b);
  expect(quickBoxes(new Set(QUICK_KEYS.filter((k) => k !== 'ß'))).map((b) => b.key)).toEqual(['ß']);
});

it('keeps what was written page by page until it is cleared', async () => {
  await saveDraft(1, [[1, 2, 3]]);
  await saveDraft(1, [[1, 2, 3], [4, 5, 6]]);
  expect(await loadDraft(3)).toEqual([undefined, [[1, 2, 3], [4, 5, 6]], undefined]);
  await clearDraft();
  expect(await loadDraft(3)).toEqual([undefined, undefined, undefined]);
});
