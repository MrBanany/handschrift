import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { penWidth } from '../src/glyphstore/pen';
import { exportBackup, importBackup, loadSet, saveMany } from '../src/glyphstore/db';
import { layout, profile, type Settings } from '../src/renderer/layout';
import { collect, type Found } from '../src/scan/collect';
import { shapeOf, type Shapes } from '../src/scan/letters';
import { cutBlocks, cutPage } from '../src/scan/page';
import { cutStrokes, linesOf } from '../src/scan/strokes';
import { SCAN_PROMPT } from '../src/scan/prompt';
import { countWords, parseTranscript, words } from '../src/scan/transcript';
import { Painter, type Pt } from './synthetic';

const texts = (raw: string) => [...parseTranscript(raw).pages].map(([n, ls]) => [n, ls.map((l) => l.map((w) => w ?? '#').join(' '))]);

describe('Antwort der KI lesen', () => {
  const plain = [[1, ['Die Zelle', 'ist # klein']], [2, ['Ende gut']]];
  it('liest genau das Format, das der Prompt verlangt', () => {
    const example = /```\n([\s\S]*?)```/.exec(SCAN_PROMPT)![0], t = parseTranscript(example);
    expect([...t.pages.keys()]).toEqual([1, 2]);
    expect(t.pages.get(1)![1]).toEqual(['zweite', 'Zeile', null, 'mit', 'einem', 'unsicheren', 'Wort']);
    expect(t.complete).toBe(true);
  });
  it('kommt mit Gerede, Fettschrift und anderen Nummern klar', () => {
    expect(texts('Klar, hier:\n```text\nHANDSCHRIFT 1\nSEITE 1\n1| Die Zelle\n2| ist [?] klein\nSEITE 2\n1| Ende gut\nENDE\n```\nSag Bescheid!')).toEqual(plain);
    expect(texts('**HANDSCHRIFT 1**\n**Seite 1:**\n1| Die Zelle\n2| ist [-] klein\n**Seite 2:**\n1| Ende gut\nENDE')).toEqual(plain);
    expect(texts('SEITE 1\n1: Die Zelle\n2: ist [?] klein\nSEITE 2\n1: Ende gut')).toEqual(plain);
    expect(texts('SEITE 1\r\nDie Zelle\r\nist [?] klein\r\nSEITE 2\r\nEnde gut')).toEqual(plain);
    expect(texts('1| Die Zelle\n2| ist [?] klein\n1| Ende gut')).toEqual(plain); // die Seitenzeile fehlt, die Zählung beginnt neu
  });
  it('liest auch JSON', () => {
    expect(texts('```json\n{"seiten":[{"seite":1,"zeilen":["Die Zelle","ist [?] klein"]},{"seite":2,"zeilen":["Ende gut"]}]}\n```')).toEqual(plain);
  });
  it('setzt eine nach „weiter“ geteilte Antwort zusammen und merkt, wenn das Ende fehlt', () => {
    const first = '```\nHANDSCHRIFT 1\nSEITE 1\n1| Die Zelle\n```';
    expect(parseTranscript(first).complete).toBe(false);
    expect(texts(`${first}\n\`\`\`\nSEITE 1\n1| Die Zelle\n2| ist [?] klein\nSEITE 2\n1| Ende gut\nENDE\n\`\`\``)).toEqual(plain);
  });
  it('hält Aufzählungen in den Notizen nicht für Zeilennummern', () => {
    expect(texts('SEITE 1\n1| Aufgaben\n2| 1. lesen\n3| 2. schreiben')).toEqual([[1, ['Aufgaben', '1. lesen', '2. schreiben']]]);
  });
  it('nimmt Formeln und Platzhalter nicht als Wörter', () => {
    expect(words('Also [kleine Skizze] gilt $x^2$ „hier“')).toEqual(['Also', null, 'gilt', null, '„hier"']);
    expect(countWords(parseTranscript('Das kann ich leider nicht öffnen.\n```\n```'))).toBeLessThan(10);
  });
});

// A joined-up hand made of strokes: each letter starts where the one before it ended. x to the right, y up, in x-heights.
const HAND: Record<string, { s: Pt[]; w: number; extra?: Pt[][] }> = {
  a: { s: [[0.1, 0.1], [0.75, 0.9], [0.4, 1], [0.1, 0.5], [0.35, 0], [0.7, 0.4], [0.8, 0.95], [0.8, 0.1], [1.2, 0.1]], w: 1.2 },
  e: { s: [[0, 0.1], [0.45, 0.55], [0.4, 0.95], [0.15, 0.8], [0.15, 0.2], [0.45, 0], [0.9, 0.1]], w: 0.9 },
  i: { s: [[0, 0.1], [0.3, 1], [0.3, 0.15], [0.7, 0.1]], w: 0.7, extra: [[[0.3, 1.5], [0.32, 1.52]]] },
  l: { s: [[0, 0.1], [0.5, 1.7], [0.35, 2], [0.2, 1.6], [0.25, 0.2], [0.7, 0.1]], w: 0.7 },
  n: { s: [[0, 0.1], [0.3, 1], [0.3, 0], [0.45, 0.8], [0.7, 1], [0.85, 0.7], [0.85, 0.1], [1.25, 0.1]], w: 1.25 },
  t: { s: [[0, 0.1], [0.4, 1.7], [0.35, 0.15], [0.8, 0.1]], w: 0.8, extra: [[[0.1, 1.15], [0.65, 1.15]]] },
  u: { s: [[0, 0.1], [0.25, 1], [0.25, 0.2], [0.5, 0], [0.8, 0.3], [0.85, 1], [0.9, 0.1], [1.3, 0.1]], w: 1.3 },
};
const LINES = ['eine alte linie', 'null teil laute', 'nie allein lila', 'an tuten leine', 'eilt neun nun', 'taute ein tal', 'alle nennen ute'];
const S = 14, XMM = 2.6, drawn = { l: 2, t: 1.7 } as Record<string, number>;

describe('Buchstaben aus einer Seite schneiden', () => {
  let found: Found[], count = 0, page: Painter['img'];
  const write = (p: Painter, c: string, x: number, y: number, k = 1) => { const at = ([a, b]: Pt): Pt => [x + a * XMM * k, y - b * XMM * k], h = HAND[c]; p.polyline(h.s.map(at), 0.2); h.extra?.forEach((e) => p.polyline(e.map(at), 0.2)); return h.w * XMM * k; };
  beforeAll(() => {
    const p = new Painter([S, 0, 0, 0, S, 0], 130 * S, 110 * S);
    LINES.forEach((line, n) => {
      let x = 12;
      const y = 15 + 13 * n;
      for (let g = 0; g < 2; g++) p.line([0, y + 4 * g], [130, y + 4 * g], 0.07, [200, 215, 235]); // lined paper
      for (const w of line.split(' ')) { for (const c of w) x += write(p, c, x, y); x += 1.6 * XMM; }
    });
    page = p.img;
    const cut = cutPage(page, S, LINES.map(words));
    count = cut.words.length;
    expect([...cut.words].sort((a, b) => a.nr - b.nr).map((w) => w.text.join(''))).toEqual(LINES.join(' ').split(' '));
    found = collect(cut.words, { pixels: new Map(), pen: new Map() }, 4.5, 't').found;
  });
  it('verstreuter Text: jeder Block wird dort gefunden, wo die KI ihn ungefähr sieht', () => {
    const p = new Painter([S, 0, 0, 0, S, 0], 180 * S, 120 * S), at: [number, number, string[]][] = [[10, 20, LINES.slice(0, 2)], [105, 26, LINES.slice(2, 4)], [60, 78, LINES.slice(4)]];
    for (const [x0, y0, ls] of at) ls.forEach((line, n) => { let x = x0; for (const w of line.split(' ')) { for (const c of w) x += write(p, c, x, y0 + 12 * n); x += 1.6 * XMM; } });
    p.line([95, 5], [100, 60], 0.3);
    const box = (x: number, y: number, n: number, off: number): [number, number, number, number] => [x / 180 + off, (y - 6) / 120 - off, (x + 62) / 180 + off, (y + 12 * n - 6) / 120 - off];
    for (const off of [0, 0.05, -0.05]) {
      const blocks = at.map(([x, y, ls], i) => ({ from: at.slice(0, i).reduce((n, a) => n + a[2].length, 0), box: box(x, y, ls.length, off) })), cut = cutBlocks(p.img, S, LINES.map(words), blocks);
      expect(cut.words.sort((a, b) => a.nr - b.nr).map((w) => w.text.join('')), String(off)).toEqual(LINES.join(' ').split(' '));
      for (const w of cut.words) { const i = at.findIndex((_, k) => w.line < (k + 1) * 1000), [x, y] = at[i]; expect(w.x / S).toBeGreaterThan(x - 2); expect(w.y / S).toBeGreaterThan(y - 8); }
    }
  }, 60_000);

  const of = (k: string) => found.filter((f) => f.v.key === k).map((f) => f.v);
  const top = (v: Found['v']) => { for (let p = 0; p < v.alpha.length; p++) if (v.alpha[p] >= 128) return (v.baseline - Math.floor(p / v.w)) / 50; return 0; };

  it('findet jedes Wort und jeden Buchstaben', () => {
    expect(count).toBe(21);
    for (const k of Object.keys(HAND)) expect(of(k).length, k).toBeGreaterThanOrEqual(3);
  });
  it('merkt, wenn die Antwort zu einer anderen Seite gehört', () => {
    const known: Shapes = new Map(Object.keys(HAND).map((c) => { // each letter on its own, as in the sample handwritings
      const p = new Painter([S, 0, 0, 0, S, 0], 12 * S, 12 * S), W = 12 * S;
      write(p, c, 4, 8);
      return [c, [shapeOf({ alpha: Uint8Array.from({ length: W * W }, (_, i) => 255 - p.img.data[i * 4]), w: W, h: W, baseline: 8 * S }, XMM * S, 0)]];
    }));
    const doubt = (lines: string[]) => collect(cutPage(page, S, lines.map(words)).words, { pixels: known, pen: new Map() }, 4.5, 't').doubt;
    expect(doubt(LINES)).toEqual([]);
    expect(doubt(['laute null teil', 'ute nennen tal', 'eilt alle linie', 'nie tuten neun', 'lila eine leine', 'an taute allein', 'nun alte ein'])).toEqual([1]);
  });
  it('bringt die Buchstaben auf die Größe der Vorlage', () => {
    for (const k of 'aenu') for (const v of of(k)) expect(Math.abs(top(v) - 1), k).toBeLessThan(0.25);
    for (const k of 'lt') for (const v of of(k)) expect(Math.abs(top(v) - drawn[k]), k).toBeLessThan(0.3);
  });
  it('merkt sich, wo der Stift weiterlief', () => {
    const cuts = of('n').map((v) => v.cut ?? '');
    expect(cuts.some((c) => c.includes('l'))).toBe(true);
    for (const v of found.map((f) => f.v)) {
      if (v.cut?.includes('l')) expect(v.entry!.x).toBeLessThan(0.5 * v.w);
      if (v.cut?.includes('r')) { expect(v.exit!.x).toBeGreaterThan(0.5 * v.w); expect(Math.abs(v.exit!.y - v.baseline + 5)).toBeLessThan(30); } // this hand leaves every letter near the line
    }
    expect(of('ei').every((v) => v.connected)).toBe(true);
  });
  it('schreibt damit ein neues Wort ohne Lücken', () => {
    const lib = new Map<string, Found['v'][]>();
    for (const { v } of found) if ([...v.key].length === 1) lib.set(v.key, [...(lib.get(v.key) ?? []), { ...v, prof: profile(v.alpha, v.w, v.h, v.baseline) }]);
    for (let seed = 1; seed < 8; seed++) {
      const s: Settings = { xh: 2.6, lineH: 8, margin: 15, pageW: 210, pageH: 297, hasty: 0, seed, cursive: true };
      const g = layout('unten eitel', lib, s).pages[0].glyphs;
      expect(g.map((q) => q.g.key).join('')).toBe('unteneitel');
      expect(g[0].g.cut ?? '').not.toContain('l'); // no loose end before the first letter …
      expect(g.at(-1)!.g.cut ?? '').not.toContain('r'); // … or after the last
      for (let i = 1; i < 5; i++) {
        const [a, b] = [g[i - 1], g[i]], x = (q: typeof a, an: { x: number; y: number }) => q.m[0] * an.x + q.m[2] * an.y + q.m[4];
        if (a.g.cut?.includes('r') && b.g.cut?.includes('l')) expect(Math.abs(x(b, b.g.entry!) - x(a, a.g.exit!)), `${seed}/${i}`).toBeLessThan(0.75 * s.xh);
      }
    }
  });
  it('Sicherung behält die Anschlussstellen', async () => {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {}, key: () => null, length: 0 } });
    await saveMany('Notizen', of('n'));
    const before = await loadSet('Notizen'), { sets } = await importBackup(new File([await exportBackup('Notizen')], 'x.json'));
    expect((await loadSet(sets[0])).map((v) => [v.src, v.cut])).toEqual(before.map((v) => [v.src, v.cut]));
  });
});

describe('Buchstaben aus den Stiftstrichen eines PDFs', () => {
  // the same hand as it comes out of a PDF: one stroke per word, its dots and bars afterwards
  const strokes: { pts: Pt[]; w: number }[] = [], truth = new Map<string, Pt[]>(), W = 130 * S, H = 110 * S, dense = (pts: Pt[]) => pts.flatMap((q, i): Pt[] => (i ? Array.from({ length: 6 }, (_, k): Pt => [pts[i - 1][0] + ((q[0] - pts[i - 1][0]) * (k + 1)) / 6, pts[i - 1][1] + ((q[1] - pts[i - 1][1]) * (k + 1)) / 6]) : [q]));
  let nr = 0;
  LINES.forEach((line, n) => {
    let x = 12;
    const y = 15 + 13 * n;
    for (const w of line.split(' ')) {
      const main: Pt[] = [], late: Pt[][] = [];
      [...w].forEach((c, i) => {
        const at = ([a, b]: Pt): Pt => [(x + a * XMM) * S, (y - b * XMM) * S], own = dense(HAND[c].s.map(at));
        main.push(...own); truth.set(`${nr}/${i}`, own); HAND[c].extra?.forEach((e) => late.push(e.map(at)));
        x += HAND[c].w * XMM;
      });
      strokes.push({ pts: main, w: 3 }, ...late.map((pts) => ({ pts, w: 3 })));
      x += 1.6 * XMM; nr++;
    }
  });
  const blank = { width: W, height: H, data: new Uint8ClampedArray(0) }, cut = cutPage(blank, S, LINES.map(words), 1, strokes); // the picture of the page is not needed

  it('findet jedes Wort', () => {
    expect([...cut.words].sort((a, b) => a.nr - b.nr).map((w) => w.text.join(''))).toEqual(LINES.join(' ').split(' '));
  });
  it('schneidet dort, wo ein Buchstabe in den nächsten übergeht', () => {
    let off = 0, n = 0;
    for (const t of cutStrokes(cut.words, new Map()).trails) t.word.text.forEach((_, i) => {
      const own = truth.get(`${t.word.nr}/${i}`)!, got = linesOf(t, i, i + 1).flatMap((l) => l.pts.map(([x, y]): Pt => [x + t.word.x, y + t.word.y])), near = ([x, y]: Pt) => got.some(([a, b]) => Math.hypot(a - x, b - y) < 0.35 * XMM * S);
      n++; if (own.filter(near).length < 0.85 * own.length) off++;
    });
    expect(n).toBe(LINES.join('').replace(/ /g, '').length);
    expect(off / n).toBeLessThan(0.12);
  });
  it('macht daraus glatte Proben mit gleicher Strichstärke und genauen Anschlüssen', () => {
    const { found } = collect(cut.words, { pixels: new Map(), pen: new Map() }, 4.5, 's');
    for (const k of Object.keys(HAND)) expect(found.filter((f) => f.v.key === k).length, k).toBeGreaterThanOrEqual(3);
    for (const { v } of found) if ('lnu'.includes(v.key)) expect(Math.abs(penWidth(v) - 4.5), v.src).toBeLessThan(0.9);
    for (const { v } of found) for (const a of [v.cut?.includes('l') && v.entry, v.cut?.includes('r') && v.exit]) if (a) expect(v.alpha[Math.round(a.y) * v.w + Math.round(a.x)], v.src).toBeGreaterThan(200);
    // the pen's own strokes come along and lie on the ink of the sample
    for (const { v } of found) { expect(v.ink?.length, v.src).toBeGreaterThan(0); for (const { pts } of v.ink!) for (const [x, y] of pts) expect(v.alpha[Math.floor(y) * v.w + Math.floor(x)], v.src).toBeGreaterThan(127); }
  });
});
