import { CARD, CORNELL, DIAGRAM, FRAC, HEAD, INDENT, MAP, NOTE, RECHNEN, ROOT, TABLE } from './markers';

// Rules for written-out answers (Deutsch, Sprachen, Geschichte …): what a pupil would do differently from the chatbot's Markdown.

const ITEM = /^([ \t]*)(?:[-*+•●▪◦]|\d{1,2}[.)])[ \t]+\S/;

/** Text that goes on under a list item ("- **Merkmale:**\n  Karl wird …") stands under the item's text, not at the left edge. Formulas stay where they are. */
export function continued(text: string, steps: (sp: string) => string): string {
  let item: string | null = null;
  return text.split('\n').map((l) => {
    const m = ITEM.exec(l);
    if (m) { item = m[1]; return l; }
    if (!l.trim()) return l;
    const sp = /^[ \t]*/.exec(l)![0].replace(/\t/g, '  ').length;
    if (item === null || sp < item.replace(/\t/g, '  ').length + 2) { item = null; return l; }
    return /^[ \t]*(?:[#>|`[]|[a-z]\))|[=≈<>$\\|→⇒\u0001-\u0008\u000e-\u001f\uf700-\uf7ff]/.test(l) || !/\p{L}{3}/u.test(l) ? l : (steps(item) + INDENT).slice(0, 3) + l.trim();
  }).join('\n');
}

/**
 * Chatbots print every other noun of an essay in bold. Underlining them all looks like a worksheet, so when several long
 * paragraphs are full of it, only the first bold part of each stays. Lists, short lines, results with "=" and gaps (__so__) keep theirs.
 */
export function thinBold(text: string): string {
  const BOLD = /\*\*(.+?)\*\*/g;
  const prose = (l: string) => l.length >= 80 && !ITEM.test(l) && !/^(?:\u0018|[a-z]\)|\d{1,2}[a-z]?[.)])|[=\uf700-\uf7ff]/.test(l);
  const lines = text.split('\n'), full = lines.filter(prose).map((l) => [...l.matchAll(BOLD)].filter((m) => m.index > 0).length).filter(Boolean);
  if (full.length < 2 || full.reduce((a, b) => a + b, 0) < 5) return text;
  return lines.map((l) => { let n = 0; return prose(l) ? l.replace(BOLD, (m, t: string) => (n++ ? t : m)) : l; }).join('\n');
}

const TALL = new RegExp(`[${[HEAD, ROOT[0], FRAC[0], MAP[0], ...CARD, NOTE, ...CORNELL, ...TABLE, DIAGRAM[0], RECHNEN[0]].join('')}\uf709\uf730=]`);
/** No empty line between a sub-heading (or a bold "Hinweise:") and the text it stands over; frames, tables and formulas keep theirs. */
export const closeUp = (text: string): string =>
  text.replace(/^(\u0006\u0006[^\n]*|(?<=\n)\u0002[^\u0003\n]{1,45}(?::\u0003|\u0003:))\n\n(?=([^\n]+))/gm, (m, h: string, next: string) => (TALL.test(next) ? m : `${h}\n`));

const UNIT = /^(?:[cdkmMμ]?(?:m|g|l|L|s|N|J|W|V|A|Hz|Pa|mol|Wh|Ω)|h|min|t|LE|FE|VE)[²³]?(?:\/(?:h|s|l|L|mol|kg|[cdk]?m)[²³]?)?[.,;:)]*$/;
/** Two words that must not be torn apart at the end of a line: z. B., d. h., V. 5, Art. 67, ca. 10, 5 %, 14. Juli, « Oui », « Ça va ? », c = 9 cm, x ∈ ℝ. */
export const glued = (a: string, b: string): boolean =>
  (/^["„“(]*\p{L}\.$/u.test(a) && /^(?:\p{L}\.|\d)/u.test(b))
  || (/^["„“(]*(?:Art|Abs|Nr|Abb|Kap|Aufg|[Cc]a|[Vv]gl|Dr|Prof|Mr|Mrs|St|No|Bd|[Zz]|S|V)\.?$/u.test(a) && /^(?:\d|\p{Lu}\p{Ll})/u.test(b) && (a.endsWith('.') || /^(?:Mr|Mrs)$/.test(a)))
  || (/\d$/.test(a) && /^(?:%|°C|€|Euro|[mck]?m[²³]?|kg|g|f\.|ff\.)[.,;:)]*$/.test(b))
  || (/^\d{1,2}\.$/.test(a) && /^(?:Jan|Feb|März|Apr|Mai|Jun|Jul|Aug|Sep|Okt|Nov|Dez|Jh|Jahrh)/.test(b))
  || (/\d$/.test(a) && UNIT.test(b)) || (/^\d{1,3}$/.test(a) && /^000(?!\d)/.test(b))
  || (/^[(]?\p{L}['′²³₀-₉ₐ-ₜᵢᵣᵤᵥ\uE000-\uE022]*$/u.test(a) && /^[=≈≠<>≤≥∈]$/.test(b)) || (/^[=≈≠<>≤≥∈]$/.test(a) && /^[+\-±]?[\dℕℤℚℝℂ]/.test(b))
  || /^[?!:;»]+["“.,)]*$/.test(b) || a === '«';
