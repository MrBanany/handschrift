/** One handwritten line: its words in order, null = ink that is there but must not be used (unreadable, crossed out, drawn). */
export type Line = (string | null)[];
/** What the AI read: page number -> its lines, and whether the closing ENDE came along (without it the answer was cut off). */
export interface Transcript { pages: Map<number, Line[]>; complete: boolean }

/** Longest answer taken: about 40 written pages. */
export const SCAN_MAX = 200_000;

const HEAD = /^[\s#*_>`-]*(?:seite|page|blatt)\s*(?:nr\.?\s*)?(\d{1,3})\b[\s*_:.)\]-]*(?:\([^)]*\))?[\s*_:]*$/i;
const BAR = /^[\s>*-]*(?:zeile\s*)?(\d{1,3})\s*[|│¦]\s?(.*?)\s*[|│¦]?\s*$/i; // "12| Text", what the prompt asks for
const COLON = /^\s*(?:zeile\s+)?(\d{1,3})\s*[:.)]\s+(.*)$/i; // "12: Text", "12. Text": only if the numbers really count the lines
const FRAME = /^[\s#*_`]*(?:handschrift(?:\s+v?\d+)?|ende(?:\s+der\s+\S+)?)[\s*_`.:]*$/i;
const END = /^[\s#*_`]*ende[\s*_`.:]*$/im;
const SKIP = /\[[^\]]*\]|\$[^$]*\$|\\[a-z]+|\(unleserlich\)|\(durchgestrichen\)/gi; // [?] [-] [Skizze], and formulas the AI turned into LaTeX

/** One line of text as words. Typographic signs become the ones a hand writes. */
export function words(text: string): Line {
  const t = text.normalize('NFC').replace(/[\u00a0\u2007\u2009\u202f]/g, ' ').replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, '')
    .replace(SKIP, (m) => (/\s/.test(m) ? '[?]' : m)) // a mark with spaces in it stays one word
    .replace(/(\*\*|__|~~|==)(?=\S)(.+?)(?<=\S)\1/g, '$2').replace(/`/g, '')
    .replace(/[“”‟]/g, '"').replace(/[‘’´]/g, "'").replace(/…/g, '...').replace(/[‐‑−]/g, '-').replace(/—/g, '–').replace(/➔|➜|⟶/g, '→');
  return t.split(/\s+/).filter(Boolean).map((w) => (new RegExp(SKIP.source, 'i').test(w) ? null : w));
}

/** The answer as JSON, in case the AI prefers that: { seiten: [{ seite, zeilen: [...] }] }, [["…"], ["…"]] or ["…", "…"]. */
function fromJson(text: string): Transcript | null {
  const at = text.search(/[[{]/);
  if (at < 0) return null;
  let data: unknown;
  try { data = JSON.parse(text.slice(at, Math.max(text.lastIndexOf('}'), text.lastIndexOf(']')) + 1)); } catch { return null; }
  const get = (o: unknown, ...names: string[]) => { for (const n of names) { const v = (o as Record<string, unknown> | null)?.[n]; if (v !== undefined) return v; } return undefined; };
  const str = (l: unknown) => (typeof l === 'string' ? l : get(l, 'text', 'zeile', 'inhalt', 'content'));
  const linesOf = (p: unknown) => {
    const ls = Array.isArray(p) ? p : get(p, 'zeilen', 'lines', 'text');
    return (Array.isArray(ls) ? ls.map(str) : typeof ls === 'string' ? ls.split('\n') : []).filter((l): l is string => typeof l === 'string').map((l) => words(BAR.exec(l)?.[2] ?? l)).filter((l) => l.length);
  };
  const list = Array.isArray(data) ? data : get(data, 'seiten', 'pages');
  const pages = new Map<number, Line[]>();
  if (Array.isArray(list) && !list.every((l) => typeof l === 'string')) list.forEach((p, i) => { const n = Number(get(p, 'seite', 'page', 'nummer', 'nr') ?? i + 1), ls = linesOf(p); if (ls.length) pages.set(Number.isInteger(n) && n > 0 ? n : i + 1, ls); });
  else { const ls = linesOf(Array.isArray(list) ? list : data); if (ls.length) pages.set(1, ls); }
  return pages.size ? { pages, complete: true } : null;
}

/**
 * Reads the answer to SCAN_PROMPT, pasted or from a file. Made for what chatbots really send: a code block with chatter around it,
 * several blocks (the answer went on after "weiter"), bold page headings, missing line numbers, another number style, JSON.
 */
export function parseTranscript(raw: string): Transcript {
  const text = raw.slice(0, SCAN_MAX).replace(/\r\n?/g, '\n');
  // the code blocks hold the answer, everything around them is chatter; an opened block that never closes was cut off
  const blocks = [...text.matchAll(/^[ \t]*```[^\n]*\n([\s\S]*?)(?:^[ \t]*```|$(?![\s\S]))/gm)].map((m) => m[1]).filter((b) => b.trim());
  const body = blocks.length ? blocks.join('\n') : text;
  if (/^\s*(?:json\s*)?[[{]/i.test(body)) { const j = fromJson(body); if (j) return j; }

  const rows = body.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim());
  const barred = rows.filter((l) => BAR.test(l)).length, free = rows.filter((l) => !HEAD.test(l) && !FRAME.test(l)).length;
  const bars = barred >= 0.5 * free && barred > 0; // then whatever has no number is chatter
  let seq = 0, hits = 0;
  if (!bars) for (const l of rows) { if (HEAD.test(l)) { seq = 0; continue; } const m = COLON.exec(l); if (m && Number(m[1]) === seq + 1) { hits++; seq++; } }
  const colon = !bars && hits >= 0.8 * free; // "1. Aufgabe" in the notes themselves is no line number

  const pages = new Map<number, Line[]>();
  let page = 1, last = 0;
  for (const l of rows) {
    const h = HEAD.exec(l);
    if (h) { page = Number(h[1]); last = 0; continue; }
    if (FRAME.test(l)) continue;
    const m = bars ? BAR.exec(l) : colon ? COLON.exec(l) : null;
    if (bars && !m) continue;
    const nr = m ? Number(m[1]) : 0;
    if (m && nr === 1 && last > 1 && pages.get(page)?.length) page++; // counting starts again without a heading: the next page
    last = nr;
    const ws = words(m ? m[2] : l);
    if (!ws.length) continue;
    // after "weiter" the AI may repeat the heading and the last line: a number already there is not added twice
    const key = pages.get(page) ?? [], seen = numbers.get(key);
    if (!pages.has(page)) pages.set(page, key);
    if (nr && seen?.has(nr)) continue;
    if (nr) numbers.set(key, (seen ?? new Set()).add(nr));
    key.push(ws);
  }
  return { pages, complete: END.test(body) };
}
const numbers = new WeakMap<Line[], Set<number>>();

export const countWords = (t: Transcript) => [...t.pages.values()].flat(2).filter(Boolean).length;
