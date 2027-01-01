import { afterEach, describe, expect, it, vi } from 'vitest';
import { SYMBOLS } from '../src/glyphstore/symbols';
import { SUB, SUB_LETTERS, SUP, SUP_LETTERS, clean, tidy } from '../src/renderer/clean';
import { flat } from '../src/renderer/latex';
import { fromClipboard } from '../src/renderer/paste';
import { ROH } from './ki-roh';

const extra = new Set([...SUP, ...SUB, '⁺', '⁻', ...Object.values(SUP_LETTERS), ...Object.values(SUB_LETTERS), ...Object.keys(SYMBOLS), '⇌', '–', '€']);
const has = (ch: string) => extra.has(ch) || /[\p{L}\p{N} .,:;!?'"\-()/+*=%&@•]/u.test(ch);
/** What ends up on the page, markers and built formulas as plain text. */
const page = (k: keyof typeof ROH) => flat(clean(fromClipboard(ROH[k]), has)).replace(/\u0010/g, ' ').replace(/[\u0001-\u0006\u000e-\u001f]/g, '');

describe('raw copies of chatbot answers', () => {
  for (const k of Object.keys(ROH)) it(`${k}: nothing of the chat window, no LaTeX left over, pasting twice changes nothing`, () => {
    expect(page(k)).not.toMatch(/said:|gesagt:|Kopieren|Copy code|【|cite|\\|\$|[{}\u200b]|frac|Ich hoffe|Soll ich|Gerne!|Klar[!,]|Möchtest du/);
    expect(fromClipboard(fromClipboard(ROH[k]))).toBe(fromClipboard(ROH[k]));
  });
  it('marked in ChatGPT: formulas that arrive three times stand there once', () => {
    expect(fromClipboard(ROH.gpt_markiert)).toContain('Wir lösen die Gleichung $x^2 - 6x + 5 = 0$ mit der pq-Formel.');
    expect(fromClipboard(ROH.gpt_markiert)).toContain('$x_{1,2} = -\\frac{p}{2} \\pm \\sqrt{\\left(\\frac{p}{2}\\right)^2 - q}$');
    expect(fromClipboard(ROH.gpt_markiert)).toContain('Dabei ist $p$ die Zahl vor $x$ und $q = 5$.');
  });
  it('one sign per line, with the source in between', () => expect(page('gpt_zeilen')).toBe('Der Satz des Pythagoras lautet a² + b² = c² und gilt nur im rechtwinkligen Dreieck.\n\nAlso:\n\nc = √25 = 5\n\nDie Hypotenuse ist 5 cm lang.'));
  it('one sign per line, without the source (Gemini)', () => expect(page('gemini_zeilen')).toBe('Zuerst die Ableitung:\n\nf\'(x) = 2x - 4\n\nDann gilt x²=9 und damit:\n\nx₁ = 3\n\nDie Steigung ist m = 1/2\n\nFertig gerechnet.'));
  it('the copy button\'s Markdown stays as it is', () => { for (const k of ['gpt_knopf', 'gemini_knopf'] as const) expect(fromClipboard(ROH[k])).toBe(ROH[k]); });
  it('a marked table', () => expect(fromClipboard(ROH.gpt_tabelle)).toContain('| x | f(x) |\n|---|---|\n| 0 | $1$ |'));
  it('calculations under each other, lists and numbers stay as they are', () => {
    for (const t of ['2x + 3 = 11\n2x = 8\nx = 4', 'a = 3\nb = 4\nc = 5', '- a\n- b\n- x = 3', '1.000.000.000 und 222 und 100100100', 'a)\n2\nb)\n3\nc)\n4', 'x = 5\n\ny = 2', 'www.example.de, hahaha, Schifffahrt', 'f(x) = x^2\nf(2) = 4\nf(3) = 9', 'Name:\tAnna'])
      expect(fromClipboard(t)).toBe(t);
  });
});

describe('small talk around the answer', () => {
  it('goes', () => {
    for (const [a, b] of [['Klar, hier ist die Lösung:', 'Soll ich dir noch eine Aufgabe rechnen?'], ['Gerne!', 'Ich hoffe, das hilft dir weiter!\n\n---\n\nMöchtest du, dass ich dir das noch genauer erkläre?'],
      ['Gute Frage! Lass uns das Schritt für Schritt lösen:', 'Wenn du möchtest, kann ich dir auch den Graphen zeichnen.'], ['Sure! Here’s the solution:', 'Let me know if you need more help!']])
      expect(tidy(`${a}\n\nx = 3\n\n${b}`), a).toBe('x = 3');
    expect(tidy('Hier ist die Lösung:\nx = 3\nSag einfach Bescheid, wenn du Fragen hast.')).toBe('x = 3');
  });
  it('sentences that say something stay', () => {
    for (const t of ['Natürlich ist die Zahl 2 eine Primzahl.\n\nSie ist gerade.', 'Sicher ist, dass die Revolution 1789 begann.\n\nDanach …', 'Hier ist der Graph streng monoton steigend.\n\nText', 'Klar! Die Lösung ist x = 3.\n\nProbe: 3 = 3',
      'Lieber Herr Müller,\n\nIch hoffe auf eine baldige Antwort.', 'Anna: Hallo!\n\nMöchtest du ein Eis?', 'Text\n\nHoffentlich lernen wir daraus.', 'Ich hoffe, das hilft dir!'])
      expect(tidy(t)).toBe(t);
  });
});

describe('HTML of the clipboard', () => {
  afterEach(() => vi.unstubAllGlobals());
  // no DOM in these tests: just enough of one for the converter; the real one is checked in the browser
  const el = (tag: string, cls: string, ...kids: unknown[]): any => {
    const nodes = kids.map((k) => (typeof k === 'string' ? { nodeType: 3, textContent: k } : k)) as any[], all = (sel: string): any[] => nodes.flatMap((n) => (n.nodeType === 1 ? [...(n.localName === sel.split('[')[0] ? [n] : []), ...n.querySelectorAll(sel)] : []));
    return { nodeType: 1, localName: tag, childNodes: nodes, children: nodes.filter((n) => n.nodeType === 1), getAttribute: (a: string) => (a === 'class' ? cls : null), querySelectorAll: all, querySelector: (s: string) => all(s)[0] ?? null, get textContent() { return nodes.map((n) => n.textContent).join(''); } };
  };
  const katex = (tex: string, seen: string) => el('span', 'katex', el('math', '', seen, el('annotation', '', tex)), el('span', 'katex-html', seen));
  const parsed = (body: any) => vi.stubGlobal('DOMParser', class { parseFromString() { return { body, querySelector: body.querySelector }; } });
  it('takes the formulas from their source, with headings, lists and bold', () => {
    parsed(el('body', '', el('h2', '', 'Lösung'), el('p', '', 'Es gilt ', katex('x^2 = 9', 'x2=9'), '.'), el('ol', '', el('li', '', el('p', '', el('strong', '', 'Wurzel'), ' ziehen')), el('li', '', 'fertig')), el('span', 'katex-display', katex('\\frac{1}{2}', '12'))));
    expect(fromClipboard('x2=9', '<annotation encoding="application/x-tex">')).toBe('## Lösung\n\nEs gilt $x^2 = 9$.\n\n1. **Wurzel** ziehen\n2. fertig\n\n$$\\frac{1}{2}$$');
  });
  it('plain text wins when the source is missing or the copy button gave Markdown', () => {
    expect(fromClipboard('x = 9', '<h1>x = 9</h1>')).toBe('x = 9'); // would need a DOMParser
    expect(fromClipboard('Es gilt \\(x^2\\).', '<annotation encoding="application/x-tex">x</annotation>')).toBe('Es gilt \\(x^2\\).');
  });
});
