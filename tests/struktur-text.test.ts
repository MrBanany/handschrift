import { describe, expect, it } from 'vitest';
import { strukturtext } from '../src/renderer/strukturtext';

const t = (s: string) => strukturtext(s.replace(/^\n/, ''));
describe('Strukturformel aus Buchstaben und Strichen', () => {
  it('Ethanol mit allen H', () => expect(t(`
    H   H
    |   |
H – C – C – O – H
    |   |
    H   H`)).toBe('[[CCO voll]]'));
  it('Kurzschreibweise mit Abzweig', () => expect(t('CH3–CH–CH3\n    |\n    OH')).toMatch(/^\[\[C(?:C\(C\)O|C\(O\)C) voll\]\]$/));
  it('Doppelbindungen: schräg, senkrecht, waagerecht', () => {
    expect(t('H     H\n \\   /\n  C=C\n /   \\\nH     H')).toBe('[[C=C voll]]');
    expect(t('    H   O\n    |   ||\nH - C - C - O - H\n    |\n    H')).toMatch(/^\[\[CC\((?:=O\)O|O\)=O) voll\]\]$/);
    expect(t('CH₃-CH-COOH\n    |\n    NH₂')).toMatch(/voll\]\]$/);
  });
  it('unklar oder etwas anderes bleibt, wie es ist', () => {
    for (const s of ['C – C – C\n|\nC', 'H\n|\nH', '| H | O |\n|---|---|\n| C | N |', 'I\n|\nI – I', 'a\n|\nb']) expect(strukturtext(s)).toBe(s);
  });
});
