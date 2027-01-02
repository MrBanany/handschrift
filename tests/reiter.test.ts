import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { START } from '../src/fach';

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const html = read('index.html'), main = read('src/main.ts'), tour = read('src/tour.ts');
const bar = html.slice(html.indexOf('<nav class="tabbar"'), html.indexOf('</nav>'));
const all = (s: string, r: RegExp) => [...s.matchAll(r)].map((m) => m[1]);

it('drei Reiter: Text, Arbeitsblatt, Meine Schrift', () => {
  expect(all(bar, /data-tab="(\w+)"/g)).toEqual(['write', 'sheet', 'manage']);
  expect(all(bar, />([^<]+)<\/button>/g)).toEqual(['Text', 'Arbeitsblatt', 'Meine Schrift']);
});
it('jeder Weg führt zu einer Ansicht, die es gibt', () => {
  const pages = all(html, /<section id="(\w+)" class="tab/g);
  const ways = [...all(html, /data-(?:tab|goto)="(\w+)"/g), ...all(main, /\bshow\('(\w+)'\)/g)];
  expect(ways).toContain('glyphs');
  expect(ways.filter((w) => !pages.includes(w))).toEqual([]);
});
it('kein Hinweis nennt die alten Reiter', () => {
  const texts = [html, main, tour, read('src/import/pencil.ts'), read('src/export/goodnotes.ts'), read('src/sheet/ui.ts'), read('src/scan/ui.ts')].join('\n');
  expect(texts.match(/„(Schreiben|Handschriften|Zeichen)“|Reiter Zeichen/g)).toBeNull();
});
it('das Etikett oben bietet jedes Fach an', () => {
  const pick = html.slice(html.indexOf('<select id="fach"'));
  expect(all(pick.slice(0, pick.indexOf('</select>')), /value="(\w+)"/g).sort()).toEqual([...Object.keys(START), 'andere'].sort());
});
