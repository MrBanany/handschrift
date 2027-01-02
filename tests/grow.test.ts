import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { exportBackup, importBackup, loadSet, removeMade, saveMany } from '../src/glyphstore/db';
import { better, grow, hand } from '../src/glyphstore/grow';
import type { Variant } from '../src/glyphstore/types';
import { MORE, isDerived, settle } from '../src/scan/derive';
import { analyze } from '../src/segmentation/analyze';

const store = new Map<string, string>();
beforeAll(() => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; },
  } });
});

/** A sample drawn with a round 5 px pen; points in px, y from the baseline (up is negative), x-height 50. lean: dx per px up. */
function pen(key: string, nr: number, lines: number[][][], lean = 0): Variant {
  const w = 140, h = 220, B = 150, alpha = new Uint8Array(w * h);
  for (const l of lines.map((s) => s.map(([x, y]) => [x - y * lean, y]))) for (let k = 0; k < l.length; k++) {
    const [ax, ay] = l[Math.max(0, k - 1)], [bx, by] = l[k], dx = bx - ax, dy = by - ay;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - B - ay) * dy) / (dx * dx + dy * dy || 1)));
      alpha[y * w + x] = Math.max(alpha[y * w + x], 255 * Math.max(0, Math.min(1, 3 - Math.hypot(x - ax - t * dx, y - B - ay - t * dy))));
    }
  }
  return { src: `scan:t:${key}:${nr}`, key, w, h, alpha, baseline: B, ...analyze(alpha, w, h, B) };
}
const A = [[60, -48], [30, -48], [20, -20], [35, 0], [60, -20], [60, -48], [62, -5], [80, -2]], E = [[22, -25], [58, -27], [50, -48], [28, -45], [20, -20], [35, 0], [60, -8]];
const N = [[20, -50], [20, 0], [22, -35], [40, -50], [58, -38], [60, 0]], L = [[30, -95], [30, 0]], H = [[20, -95], [20, 0], [22, -35], [40, -50], [58, -38], [60, 0]];
const set = (lean = 0) => [pen('a', 0, [A], lean), pen('a', 1, [A], lean), pen('e', 0, [E], lean), pen('n', 0, [N], lean), pen('n', 1, [N], lean), pen('n', 2, [N], lean), pen('l', 0, [L], lean), pen('h', 0, [H], lean), pen('.', 0, [[[30, -3]]])];
const ink = (v: Variant) => v.alpha.reduce((n, a) => n + (a >= 128 ? 1 : 0), 0);
const top = (v: Variant) => v.baseline - Math.floor(v.alpha.findIndex((a) => a >= 128) / v.w);

describe('Aus der Handschrift erzeugen', () => {
  it('misst Höhe, Neigung und Strichdicke der Hand', () => {
    const up = hand(set()), right = hand(set(0.25));
    expect(up.xh).toBeGreaterThan(45); expect(up.xh).toBeLessThan(56);
    expect(Math.abs(up.slant)).toBeLessThan(0.03);
    expect(right.slant).toBeGreaterThan(0.2); expect(right.slant).toBeLessThan(0.3);
    expect(up.pen).toBeGreaterThan(4); expect(up.pen).toBeLessThan(7);
  });

  it('erzeugt fehlende Zeichen, alle markiert, und erfindet keinen Buchstaben', () => {
    const real = set(), before = real.map((v) => Uint8Array.from(v.alpha)), made = grow(real);
    expect(made.every(isDerived)).toBe(true);
    real.forEach((v, i) => expect(v.alpha).toEqual(before[i])); // written samples are only read
    const keys = new Set(made.map((v) => v.key)), own = new Set(real.map((v) => v.key));
    for (const k of 'éèêñ()?!:+=≈√') expect(keys.has(k), k).toBe(true);
    for (const k of 'αβγπσφΔΣΩ∀∇§') expect(keys.has(k), k).toBe(false); // drawn when a text has them, not stored
    for (const k of keys) if (/^[a-zA-Z]$/.test(k)) expect(own.has(k), k).toBe(true);
    expect(keys.has('ç')).toBe(false); // no c written: nothing to put the hook on
    expect(keys.has('.')).toBe(false); // written by the hand itself
    const e = real.find((v) => v.key === 'e')!, accented = made.find((v) => v.key === 'é')!;
    expect(top(accented)).toBeGreaterThan(top(e) + 10);
    expect(ink(accented)).toBeGreaterThan(ink(e) + 40);
    const plus = made.find((v) => v.key === '+')!;
    expect(top(plus)).toBeGreaterThan(35); expect(top(plus)).toBeLessThan(70); // as tall as the hand's small letters
    expect(made.filter((v) => v.key === '+')[1].alpha).not.toEqual(plus.alpha);
  });

  it('schreibt Zeichen so schräg wie die Hand', () => {
    const lambda = (lean: number) => grow(set(lean)).find((v) => v.key === '|')!, mid = (v: Variant, rows: number[]) => { let s = 0, n = 0; for (const y of rows) for (let x = 0; x < v.w; x++) if (v.alpha[y * v.w + x] >= 128) { s += x; n++; } return s / n; };
    const lean = (v: Variant) => mid(v, [8, 9, 10]) - mid(v, [v.h - 10, v.h - 9, v.h - 8]);
    expect(lean(lambda(0.25)) - lean(lambda(0))).toBeGreaterThan(15);
  });

  it('macht weitere Varianten nur zu wenigen Mustern: anders, aber gleich groß', () => {
    const real = set(), more = grow(real).filter((v) => v.src.startsWith(MORE));
    expect(more.filter((v) => v.key === 'a')).toHaveLength(1);
    expect(more.filter((v) => v.key === 'e')).toHaveLength(2);
    expect(more.filter((v) => v.key === 'n')).toHaveLength(0); // three written ones are enough
    const e = real.find((v) => v.key === 'e')!, [e1, e2] = more.filter((v) => v.key === 'e');
    for (const v of [e1, e2]) {
      expect(Math.abs(top(v) - top(e))).toBeLessThan(6);
      expect(ink(v) / ink(e)).toBeGreaterThan(0.75); expect(ink(v) / ink(e)).toBeLessThan(1.3);
      expect(v.exit).not.toBeNull();
    }
    expect(e1.alpha).not.toEqual(e2.alpha);
    expect(better(e, 0, hand(real))!.alpha).toEqual(e1.alpha); // the same again on the next run
  });

  it('weicht echten Mustern', () => {
    const v = (src: string, key: string) => ({ src, key }), srcs = (l: { src: string }[]) => l.map((x) => x.src);
    const more = v(`${MORE}e:0`, 'e'), plus = v('derived:+:0', '+');
    expect(srcs(settle([v('a', 'e'), more, plus]))).toEqual(['a', `${MORE}e:0`, 'derived:+:0']);
    expect(srcs(settle([v('a', 'e'), v('b', 'e'), v('c', 'e'), more]))).toEqual(['a', 'b', 'c']);
    expect(srcs(settle([more]))).toEqual([]); // never a letter on its own
    expect(srcs(settle([plus, v('p', '+')]))).toEqual(['p']);
  });

  it('übersteht Sicherung und Laden, und lässt sich als Ganzes löschen', async () => {
    const real = set(), made = grow(real);
    await saveMany('Hand', [...real, ...made]);
    const back = await importBackup(new File([await exportBackup('Hand')], 'x.json'), () => 'Kopie');
    expect(back.count).toBe(real.length + made.length);
    const copy = await loadSet('Kopie');
    expect(copy.filter(isDerived)).toHaveLength(made.length);
    expect(copy.find((v) => v.src === made[0].src)!.alpha).toEqual(made[0].alpha);
    await removeMade('Kopie');
    expect((await loadSet('Kopie')).map((v) => v.src).sort()).toEqual(real.map((v) => v.src).sort());
  });
});
