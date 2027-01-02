import { describe, expect, it } from 'vitest';
import { TEXT_MAX } from '../src/handover';
import { clean } from '../src/renderer/clean';
import { explainPrompt, NOTES_PROMPT, sheetContent } from '../src/verstehen';

describe('Notizen abschreiben', () => {
  it('takes the codeblock and chemistry rules from the homework prompt', () => {
    expect(NOTES_PROMPT).toContain('genau einem Codeblock');
    expect(NOTES_PROMPT).toContain('\\ce{CH4');
    expect(NOTES_PROMPT).not.toContain('\n\n\n');
    expect(NOTES_PROMPT.length).toBeLessThan(2000);
  });
  it('keeps the marks for unreadable words and drawings', () => {
    expect(clean('Die [?] der Zelle\n[Zeichnung]', () => true)).toBe('Die [?] der Zelle\n[Zeichnung]');
  });
});

describe('Kannst du es erklären?', () => {
  it('puts the job before the text and stays short enough to paste', () => {
    expect(explainPrompt(' 2x = 4 ')).toMatch(/3 kurze Fragen[\s\S]*\n\n2x = 4$/);
    const long = explainPrompt('a'.repeat(TEXT_MAX));
    expect(long.length).toBe(TEXT_MAX);
    expect(long.endsWith('[gekürzt]')).toBe(true);
  });
  it('lists the answers in order and asks for a photo where the sheet has no text', () => {
    const answers = [{ nr: 2, text: '$x = 5$' }, { nr: 1, text: 'Zelle' }];
    const full = sheetContent(['Nenne: [Feld 1]'], answers);
    expect(full).toContain('Nenne: [Feld 1]');
    expect(full).toMatch(/Feld 1: Zelle\nFeld 2: \$x = 5\$$/);
    expect(full).not.toContain('Foto');
    expect(sheetContent([''], answers)).toContain('Foto');
  });
});
