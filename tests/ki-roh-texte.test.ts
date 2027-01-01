import { describe, expect, it } from 'vitest';
import { clean } from '../src/renderer/clean';
import { fromClipboard } from '../src/renderer/paste';

const has = () => true;

describe('raw AI answers, copied as they are', () => {
  it('marked code without a fence keeps its indents', () => {
    const t = fromClipboard('Suche:\n\npython\nCode kopieren\ndef f(x):\n    while x:\n        x -= 1\n\n    return x\n\nLaufzeit: O(n)');
    expect(t).toContain('```python\ndef f(x):\n    while x:\n        x -= 1\n\n    return x\n```\n');
    expect(t).toMatch(/Laufzeit: O\(n\)$/);
    expect(clean(t, has)).toContain('def f(x):\n\u0018while x:');
  });
  it('rules written as "* * *" or "⸻" are no bullets or signs', () => {
    expect(clean('Oben\n\n* * *\n\nMitte\n⸻\nUnten', has)).toBe('Oben\n\nMitte\n\nUnten');
  });
  it('<br> after a full stop in a table cell adds no comma', () => {
    expect(clean('| a | b |\n|---|---|\n| x | Es regnet.<br>Gut |', has)).toContain('Es regnet. Gut');
  });
  it('"Super Frage!" goes', () => expect(clean('Super Frage! 🙏\n\nDie Zehn Gebote stehen in Ex 20.', has)).toBe('Die Zehn Gebote stehen in Ex 20.'));
});
