import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { stages, timeText } from '../src/import/auto';
import { QUICK_KEYS, quickBoxes } from '../src/template/layout';
import { LETTERS, SHEET } from '../src/tour-ink';

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const tour = read('src/tour.ts'), html = read('index.html'), ui = read('src/sheet/ui.ts');
const howto = html.slice(html.indexOf('<div id="howto"'), html.indexOf('<div id="tour"'));
const plain = (s: string) => s.replace(/<[^>]+>/g, '');
const app = plain(html.replace(howto, '') + read('src/main.ts') + ui + read('src/sheet/ablage.ts'));
/** What can be read on the screen as a whole: a button, a heading, a summary, or the name a script gives to one. */
const shown = new Set([...[...html.replace(howto, '').matchAll(/<b>([^<]+)<\/b>/g)].map((m) => m[1]), ...[...html.replace(howto, '').matchAll(/<(button|summary|h\d|b|label)\b[^>]*>(.*?)<\/\1>/gs)].map((m) => plain(m[2]).trim()), ...[...(read('src/main.ts') + ui + read('src/sheet/ablage.ts')).matchAll(/'([^'\n]+)'/g)].map((m) => m[1])]);
const script = tour.slice(tour.indexOf('const SCENES'), tour.indexOf('const START'));
const scenes = script.split(/\{ name: /).slice(1).map((s) => ({
  dur: Number(/dur: (\d+)/.exec(s)![1]),
  subs: [...s.slice(0, s.indexOf('on: [')).matchAll(/\[(\d+|FULL), '([^']+)', (\d+)\]/g)].map((m) => ({ from: m[1] === 'FULL' ? Number(/FULL = (\d+)/.exec(tour)![1]) : Number(m[1]), text: m[2], still: Number(m[3]) })),
}));
const names = [...(scenes.flatMap((s) => s.subs.map((q) => q.text)).join(' ') + howto.replace(/<[^>]+>/g, '')).matchAll(/„([^“]+)“/g)].map((m) => m[1]);

describe('Kurz-Video und So geht’s', () => {
  it('fünf Teile, zusammen höchstens 75 Sekunden', () => {
    expect(scenes).toHaveLength(5);
    expect(scenes.reduce((n, s) => n + s.dur, 0)).toBeLessThanOrEqual(75000);
  });
  it('jeder Satz steht lange genug, sein Standbild liegt in seiner Zeit', () => {
    for (const { dur, subs } of scenes) subs.forEach((s, i) => {
      const end = subs[i + 1]?.from ?? dur;
      expect(end - s.from, s.text).toBeGreaterThanOrEqual(1600);
      expect(s.still >= s.from && s.still < end, s.text).toBe(true);
    });
  });
  it('nennt nur Knöpfe, die es in der App gibt', () => {
    const gone = [...new Set(names)].filter((n) => !app.includes(n));
    expect(names.length).toBeGreaterThan(10);
    expect(gone).toEqual([]);
  });
  it('„So geht’s“ nennt Knöpfe beim ganzen Namen', () => { // but for the one of the iPad's own menu
    const named = [...plain(howto).matchAll(/„([^“]+)“/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(12);
    expect([...new Set(named)].filter((n) => n !== 'Zum Home-Bildschirm' && !shown.has(n))).toEqual([]);
  });
  it('fünf Abschnitte mit höchstens vier Schritten, jeder Knopf führt zu einer Seite', () => {
    const parts = howto.split('<details').slice(1);
    expect(parts.map((p) => /<b [^>]*>(.*?)<\/b>/.exec(p)![1])).toEqual(['Text schreiben', 'Arbeitsblatt ausfüllen', 'Meine Schrift einrichten', 'Nach GoodNotes', 'Wenn etwas nicht klappt']);
    for (const p of parts) expect(p.split('<li>').length - 1, p.slice(0, 80)).toBeLessThanOrEqual(4);
    for (const [, to] of howto.matchAll(/data-goto="(\w+)"/g)) expect(html).toContain(`<section id="${to}"`);
  });
  it('Zeichen, Etappen, Minuten und die ersten Zeichen stimmen', () => {
    const lots = stages(quickBoxes(new Set())), time = timeText(QUICK_KEYS.length, 5000).replace('Min.', 'Minuten');
    expect(howto).toContain(`${QUICK_KEYS.length} Zeichen in ${lots.length} Etappen, zusammen ${time}`);
    expect(script).toContain(`In ${lots.length} kleinen Etappen`);
    expect(read('README.md')).toContain(`${time}, in ${lots.length} kleinen Etappen`);
    expect(LETTERS.map(([k]) => k)).toEqual(lots[0].slice(0, LETTERS.length).map((b) => b.key));
  });
  it('die Sätze im Nachbau stehen so auch in der App', () => {
    for (const t of ['Blatt und Auftrag stecken zusammen in einem Bild.', 'Exportieren und ChatGPT wählen (ohne Konto).', 'Mehrere Seiten gehen auf einmal.', 'Geschafft, deine Handschrift ist fertig', 'Text in deiner Schrift ansehen']) {
      expect(tour).toContain(t);
      expect(ui + read('src/import/pencil.ts')).toContain(t);
    }
  });
  it('für jedes Feld des Arbeitsblatts gibt es eine Antwort', () => {
    expect(SHEET).toHaveLength(/const SPOTS = \[(.*)\];/.exec(tour)![1].split('], [').length);
  });
});
