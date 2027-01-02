// The steps of a calculation, taken apart for the layout: what stands left of the equals sign, the "| +3" behind it, and where a long one may break.
import { BOX, CARD, CORNELL, DIAGRAM, FORM, FRAC, HEAD, INDENT, MAP, NOTE, PLOT, RECHNEN, ROOT, STRUCT, TABLE } from './markers';

/** start: first token after a label or arrow ("I:", "a)", "⇔"); eq: the first equals sign; op: the "|" of "| +3" (tokens.length: none); depth: open brackets before each token. */
export interface Step { tokens: string[]; start: number; eq: number; op: number; depth: number[] }

const REL = /^(?:[=≈<>≤≥≠≡≙]|\uF709hat\uF70A=\uF70B)$/, ARROW = /[⇔⇒→↔]$/, SIGN = /^[+\-–±∓]$/, TIMES = /^[·×*:÷]$/;
const LABEL = /^(?:\(?(?:[IVX]{1,4}|\d{1,2}|[a-z])[a-z']?\)|\(?[IVX]{1,4}'{0,2}\)?[:.]?|\d{1,2}\.)$/;
const FUNCTION = /^(?:sin|cos|tan|log|lim|max|min|exp|det|arc\p{L}+|ggT|kgV)$/u;
const SPECIAL = new RegExp(`[${[BOX[0], ...CARD, NOTE, ...CORNELL, ...TABLE, PLOT[0], RECHNEN[0], DIAGRAM[0], MAP[0], STRUCT[0], HEAD].join('')}]`);
const CODE = /["#]|\p{L}{2}_\p{L}{2}|;$|[+\-*/]=|^(?:let|const|var|int|for|if|while|return)\b/u; // program code keeps its own places
const PROGRAM = /^(?:print|input|def|return|import|console|System|else|elif)\b|^(?:for|if|while)\b.*[:{]$|\p{L}{2}_\p{L}{2}|^(?:let|const|var|int)\b/u;
/** A line that only a program has: the lines around it are program code too, however much they look like a calculation. */
export const isProgram = (line: string) => PROGRAM.test(line.trim());
const OVER = new RegExp(`^${FORM[0]}over${FORM[1]}([=≈<>≤≥])${FORM[1]}[^${FORM[0]}${FORM[2]}]*${FORM[2]}$`); // "=" with "I.V." over it is an equals sign too
const rel = (x: string) => REL.test(x) || OVER.test(x);
const bare = (t: string) => t.replace(/[\u0001-\u0006\u0018\u001f]/g, '');
const wordy = (ts: string[]) => ts.filter((t) => /^\p{L}{3,}[.,!?]?$/u.test(bare(t)) && !FUNCTION.test(bare(t))).length;

/** Spaces around every equals sign that stands in no bracket, fraction or root ("x=5" is three tokens), around every operator too when all is set. */
function spaced(line: string, all: boolean): string {
  let d = 0, abs = false, out = '', form = '';
  const c = [...line.replace(/(=.*\s\|)(?=[^\s|][^|]*$)/, '$1 ')]; // "|ln": the bar stands alone
  c.forEach((ch, i) => {
    if (ch === FORM[0]) form = '';
    form += ch;
    if ('([{'.includes(ch) || ch === FRAC[0] || ch === ROOT[0] || ch === FORM[0]) d++;
    if (')]}'.includes(ch) || ch === FRAC[2] || ch === ROOT[2] || ch === FORM[2]) d = Math.max(0, d - 1); // "a)" opens nothing
    if (ch === '|' && (/\S/.test(c[i - 1] ?? ' ') || /\S/.test(c[i + 1] ?? ' '))) abs = !abs;
    const cut = d === 0 && !abs && (REL.test(ch) || (all && /[+\-±·]/.test(ch) && /[\p{L}\p{N})\]²³]/u.test(c[i - 1] ?? '')));
    out += cut ? ` ${ch} ` : ch;
  });
  return out;
}

export function parseStep(line: string, all = false): Step | null {
  if (!/[=≈<>≤≥]/.test(line) || /^[•\-–]\s/.test(bare(line)) || SPECIAL.test(line) || CODE.test(line)) return null;
  const tokens = spaced(line.replace(new RegExp(`^${INDENT}+`), ''), all).split(/\s+/).filter(Boolean), t = tokens.map(bare);
  const depth: number[] = [];
  let d = 0, abs = false;
  for (const x of t) {
    depth.push(d + (abs ? 1 : 0));
    for (const ch of x.replace(new RegExp(`${FRAC[0]}.*${FRAC[2]}|${ROOT[0]}.*${ROOT[2]}|${FORM[0]}.*${FORM[2]}`, 'g'), (m) => (m.includes(FORM[1] + ']') ? ']' : ''))) { // [F(x)]₀²: the bracket closes inside the FORM
      if ('([{'.includes(ch)) d++; else if (')]}'.includes(ch)) d = Math.max(0, d - 1); else if (ch === '|' && x !== '|') abs = !abs;
    }
  }
  let start = 0;
  const colon = t.findIndex((x) => x.length > 1 && x.endsWith(':'));
  if (colon >= 0 && colon < 6 && t.slice(0, colon + 1).every((x) => /^[\d+\-–·*IVX:()']+$/.test(x))) start = colon + 1; // "I + II:"
  else while (start < t.length && (ARROW.test(t[start]) || (LABEL.test(t[start]) && !rel(t[start + 1] ?? '=') && !SIGN.test(t[start + 1]) && !TIMES.test(t[start + 1])))) start++;
  const eq = t.findIndex((x, k) => k >= start && rel(x) && !depth[k]);
  if (eq < 0) return null;
  const left = t.slice(start, eq);
  if (left.some((x) => x.length > 1 && /[:;]$/.test(x)) || (wordy(left) && left.length > 1 && !(left.length === 2 && /^\d/.test(left[0])))) return null; // a sentence
  let op = t.findIndex((x, k) => k > eq && x === '|' && !depth[k]);
  const two = t.slice(op + 1).every((x, k, r) => !x.includes('|') || (x === '|' && /^[+\-–·*:/√]/.test(r[k + 1] ?? ''))) && /^[+\-–·*:/√]/.test(t[op + 1] ?? ''); // "| :m | ·2": two at once
  if (op < 0 || op === t.length - 1 || (!two && t.slice(op + 1).some((x) => x.includes('|')))) op = t.length;
  if (wordy(t.slice(eq + 1, op)) > 1 || /:$/.test(t.at(-1)!)) return null;
  return { tokens, start, eq, op, depth };
}

/** How well the line may break before token k: 3 before = or after a comma, 2 before + and -, 1 before · and :, 0 never (inside a bracket, after another sign). */
export function breakRank(p: Step, k: number): number {
  const x = bare(p.tokens[k]), prev = bare(p.tokens[k - 1] ?? '=');
  if (k <= p.eq || k >= p.op || p.depth[k] || rel(prev) || SIGN.test(prev) || TIMES.test(prev) || ARROW.test(prev)) return 0;
  return rel(x) || ARROW.test(x) || /[,;]$/.test(prev) ? 3 : SIGN.test(x) ? 2 : TIMES.test(x) ? 1 : 0;
}
export const isRel = (t: string) => rel(bare(t));

/** Where the rows of a step begin that is wider than max: w = width of each token with the gap behind it, x0 = where the first row starts, x(k) = where a row that begins with token k starts. */
export function breakRows(p: Step, w: number[], max: number, x0: number, x: (k: number) => number): number[] {
  const out: number[] = [];
  let from = 0, pos = x0;
  for (let k = 0; k < p.op; k++) {
    if (pos + w[k] > max) {
      let best = 0, rank = 0;
      for (let j = k; j > from; j--) { const r = breakRank(p, j); if (r > rank) { best = j; rank = r; } } // the last one that fits, but rather at an equals sign than at a plus, and at a dot only when there is nothing else
      if (best) { out.push(best); from = k = best; pos = x(best); }
    }
    pos += w[k];
  }
  return out;
}
