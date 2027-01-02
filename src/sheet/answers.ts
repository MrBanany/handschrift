import { PROMPT_END } from './prompt';

/**
 * complete: it came to its end. loose: only a plain list "1. Text", whose numbers may be those of the tasks instead of the fields, or a table
 * without a heading for the answer. lost: lines between the answers that belong to no field for sure.
 */
export interface Answers { texts: Map<number, string>; unsure: Set<number>; complete: boolean; loose: boolean; lost: string[] }

/** Longest answer read at all, and longest text for one field. */
export const ANSWER_MAX = 100_000;
const FIELD_MAX = 2000;

const BAR = /^[\s>*•+-]*\|?\s*[*_]*\[?(?:feld\s*)?(\d{1,3})\]?[*_]*\s*[.:)]?\s*\\?\|\s?(.*)$/i; // "12| Text", what the prompt asks for, also as a table row
const FIELD = /^[\s>*•+#-]*[*_]*\[?feld\s*(\d{1,3})(?!\d|\s*(?:[-–,&+]|bis|und)\s*\d{1,3}\s*[:|\]])(?:\s*\([^)\n]*\))?(?:\]\s*:?|(?=[\s*_:]*$)|[*_]*\s*(?:[:=–—→]|-(?=\s)))[*_]*\s*(.*)$/i; // "Feld 12: Text", "[Feld 12] Text", or "Feld 12" above it
const COLON = /^[\s>*•+-]*\**(\d{1,3})\**\s*[:.)]\**\s+(.*)$/; // "12: Text", only where no line has one of the others
const NEAR = /^\W*(?:feld(?:er)?\s*)?\d[\d\s,–-]*[a-z]?\s*\|/i; // meant as an answer, but for which field?
const END = /^\W*ende\W*$/i, HEAD = /^\W*arbeitsblatt\b.{0,12}$/i, FENCE = /^\s*(?:`{3,}|~{3,})/;
const TITLE = /^[\s#*_>]*(?:aufgabe|seite|teil)\s*\d+[a-z]?\b[^|]{0,60}$/i, RULED = /^\s*\|?[\s:|-]*-{2,}[\s:|-]*\|[\s:|-]*$/;
const EMPTY = /^[*_]?(?:[[(]\s*(?:leer|bleibt leer|leer lassen|leer gelassen)\s*[\])]|(?:bleibt )?leer\.?|\[\s*\]|☐)[*_]?$/i, CROSS = /^(?:\[\s*[x✓✔]\s*\]|[☒☑✅✓✔])$/i;

/** Tables become "12| Text". One with more columns than number and answer needs its headings to tell which is the answer (false: it was guessed). */
function tables(lines: string[]): boolean {
  let sure = true;
  const tabs = !lines.some((l) => BAR.test(l)) && lines.some((l) => /^\s*(?:feld\s*)?\d{1,3}\t/i.test(l)); // a table copied from the page
  const cells = (l: string) => (tabs ? l.split('\t') : l.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/)).map((c) => c.trim());
  for (let i = 0; i < lines.length; i++) {
    const head = cells(lines[i]), from = tabs ? i + 1 : i + 2;
    if (head.length < 3 || (tabs ? /^\W*(?:feld\s*)?\d/i.test(lines[i]) : !RULED.test(lines[i + 1] ?? ''))) continue;
    const named = head.findIndex((h) => /antwort|lösung|ergebnis|eintrag|answer/i.test(h)), at = named < 0 ? head.length - 1 : named, nr = Math.max(0, head.findIndex((h) => /^\W*(?:feld|nr|nummer|#)/i.test(h)));
    if (named < 0) sure = false;
    for (i = from; i < lines.length && lines[i].includes(tabs ? '\t' : '|'); i++) {
      const row = cells(lines[i]);
      if (row.length > head.length && at < head.length - 1) sure = false; // a bar inside one of the cells
      lines[i] = `${row[nr]}| ${row.slice(at, at === head.length - 1 ? undefined : at + 1).join('|')}`;
    }
  }
  if (tabs) lines.forEach((l, i) => { lines[i] = l.replace(/^(\s*(?:feld\s*)?\d{1,3})\t/i, '$1| '); });
  return sure;
}

/** Copied from the rendered page, several answers can end up in one line: a new one begins at the next number with its bar, but not inside a formula ("2x = 10| :2"). */
function split(line: string): string[] {
  const out: string[] = [];
  let from = 0, nr = -1, tight = false;
  for (const m of line.matchAll(/(?<!\S)(\d{1,3})\|/g)) {
    const before = line.slice(from, m.index), n = Number(m[1]);
    const close = line[m.index + m[0].length] !== ' '; // "3|Rom"; then all of them are written like that, and "3|x|" is a formula
    if (nr < 0 ? close && !!before.trim() && !HEAD.test(before) : close !== tight || (n !== nr && n !== nr + 1)) continue;
    if ((before.match(/\$/g)?.length ?? 0) % 2 || /[=+\-−·*:/<>≤≥(]\s*$/.test(before)) continue;
    tight = close;
    if (before.trim()) out.push(before.trim());
    from = m.index; nr = n;
  }
  const rest = line.slice(from), end = nr < 0 ? null : /\s+ENDE\W*$/.exec(rest);
  return end ? [...out, rest.slice(0, end.index), 'ENDE'] : [...out, rest];
}

/**
 * Reads the AI's answer: "3| Text" per field, the same number again for the next line in that field. Chatter around it, several blocks (the
 * later one counts), bold numbers, tables, "Feld 3: Text" and "3: Text" are fine too. Only ever plain text comes out.
 */
export function parseAnswers(raw: string): Answers {
  let text = raw.slice(0, ANSWER_MAX).replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\ufe0f]/g, '').replace(/[│¦∣❘ǀ｜]/g, '|').replace(/<br\s*\/?>/gi, '\v').replace(/[ \t]{60,}/g, ' ') // thousands in a row would hold up the page for minutes
    .replace(/\[cite(?:_start|_end)?[^\]\n]*\]/g, ''); // Gemini puts these in front of a line, too
  const asked = text.lastIndexOf(PROMPT_END);
  if (asked >= 0) text = text.slice(asked + PROMPT_END.length); // the whole chat was copied: the example in the prompt is no answer
  let lines = text.split('\n');
  const sure = tables(lines);
  lines = lines.flatMap(split);
  if (!lines.some((l) => BAR.test(l))) { // { "1": "Text" }
    const json = [...text.matchAll(/"(?:feld\s*)?(\d{1,3})"\s*:\s*("(?:[^"\\]|\\.)*")/gi)];
    if (json.length) lines = [...json.flatMap(([, n, s]) => { try { return String(JSON.parse(s)).split('\n').map((l) => `${n}| ${l}`); } catch { return []; } }), ...(/\}\s*(?:```\s*)?$/.test(text) ? ['ENDE'] : [])];
  }
  const form = [BAR, FIELD, COLON].find((f) => lines.some((l) => f.test(l))) ?? BAR, given = new Set(lines.map((l) => Number(form.exec(l)?.[1])));
  const texts = new Map<number, string>(), unsure = new Set<number>(), lost: string[] = [];
  let redo: { nr: number; next: number; old: string } | null = null; // a number once more: all of the answer again, or a slip?
  const settle = (next = 0) => { if (redo && next !== redo.next) { unsure.add(redo.nr); if (redo.old) lost.push(`${redo.nr}| ${redo.old}`); } redo = null; };
  let last = 0, complete = false, open = false, gap = false, run: number[] = [], maybe: string[] = []; // gap: an empty line came after the field's text. maybe: lost, if more answers follow
  const stop = () => { settle(); last = 0; gap = false; run = []; maybe = []; };
  for (const line of lines) {
    if (FENCE.test(line)) { open = !open; stop(); continue; }
    if (HEAD.test(line)) { stop(); continue; }
    if (END.test(line)) { complete = true; stop(); continue; }
    let m = form.exec(line);
    if (!m && form === BAR && last) { const q = FIELD.exec(line) ?? COLON.exec(line); if (q && Number(q[1]) === last + 1 && !given.has(last + 1)) m = q; } // the bar forgotten once
    if (!m) {
      if (!line.trim()) { gap ||= !open && !!last && !!texts.get(last); continue; }
      if (TITLE.test(line) || (!open && /^\s*#{1,6}\s/.test(line))) { gap = true; continue; }
      if (NEAR.test(line)) { lost.push(line); continue; }
      if (!last) continue;
      if (gap && !open) { maybe.push(line); continue; }
      const n = Number(/^\s*(\d{1,3})\s/.exec(line)?.[1]);
      if (n === last + 1 && !given.has(n)) unsure.add(last); // "4 Rom" below field 3: the next answer, or its next line?
    }
    const nr = m ? Number(m[1]) : last;
    if (!nr) { lost.push(line); continue; } // counted from 0
    if (m) { lost.push(...maybe); maybe = []; gap = false; }
    const part = (m ? (/^\s*\|/.test(line) ? m[2].replace(/\s*\|\s*$/, '') : m[2]) : line).replace(/\*\*|==|^`|`$/g, '').replace(/\\\|/g, '|').replace(/\s*\v\s*/g, '\n').trim();
    if (nr !== last) {
      if (form === COLON && texts.has(nr)) { last = 0; continue; } // a second list explains the first
      settle(nr);
      const old = texts.get(nr) ?? '';
      texts.set(nr, ''); unsure.delete(nr); // a field answered once more: the new answer counts
      if (run.includes(nr)) { redo = { nr, next: run[run.indexOf(nr) + 1], old }; run = []; }
      run.push(nr);
    }
    last = nr;
    if (/\[\?\]/.test(part)) unsure.add(nr);
    const bare = part.replace(/\[\?\]/g, '').trim(), clean = EMPTY.test(bare) && !(texts.get(nr) && /^leer/i.test(bare)) ? '' : CROSS.test(bare) ? 'x' : bare, old = texts.get(nr)!;
    if (clean) texts.set(nr, `${old}${old && '\n'}${clean}`.slice(0, FIELD_MAX));
  }
  settle();
  const said = [...texts.values()].filter(Boolean);
  if (form === COLON && said.length && said.filter((t) => /\?\W*$/.test(t)).length * 2 >= said.length) texts.clear(); // a tutor's list of questions, no answers
  return { texts, unsure, complete, loose: texts.size > 0 && (form === COLON || !sure), lost: lost.map((l) => l.trim()) };
}
