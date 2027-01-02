import { describe, expect, it } from 'vitest';
import { SYMBOLS } from '../src/glyphstore/symbols';
import type { GlyphMeta } from '../src/glyphstore/types';
import { SUB, SUB_LETTERS, SUP, SUP_LETTERS, clean } from '../src/renderer/clean';
import { flat } from '../src/renderer/latex';
import { layout, type Settings } from '../src/renderer/layout';
import { ECHT } from './ki-echt';

const extra = new Set([...SUP, ...SUB, '⁺', '⁻', ...Object.values(SUP_LETTERS), ...Object.values(SUB_LETTERS), ...Object.keys(SYMBOLS), '⇌', '–', '€', '£']);
const has = (ch: string) => extra.has(ch) || /[\p{L}\p{N} .,:;!?'"\-()/+*=%&@•]/u.test(ch);
const c = (t: string) => clean(t, has), words = (t: string) => flat(c(t)).replace(/\u0010/g, ' ');
const glyph = (key: string): GlyphMeta => ({
  src: `${key}-0`, key, w: 60, h: 120, baseline: 100, strokeW: 5,
  entry: { x: 2, y: 98, dx: 0.7, dy: -0.7, w: 5 }, exit: { x: 58, y: 95, dx: 0.8, dy: -0.6, w: 5 },
});
const S: Settings = { xh: 3, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0.3, seed: 7 };

describe('25 ganze Antworten', () => {
  for (const [name, answer] of Object.entries(ECHT)) it(`${name}: kein rohes Zeichen, nichts fehlt im Zeichensatz, nichts über den Rand`, () => {
    const out = c(answer), code = name.startsWith('informatik');
    expect(out).not.toMatch(/\\|\$|\*\*|(?:frac|sqrt|text|quad|cdot|begin|boxed)(?![a-zäöü])/);
    if (!code) expect(out.replace(/\{[^{}\n_^]*\}/g, '')).not.toMatch(/[{}]/);
    expect([...flat(out)].filter((ch) => ch > ' ' && !/[\u0001-\u001f\uf700-\uf7ff[\]{}]/.test(ch) && !has(ch))).toEqual([]);
    const lib = new Map([...new Set(out.replace(/\s/g, ''))].map((ch) => [ch, [glyph(ch), { ...glyph(ch), src: `${ch}-1` }]]));
    for (const p of layout(out, lib, S).pages) for (const g of p.glyphs) expect(g.m[4] + g.m[0] * g.g.w).toBeLessThan(S.pageW - S.margin / 2);
  });
});

describe('Mathe ohne LaTeX getippt', () => {
  it('Malzeichen, Wurzel, Vergleich, Plusminus', () => {
    expect(c('24 * 15 = 360')).toBe('24 · 15 = 360');
    expect(c('(x-1)*(x+1)*2 = 2*(x^2-1)')).toBe('(x-1)·(x+1)·2 = 2·(x²-1)');
    expect(c('*a* und *b*, a * b = 12, 2*a*b')).toBe('a und b, a · b = 12, 2·a·b');
    expect(words('x = (-b +- sqrt(b^2 - 4ac)) / (2a)')).toBe('x = (-b ± √(b² - 4ac)) / (2a)');
    expect(c('-2x <= 6 => x >= -3, x != 0')).toBe('-2x ≤ 6 ⇒ x ≥ -3, x ≠ 0');
  });
  it('x1, F1, t1 tiefgestellt, aber keine Zellen, Punkte und Klassen', () => {
    expect(c('F1 · a1 = F2 · a2')).toBe('F₁ · a₁ = F₂ · a₂');
    expect(c('3x1 + 2x2 = 5 und x1 = 1')).toBe('3x₁ + 2x₂ = 5 und x₁ = 1');
    expect(words('x1,2 = 3 ± 2')).toBe('x₁,₂ = 3 ± 2');
    expect(words('x1/2 = 3 ± 2')).toBe('x_(1/2) = 3 ± 2');
    expect(c('A1 = 5, im Format A4, die U6 = U-Bahn')).toBe('A1 = 5, im Format A4, die U6 = U-Bahn');
  });
  it('ohne: D = ℝ\\{0}, A \\ B', () => {
    expect(c('D = ℝ\\{0}, A \\ B')).toBe('D = ℝ ∖ {0}, A ∖ B');
    expect(c('$\\mathbb{R}\\backslash\\{1\\}$')).toBe('ℝ∖{1}');
  });
  it('der Strich in einem Punkt ist kein Rechenschritt', () => {
    expect(c('→ Scheitelpunkt S(2 | −3)')).toBe('→ Scheitelpunkt S(2|-3)');
    expect(c('$S(2 \\mid -3)$, P(1 | -2 | 3), Q(4 | 9)')).toBe('S(2|-3), P(1|-2|3), Q(4 | 9)');
    expect(c('3x = 9 | -3')).toBe('3x = 9 | -3');
  });
  it('Programmtext bleibt, wie er ist', () => {
    const code = 'def f(a, b):\nreturn a * b <= 3';
    expect(c(code)).toBe(code);
    expect(c("SELECT * FROM t WHERE note <= 2")).toBe("SELECT * FROM t WHERE note <= 2");
    expect(c('a[0] und a[1] sind Zahlen')).toBe('a[0] und a[1] sind Zahlen');
  });
  it('Programm mit vier Ebenen behält seine Einrückung', () => {
    expect(c('```java\na\n  b\n    c\n      d\n        e\n```')).toBe('a\n\u0018b\n\u0018\u0018c\n\u0018\u0018\u0018d\n\u0018\u0018\u0018\u0018e');
  });
});

describe('LaTeX', () => {
  it('ein Befehl direkt vor \\text klebt nicht am Wort', () => {
    expect(c('$x_1 = 3 \\quad\\text{und}\\quad x_2 = -3$')).toBe('x₁ = 3 und x₂ = -3');
    expect(c('$25\\,\\mu\\text{m}$, $5\\cdot\\mathrm{kg}$')).toBe('25 μm, 5 · kg');
  });
  it('Brüche und Wurzeln ohne Klammern', () => {
    expect(words('$\\frac1n + \\frac\\pi2 + \\frac xy + \\frac12 + \\frac1{2x}$').replace(/\s+/g, ' ')).toBe('1/n + π/2 + x/y + 1/2 + 1/(2x)'.replace('(2x)', '2x'));
    expect(words('$\\sqrt x + \\sqrt\\pi$')).toBe('√x + √π');
  });
  it('Hochzahlen: eine Ziffer, kein Ion', () => {
    expect(c('$x^2y^3$, $3xy^2z$, $a_1b_2$')).toBe('x²y³, 3xy²z, a₁b₂');
    expect(words('$\\left(\\sqrt{x}\\right)^2dx$')).toBe('(√x)²dx');
    expect(words('$\\sqrt{F_x^2+F_y^2}$')).toContain('²+F');
    expect(c('$x^2+ 3$')).toBe('x²+ 3');
    expect(words('$x_{E_1} = 0$')).toBe('x_(E₁) = 0');
  });
  it('Farben und \\require verschwinden ohne Rest', () => expect(c('$\\require{cancel}\\color{red}{x=5}$ $\\textcolor{blue}{y}$')).toBe('x=5 y'));
});

describe('Zeichen', () => {
  it('Ionen, die beim Kopieren ihre Hochzahl verloren haben', () => {
    expect(c('Fe2+ -> Fe3+ + e-')).toBe('Fe²⁺ → Fe³⁺ + e⁻');
    expect(c('Ba2+ + SO42- -> BaSO4')).toBe('Ba²⁺ + SO₄²⁻ → BaSO₄');
    expect(c('die Na+-Ionen und die OH-Gruppe')).toBe('die Na⁺-Ionen und die OH-Gruppe');
    expect(c('Note 2+ und K+')).toBe('Note 2+ und K+');
  });
  it('Emoji mit Bedeutung bleiben, Schmuck geht', () => {
    expect(c('1764 ➡️ 1769 ➡️ 1825')).toBe('1764 → 1769 → 1825');
    expect(c('3 ➕ 4 ✖️ 2')).toBe('3 + 4 · 2');
    expect(c('### ✖️ Multiplizieren\n\nText')).toBe('\u0006\u0002Multiplizieren\u0003\n\nText');
  });
  it('ein Pfeil am Zeilenanfang bleibt auf seiner Zeile', () => expect(c('y = (x - 2)²\n\n→ Scheitel S(2|0)')).toBe('y = (x - 2)²\n\n→ Scheitel S(2|0)'));
  it('Unterpunkte mit Gedankenstrich sind alle gleich eingerückt', () => expect(c('1. Land\n   – mehr Ertrag\n   – Zaun → Flucht')).toBe('1. Land\n\u0018- mehr Ertrag\n\u0018- Zaun → Flucht'));
  it('Markdown-Reste: 1\\), Zeilenende \\, HTML', () => {
    expect(c('1\\) erste\n2\\) zweite')).toBe('1) erste\n2) zweite');
    expect(c('**Grund:**\\\nWeil es so ist.')).toBe('\u0002Grund:\u0003\nWeil es so ist.');
    expect(c('<details open><summary>Lösung</summary>\n\n<div hidden>x = 2</div></details>')).toBe('Lösung\n\nx = 2');
    expect(c('<details><summary>Lösung</summary>\n\nx &lt; 5\n\n</details>')).toBe('Lösung\n\nx < 5');
  });
  it('Quellen von Copilot', () => expect(c('Das Hebelgesetz gilt.[1](https://a.de/x) Immer.\n\n[1](https://a.de/x) [2](https://b.de)')).toBe('Das Hebelgesetz gilt. Immer.'));
});

describe('Rede um die Antwort', () => {
  it('geht weg', () => {
    for (const [a, b] of [['Um die Aufgabe zu lösen, gehen wir wie folgt vor:', 'Sag mir einfach, ob du noch Fragen hast! 😊'], ['Hallo Anna! Gerne helfe ich dir dabei.', '> 💡 **Tipp:** Mache immer die Probe!'],
      ['Super, das machen wir zusammen! 💪', '**Hinweis:** Achte darauf, deine Meinung zu ergänzen.\n\nIch hoffe, das hilft dir weiter!'], ['Bien sûr ! Voici la solution :', "N'hésite pas si tu as d'autres questions !"],
      ['Gerne helfe ich dir bei deiner Matheaufgabe!', 'Ich hoffe, das hilft dir weiter!'], ['Hey! Klar, ich helfe dir gerne.', 'Ich hoffe, das hilft dir weiter!'],
      ['Claro, aquí tienes la solución:', '¿Quieres que te ayude con otra tarea?']]) expect(c(`${a}\n\nx = 3\n\n${b}`), a).toBe('x = 3');
  });
  it('ein Brief und ein Merksatz bleiben ganz', () => {
    for (const t of ['Hallo Anna, gerne nehme ich an deinem Fest teil:\n\nIch bringe Kuchen mit.', 'Hallo Anna, gerne! Ich komme am Samstag zu dir.\n\nDein Tim', 'Hallo Lisa, klar komme ich zu deiner Party!\nWas soll ich mitbringen?', 'Das machen wir gemeinsam.\n\nWir planen ein Fest.', 'Regeln\n\nHinweis: Schreibe deutlich.', 'Es gilt n <p und q> 3', 'Hallo Anna,\n\nwie geht es dir?\n\nSag mir, ob du kommst!', 'Voici ma famille :\n\nMon père est grand.\n\nDis-moi si tu viens !', 'v = g · t\n\nTipp: Die Masse spielt keine Rolle!']) expect(c(t)).toBe(t);
  });
});
