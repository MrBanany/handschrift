import { describe, expect, it } from 'vitest';
import type { PenStroke } from '../src/import/ink';
import { cutBlocks } from '../src/scan/page';
import { parseTranscript, words } from '../src/scan/transcript';

const cols = (raw: string) => { const t = parseTranscript(raw), ls = t.pages.get(1)!.map((l) => l.join(' ')), bs = t.blocks?.get(1) ?? []; return bs.map((b, i) => [b.col?.join('/') ?? '-', ...ls.slice(b.from, bs[i + 1]?.from)]); };

describe('Tabellen, wie Chatbots sie wirklich schicken', () => {
  const want = [['0/2', 'Organ', 'Herz', 'Lunge'], ['1/2', 'Aufgabe', 'pumpt Blut', 'nimmt Luft auf']];
  it.each([
    ['Markdown', '```\nSEITE 1\n| Organ | Aufgabe |\n|---|:---:|\n| Herz | pumpt Blut |\n| Lunge | nimmt Luft auf |\nENDE\n```'],
    ['Markdown mit Nummern', 'SEITE 1\n1| Organ | Aufgabe |\n|---|---|\n2| Herz | pumpt Blut |\n3| Lunge | nimmt Luft auf |\nENDE'],
    ['nur Striche zwischen den Zellen', 'SEITE 1\n1| Organ | Aufgabe\n2| Herz | pumpt Blut\n3| Lunge | nimmt Luft auf\nENDE'],
  ])('%s', (_, raw) => expect(cols(raw)).toEqual(want));
  it('Text über und unter der Tabelle bleibt draußen', () => {
    const t = parseTranscript('SEITE 1\n1| Die Organe\n| Organ | Aufgabe |\n|---|---|\n| Herz | pumpt Blut |\n\n5| bis Freitag lernen\nENDE');
    expect(t.pages.get(1)!.map((l) => l.join(' '))).toEqual(['Die Organe', 'Organ', 'Herz', 'Aufgabe', 'pumpt Blut', 'bis Freitag lernen']);
    expect(t.blocks!.get(1)!.map((b) => [b.from, b.col])).toEqual([[1, [0, 2]], [3, [1, 2]], [5, undefined]]);
  });
  it('Betragsstriche und eine Liste von Zeilen sind keine Tabelle', () => {
    expect(parseTranscript('SEITE 1\n1| |x| = 3\n2| |y| = 4\nENDE').blocks).toBeUndefined();
    expect(parseTranscript('SEITE 1\n| Nr | Text |\n|---|---|\n| 1 | erste Zeile |\n| 2 | zweite Zeile |\nENDE').blocks).toBeUndefined();
  });
  it('liest die Werte nach ihrem Namen, nicht nach der Reihenfolge', () => {
    expect(parseTranscript('SEITE 1\nBLOCK oben 12, links 5, unten 30, rechts 45\n1| Herz\nENDE').blocks!.get(1)![0].box).toEqual([0.05, 0.12, 0.45, 0.3]);
  });
});

// Words of zigzags, one stroke per letter: enough for page.ts, which only looks at sizes and gaps.
const S = 10, W = 2100, H = 2970, XH = 26;
const write = (text: string, x: number, y: number, rise = 0) => text.split(' ').flatMap((w) => {
  const out = [...w].map((_, i): PenStroke => ({ w: 4, pts: ([[0, 0], [5, -XH], [11, 0], [17, -XH], [22, 0]] as const).map(([a, b]) => { const u = x + i * 27 + a; return [u, y + b - rise * (u - 200)]; }) }));
  x += w.length * 27 + 45;
  return out;
});
const TEXT = [['aaaa', 'aaaaaaa', 'aaa', 'aaaaaa'], ['aaaaaa aaa', 'aaa aaaaaaaa', 'aaaaa', 'aaaa aaaa']], X = [200, 1100];
const page = TEXT.flatMap((ls, c) => ls.flatMap((l, i) => write(l, X[c], 400 + i * 95))), lines = TEXT.flat().map(words);
const starts = (blocks: Parameters<typeof cutBlocks>[3], ink = page) => cutBlocks({ width: W, height: H }, S, lines, blocks, 1, ink).words.sort((a, b) => a.nr - b.nr).map((w) => [w.text.length, Math.round(w.x / 20), Math.round((w.y + w.h) / 95)]);

describe('Blöcke auf der Seite finden', () => {
  const box = (c: number): [number, number, number, number] => [X[c] / W - 0.01, 360 / H, (X[c] + 420) / W, 700 / H], right = starts([{ from: 0, box: box(0) }, { from: 4, box: box(1) }]);
  it('findet beide Spalten', () => { expect(right).toHaveLength(11); expect(right.slice(0, 4).every(([, x]) => x === 10)).toBe(true); });
  it.each([
    ['Tabelle ohne Positionen', [{ from: 0, box: [0, 0, 1, 1], col: [0, 2] }, { from: 4, box: [0, 0, 1, 1], col: [1, 2] }]],
    ['zwei Spalten in einem Block', [{ from: 0, box: [0.08, 0.1, 0.8, 0.26] }]],
    ['links und oben vertauscht', [0, 1].map((c) => { const [a, b, d, e] = box(c); return { from: 4 * c, box: [b, a, e, d] }; })],
  ] as [string, Parameters<typeof cutBlocks>[3]][])('%s', (_, blocks) => expect(starts(blocks)).toEqual(right));
});
