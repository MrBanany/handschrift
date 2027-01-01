import { describe, expect, it } from 'vitest';
import { VERLAUF_MAX, add, parse, title, when } from '../src/verlauf';

describe('Verlauf', () => {
  it('reads old plain-string entries and survives broken storage', () => {
    expect(parse('["alt", {"t":"neu","at":5}, "  ", 7]')).toEqual([{ t: 'alt' }, { t: 'neu', at: 5 }]);
    expect(parse('kaputt')).toEqual([]);
    expect(parse(null)).toEqual([]);
  });
  it('keeps every text once, newest first, at most 20', () => {
    let list = add([], ' a ', 1);
    list = add(list, 'b', 2);
    list = add(list, 'a', 3);
    expect(list).toEqual([{ t: 'a', at: 3 }, { t: 'b', at: 2 }]);
    expect(add(list, '   ', 4)).toBe(list);
    for (let i = 0; i < 30; i++) list = add(list, `t${i}`, i);
    expect(list).toHaveLength(VERLAUF_MAX);
    expect(list[0].t).toBe('t29');
  });
  it('titles a sheet by its first readable line', () => {
    expect(title('\n### **Aufgabe 3**\n2x = 6')).toBe('Aufgabe 3');
    expect(title('- $x^2$ lösen')).toBe('x^2 lösen');
  });
  it('says when in plain words', () => {
    const now = 10 * 24 * 3600_000;
    expect(when(undefined, now)).toBe('');
    expect(when(now - 20_000, now)).toBe('gerade eben');
    expect(when(now - 5 * 60_000, now)).toBe('vor 5 Min.');
    expect(when(now - 3 * 3600_000, now)).toBe('vor 3 Std.');
    expect(when(now - 30 * 3600_000, now)).toBe('gestern');
  });
});
