import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { exportBackup, importBackup, loadSet, saveMany } from '../src/glyphstore/db';
import type { Variant } from '../src/glyphstore/types';
import { makeMore, readDone, wanting } from '../src/glyphstore/varianten';
import { MORE, isDerived, settle } from '../src/scan/derive';
import { analyze } from '../src/segmentation/analyze';

const store = new Map<string, string>();
beforeAll(() => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; },
  } });
});

/** Drawn with a round 5 px pen; px, y from the baseline, x-height 50. */
function pen(key: string, nr: number, lines: number[][][]): Variant {
  const w = 100, h = 170, B = 120, alpha = new Uint8Array(w * h);
  for (const l of lines) for (let k = 0; k < l.length; k++) {
    const [ax, ay] = l[Math.max(0, k - 1)], [bx, by] = l[k], dx = bx - ax, dy = by - ay;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - B - ay) * dy) / (dx * dx + dy * dy || 1)));
      alpha[y * w + x] = Math.max(alpha[y * w + x], 255 * Math.max(0, Math.min(1, 3 - Math.hypot(x - ax - t * dx, y - B - ay - t * dy))));
    }
  }
  return { src: `box:${key}:${nr}`, key, w, h, alpha, baseline: B, ...analyze(alpha, w, h, B) };
}
const E = [[22, -25], [40, -26], [58, -28], [56, -42], [46, -50], [32, -47], [22, -34], [21, -18], [28, -4], [42, 0], [60, -8]];
const N = [[20, -50], [20, 0], [22, -35], [32, -46], [42, -50], [54, -44], [59, -32], [60, 0]], ONE = [[20, -62], [40, -85], [40, 0]];
const hand = () => [pen('e', 0, [E]), pen('n', 0, [N]), pen('n', 1, [N]), pen('1', 0, [ONE]), pen('α', 0, [E]), pen('+', 0, [[[20, -25], [60, -25]], [[40, -45], [40, -5]]])];
const go = async () => true, srcs = (vs: { src: string }[]) => vs.map((v) => v.src);

describe('Varianten von selbst', () => {
  it('füllt Buchstaben und Ziffern auf drei auf, sonst nichts, und rührt Geschriebenes nicht an', async () => {
    const raw = hand(), before = raw.map((v) => Uint8Array.from(v.alpha)), made = (await makeMore(raw, {}, go))!;
    expect(srcs(made.add).sort()).toEqual([`${MORE}1:0`, `${MORE}1:1`, `${MORE}e:0`, `${MORE}e:1`, `${MORE}n:0`]);
    expect(made.gone.every((s) => s.startsWith(MORE))).toBe(true);
    raw.forEach((v, i) => expect(v.alpha).toEqual(before[i]));
    expect(settle([...raw, ...made.add])).toHaveLength(raw.length + 5);
    expect(await makeMore([...raw, ...made.add], made.done, go)).toBeNull(); // once
  });

  it('kommt nach dem Löschen nicht wieder, weder einzeln noch alle', async () => {
    const raw = hand(), { add, done } = (await makeMore(raw, {}, go))!;
    expect(wanting([...raw, ...add.slice(1)], done)).toEqual([]);
    expect(wanting(raw, done)).toEqual([]);
    expect(wanting(raw, 0)).toEqual([]);
    expect(readDone('0')).toBe(0);
    expect(readDone(null)).toEqual({});
    expect(readDone('kaputt')).toEqual({});
  });

  it('merkt sich per Knopf erzeugte, ohne sie zu ersetzen', async () => {
    const raw = hand(), old = { ...pen('e', 9, [E]), src: `${MORE}e:0` }, made = (await makeMore([...raw, old], {}, go))!;
    expect(srcs(made.add).some((s) => s.startsWith(`${MORE}e`))).toBe(false);
    expect(made.gone.some((s) => s.startsWith(`${MORE}e`))).toBe(false);
    expect(wanting(raw, made.done)).toEqual([]);
  });

  it('macht sie neu, wenn der Buchstabe neu geschrieben wurde, und weicht weiteren eigenen', async () => {
    const raw = hand(), { add, done } = (await makeMore(raw, {}, go))!, other = pen('e', 0, [E.map(([x, y]) => [x + (y < -30 ? 6 : 0), y])]);
    const again = (await makeMore([other, ...raw.slice(1), ...add], done, go))!;
    expect([...new Set(again.add.map((v) => v.key))]).toEqual(['e']);
    expect(again.gone).toEqual([`${MORE}e:0`, `${MORE}e:1`]);
    const e = (own: number) => settle([...Array.from({ length: own }, (_, i) => pen('e', i, [E])), ...add.filter((v) => v.key === 'e')]).filter(isDerived).length;
    expect([0, 1, 2, 3].map(e)).toEqual([0, 2, 1, 0]);
  });

  it('hört auf, sobald sich etwas ändert, und gibt dann nichts zum Speichern her', async () => {
    let n = 0;
    expect(await makeMore(hand(), {}, async () => ++n < 3)).toBeNull();
    expect(n).toBe(3);
  });

  it('reist mit der Sicherung, auch dass alle gelöscht wurden', async () => {
    const raw = hand(), { add, gone, done } = (await makeMore(raw, {}, go))!;
    await saveMany('M', raw); await saveMany('M', add, gone);
    expect(await loadSet('M')).toHaveLength(raw.length + 5);
    for (const text of [JSON.stringify(done), '0']) {
      store.set('more:M', text);
      const file = new File([await exportBackup('M')], 'm.json');
      store.delete('more:N');
      await importBackup(file, () => 'N');
      expect(store.get('more:N')).toBe(text);
    }
  });
});
