import { describe, expect, it } from 'vitest';
import { strayWord } from '../src/scan/collect';

const word = (...l: [number | null, number][]) => l.map(([lead, conf]) => ({ lead, conf }));

describe('falsch getroffene Wörter', () => {
  it('fast alle Buchstaben sehen eher wie andere aus: das Wort zählt nicht', () => {
    expect(strayWord(word([-0.18, 0.56], [-0.13, 0.63], [-0.08, 0.7], [-0.05, 0.66], [-0.11, 0.61], [0.05, 0.88]))).toBe(true);
  });
  it('unbekannte Buchstaben, die zu nichts passen', () => expect(strayWord(word([null, 0.5], [null, 0.2], [null, 0.1]))).toBe(true));
  it('ein richtiges Wort mit zwei schwachen Buchstaben bleibt', () => {
    expect(strayWord(word([0.24, 0.74], [0.06, 0.59], [-0.12, 0.45], [-0.08, 0.52], [0.02, 0.78]))).toBe(false);
  });
  it('zwei Buchstaben sind zu wenig, um zu urteilen', () => expect(strayWord(word([-0.1, 0.5], [-0.1, 0.5]))).toBe(false));
});
