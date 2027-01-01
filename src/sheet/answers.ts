import { PROMPT_END } from './prompt';

export interface Answers { texts: Map<number, string>; unsure: Set<number>; complete: boolean }

/** Longest answer read at all, and longest text for one field. */
export const ANSWER_MAX = 100_000;
const FIELD_MAX = 2000;

const BAR = /^[\s>*•+-]*\|?\s*\**(?:feld\s*)?(\d{1,3})\**\s*[.:)]?\s*\|\s?(.*)$/i; // "12| Text", what the prompt asks for, also as a table row
const COLON = /^[\s>*•+-]*\**(?:feld\s*)?(\d{1,3})\**\s*[:.)]\**\s+(.*)$/i; // "12: Text", only where no line has a bar
const END = /^\W*ende\W*$/i, HEAD = /^\W*arbeitsblatt\b.{0,12}$/i, FENCE = /^\s*(?:`{3,}|~{3,})/;

/**
 * Reads the AI's answer: "3| Text" per field, the same number again for the next line in that field. Chatter around it, several blocks (the
 * later one counts), bold numbers, table rows and "3: Text" are fine too. Only ever plain text comes out.
 */
export function parseAnswers(raw: string): Answers {
  let text = raw.slice(0, ANSWER_MAX).replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/[│¦∣❘ǀ]/g, '|').replace(/<br\s*\/?>/gi, '\n');
  const asked = text.lastIndexOf(PROMPT_END);
  if (asked >= 0) text = text.slice(asked + PROMPT_END.length); // the whole chat was copied: the example in the prompt is no answer
  const count = (re: RegExp) => text.match(re)?.length ?? 0;
  // copied from the rendered page, all of it can end up in one line
  if (count(/^[ \t]*\d{1,3} ?\|/gm) <= 1 && count(/(?<!\S)\d{1,3}\| /g) > 1) text = text.replace(/\s+(?=\d{1,3}\| |ENDE\W*$)/g, '\n');
  if (!BAR.test(text) && !text.split('\n').some((l) => BAR.test(l))) { // { "1": "Text" }
    const json = [...text.matchAll(/"(?:feld\s*)?(\d{1,3})"\s*:\s*("(?:[^"\\]|\\.)*")/gi)];
    if (json.length) text = json.flatMap(([, n, s]) => { try { return String(JSON.parse(s)).split('\n').map((l) => `${n}| ${l}`); } catch { return []; } }).join('\n') + (/\}\s*(?:```\s*)?$/.test(text) ? '\nENDE' : '');
  }
  const lines = text.split('\n'), form = lines.some((l) => BAR.test(l)) ? BAR : COLON;
  const texts = new Map<number, string>(), unsure = new Set<number>();
  let last = 0, complete = false, open = false;
  for (const line of lines) {
    if (FENCE.test(line)) { open = !open; last = 0; continue; }
    if (HEAD.test(line)) { last = 0; continue; }
    if (END.test(line)) { complete = true; last = 0; continue; }
    const m = form.exec(line), nr = m ? Number(m[1]) : open ? last : 0; // inside the block a line without a number belongs to the field above it
    if (!nr) { last = 0; continue; }
    const part = (m ? (/^\s*\|/.test(line) ? m[2].replace(/\s*\|\s*$/, '') : m[2]) : line).replace(/\*\*|==|^`|`$/g, '').replace(/\\\|/g, '|').trim();
    if (nr !== last) { texts.set(nr, ''); unsure.delete(nr); } // a field answered once more: the new answer counts
    last = nr;
    if (/\[\?\]/.test(part)) unsure.add(nr);
    const clean = part.replace(/\[\?\]|^[[(]\s*(?:leer|bleibt leer)\s*[\])]$/gi, '').trim(), old = texts.get(nr)!;
    if (clean) texts.set(nr, `${old}${old && '\n'}${clean}`.slice(0, FIELD_MAX));
  }
  return { texts, unsure, complete };
}
