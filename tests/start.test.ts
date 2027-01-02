import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { way } from '../src/start';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), page = html.slice(html.indexOf('<div id="start"'), html.indexOf('<div id="setup"'));
const states = (install: boolean, at: 'install' | 'own') => way(install, at).map((s) => s.state);

it('die Schritte zur eigenen Schrift: immer genau einer ist dran, ohne Home-Bildschirm einer weniger', () => {
  expect(states(true, 'install')).toEqual(['now', '', '']);
  expect(states(true, 'own')).toEqual(['past', 'now', '']);
  expect(states(false, 'own')).toEqual(['now', '']);
});
it('je Bildschirm höchstens ein blauer Knopf zu sehen, keine Formel im Beispiel', () => {
  for (const s of page.split('data-step="').slice(1)) expect(s.match(/class="(button )?primary"(?! hidden)/g)?.length ?? 0).toBeLessThanOrEqual(1);
  expect(/<textarea[^>]*>([^<]*)/.exec(page)![1]).not.toMatch(/[$\\*]/);
});
it('Zahl und Dauer der Zeichen kommen aus der App, nicht aus dem Text', () => {
  expect(page).not.toMatch(/\d+ (häufigsten )?Zeichen|\d+ Min/);
});
