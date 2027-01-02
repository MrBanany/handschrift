// Formulas in AI answers (LaTeX, mhchem) -> plain characters a handwriting can write.
import { BOX, EMPH, FORM, FRAC, LABEL, LIT_BRACE, ROOT, SP, TEX_BRACE } from './markers';

export { BOX, FRAC } from './markers'; // the codes live in markers.ts

const SYMBOL: Record<string, string> = { __proto__: null as never,
  cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓', approx: '≈', sim: '~', neq: '≠', ne: '≠', leq: '≤', le: '≤', geq: '≥', ge: '≥',
  infty: '∞', int: '∫', sum: 'Σ', pi: 'π', Delta: 'Δ', delta: 'δ', alpha: 'α', beta: 'β', gamma: 'γ', lambda: 'λ', mu: 'μ', rho: 'ρ', sigma: 'σ',
  Sigma: 'Σ', omega: 'ω', Omega: 'Ω', theta: 'θ', varphi: 'φ', phi: 'φ', degree: '°', circ: '∘', percent: '%',
  to: '→', rightarrow: '→', longrightarrow: '⟶', Longrightarrow: '⟹', leftarrow: '←', Rightarrow: '⇒', implies: '⇒', Leftrightarrow: '⇔', iff: '⇔',
  cap: '∩', cup: '∪', subset: '⊂', in: '∈', forall: '∀', exists: '∃', equiv: '≡', perp: '⊥', emptyset: '∅', varnothing: '∅', epsilon: 'ε', varepsilon: 'ε', tau: 'τ', eta: 'η', nu: 'ν', kappa: 'κ',
  displaystyle: '', textstyle: '', limits: '', nolimits: '', big: '', Big: '', bigl: '', bigr: '', Bigl: '', Bigr: '',
  Longleftrightarrow: '⇔', longleftrightarrow: '↔', longleftarrow: '←', geqslant: '≥', leqslant: '≤', iint: '∫∫', oint: '∫',
  checkmark: '✓', mapsto: '→', lbrace: '{', rbrace: '}', hline: '', therefore: '∴', because: '∵', angle: '∠', partial: '∂', nabla: '∇', psi: 'ψ', chi: 'χ', xi: 'ξ', zeta: 'ζ', triangle: 'Δ', parallel: '||',
  prime: "'", quad: ' ', qquad: ' ', mid: '|', ll: '<<', gg: '>>', propto: '~', land: '∧', lor: '∨', neg: '¬', cdotp: '·', ast: '*', colon: ':',
  leftrightarrow: '↔', rightleftharpoons: '⇌', uparrow: '↑', downarrow: '↓', nearrow: '↗', searrow: '↘', cdots: '...', ldots: '...', dots: '...', dotsc: '...', dotsb: '...', vdots: '⋮', ddots: '⋱',
  notin: '∉', subseteq: '⊆', supseteq: '⊇', supset: '⊃', subsetneq: '⊂', ni: '∋', backslash: '∖', nexists: '∄', wedge: '∧', vee: '∨', lnot: '¬', setminus: '∖', smallsetminus: '∖', cong: '≅', simeq: '≈', doteq: '≐', nparallel: '∦',
  prod: '∏', bigcup: '∪', bigcap: '∩', Phi: 'Φ', Gamma: 'Γ', Lambda: 'Λ', Psi: 'Ψ', Theta: 'Θ', Pi: '∏', Xi: 'Ξ', iota: 'ι', vartheta: 'θ', varrho: 'ρ',
  langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', lvert: '|', rvert: '|', vert: '|', lVert: '||', rVert: '||', Vert: '||', lbrack: '[', rbrack: ']',
  lt: '<', gt: '>', leqq: '≤', geqq: '≥', nless: '≮', bmod: 'mod', top: 'T', ell: 'l', hbar: 'ħ', bullet: '·', star: '*', square: '□', Box: '□', oplus: '⊕', rightleftarrows: '⇌', leftrightharpoons: '⇌', textdegree: '°', ohm: 'Ω', blacksquare: '□', qed: '□', lightning: '↯', sharp: '♯', flat: '♭', natural: '♮', female: '♀', male: '♂', hookrightarrow: '→', longmapsto: '→', gets: '←', impliedby: '⇐', Leftarrow: '⇐', triangleq: '≙', measuredangle: '∠', sphericalangle: '∠', bigtriangleup: 'Δ', colonqq: ':=', euro: '€',
};

// Element symbols, so "H2O" or "C6H12O6" get subscripts but "A4" or "MP3" do not.
const ELEMENTS = new Set(('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr '
  + 'Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi '
  + 'Po At Rn Fr Ra Ac Th Pa U Np Pu').split(' '));

/** Unicode fractions -> numerator, denominator. */
const VULGAR: Record<string, [string, string]> = {
  '½': ['1', '2'], '¼': ['1', '4'], '¾': ['3', '4'], '⅓': ['1', '3'], '⅔': ['2', '3'], '⅕': ['1', '5'], '⅖': ['2', '5'], '⅗': ['3', '5'],
  '⅘': ['4', '5'], '⅙': ['1', '6'], '⅚': ['5', '6'], '⅛': ['1', '8'], '⅜': ['3', '8'], '⅝': ['5', '8'], '⅞': ['7', '8'],
};

const GREEK = new RegExp(`\\\\(${Object.keys(SYMBOL).filter((k) => /^\p{Script=Greek}$/u.test(SYMBOL[k]) && k !== 'sum').join('|')}) +(?=\\p{L}(?!\\p{L}))`, 'gu');

const group = (x: string) => (/^[\p{L}\p{N}.,²³]+$/u.test(x) ? x : `(${x})`);

/** Stacked fractions inside x back to a/b (a fraction inside a fraction or a root stays on one line). */
export const flatFrac = (x: string) => {
  for (let prev = ''; prev !== x;) { prev = x; x = x.replace(/\u0011([^\u0011-\u0013]*)\u0012([^\u0011-\u0013]*)\u0013/g, (_, a: string, b: string) => `${group(a.trim())}/${group(b.trim())}`); }
  return x;
};

/** Roots back to "√x" on one line, for places that cannot draw them (mind maps, alt text, measuring). */
export const flatRoot = (x: string) => {
  for (let prev = ''; prev !== x;) {
    prev = x;
    x = x.replace(/\u0007([^\u0007\u001d\u001e]*)\u001d([^\u0007\u001d\u001e]*)\u001e/g, (_, n: string, a: string) => (/^\d$/.test(n) ? '⁰¹²³⁴⁵⁶⁷⁸⁹'[+n] : n) + `√${group(flatFrac(a.replace(/^\u0010+|\u0010+$/g, '')))}`);
  }
  return x;
};
/** A FORM part in words, for places that cannot draw it (mind maps, alt text, a matrix wider than the page): nothing of it gets lost. */
function inWords(kind: string, p: string[]): string {
  const a = group(p[0]), [base, lo, up] = p, grid = /^([a-zA-Z])(\d+)$/.exec(kind);
  if (grid) {
    const [, k, n] = grid, rows = Array.from({ length: p.length / +n }, (_, i) => p.slice(i * +n, (i + 1) * +n).filter(Boolean).join(k === 'c' ? ', ' : ' ').replace(/,, /g, ', ')), [l, r] = { b: '[]', B: '[]', v: '||', V: ['||', '||'], c: ['', ''] }[k] ?? '()';
    return l + rows.join(k === 'n' ? ' über ' : '; ') + r;
  }
  switch (kind) {
    case 'sup': return `^${/^.$/u.test(base) ? base : `(${base})`}`;
    case 'sub': return `_${/^\p{L}+$/u.test(base) ? base : `(${base})`}`;
    case 'fence': { const [o, x, c, from, to] = p; return o + x + c + (from && to ? ` von ${from} bis ${to}` : from ? `_${group(from)}` : to ? `^${group(to)}` : ''); }
    case 'mix': return p.join(' ');
    case 'pre': return [...p[0]].map((c) => highs['0123456789+-'.indexOf(c)] ?? c).join('') + [...p[1]].map((c) => lows['0123456789+-'.indexOf(c)] ?? c).join('');
    case 'strike': case 'cancel': case 'nest': return base;
    case 'bar': return `${a} quer`;
    case 'vec': return `Vektor ${a}`;
    case 'hat': return base === '=' ? 'entspricht' : `${a} Dach`;
    case 'tilde': return `${a} Tilde`;
    case 'dot': return `${a} Punkt`;
    case 'ddot': return `${a} zwei Punkte`;
    case 'side': { const b = base || '|'; return lo && up ? `${b} von ${lo} bis ${up}${b.startsWith('∫') ? ':' : ''}` : b + (lo ? '_' + group(lo) : '^' + group(up)); }
    default: return /^(?:Σ|∏|∪|∩|lim|max|min|sup|inf)$/.test(base) ? `${base}(${[lo, up].filter(Boolean).join(' bis ')})` : [base, ...[lo, up].filter(Boolean).map((x) => `(${x})`)].join(' ');
  }
}
const flatForm = (x: string) => {
  for (let prev = ''; prev !== x;) {
    prev = x;
    x = x.replace(/\uF709([^\uF709-\uF70B]*)\uF70A([^\uF709\uF70B]*)\uF70B/g, (_, kind: string, p: string) => inWords(kind, p.split(FORM[1]).map((s) => s.replace(/^\u0010+|\u0010+$/g, ''))));
  }
  return x;
};
/** Roots, stacked fractions and all other built formulas on one line. */
export const flat = (x: string) => flatFrac(flatRoot(flatForm(x)));

/** Replaces c where it stands inside a fraction, root or FORM of this line (they may nest, so count them). */
export const inside = (line: string, c: string, to: string) => {
  let d = 0;
  return [...line].map((x) => {
    if (x === FRAC[0] || x === ROOT[0] || x === FORM[0]) d++;
    else if (x === FRAC[2] || x === ROOT[2] || x === FORM[2]) d--;
    return x === c && d > 0 ? to : x;
  }).join('');
};

/** A chemical formula written with plain digits ("H2SO4", "Ca(OH)2") -> the same with _n subscript markup. */
export function chem(word: string): string {
  const state = /\((?:s|l|g|aq)\)$/.exec(word)?.[0]; // H2O(l), NaCl(aq)
  if (state) return chem(word.slice(0, -state.length)) + state;
  const [, n, f] = /^(\d*)(.*)$/s.exec(word)!; // "6CO2": 6 molecules of CO2
  if (!/\d/.test(f) || !/^(?:[A-Z][a-z]?\d*|\(|\)\d*|\[|\]\d*)+$/.test(f)) return word;
  const parts = f.match(/[A-Z][a-z]?/g) ?? [];
  if (!parts.every((p) => ELEMENTS.has(p))) return word;
  if (parts.length < 2 && !/^(?:H|N|O|F|Cl|Br|I)[23]$/.test(f)) return word; // H2, O2, O3 – but not "F1" or "B2"
  return n + f.replace(/([A-Za-z)\]])(\d+)/g, '$1_$2');
}

/** mhchem species with charge: "Na+", "Ca2+", "SO4^2-", "SO4^{2-}" -> formula with ^{charge}. */
function ion(tok: string): string {
  const st = /\((?:s|l|g|aq)\)$/.exec(tok)?.[0]; // Cu^2+(aq): the state goes behind the charge
  if (st && /[+-]$/.test(tok.slice(0, -st.length))) return ion(tok.slice(0, -st.length)) + st;
  const m = /^(.+)\^\{?(\d*[+-])\}?$/.exec(tok) ?? /^(.*[A-Za-z)\]])(\d*[+-])$/.exec(tok);
  if (!m) return chem(tok);
  // without a caret, digits after a formula of several atoms belong to it: NH4+ (one +), but Ca2+ (charge 2+)
  const [, f, c] = m, sub = !tok.includes('^') && /^\d/.test(c) && !/^[A-Z][a-z]?$/.test(f);
  return sub ? `${chem(f + c.slice(0, -1))}^{${c.slice(-1)}}` : `${chem(f)}^{${c}}`;
}

// siunitx (\SI{12}{\meter\per\second}, \qty, \si, \unit, \num): written the way a pupil would, "12 m/s".
const UNIT: Record<string, string> = { __proto__: null as never,
  meter: 'm', metre: 'm', second: 's', gram: 'g', kilogram: 'kg', newton: 'N', joule: 'J', watt: 'W', pascal: 'Pa', hertz: 'Hz', volt: 'V',
  ampere: 'A', ohm: 'Ω', kelvin: 'K', degreeCelsius: '°C', celsius: '°C', degree: '°', mole: 'mol', mol: 'mol', liter: 'L', litre: 'L',
  percent: '%', minute: 'min', hour: 'h', day: 'd', coulomb: 'C', farad: 'F', tesla: 'T', bar: 'bar', electronvolt: 'eV', molar: 'mol/L',
};
const PREFIX: Record<string, string> = { __proto__: null as never, kilo: 'k', mega: 'M', giga: 'G', milli: 'm', micro: 'μ', nano: 'n', centi: 'c', deci: 'd' };
function units(u: string): string {
  let out = '', pre = '', pow = '';
  for (const [, name, lit] of u.matchAll(/\\([A-Za-z]+)|([^\\]+)/g)) {
    if (lit) out += lit.trim();
    else if (name === 'per') out += '/';
    else if (name === 'square' || name === 'cubic') pow = name === 'square' ? '²' : '³';
    else if (name === 'squared' || name === 'cubed') out += name === 'squared' ? '²' : '³';
    else if (PREFIX[name]) pre += PREFIX[name];
    else { out += (out && !out.endsWith('/') ? '·' : '') + pre + (UNIT[name] ?? name) + pow; pre = pow = ''; }
  }
  return out;
}
const num = (n: string) => n.trim().replace(/^([\d.,]+)[eE]([+-]?\d+)$/, (_, m: string, e: string) => `${m}·10^{${e.replace('+', '')}}`);

/** An arrow with its condition above it (->[Kat], \xrightarrow{Kat}): the label between \u001b and \u001c, its spaces hidden; the layout writes it over the shaft. */
const over = (l: string) => (l.trim() ? `${LABEL[0]}${l.trim().replace(/\s+/g, SP)}${LABEL[1]}→` : '⟶');
/** What stands above and below the arrow, side by side: there is room above only. */
const both = (a: string, b = '') => [a, b].map((x) => x.trim()).filter(Boolean).join(', ');

const form = (kind: string, ...parts: string[]) => FORM[0] + [kind, ...parts.map((p) => p.trim().replace(/\s+/g, ' '))].join(FORM[1]) + FORM[2];
const ACCENT: Record<string, string> = { overline: 'bar', bar: 'bar', vec: 'vec', overrightarrow: 'vec', hat: 'hat', widehat: 'hat', tilde: 'tilde', widetilde: 'tilde', dot: 'dot', ddot: 'ddot' };
const ACCENTS = Object.keys(ACCENT).join('|');

/** The cells of a matrix or cases as one FORM: its kind is the bracket (p b v V, c = cases, m = none) and the number of columns. lines: a "|" stands before these columns. */
function grid(kind: string, body: string, lines: number[] = []): string {
  const rows = body.replace(/\\hline/g, '').split(ROW).map((r) => r.split(/(?<!\\)&/).map((c) => c.trim())).filter((r) => r.some(Boolean));
  for (const r of rows) for (const at of lines) r.splice(at, 0, '|');
  const n = Math.max(1, ...rows.map((r) => r.length));
  return rows.length ? form(kind + n, ...rows.flatMap((r) => [...r, ...Array<string>(n - r.length).fill('')])) : '';
}
/** Where the "|" of {rcl|l} stand: column numbers, each counted with the bars before it. */
const bars = (spec = '') => [...spec.matchAll(/\|/g)].map((x, i) => spec.slice(0, x.index).replace(/[^lcr]/g, '').length + i);
const BODY = '((?:(?!\\\\begin\\{)[\\s\\S])*?)'; // no further \begin inside
const FENCED = new RegExp('\\\\left\\s*(\\\\[{|]|[(\\[|])\\s*\\\\begin\\{(array|matrix|aligned)\\}(?:\\{([^{}]*)\\})?' + BODY + '\\\\end\\{\\2\\}\\s*\\\\right\\s*(\\\\[}|]|[)\\]|.])', 'g');
// Gauß: the row steps in an array of their own right behind the matrix
const BESIDE = new RegExp('\uF709([pb])(\\d+)((?:\uF70A[^\uF709-\uF70B]*)+)\uF70B(?:\\s|\\\\(?:q?quad|[,;: ]))*\\\\begin\\{(array|aligned|matrix)\\}(?:\\{[^{}]*\\})?' + BODY + '\\\\end\\{\\4\\}', 'g');
const MATRIX = new RegExp('\\\\begin\\{(?:small)?([pbvBV]?)matrix\\}' + BODY + '\\\\end\\{(?:small)?\\1matrix\\}', 'g');
const CASES = new RegExp('\\\\begin\\{d?cases\\}' + BODY + '\\\\end\\{d?cases\\}', 'g');
const LINES = new RegExp('\\\\begin\\{(aligned|align\\*?|gathered|gather\\*?|array|equation\\*?|split|multline\\*?|alignat\\*?|flalign\\*?|eqnarray\\*?)\\}(?:\\{([^{}]*)\\})?' + BODY + '\\\\end\\{\\1\\}', 'g');
const LINES_MATH = /(?<![$\\])\$\s*(\\begin\{(aligned|align\*?|gathered|split)\}[^$]*?\\end\{\2\})\s*\$(?!\$)/g;
const ROW = /\\\\(?:\[[\d.]+ ?[a-z]+\])?/;
/** \begin{…}…\end{…}, innermost first. Before every other rule: "1\\-2" is a new row and "-2", no escaped minus. */
function environments(t: string): string {
  t = t.replace(LINES_MATH, '$1'); // the rows stand alone, each without its $
  for (let prev = ''; prev !== t;) {
    prev = t;
    t = t
      .replace(FENCED, (m, open: string, env: string, spec: string | undefined, b: string, close: string) => {
        if (open === '\\{' && close !== '.') return m;
        return grid({ '(': 'p', '[': 'b', '|': 'v', '\\|': 'V', '\\{': 'c' }[open]!, env === 'aligned' ? b.replace(/&/g, ' ') : b, bars(spec));
      })
      .replace(MATRIX, (m, k: string, b: string) => (k ? grid(k === 'B' ? 'b' : k, b) : m))
      .replace(CASES, (_, b: string) => grid('c', b))
      .replace(BESIDE, (m, k: string, n: string, cells: string, _env: string, b: string) => { // one more column, outside the bracket (kind P, B)
        const c = cells.split(FORM[1]).slice(1), rows = c.length / +n, ops = b.split(ROW).map((r) => r.replace(/&/g, ' ').replace(/^(?:\s|\\[,;: ])*\|/, ''));
        return ops.length > rows && ops.slice(rows).some((o) => o.trim()) ? m : form(k.toUpperCase() + (+n + 1), ...Array.from({ length: rows }, (_, i) => [...c.slice(i * +n, (i + 1) * +n), ops[i] ?? '']).flat());
      })
      .replace(MATRIX, (_, _k: string, b: string) => grid('m', b)) // behind BESIDE: an array of row steps keeps its empty rows
      // aligned equations one per line
      .replace(LINES, (_, _k: string, spec: string | undefined, b: string) => b.split(ROW).map((r) => r.split('&').map((c, k, all) => (k && bars(spec).some((at, n) => at - n === k) && all.slice(k).some((x) => x.trim()) && !/^\s*(?:\||\\mid)/.test(c) ? '| ' : '') + c.trim()).filter(Boolean).join(' ')).filter(Boolean).join('\n'));
  }
  return t;
}

// Sub- and superscripts of a sign: a group (one more may stand inside), a finished fraction, a command or a single character, as in LaTeX.
const SCRIPT = '(?:\uF710(?:[^\uF710\uF711]|\uF710[^\uF710\uF711]*\uF711)*\uF711|\u0011[^\u0013]*\u0013|\\\\[A-Za-z]+(?![A-Za-z{])|[^\\s{}\\\\^_\uF709-\uF711\u0001-\u001f])';
const SCRIPTS = `((?:\\s*[_^]${SCRIPT}){1,2})(?!\\s*[_^{])`; // not yet while the next one still waits for its braces
const LIMITS = new RegExp('(?:\\\\(sum|prod|bigcup|bigcap|lim|max|min|sup|inf|iint|oint|int)(?![A-Za-z])|([Σ∏∫]))' + SCRIPTS, 'g');
const EVALUATED = new RegExp('([\\]|∣])(?=[_^])' + SCRIPTS, 'g');
/** "_0^2" in either order -> lower, upper ('' = none). */
const scripts = (x: string): [string, string] => {
  const out = { _: '', '^': '' };
  for (const [, c, v] of x.matchAll(new RegExp(`([_^])(${SCRIPT})`, 'g'))) out[c as '_' | '^'] = v[0] === TEX_BRACE[0] ? v.slice(1, -1) : v;
  return [out._, out['^']];
};

const OX = '\uF709over\uF70A[A-Z][a-z]?[^\uF70A\uF70B]*\uF70A\uF70A[+\\-±–−]?\\s?(?:[IVX]+|\\d)\uF70B';
const OXIDE = new RegExp(`(${OX}(?:_(?:\\d|\uF710\\d+\uF711))?)[ \\t]+(?=${OX})`, 'g');

const LOW: Record<string, string> = Object.fromEntries([...'₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ'].map((c, i) => [c, '0123456789+-=()aehijklmnoprstuvx'[i]]));
const HIGH: Record<string, string> = Object.fromEntries([...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ'].map((c, i) => [c, '0123456789+-=()abcdefghijklmnoprstuvwxyz'[i]]));
const lows = Object.keys(LOW).join(''), highs = Object.keys(HIGH).join('');
const LOWS = new RegExp(`[${lows}](?:[${lows}]|(?<=₋)∞)*`, 'g'), HIGHS = new RegExp(`[${highs}](?:[${highs}]|(?<=⁻)∞)*`, 'g');
const BEHIND = new RegExp(`([Σ∏∫\\]])([${lows}${highs}∞]+)`, 'g');
const TO = '\\p{L}\\s*(?:→|->|\\\\to)\\s*[+-]?(?:∞|\\d+|\\p{L})[+-]?';
/** Formulas copied as plain text: ∫₀², [F(x)]₀², ∑ᵢ₌₁ⁿ, xₙ₊₁, lim x→0, x̄, ∛8 and the slanted letters of a web page -> the LaTeX way of writing it. */
function unicode(t: string): string {
  const low = (x: string) => `_{${[...x].map((c) => LOW[c] ?? c).join('')}}`, high = (x: string) => `^{${[...x].map((c) => HIGH[c] ?? c).join('')}}`;
  return t.replace(/[\u{1D400}-\u{1D7FF}ℎ]/gu, (c) => c.normalize('NFKC'))
    .replace(/(?<=(?<!\p{L})\p{L})[″‴]/gu, (c) => (c === '″' ? "''" : "'''"))
    .replace(/[∑∼⟂⋅∙∗⩽⩾ϕϵϑ⋯⁄∣µ]/g, (c) => 'Σ~⊥··*≤≥φεθ…/|μ'['∑∼⟂⋅∙∗⩽⩾ϕϵϑ⋯⁄∣µ'.indexOf(c)]).replace(/∥/g, '||').replace(/∛/g, '³√').replace(/∜/g, '⁴√')
    .replace(/([\p{L}\d])([\u0304\u0305\u20d7])/gu, (_, a: string, m: string) => `\\${m === '\u20d7' ? 'vec' : 'bar'}{${a}}`).replace(/([xpq])\u0302/g, '\\hat{$1}').replace(/ȳ/g, '\\bar{y}')
    .replace(new RegExp(`(?<![\\\\\\p{L}])lim\\s*(?:_?\\((${TO})\\)|\\s(${TO})(?=[\\s(]))`, 'gu'), (_, a?: string, b?: string) => `\\lim_{${a ?? b}}`)
    .replace(/(?<![\\\p{L}])lim([ₐ-ₜₓ])\s*→\s*([₀-₉ₐ-ₜ]+|∞)/gu, (_, a: string, b: string) => `\\lim_{${LOW[a]}→${[...b].map((c) => LOW[c] ?? c).join('')}}`)
    .replace(/(?<![\\\p{L}])lim(?=\s*_)/gu, '\\lim')
    .replace(BEHIND, (_, s: string, x: string) => s + x.replace(LOWS, low).replace(HIGHS, high).replace(/∞(?!\}$|\}\^)/, '^{∞}'))
    .replace(LOWS, (x) => (/[₊₋₌₍]/.test(x) ? low(x) : x)).replace(HIGHS, (x) => (/[⁼⁽]/.test(x) ? high(x) : x));
}

/** Two equations side by side in one display formula, only \qquad between them: one below the other, or they run together. */
const apart = (t: string) => t.replace(/^(?!.*(?:\uF709|\\\(|\\boxed|\\underline|(?<!\$)\$(?!\$)))([^|\n]*=[^|\n]*[^,;\s|\n])(?<!\\text\{[^{}]*\})\s*\\qquad(?!\s*\\(?:text|quad|qquad))\s*(?=[^|=\n]*=)/gm, '$1\n')
  // and a reaction with its energy behind it: 2 H₂O ΔH = … read as one more thing that comes out
  .replace(/^([^|\n]*(?:\\(?:long|x)?right(?:arrow|leftharpoons)|->|<=>|[→⟶⇌])[^|\n]*[^,;\s|\n])\s*\\q?quad\s*(?=(?:\\Delta|[Δ∆])[^|=\n]*=)/gm, '$1\n');

// ^{238}_{92}U, {}_{92}^{238}\text{U}, ²³⁸₉₂U: two numbers in front of a symbol (never behind one: x^2_1, \int^2_0)
const SIDE = '\\s*(?:\\{\\s*([+-]?\\d+)\\s*\\}|(\\d))';
const NUCLIDE = new RegExp(`(?:\\{\\s*\\}|(?<=^|[\\s(+\\-→>,;$={\\d]|\\\\[!:]))([_^])${SIDE}\\s*(?!\\1)[_^]${SIDE}\\s*(?=\\\\(?:text|math|ce|alpha|beta|gamma|nu)|\\{?[A-Z]|[npeαβγν](?![a-z]))`, 'gm');
const nuclide = (up: string, lo: string) => form('pre', up, lo);
const nuclides = (t: string) => t
  .replace(new RegExp(`(?<![\\p{L}\\p{N})\\]∫Σ∑∏|])(?:([${highs}]+)([${lows}]+)|([${lows}]+)([${highs}]+))(?=\\p{L})`, 'gu'), (_, a: string, b: string, c: string, d: string) => nuclide([...(a ?? d)].map((x) => HIGH[x]).join(''), [...(b ?? c)].map((x) => LOW[x]).join('')))
  .replace(NUCLIDE, (_, k: string, a: string, a1: string, b: string, b1: string) => { const x = a ?? a1, y = b ?? b1; return k === '^' ? nuclide(x, y) : nuclide(y, x); })
  .replace(/\{\s*\}(?=[_^])/g, ''); // {}^{14}C

export function latex(text: string): string {
  let t = unicode(nuclides(apart(environments(text
    // the chat's \[ … \] that lost its backslashes on the way: a bracket alone on a line before and after the formula
    .replace(/^[ \t]*\[[ \t]*\n((?:(?![ \t]*[[\]][ \t]*$).*\n){1,12}?)[ \t]*\][ \t]*$/gm, (m, b: string) => (/\\[a-z]|[=^_]/i.test(b) ? b.trim() : m))))))
    .replace(/(?<=[a-df-zA-Z)}\]])\^(\d)(?=\p{L})/gu, '^{$1}').replace(/(?<=(?<![\p{L}\\])\p{L}|[)}\]])_(\d)(?=\p{L})/gu, '_{$1}') // x^2y, (…)^2dx, x_1y_1: TeX raises one sign only; e^2x may be meant as e^(2x)
    .replace(/_\{?\s*(?:\\(?:text|mathrm)\{)?(\((?:s|l|g|aq)\))\}{0,2}/g, '$1') // H_2O_{(l)}: the state stands on the line
    .replace(/(?<=[\p{L})}])(\^(?:\{[^{}]*\}|[\d+-]))(_(?:\{(?:[^{}]|\{[^{}]*\})*\}|\d))/gu, '$2$1') // E^0_{Anode}, SO^{2-}_4: what is lowered first, as at x_1^2
    .replace(/\\(?:neg|lnot)\s+/g, '¬').replace(/\\Delta\s+(?=[A-Za-z])/g, 'Δ').replace(/\^\{?\\(?:ominus|minuso|plimsoll)\}?/g, '°')
    // a bar inside $…$ of a table row is no column
    .replace(/^[ \t]*\|.*$/gm, (row) => row.replace(/\\\||\\(?:mid|[lr]?vert)(?![A-Za-z])/g, '∣').replace(/\$(?=\S)[^$\n]*\S\$/g, (m) => m.replace(/\|/g, '∣')))
    .replace(/^.*\\\|.*$/gm, (l) => l.replace(/\\\|/g, l.split('\\|').length % 2 ? '||' : '|')) // a norm comes in pairs; a single \| is Markdown's escaped bar
    .replace(/\\(lvert|lVert|lfloor|lceil|langle)\s+/g, (_, n: string) => SYMBOL[n]).replace(/\s+\\(rvert|rVert|rfloor|rceil|rangle)(?![A-Za-z])/g, (_, n: string) => SYMBOL[n])
    .replace(/\\left\s*(\|+|[(\[])\s+/g, '$1').replace(/\s+\\right\s*(\|+|[)\]])/g, '$1')
    .replace(/(?<=\S[ \t]+)(?:--[ \t]?([^\s>|-]{1,12})[ \t]?--+>|--+>[ \t]?\|([^|\n]{1,12})\|)(?=[ \t]*\S)/g, (_, a?: string, b?: string) => over(a ?? b!)) // A --0,3--> B, A -->|0,3| B
    .replace(/\\mathbb\s*\{?([NZQRC])(?![A-Za-z])\}?|\\([NZQRC])(?![A-Za-z])/g, (_, a?: string, b?: string) => 'ℕℤℚℝℂ'['NZQRC'.indexOf(a ?? b!)])
    .replace(/\\not\s*(\\in(?![A-Za-z])|∈|=|\\subset(?![A-Za-z])|\\exists)/g, (_, s: string) => ({ '=': '≠', '\\subset': '⊄', '\\exists': '∄' })[s] ?? '∉')
    .replace(/\\require\{[^{}]*\}/g, '').replace(/\\(?:text)?color\{[^{}]*\}(?=\{)/g, '\\text').replace(/\\color\{[^{}]*\}|\\(?:hspace|vspace|phantom)\*?\{[^{}]*\}|\\right\./g, '')
    .replace(/\\pmod\{([^{}]*)\}/g, ' (mod $1)').replace(/\\substack\{([^{}]*)\}/g, (_, x: string) => x.replace(/\\\\/g, ', '))
    .replace(/\\operatorname\*/g, '\\operatorname').replace(/\\(?:mathrm|mathbf|mathit|text|operatorname)\s+(?=[A-Za-z\\])/g, '')
    .replace(/\$\$|\\\[|\\\]/g, ' ')
    .replace(/\\\(\s*|\s*\\\)/g, '') // ChatGPT's inline math: no gap before the comma after it
    .replace(/\{,\}/g, ',') // German decimal comma: 9{,}81
    .replace(/\\([%&#_$*.=+~-])/g, (_, c: string) => (c === '$' ? '＄' : c)) // Gemini escapes these: 20\%, \$5 (＄ until clean() has found the formulas), R\&D; Markdown ones too: 5 \* 3, 1\. Platz
    .replace(/\\\{/g, LIT_BRACE[0]).replace(/\\\}/g, LIT_BRACE[1]) // \{1, 2\}: literal braces, turned back at the end
    .replace(/\\(?:label|eqref|ref)\{[^{}]*\}|\\(?:nonumber|notag)\b/g, '').replace(/\\tag\*?\{([^{}]*)\}/g, ' ($1)') // equation numbers: (1) stays, as text refers to it
    .replace(/[½¼¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/g, (c) => { const [a, b] = VULGAR[c]; return FRAC[0] + a + FRAC[1] + b + FRAC[2]; })
    .replace(/∑/g, 'Σ').replace(/∆/g, 'Δ')
    .replace(/\\pu\{([^{}]*)\}/g, '$1') // mhchem's units: \pu{0,1 mol/L}
    // mhchem: " ^" gas escapes, " v" precipitate
    .replace(/\\ce\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, f: string) => f.replace(/\s+\*\s+|(?<=[\w)])[*.](?=\d*[A-Z])/g, ' · ').replace(/<=>/g, '⇌').replace(/->\[([^\]]*)\](?:\[([^\]]*)\])?/g, (_, l: string, l2?: string) => over(both(l, l2))).replace(/⇌\[([^\]]*)\](?:\[([^\]]*)\])?/g, (_, l: string, l2?: string) => over(both(l, l2)).replace(/[→⟶]$/, '⇌')).replace(/->/g, '→').replace(/(?<=\s)\^(?=\s|$)/g, '↑').replace(/(?<=\s)v(?=\s|$)/g, '↓').split(/(\s+)/).map(ion).join(''))
    .replace(/\\(?:SI|qty)\{([^{}]*)\}\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, n: string, u: string) => `${num(n)}\\,${units(u)}`)
    .replace(/\\(?:si|unit)\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, u: string) => units(u))
    .replace(/\\num\{([^{}]*)\}/g, (_, n: string) => num(n))
    .replace(/\\[hv]?phantom\{[^{}]*\}/g, '') // | \sqrt{\phantom{x}}: only the sign
    .replace(/\\(?:limits|nolimits)(?![A-Za-z])/g, '') // \lim\limits_{n\to\infty}: before the limit rule below
    // \frac12, \frac1n, \frac1{x}, \frac\pi2, \sqrt2, \sqrt x
    .replace(/\\[dtc]?frac(?:\s*(\d|\\[A-Za-z]+(?![A-Za-z{]))|\s+([A-Za-z]))/g, (_, a?: string, b?: string) => `\\frac{${a ?? b}}`).replace(/(\\[dtc]?frac\{(?:[^{}]|\{[^{}]*\})*\})\s*(\d|[A-Za-z]|\\[A-Za-z]+(?![A-Za-z{]))/g, '$1{$2}')
    .replace(/\\sqrt(?:\s*(\d|\\[A-Za-z]+(?![A-Za-z{]))|\s+([A-Za-z]))/g, (_, a?: string, b?: string) => `\\sqrt{${a ?? b}}`)
    .replace(/_\\(?:text|mathrm|textrm)\{([^{}]*)\}/g, '_{$1}') // E_\text{pot}
    .replace(new RegExp(`\\\\(${ACCENTS})(?![A-Za-z])\\s*(\\\\[A-Za-z]+(?![A-Za-z{])|[A-Za-z\\d])`, 'g'), '\\$1{$2}') // \vec a, \bar x
    .replace(/(?<=[Σ∫](?:[_^]-?\d+)?[_^])(-\d+|\d{2,})/g, '{$1}') // typed without LaTeX: ∫_0^10
    .replace(/\^(?:\{\s*(?:\\circ|∘)\s*\}|\\circ(?![A-Za-z])|∘)|(?<=\d)\s?(?:\\circ(?![A-Za-z])|∘)(?!\s*[\d(\\])/g, '°') // 90^\circ, and the 90∘ of a copied web page; a } behind it may close something else
    .replace(/\\left\./g, '')
    .replace(/\\(?:left|right|middle|[bB]igg?[lrm]?)(?![A-Za-z])/g, '') // \left( … \right), \Big|, not \rightarrow
    .replace(/\\[,;:! ]/g, ' ');
  // Innermost first, so nested fractions and roots come out right.
  for (let prev = ''; prev !== t;) {
    prev = t;
    t = t
      .replace(/(?=\\(?:text|textbf|textit|textrm|mathrm|mathbf|mathit|operatorname)\{[A-Za-zÄÖÜäöü])(?<=\\[A-Za-z]+)/g, ' ') // \quad\text{und}, \mu\text{m}: the command ends here
      .replace(/\\(?:text|textbf|textit|textrm|textsf|mathrm|mathbf|mathit|mathsf|operatorname|mathbb|mathcal|mathrel|mathbin|mathop|mathord|mbox|textnormal|boldsymbol|bm|(?<!\\underline\{\\)underline|overleftarrow)\{([^{}]*)\}/g, '$1')
      .replace(/\\[bx]?cancel\{([^{}]*)\}/g, (_, a: string) => form('cancel', a))
      .replace(/\\underline\{\\underline\{([^{}]*)\}\}/g, (_, a: string) => EMPH[0] + EMPH[0] + a.trim() + EMPH[1] + EMPH[1]) // the result, underlined twice
      .replace(/\\xrightarrow(?:\[([^\]]*)\])?\{([^{}]*)\}/g, (_, l2: string | undefined, l: string) => over(both(l, l2)))
      .replace(/\\xrightleftharpoons(?:\[([^\]]*)\])?\{([^{}]*)\}/g, (_, l2: string | undefined, l: string) => over(both(l, l2)).replace(/[→⟶]$/, '⇌'))
      .replace(/([\^_])\{([^{}]*)\}/g, (_, c: string, x: string) => c + TEX_BRACE[0] + x + TEX_BRACE[1]) // x^{n+1} inside a fraction or root must not block it
      .replace(new RegExp(`\\\\(${ACCENTS})\\{([^{}]*)\\}`, 'g'), (_, k: string, a: string) => (a.trim() ? form(ACCENT[k], a) : ''))
      .replace(/\\(under|over)brace\{([^{}]*)\}(?:[_^]\uF710([^\uF710\uF711]*)\uF711)?(?![_^]\{)/g, (_, k: string, a: string, l = '') => (k === 'under' ? form('brace', a, l, '') : form('over', a, '', l)))
      .replace(/\\(overset|stackrel|underset)\{([^{}]*)\}\{([^{}]*)\}/g, (_, k: string, l: string, a: string) => (k === 'underset' ? form('over', a, l, '') : form('over', a, '', l)))
      .replace(LIMITS, (_, f: string | undefined, ch: string | undefined, x: string) => {
        const sign = ch ?? SYMBOL[f!] ?? f!;
        return form(sign[0] === '∫' ? 'side' : 'over', sign, ...scripts(x)) + ' ';
      })
      .replace(/\uF70B (?=[.,;:!?)$])/g, '\uF70B')
      .replace(EVALUATED, (m, c: string, x: string) => { const [lo, up] = scripts(x); return lo && (up || (c !== ']' && x[1] === TEX_BRACE[0])) ? form('side', c === ']' ? c : '', lo, up) : m; }) // [F(x)]_0^2, f|_{x=1}
      .replace(/\\[dt]?binom\{([^{}]*)\}\{([^{}]*)\}/g, (_, a: string, b: string) => form('n1', a, b))
      .replace(/\\[dtc]?frac\{([^{}]*)\}\{([^{}]*)\}/g, (_, a: string, b: string) => {
        const both = a + b, f = (x: string) => FRAC[0] + x + FRAC[2];
        // a fraction in a fraction: one piece for the layout, two deep at most
        return !both.includes(FRAC[0]) ? f(a + FRAC[1] + b) : both.includes(`${FORM[0]}nest`) ? f(flat(a) + FRAC[1] + flat(b)) : form('nest', f(a + FRAC[1] + b));
      })
      .replace(/\\sqrt(?:\[([^\]{}]*)\])?\{([^{}]*)\}/g, (_, n: string | undefined, a: string) => ROOT[0] + (n ?? '').trim() + ROOT[1] + a.trim() + ROOT[2])
      .replace(/\\boxed\{([^{}]*)\}/g, (_, a: string) => ` ${BOX[0]}${a.trim()}${BOX[1]} `);
  }
  t = t
    .replace(OXIDE, '$1') // H and O with their oxidation numbers are one formula: H₂O, not H₂ O
    .replaceAll(TEX_BRACE[0], '{').replaceAll(TEX_BRACE[1], '}').replaceAll(LIT_BRACE[0], '{').replaceAll(LIT_BRACE[1], '}')
    .replace(/(?<=[\p{L}\p{N})\]}])\\(cdot|times|div|pm|leq?|geq?|neq?|approx|in|cap|cup)(?![A-Za-z]) +(?=\S)/gu, ' \\$1 ') // m\cdot g: the same gap on both sides
    .replace(/ *\\cdot *(?=\\pi(?![A-Za-z]))/g, ' \\cdot ').replace(/(?<=\\pi) *\\cdot(?![A-Za-z]) */g, ' \\cdot ') // \frac13\cdot\pi\cdot(5 cm)^2\cdot 12: one gap all along
    .replace(GREEK, (_, name: string) => SYMBOL[name]) // \Delta x, 2\pi f: the space only ends the command
    .replace(/\\([A-Za-z]+)/g, (m, name: string) => SYMBOL[name] ?? name) // \sin -> sin
    // 1 1/2
    .replace(/(?<![\d.,\p{L})\uF70B])(\d+)(\u0011\d+\u0012\d+\u0013)/gu, (_, n: string, f: string) => form('mix', n, f));
  // innermost first: e^{-x^{2}}
  for (let prev = ''; prev !== t;) { prev = t; t = t
    // x^{n-1}: only plain digits/letters and charges can be raised; anything else keeps its brackets as x^(n-1)
    .replace(/\^\{([^{}]+)\}/g, (m, x: string) => (/^[0-9a-z]{2,}$|^\d+$|^\d*[+-]$|^-\d+$/.test(x) ? `^${TEX_BRACE[0]}${x}${TEX_BRACE[1]}` : /^[A-Za-z]$/.test(x) ? '^' + x : `^(${x})`))
    // x_{kin} and x_{1,2} keep their brackets for clean() to lower them; x_{Gesamtmasse} loses them, x_{n+1} becomes x_(n+1)
    .replace(/_\{([^{}]+)\}/g, (m, x: string) => (/^[^\W_]{1,8}$|^[^\W_]+,[^\W_]+$/.test(x) ? `_${TEX_BRACE[0]}${x}${TEX_BRACE[1]}` : /^[A-Za-z]+$/.test(x) ? '_' + x : `_(${x})`));
  }
  t = t.replaceAll(TEX_BRACE[0], '{').replaceAll(TEX_BRACE[1], '}')
    .replace(/(^|[\s(])(\d*(?:[A-Z][a-z]?\d*|\(|\)\d*){1,60}(?:\((?:s|l|g|aq)\))?)(?=[\s.,;:)+]|$)/gm, (m, pre: string, f: string) => pre + chem(f));
  // typed roots: √(x+1), √16, √x², ³√8 (a longer word after the sign is left alone); innermost first
  for (let prev = ''; prev !== t;) {
    prev = t;
    t = t.replace(/([²³⁴⁵⁶⁷⁸⁹])?√(\((?:[^()\n]|\([^()\n]*\))*\)|(?:\d+(?:[.,]\d+)?|\p{L}[\p{L}\p{N}]{0,2}(?!\p{L}))(?:\^\d|[²³])?)/gu,
      (_, n: string | undefined, a: string) => ROOT[0] + (n ? '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(n) : '') + ROOT[1] + (a[0] === '(' ? a.slice(1, -1).trim() : a) + ROOT[2]);
  }
  t = t.replace(/(?<=\d) (?=π)/g, '').replace(/(?<=\dπr|(?<!\p{L})πr) (?=[hls](?!\p{L}))/gu, '').replace(/π (?=\p{L}(?!\p{L}))/gu, 'π').replace(/(π\p{L}\^)\{?(\d)\}? (?=\p{L}(?!\p{L}))/gu, '$1{$2}'); // 2 \pi r^2 h -> 2πr²h
  return t.replace(/^.*[\u0013\u001e\uF70B].*/gm, (l) => inside(l, '|', '∣')); // a bar inside a formula is no table column; clean() turns it back
}
