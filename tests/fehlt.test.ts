import { expect, it, vi } from 'vitest';
import { copyPng } from '../src/export/png';
import { grow } from '../src/glyphstore/grow';
import type { Variant } from '../src/glyphstore/types';
import { onlyTouched, restAfter } from '../src/import/auto';
import { isDerived, settle } from '../src/scan/derive';
import { analyze } from '../src/segmentation/analyze';
import { extractBox, isSpeck } from '../src/segmentation/extract';
import { layout, profile } from '../src/renderer/layout';
import { CELL, GUIDES, MM, TEMPLATE_PAGES } from '../src/template/layout';

/** A white box with a dot or a Z in it, as the writing pad hands it over. */
function box(key: string, lines: number[][][], r = 2.5) {
  const width = CELL.w * MM, height = CELL.h * MM, data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const l of lines) l.forEach(([bx, by], k) => {
    const [ax, ay] = l[Math.max(0, k - 1)], n = Math.ceil(Math.hypot(bx - ax, by - ay)) || 1;
    for (let i = 0; i <= n; i++) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (Math.hypot(x, y) <= r) data.fill(0, (Math.round(ay + ((by - ay) * i) / n + y) * width + Math.round(ax + ((bx - ax) * i) / n + x)) * 4, (Math.round(ay + ((by - ay) * i) / n + y) * width + Math.round(ax + ((bx - ax) * i) / n + x)) * 4 + 3);
  });
  return extractBox({ data, width, height }, [MM, 0, 0, 0, MM, 0], { ...TEMPLATE_PAGES.flat().find((b) => b.key === key)!, x: 0, y: 0 });
}
const B = GUIDES.base * MM, zig = (t: number, w: number) => [[[50, B - t], [50 + w, B - t], [50, B], [50 + w, B]]];
const height = (v: Variant) => v.baseline - Math.floor(v.alpha.findIndex((a) => a >= 128) / v.w);

it('ein Punkt im Kästchen von Z ist kein Z: es fehlt weiter', () => {
  const dot = [[70, 100]];
  expect(box('Z', [dot], 3.2)).toBeNull();
  expect(box('.', [dot], 3.2)?.key).toBe('.'); // there a dot is all there is
  expect(box('Z', zig(90, 50))?.key).toBe('Z');
  const tap = [[700, 700, 6.4]];
  expect(onlyTouched('Z', tap)).toBe(true); expect(restAfter('Z', tap)).toBe(0);
  expect(onlyTouched('.', tap)).toBe(false);
  expect(isSpeck({ key: 'Z', w: 11, h: 11 })).toBe(true);
});

it('macht ein fehlendes Z aus dem eigenen z: so hoch wie die Großbuchstaben, gleicher Stift, markiert', () => {
  const real = [box('z', zig(50, 40))!, box('E', [[[90, B - 95], [50, B - 95], [50, B], [90, B]], [[50, B - 50], [85, B - 50]]])!];
  const Z = grow(real).filter((v) => v.key === 'Z');
  expect(Z.length).toBeGreaterThan(0);
  for (const v of Z) {
    expect(isDerived(v)).toBe(true);
    expect(Math.abs(height(v) - height(real[1]))).toBeLessThan(12);
    expect(Math.abs(analyze(v.alpha, v.w, v.h, v.baseline).strokeW - real[0].strokeW)).toBeLessThan(1.5);
  }
  expect(settle([...Z, box('Z', zig(90, 50))!]).every((v) => !isDerived(v))).toBe(true); // the written one wins
  expect(grow(real).some((v) => v.key === 'A')).toBe(false);
});

it('Kopieren ohne Zwischenablage meldet sich, statt still zu bleiben', async () => {
  vi.stubGlobal('navigator', {});
  await expect(copyPng(Promise.resolve(new Blob()))).rejects.toThrow();
  vi.unstubAllGlobals();
});

it('verbindet nicht mitten in einem Wortteil: „ung“ schob sich über das „ss“', () => {
  const part = (key: string, entry: number, exit: number): Variant => {
    const w = 120, h = 54, alpha = new Uint8Array(w * h);
    for (let x = 3; x < w - 3; x++) for (let y = 0; y < 4; y++) alpha[(20 + y) * w + x] = 255;
    const end = (x: number) => ({ x, y: 22, dx: 1, dy: 0, w: 4 });
    return { src: key, key, w, h, alpha, baseline: 47, entry: end(entry), exit: end(exit), strokeW: 4, connected: true };
  };
  const over = (entry: number) => Math.max(...Array.from({ length: 20 }, (_, seed) => {
    const lib = new Map([part('ss', 3, 116), part('ung', entry, 116)].map((v) => [v.key, [{ ...v, prof: profile(v.alpha, v.w, v.h, v.baseline) }]]));
    const [a, b] = layout('ssung', lib, { xh: 2.2, lineH: 9, margin: 15, pageW: 210, pageH: 297, hasty: 0.6, seed }).pages[0].glyphs;
    return a.m[4] + 117 * a.m[0] - (b.m[4] + 3 * b.m[0]);
  }));
  expect(over(60)).toBeLessThan(0.3);
});
