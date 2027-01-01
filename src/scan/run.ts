import { FINE, pagesOf } from '../import/load';
import { penWidth } from '../glyphstore/pen';
import type { Variant } from '../glyphstore/types';
import { flatten, type Raster } from '../segmentation/register';
import { collect, type Found } from './collect';
import { knownShapes } from './known';
import { cutPage, type Word } from './page';
import { countWords, type Line, type Transcript } from './transcript';

export interface Result { found: Found[]; notes: string[] }

/** The same pages and text give the same names, so reading them twice replaces the samples instead of doubling them. */
const nameOf = (t: Transcript) => { let h = 5381; for (const c of JSON.stringify([...t.pages])) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0; return h.toString(36); };
const breathe = () => new Promise<void>((ok) => { const ch = new MessageChannel(); ch.port1.onmessage = () => ok(); ch.port2.postMessage(0); });

/** Pages and transcript in, letters out. Everything happens on the device. `own`: samples the handwriting already has. */
export async function readNotes(files: File[], t: Transcript, own: Variant[], say: (msg: string) => void): Promise<Result> {
  const words: Word[] = [], notes: string[] = [], seen = new Set<number>();
  let nr = 0, alone: { img: Raster; pxPerMm: number } | null = null;
  const take = async (img: Raster, pxPerMm: number, n: number, lines: Line[]) => {
    say(`Seite ${nr} wird gelesen …`);
    await breathe();
    const cut = cutPage(img, pxPerMm, lines, nr);
    seen.add(n);
    if (cut.words.length < 0.6 * cut.wanted) notes.push(`Seite ${nr}: nur ${cut.words.length} von ${cut.wanted} Wörtern gefunden. Passt die Antwort zu dieser Seite?`);
    else if (cut.xh < 16) notes.push(`Seite ${nr}: Die Schrift ist sehr klein, die Buchstaben können unscharf werden.`);
    words.push(...cut.words);
  };
  for (const file of files) for await (const { img, pxPerMm } of pagesOf(file, FINE)) {
    const lines = t.pages.get(++nr), pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name), even = () => (pdf ? img : flatten(img)); // photos: even light first
    alone = nr === 1 && !lines ? { img: even(), pxPerMm } : null;
    if (lines) await take(even(), pxPerMm, nr, lines);
  }
  // one page chosen and one transcribed belong together, whatever number the AI gave it
  if (alone && t.pages.size === 1) for (const [n, lines] of t.pages) await take(alone.img, alone.pxPerMm, n, lines);
  const lost = [...t.pages.keys()].filter((n) => !seen.has(n));
  if (lost.length) notes.push(`Zu Seite ${lost.join(', ')} der Antwort gibt es keine Seite in der Datei (${nr} Seite${nr === 1 ? '' : 'n'}).`);
  if (!words.length) return { found: [], notes };
  say('Buchstaben werden ausgeschnitten …');
  await breathe();
  const pens = own.map(penWidth).filter((w) => w > 0).sort((a, b) => a - b);
  const { found, doubt } = collect(words, await knownShapes(own, words[0].shear), pens.length >= 10 ? pens[pens.length >> 1] : undefined, nameOf(t));
  for (const n of doubt) notes.unshift(`Seite ${n}: Die Antwort der KI passt wohl nicht zu dieser Seite. Deshalb ist davon nichts ausgewählt. Hast du der KI dieselbe PDF geschickt?`);
  const single = found.filter((f) => [...f.v.key].length === 1), sure = single.filter((f) => f.sure).length;
  if (!doubt.length && countWords(t) > 15 && sure < 0.6 * single.length) notes.push('Viele Buchstaben sind unsicher. Schau genau hin, oder lass die KI die Seite noch einmal abschreiben.');
  return { found, notes };
}
