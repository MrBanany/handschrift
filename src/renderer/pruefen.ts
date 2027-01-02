import { compile } from './plot';

/** A line whose numbers don't add up. at: where the line starts in the text. */
export interface Slip { at: number; line: string; says: string }

const WORD = /\p{L}{3,}/u, OWN_TEST = /falsch|wahr|widerspruch|kein|nicht|lösung|probe|stimm|\?|≠|↯|✗|❌/i; // a pupil's own check may end in "5 = 7, falsch"
const OPERATOR = /[\d)x²³][+\-*/^]|sqrt/;

/** One side as plain arithmetic ("2*3+4"), or null where the app would have to guess: units, functions, mixed numbers, "1.000", 6:2(1+2), 1/2x. */
function side(src: string): string | null {
  let s = src.trim();
  if (/\d\s+[\d\\]|\d\.\d{3}(?!\d)|sqrt\[|\\sqrt\d|∛|∜|[…%|]|\.\.|\d\\[dt]?frac/.test(s)) return null;
  s = s.replace(/\\[,;:! ]|\\left|\\right|\s+/g, '').replace(/\\[dt]frac/g, '\\frac').replace(/√(\d+|x)/g, 'sqrt($1)').replace(/√/g, 'sqrt').replace(/\{,\}/g, ',');
  for (let i = 0; i < 4; i++) s = s.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '(($1)/($2))');
  s = s.replace(/\\(?:cdot|times)|[·×⋅]/g, '*').replace(/\\div|[÷:]/g, '/').replace(/[−–]/g, '-').replace(/²/g, '^2').replace(/³/g, '^3').replace(/\\sqrt/g, 'sqrt').replace(/\{/g, '(').replace(/\}/g, ')').replace(/(\d),(?=\d)/g, '$1.');
  return s && /^(?:[\d.+\-*/^()x]|sqrt(?=\())+$/.test(s) && !/\/(?:[\d.]+|\([^()]*\))[x(s]|\)\d|-\d+(?:\.\d+)?\^|\d*\.\d*\./.test(s) ? s : null;
}
const value = (s: string) => { const v = s.includes('x') ? undefined : compile(s)?.(NaN); return v !== undefined && Number.isFinite(v) ? v : null; };
const PLAIN = /^-?\d+(?:\.\d+)?$/;
/** How far a written result may be off: a whole sum of whole numbers not at all, else one in its last digit or 1 % (what came before may be rounded). */
const slack = (from: string, v: number, to: string) => (Math.abs(v - Math.round(v)) < 1e-9 && !(from + to).includes('.') ? 1e-9 : Math.max(10 ** -(to.split('.')[1]?.length ?? 0), Math.abs(v) / 100));
const say = (v: number) => String(Math.round(v * 1000) / 1000).replace('.', ',').replace('-', '−');
const show = (s: string) => s.trim().replace(/\\(?:cdot|times)/g, '·').replace(/\\div/g, ':').replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2').replace(/\\[,;:! ]|\\left|\\right/g, '').replace(/\{,\}/g, ',').replace(/\s+/g, ' ');

/**
 * Calculations in a text that are wrong for certain: "12 · 4 = 46", and an "x = 5" that does not solve the equation above it.
 * Everything it is not sure about is passed over in silence, so finding nothing does not mean that all is right.
 */
export function pruefe(text: string): Slip[] {
  const out: Slip[] = [], lines = text.split('\n');
  let at = 0, fence = '', eq: { f: (x: number) => number; line: string } | null = null, solved = false;
  lines.forEach((raw, i) => {
    const start = at; at += raw.length + 1;
    const mark = /^\s*(?:```|~~~)\s*(\w*)/.exec(raw);
    if (mark) { fence = fence ? '' : mark[1] || 'text'; return; }
    if (/\[\[/.test(raw) || (fence && !/^(?:text|txt|plaintext|markdown|md|latex|math)$/i.test(fence))) return; // drawings, program code
    const bare = raw.replace(/\*\*|__|==/g, '').replace(/\\(?:boxed|underline)\{((?:[^{}]|\{[^{}]*\})*)\}/g, '$1').replace(/\\(?:quad|qquad)/g, ' ').replace(/\\(?:mid|vert)\b/g, '|').replace(/\\approx/g, '≈');
    if (/^\s*[-–*•]\s+[\d(]/.test(bare)) return; // a list or a minus?
    const maths = [...bare.matchAll(/\$\$?([^$]+)\$\$?|\\[([](.+?)\\[\])]/g)].map((m) => m[1] ?? m[2]);
    const own = bare.replace(/^\s*(?:[-*•]|\(?\d{1,2}[.)]|\(?[a-h]\))\s+/, '').replace(/^[^=≈\\$]*\p{L}{2,}[^=≈:\\$]*:\s+/u, '').replace(/^\s*(?:\$\$?|\\[([])/, '').replace(/(?:\$\$?|\\[\])])\s*$/, '');
    const label = own !== bare.trim() && /^\s*(?:\(?\d{1,2}[.)]|\(?[a-h]\)|[^=\\$]*\p{L}{2,}[^=:\\$]*:)/u.test(bare);
    const prose = WORD.test(bare.replace(/\\[a-z]+/gi, ''));
    if (label || prose || /^\s*(?:#|-{3}|\||\(?\d{0,2}[a-h]?[.)])/.test(bare) || /[a-wyzA-Z]/.test(bare.replace(/\\[a-z]+/gi, '').replace(/\|.*$/, ''))) { eq = null; solved = false; } // another task, or words that may change what x is
    const near = OWN_TEST.test(raw.replace(/\\[a-z]+/gi, '') + (WORD.test(lines[i + 1] ?? '') ? lines[i + 1] : ''));
    for (const part of maths.length && prose ? maths : [own]) {
      const calc = part.replace(/^\s*(?:\\(?:Right|Left|Leftright|right)arrow|\\iff|\\implies|[⇔⇒→])\s*/, '').replace(/\s*\|\s*[+\-−–·*:÷/√(\\].*$/, '').replace(/[.,;]?\s*$/, '');
      if (/[<>≤≥≠±]|\\(?:le|ge|ne|pm|lt|gt)/.test(calc)) continue;
      const cut = calc.split(/[=≈]/), s = cut.map(side);
      if (s.length < 2) continue;
      const sol = /^\s*x(?:_\{?\d\}?|[₁₂₃₄])?\s*$/.test(cut[0]) ? s.slice(1) : null;
      // each side with the next: only from a sum to what it makes, and not where all is zeros and ones (binary)
      for (let k = 0; k + 1 < s.length && !near; k++) {
        const a = s[k], b = s[k + 1], v = a && OPERATOR.test(a) ? value(a) : null, w = b ? value(b) : null;
        if (v === null || w === null || !/[2-9]/.test(a! + b!) || Math.abs(v - w) <= slack(a!, v, b!) + (PLAIN.test(b!) ? 0 : Math.abs(v) / 100)) continue;
        out.push({ at: start, line: `${show(cut[k])} = ${show(cut[k + 1])}`, says: `Die App kommt auf ${say(v)}.` });
        break;
      }
      if (sol) {
        const last = sol.at(-1), v = last ? value(last) : null;
        solved = true;
        if (!eq || v === null || sol.includes(null) /* "x = 3, y = 1" */ || out.at(-1)?.at === start) continue;
        const u = PLAIN.test(last!) && !last!.includes('.') ? 0 : 10 ** -(last!.split('.')[1]?.length ?? 3), g = [v - u, v, v + u].map(eq.f);
        if (g.some((y) => !Number.isFinite(y)) || g.some((y) => Math.abs(y) < 1e-6) || g.some((y) => y > 0 !== g[0] > 0)) continue;
        out.push({ at: start, line: `x = ${say(v)}`, says: `Eingesetzt in ${eq.line} geht es nicht auf.` });
      } else if (!prose && s.length === 2 && s[0] && s[1] && (s[0] + s[1]).includes('x')) {
        if (eq && !solved) continue; // a step on the way: the first equation counts
        const [l, r] = s.map((e) => compile(e!));
        eq = l && r ? { f: (x) => l(x) - r(x), line: `${show(cut[0])} = ${show(cut[1])}` } : null;
        solved = false;
      }
    }
  });
  return out;
}
