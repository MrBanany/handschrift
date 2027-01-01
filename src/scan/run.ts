import { notesOf } from '../import/load';
import { penWidth } from '../glyphstore/pen';
import type { Variant } from '../glyphstore/types';
import { flatten } from '../segmentation/register';
import { collect, type Found } from './collect';
import { derive } from './derive';
import { knownShapes } from './known';
import { cutPage, type Word } from './page';
import { countWords, type Line, type Transcript } from './transcript';

export interface Result { found: Found[]; notes: string[] }

/** The same pages and text give the same names, so reading them twice replaces the samples instead of doubling them. */
const nameOf = (t: Transcript) => { let h = 5381; for (const c of JSON.stringify([...t.pages])) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0; return h.toString(36); };
const FEW = 12; // fewer pen strokes than this are a sketch on a scan, not a page of notes
/** Lets the browser paint the last message; a hidden tab does not paint, there the time limit goes on. */
const breathe = () => new Promise<void>((ok) => { requestAnimationFrame(() => setTimeout(ok)); setTimeout(ok, 100); });

/** Pages and transcript in, letters out. Everything happens on the device. `own`: samples the handwriting already has. */
export async function readNotes(files: File[], t: Transcript, own: Variant[], say: (msg: string) => void): Promise<Result> {
  const words: Word[] = [], notes: string[] = [], seen = new Set<number>();
  let nr = 0;
  for (const file of files) for await (const note of notesOf(file)) {
    nr++;
    // one page chosen and one transcribed belong together, whatever number the AI gave it
    const n = files.length === 1 && note.of === 1 && t.pages.size === 1 ? [...t.pages.keys()][0] : nr, lines = t.pages.get(n);
    if (!lines) continue;
    say(t.pages.size > 1 ? `Seite ${nr} von ${t.pages.size} wird gelesen …` : 'Die Seite wird gelesen …');
    await breathe();
    const ink = await note.ink(), pen = ink.length >= FEW ? cutPage(note.size, note.pxPerMm, lines, nr, ink) : null;
    let cut = pen;
    if (!pen || pen.words.length < 0.6 * pen.wanted) { // no pen strokes in there, or only for a part of the writing (the rest is a scan, say): look at the picture
      const img = await note.img(), look = cutPage(note.photo ? flatten(img) : img, note.pxPerMm, lines, nr); // photos: even light first
      if (!pen || look.words.length > pen.words.length) cut = look;
    }
    const { words: found, wanted, xh } = cut!;
    seen.add(n);
    if (found.length < 0.6 * wanted) notes.push(`Seite ${nr}: nur ${found.length} von ${wanted} Wörtern gefunden. Passt die Antwort zu dieser Seite?`);
    else if (cut !== pen && xh < 16) notes.push(`Seite ${nr}: Die Schrift ist sehr klein, die Buchstaben können unscharf werden.`);
    words.push(...found);
  }
  const lost = [...t.pages.keys()].filter((n) => !seen.has(n));
  if (lost.length) notes.push(`Zu Seite ${lost.join(', ')} der Antwort gibt es keine Seite in der Datei (${nr} Seite${nr === 1 ? '' : 'n'}).`);
  if (!words.length) return { found: [], notes };
  say('Buchstaben werden ausgeschnitten …');
  await breathe();
  const pens = own.map(penWidth).filter((w) => w > 0).sort((a, b) => a - b);
  const prior = await knownShapes(own, new Set(words.flatMap((w) => w.text)), words[0].shear, { pixels: words.some((w) => !w.ink), pen: words.some((w) => w.ink) });
  const { found, doubt } = collect(words, prior, pens.length >= 10 ? pens[pens.length >> 1] : undefined, nameOf(t));
  for (const n of doubt) notes.unshift(`Die Antwort passt nicht zu Seite ${n}. Hast du der KI dieselbe PDF geschickt?`);
  const single = found.filter((f) => [...f.v.key].length === 1), sure = single.filter((f) => f.sure).length;
  if (!doubt.length && countWords(t) > 15 && sure < 0.6 * single.length) notes.push('Viele Buchstaben sind unsicher. Schau genau hin, oder lass die KI die Seite noch einmal abschreiben.');
  // what the pages lack but can be put together from the writer's own ink: ä from a and dots, = from two dashes
  const good = found.filter((f) => f.sure).map((f) => f.v);
  if (good.length) for (const v of derive([...own, ...good])) found.push({ v, conf: 1, sure: true, word: '' });
  return { found, notes };
}
