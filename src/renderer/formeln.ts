// The last step before a formula is written: what is raised, lowered or stands in tall brackets becomes a FORM the layout draws.
// It works on clean()'s result, so x^(n+1) typed by hand looks the same as x^{n+1} from an AI answer.
import { SUP, SUP_LETTERS } from './clean';
import { DIAGRAM, FORM, FRAC, MAP, PLOT, RECHNEN, ROOT, SP } from './markers';

const form = (kind: string, ...parts: string[]) => FORM[0] + [kind, ...parts.map((p) => p.trim().replace(/ +/g, SP))].join(FORM[1]) + FORM[2];
const OPEN = FRAC[0] + ROOT[0] + FORM[0], CLOSE = FRAC[2] + ROOT[2] + FORM[2], BREAK = FRAC[1] + ROOT[1] + FORM[1];
/** ² -> 2, ⁻ -> -, ⁿ -> n */
const PLAIN: Record<string, string> = { ...Object.fromEntries([...SUP].map((c, i) => [c, String(i)])), '⁺': '+', '⁻': '-', ...Object.fromEntries(Object.entries(SUP_LETTERS).map(([a, b]) => [b, a])) };

/** Where the bracket that opens at i closes, -1 if it does not (or only outside the fraction or root it stands in). */
function closing(t: string, i: number): number {
  let depth = 0, inner = 0;
  for (let k = i; k < t.length; k++) {
    if (OPEN.includes(t[k])) inner++;
    else if (CLOSE.includes(t[k])) { if (--inner < 0) return -1; }
    else if (!inner && BREAK.includes(t[k])) return -1;
    else if (!inner && t[k] === '(') depth++;
    else if (!inner && t[k] === ')' && !--depth) return k;
  }
  return -1;
}

const BASE = "[\\p{L}\\p{N})\\]}|'′\u0013\u001e\uF70B]";
// below: only after a single letter (or log, max …), so a_(n+1) but not name_(x)
const SCRIPT = new RegExp(`(?<=${BASE})\\^\\(|(?<=(?<![\\p{L}\\p{N}_])(?:\\p{L}|log|max|min)|[)\\]\uF70B])_\\(`, 'gu');
/** x^(n+1), x_(n+1), A^T, m_Gesamtmasse -> sup / sub. */
function scripts(t: string): string {
  for (let from = 0; ;) {
    SCRIPT.lastIndex = from;
    const m = SCRIPT.exec(t);
    if (!m) break;
    const end = closing(t, m.index + 1);
    if (end < 0) { from = m.index + 2; continue; }
    const done = form(m[0][0] === '^' ? 'sup' : 'sub', scripts(t.slice(m.index + 2, end)));
    t = t.slice(0, m.index) + done + t.slice(end + 1);
    from = m.index + done.length;
  }
  return t.replace(new RegExp(`(?<=${BASE})\\^([\\p{L}\\p{N}*∞])(?![\\p{L}\\p{N}])`, 'gu'), (_, x: string) => form('sup', x))
    .replace(/(?<=(?<![\p{L}\p{N}_])\p{L})_(\p{L}{9,}|\p{Script=Greek}|∞)(?![\p{L}\p{N}_])/gu, (_, x: string) => form('sub', x));
}

const TALL = new RegExp(`${FRAC[0]}|${FORM[0]}(?:[a-zA-Z]\\d+|fence)${FORM[1]}`);
// not text in brackets, no cell, card or bold borders, and short enough to stay on one line as one piece
const fits = (x: string) => TALL.test(x) && x.length < 90 && !/[\u0001-\u0006\u000e\u000f\u0014-\u001c\u001f\uf701-\uf708]|\p{L}{4,}[ \u0010]+\p{L}{3,}/u.test(x);
const GRID = new RegExp(`^${FORM[0]}[a-zA-Z]\\d+${FORM[1]}`);
const PAIR: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
const EVAL = FORM[0] + 'side' + FORM[1] + ']' + FORM[1];

/** ( ), [ ], { } and | | around a fraction or matrix -> one fence, as tall as what stands inside; [F(x)] keeps its limits with it. */
function fences(t: string): string {
  let out = '';
  const open: { c: string; at: number }[] = [];
  const close = (c: string, lo = '', up = '') => {
    const o = open.at(-1);
    if (!o || o.c !== (PAIR[c] ?? c)) return false;
    const body = out.slice(o.at + 1);
    if (!fits(body)) return false;
    open.pop();
    out = out.slice(0, o.at) + form('fence', o.c, body, c, lo, up);
    return true;
  };
  /** An exponent right behind a tall bracket (²) goes up to its top. */
  const raised = (i: number) => {
    let x = '';
    while (PLAIN[t[i + 1]]) x += PLAIN[t[++i]];
    if (x) out += form('sup', x);
    return i;
  };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (t.startsWith(EVAL, i)) {
      while (open.at(-1)?.c === '|') open.pop();
      const end = t.indexOf(FORM[2], i), [lo, up = ''] = t.slice(i + EVAL.length, end).split(FORM[1]);
      if (!/[\uf709\u0007\u0011]/.test(lo + up) && close(']', lo, up)) { i = end; continue; }
    }
    if (OPEN.includes(c)) open.push({ c: '', at: out.length });
    else if (CLOSE.includes(c) || BREAK.includes(c)) {
      while (open.length && open.at(-1)!.c) open.pop();
      const o = CLOSE.includes(c) ? open.pop() : undefined;
      if (o && GRID.test(out.slice(o.at))) { out += c; i = raised(i); continue; }
    } else if ('([{'.includes(c)) open.push({ c, at: out.length });
    else if (PAIR[c]) {
      while (open.at(-1)?.c === '|') open.pop(); // P(A|B)
      if (close(c)) { i = raised(i); continue; }
      if (open.at(-1)?.c) open.pop();
    } else if (c === '|' && t[i + 1] === '|') { out += c; i++; } // parallel, a norm
    else if (c === '|') {
      if (open.at(-1)?.c !== '|') open.push({ c, at: out.length });
      else if (/[=⇔⇒→<>≤≥]/.test(out.slice(open.at(-1)!.at))) open.at(-1)!.at = out.length; // "| :2" was a step beside the equation, this one opens
      else if (close(c)) { i = raised(i); continue; }
      else open.pop();
    }
    out += c;
  }
  return out;
}

export const shape = (text: string) => text.split('\n').map((l) => (!/[\^_\u0011\uf709]/.test(l) || (MAP[0] + DIAGRAM[0] + PLOT[0] + RECHNEN[0]).includes(l[0]) ? l : fences(scripts(l)))).join('\n');
