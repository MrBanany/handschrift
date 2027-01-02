import { inflateSync } from 'node:zlib';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fileName, sheetName } from '../src/export/name';
import { toPdf } from '../src/export/pdf';

afterEach(() => vi.unstubAllGlobals());

describe('fileName', () => {
  const day = new Date(2027, 0, 2);
  it('takes the topic of the heading, without signs a file name may not have', () => {
    expect(fileName('Klar, hier ist sie:\n\n## Aufgabe 3: **Nullstellen**\nText')).toBe('Mathe Nullstellen Nr. 3');
    expect(fileName('# Lösungen zu: Brüche / Dezimalzahlen')).toBe('Brüche - Dezimalzahlen');
    expect(fileName('../../etc', 'andere', day)).toBe('Hausaufgabe 2.1');
  });
  it('stays short and never empty', () => {
    expect(sheetName(`${'x'.repeat(200)}.pdf`, '')).toHaveLength(40);
    expect(fileName('', 'andere', day)).toBe('Hausaufgabe 2.1');
    expect(fileName('$$\n***', 'andere', day)).toBe('Hausaufgabe 2.1');
  });
});

describe('toPdf', () => {
  const W = 5, H = 4, px = (page: number, x: number, y: number) => [(page * 50 + x * 7) % 256, (y * 90) % 256, 255 - x];
  const canvas = (page: number) => ({
    width: W, height: H,
    getContext: () => ({ getImageData: () => ({ data: Uint8ClampedArray.from(Array.from({ length: W * H }, (_, i) => [...px(page, i % W, (i / W) | 0), 255]).flat()) }) }),
  }) as never;
  const read = async (blob: Blob) => (await PDFDocument.load(await blob.arrayBuffer())).getPages().map((p) => {
    const images = p.node.Resources()!.lookup(PDFName.of('XObject')) as never as { keys(): PDFName[]; lookup(k: PDFName): PDFRawStream };
    return { size: p.getSize(), out: [...inflateSync(images.lookup(images.keys()[0]).contents)] };
  });

  for (const old of [false, true]) it(`holds every page in order, pixel for pixel${old ? ' (browser without CompressionStream)' : ''}`, async () => {
    if (old) vi.stubGlobal('CompressionStream', undefined);
    const pages = await read(await toPdf(3, canvas, 210, 297));
    expect(pages).toHaveLength(3);
    pages.forEach(({ size, out }, p) => {
      expect(size.width).toBeCloseTo(595.28, 1);
      expect(size.height).toBeCloseTo(841.89, 1);
      expect(out).toEqual(Array.from({ length: W * H }, (_, i) => px(p, i % W, (i / W) | 0)).flat());
    });
  });
});
