import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\r/g, '');
const html = read('index.html').replace(/<!--.*?-->/gs, ''), css = `\n${read('src/style.css')}`;

const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const colours = (selector: string) => {
  const at = css.indexOf(`\n${selector} {`), body = css.slice(at, css.indexOf('\n}', at));
  return Object.fromEntries([...body.matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
};

describe('Kontrast', () => {
  const dark = colours(':root');
  for (const [name, c] of [['dunkel', dark], ['hell', { ...dark, ...colours(':root[data-theme=light]') }]] as const) {
    it(`Text ${name}: mindestens 4,5 zu 1`, () => {
      for (const ground of ['bg', 'surface', 'raised', 'btn']) for (const text of ['text', 'muted', 'accent', 'warn']) expect(ratio(c[text], c[ground]), `${text} auf ${ground}`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(c['accent-ink'], c.accent), 'Hauptknopf').toBeGreaterThanOrEqual(4.5);
    });
    it(`Rand der Textfelder ${name}: mindestens 3 zu 1`, () => {
      for (const ground of ['bg', 'surface', 'raised']) expect(ratio(c.edge, c[ground]), ground).toBeGreaterThanOrEqual(3);
    });
  }
});

describe('Namen für Screenreader', () => {
  const words = (s: string) => s.replace(/<[^>]+>/g, '').trim();
  it('jeder Knopf hat einen Text oder einen Namen', () => {
    // these get their text from the code before they show
    const later = ['pasteMode', 'scanGo', 'scanSave', 'reviewOpen'];
    const mute = [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/gs)].filter((m) => !/aria-label="[^"]+"/.test(m[1]) && !words(m[2])).map((m) => m[1].trim());
    expect(mute.filter((a) => !later.some((id) => a.includes(`id="${id}"`)))).toEqual([]);
  });
  it('jeder Dialog hat eine Rolle und einen Namen', () => {
    const parts = html.split(/<div id="[\w-]+" class="(?:overlay|pencil)"/).slice(1);
    expect(parts.length).toBeGreaterThan(7);
    for (const p of parts) {
      const tag = /^[^>]*role="dialog"[^>]*>/.exec(p)?.[0] ?? /<div[^>]*role="dialog"[^>]*>/.exec(p.slice(0, 300))?.[0] ?? '';
      expect(tag, p.slice(0, 120)).toMatch(/aria-label(ledby)?="/);
      const by = /aria-labelledby="([^"]+)"/.exec(tag)?.[1];
      if (by) expect(html).toContain(`id="${by}"`);
    }
  });
  it('Dateien lassen sich auch mit der Tastatur wählen', () => {
    expect([...html.matchAll(/<input[^>]*type="file"[^>]*>/g)].filter((m) => / hidden\b/.test(m[0]))).toEqual([]);
  });
});
