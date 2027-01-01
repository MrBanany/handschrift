import { MM } from '../template/layout';

/** Characters made of separate parts (dots, strokes above each other): fewer pen strokes than this is never the whole character. */
const PARTS: Record<string, number> = { i: 2, j: 2, ä: 3, ö: 3, ü: 3, Ä: 3, Ö: 3, Ü: 3, '!': 2, '?': 2, ':': 2, '"': 2 };
/** Mostly written in two or more strokes, by some people in one: wait longer after the first. */
const OFTEN_TWO = 'tfxkzABDEFGHIJKMNPQRTXYZ457';
const PAUSE = 1000, LONG = 2200;

/** A mere touch of the pen or the hand in the box of a letter or digit: no character. */
export function onlyTouched(key: string, strokes: number[][]): boolean {
  if (!/[\p{L}\p{N}]/u.test(key)) return false;
  const span = (o: number) => { const v = strokes.flatMap((s) => s.filter((_, i) => i % 3 === o)); return Math.max(...v) - Math.min(...v); };
  return Math.max(span(0), span(1)) < 2 * MM;
}

/** How long the pen must rest before the next character comes by itself, in ms; 0 = not yet finished, wait for "Weiter". */
export function restAfter(key: string, strokes: number[][]): number {
  if (strokes.length < (PARTS[key] ?? 1)) return 0;
  if (onlyTouched(key, strokes)) return 0;
  return strokes.length === 1 && OFTEN_TWO.includes(key) ? LONG : PAUSE;
}

const NAMES: Record<string, string> = { '.': 'einen Punkt', ',': 'ein Komma', '!': 'ein Ausrufezeichen', '?': 'ein Fragezeichen', ':': 'einen Doppelpunkt', '-': 'einen Bindestrich', '(': 'eine Klammer auf', ')': 'eine Klammer zu', '"': 'Anführungszeichen' };
/** "ein kleines" o, "ein großes" O, "die Ziffer" 0: they look alike on the screen. */
export const nameOf = (key: string) => NAMES[key] ?? (/\p{N}/u.test(key) ? 'die Ziffer' : /\p{Lu}/u.test(key) ? 'ein großes' : 'ein kleines');
