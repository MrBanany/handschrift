import { expect, it } from 'vitest';
import { centerlines } from '../src/export/goodnotes';
import { grow } from '../src/glyphstore/grow';
import { OFTEN, SAMPLES, STROKES } from '../src/glyphstore/sample';
import { isDerived } from '../src/scan/derive';
import { CELL, MM, TEMPLATE_PAGES, XH } from '../src/template/layout';
import type { Variant } from '../src/glyphstore/types';

const bar = (key: string): Variant => {
  const w = 10, h = XH * MM, alpha = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 3; x < 7; x++) alpha[y * w + x] = 255;
  return { src: key, key, w, h, alpha, baseline: h, entry: null, exit: null, strokeW: 4 };
};

it('own strokes take the place of the usual ones, as often as asked, each a little different', () => {
  const own = { x: [[[0, -1], [1, 0]]] as [number, number][][], '(': [[[0, -3], [0, 0]]] as [number, number][][] };
  const made = grow([bar('n'), bar('o')], own, 4), of = (k: string) => made.filter((v) => v.key === k);
  expect(of('x')).toHaveLength(4);
  expect(new Set(of('x').map((v) => v.alpha.join())).size).toBe(4);
  expect(Math.min(...of('(').map((v) => v.baseline))).toBeGreaterThan(2.5 * XH * MM); // 3 x-heights tall, the usual bracket has 1.6
  expect(of('γ')).toHaveLength(4);
  expect(grow([bar('n'), bar('o')]).filter((v) => v.key === 'x')).toHaveLength(0); // a user's letters are never made up
});

it('jedes selbst gezogene Zeichen eines Musters hat Striche, und sie bleiben in der Zeile', () => {
  for (const s of SAMPLES) for (const key of s.own) {
    const pts = STROKES[key]?.flat();
    expect(pts?.length, `${s.name} ${key}`).toBeGreaterThan(1);
    for (const [, y] of pts) expect(y >= -1.7 && y <= 0.4, `${s.name} ${key} ${y}`).toBe(true);
  }
});

it('von x und × bleibt beim Schreiben jeder Arm stehen, auch in schräger Schrift: kein τ und kein λ', () => {
  const stem = (slant: number): Variant => { // an l, which tells the slant
    const w = 50, h = 2 * XH * MM, alpha = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < 5; x++) alpha[y * w + 8 + Math.round((h - y) * slant) + x] = 255;
    return { ...bar('l'), w, h, alpha, baseline: h, strokeW: 5 };
  };
  const length = (ls: [number, number][][]) => ls.reduce((n, l) => n + l.slice(1).reduce((m, p, i) => m + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0), 0);
  for (const [key, slants] of [['x', [0.22, 0.25, 0.28]], ['×', [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.28]]] as const) for (const slant of slants) {
    for (const v of grow([stem(slant), bar('n')], { [key]: STROKES[key] }, 4).filter((v) => v.key === key)) {
      const lines = centerlines(v.alpha, v.w, v.h, key === 'x').map((l) => l.pts), ends = lines.flat();
      for (const [cx, cy] of [[0, 0], [v.w, 0], [0, v.h], [v.w, v.h]]) expect(Math.min(...ends.map((p) => Math.hypot(p[0] - cx, p[1] - cy))), `${v.src} ${slant} Ecke ${cx},${cy}`).toBeLessThan(22);
      expect(length(lines), `${v.src} ${slant}`).toBeGreaterThan(75);
    }
  }
});

it('häufige Buchstaben bekommen eigene zusätzliche Kästchen, die keins der Vorlage und nichts vom Nutzer überschreiben', () => {
  const ids = new Set(TEMPLATE_PAGES.flat().map((b) => b.id));
  for (const b of OFTEN) { expect(ids.has(b.id)).toBe(false); ids.add(b.id); expect(b.id.startsWith('pen:') || isDerived({ src: b.id } as never)).toBe(false); expect(b.w).toBe(CELL.w); }
  expect(OFTEN.filter((b) => b.key === 'e')).toHaveLength(4);
});
