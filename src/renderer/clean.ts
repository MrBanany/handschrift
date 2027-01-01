import { markBlocks } from './cards';
import { flat, inside, latex } from './latex';
import { ARROW, CODE, DIAGRAM, EMPH, FORM, HEAD, INCOMING_CONTROL, INDENT, MAP, MARK, PLOT, RECHNEN, SP, STRUCT, TABLE } from './markers';
import { encodeDiagram, extractDiagrams, type Diagram } from './diagram';
import { encodeMap, extractMindmaps, type MapTree } from './mindmap';
import { extractFiguren, figurSpec } from './figur';
import { encodePlot, extractPlots } from './plot';
import { closeUp, continued, thinBold } from './prosa';
import { extractRechnen } from './rechnen';

// the marker codes live in markers.ts; re-exported because much of the code and its tests import them from here
export { ARROW, CIRC, EMPH, HEAD, INDENT, LABEL, MARK, STRUCT } from './markers';

/** Superscript and subscript digits 0–9. */
export const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹', SUB = '₀₁₂₃₄₅₆₇₈₉';
/** Raised and lowered letters (Unicode has no raised q and only some lowered ones); drawn from the writer's own letters. */
export const SUP_LETTERS: Record<string, string> = { a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ', i: 'ⁱ', j: 'ʲ', k: 'ᵏ', l: 'ˡ', m: 'ᵐ', n: 'ⁿ', o: 'ᵒ', p: 'ᵖ', r: 'ʳ', s: 'ˢ', t: 'ᵗ', u: 'ᵘ', v: 'ᵛ', w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ' };
export const SUB_LETTERS: Record<string, string> = { a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ', x: 'ₓ',
  // Unicode has no lowered b c d f g q w y z or capitals: private-use stand-ins, drawn from the writer's own letters (symbols.ts)
  ...Object.fromEntries([...'bcdfgqwyzABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c, i) => [c, String.fromCodePoint(0xe000 + i)])) };
const indent = (sp: string, step: number) => INDENT.repeat(Math.min(3, Math.floor(sp.replace(/\t/g, '  ').length / step)));
const digits = (d: string, set: string) => [...d].map((c) => set[+c]).join('');
/** "2x" -> "²ˣ" with the given digit/letter sets, or null if a character has no raised/lowered form. */
const raise = (s: string, num: string, letters: Record<string, string>) => {
  const out = [...s].map((c) => (/\d/.test(c) ? num[+c] : letters[c]));
  return out.every(Boolean) ? out.join('') : null;
};

/**
 * Some apps drop all line breaks when copying ("BruchrechnungAddition …machen.Aufgabe 1: …"). For a long text without any,
 * break where a word, sentence or formula runs straight into a capitalised word, and treat short lines without
 * punctuation or formulas as headings ("Chemie: Wichtige Ionen").
 * shortcut: CamelCase names (GoodNotes, YouTube) get split too, but only in such flat pastes.
 */
export function unflatten(text: string): string {
  if (text.length < 160 || text.trim().includes('\n')) return text;
  const lines = text.replace(/([\p{Ll}.!?:$\]}])(?=\p{Lu}\p{Ll}{2,})/gu, '$1\n').split('\n');
  return lines.map((l, i) => (i < lines.length - 1 && l.length <= 45 && !/[.!?:;,$\]]\s*$|\$|\[\[|^\s*[-•#]/.test(l) && l.split(/\s+/).length <= 5 ? '## ' + l : l)).join('\n');
}

// Only talk about the answer is taken away, never a sentence that says something: "Hier ist die Lösung." goes, "Hier ist f monoton." stays.
const ABOUT = '(?:[Ll]ösung|Antwort|[Ee]rklärung|Übersicht|[Zz]usammenfassung|Schritt|[Bb]eispiel|[Rr]echnung|Rechenweg|Herleitung|Untersuchung|Analyse|Version|Mindmap|[Kk]arteikarte|solution|answer|explanation|summary|step|example|overview)';
const ENDS = '(?:[:!.]|\\p{Extended_Pictographic}\\uFE0F?)';
const YES = `(?:(?:Sehr )?[Gg]erne?|[Kk]lar(?: doch)?|Alles klar|Natürlich|Selbstverständlich|Sicher|Okay|Ok|Super|Perfekt|(?:Sehr )?[Gg]ute Frage|(?:Super|Tolle|Spannende|Interessante) Frage|Sure|Of course|Certainly|Absolutely|Great question)`;
export const INTRO = new RegExp(`^(?:${YES}(?: ?${ENDS})+|(?:${YES}[!,.:]? ?(?:\\p{Extended_Pictographic}\\uFE0F? ?)?(?:[–-] )?)?(?:(?:[Hh]ier (?:ist|sind|kommt|kommen|ein|eine|die|der|das)|Here(?: is|’s|'s| are)|[Gg]erne) [^\\n]{0,120}:|(?:[Hh]ier|Here|[Ll]ass uns|[Ll]ösen wir|[Bb]erechnen wir|[Ww]ir (?:gehen|lösen|berechnen|bestimmen|untersuchen)|[Ii]ch (?:erkläre|zeige|helfe|löse|rechne)|[Gg]erne) [^\\n]{0,80}${ABOUT}[^\\n]{0,80}${ENDS}))$`, 'u');
const OFFER = '(?:\\bich\\b|Beispiel|Übung|Aufgabe|[Ee]rklär|Schritt|üben|Hilfe|Frage)';
const OUTRO = new RegExp(`^(?:(?:Ich hoffe|Hoffentlich|(?:I )?[Hh]ope)[^\\n]*(?:hilf|geholfen|weiter|verständlich|klar|helps?\\b)|(?:Soll ich|Kann ich dir)\\b|(?:Möchtest|Willst|Brauchst|Hast) du\\b[^\\n]*${OFFER}[^\\n]*\\?|(?:Sag|Gib)(?: mir)?(?: einfach| gerne?| kurz)* Bescheid|Lass (?:es )?mich (?:gerne )?wissen|(?:Wenn|Falls) du\\b[^\\n]*(?:Fragen|Hilfe|weitere|kann ich|erkläre ich|mache ich|erstelle ich|sag|schreib mir|schick mir)|Bei (?:weiteren )?Fragen\\b|Ich kann (?:dir|das|es)\\b[^\\n]*(?:auch|gerne|noch)\\b|Viel Erfolg|Let me know|Would you like|Do you want me|(?:If you(?:'|’)d like|If you want), I)`);
/**
 * What chatbots put around the real answer: the "Hier ist …:" first line and the "Ich hoffe …" / "Soll ich …?" last paragraph,
 * citation markers glued to a word ("um.[1]", "[cite: 4]"), and odd spaces and hyphens (no-break, thin, zero-width) the handwriting has no sample for.
 * shortcut: "[2, 3]" after a space stays (it could be an interval).
 */
export function tidy(text: string): string {
  const t = text
    .replace(/[     ]/g, ' ').replace(/[‐‑]/g, '-').replace(/[​⁠﻿]/g, '')
    .replace(/^\[\^[^\]\n]+\]:.*(?:\n(?: {2,}|\t).*)*/gm, '').replace(/\[\^[^\]\s]+\]/g, '') // footnotes: "[^1]" and its "[^1]: …" line
    .replace(/[ \t]?【[^】\n]*】/g, '').replace(/[ \t]?:contentReference\[[^\]\n]*\](?:\{[^}\n]*\})?/g, '') // ChatGPT: 【4†source】, :contentReference[oaicite:0]{index=0}
    .replace(/(?<=[\p{L}\p{N}.,;:!?)\]])(?<!\\[a-zA-Z]+)\[\d{1,2}(?:\s*[,–-]\s*\d{1,2})*\]|[ \t]?\[cite(?:_start|_end)?[^\]\n]*\](?=[ \t\n.,;:!?)]|$)|\[cite(?:_start|_end)?[^\]\n]*\]/gu, '') // \sqrt[3]{8} is no citation
  // two answers pasted one below the other: the first one's offer stands between a rule and the next heading
    .replace(/\n-{3,}[ \t]*\n+(?:Soll ich|Möchtest du|Willst du)[^\n]{0,250}\?[ \t]*\n+(?:-{3,}[ \t]*\n+)?(?=#{1,4} )/g, '\n\n');
  const paras = t.trim().split(/\n[ \t]*\n/);
  const [first, ...rest] = paras[0].trim().split('\n');
  if ((rest.length || paras.length > 1) && INTRO.test(first.trim())) { if (rest.length) paras[0] = rest.join('\n'); else paras.shift(); }
  // up to three closing lines: "Ich hoffe, das hilft!", a rule, "Soll ich …?"
  for (let i = 0; i < 3; i++) {
    const last = paras.at(-1)!.trim().split('\n'), end = last.at(-1)!.trim().replace(/^(?:\p{Extended_Pictographic}\uFE0F?|\*\*) ?/u, '');
    if (last.length + paras.length < 3) break; // nothing else to keep
    if (last.length === 2 && paras.length > 1 && OUTRO.test(last[0])) paras.pop();
    else if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(end) || (end.length < 300 && OUTRO.test(end))) { if (last.length > 1) paras[paras.length - 1] = last.slice(0, -1).join('\n'); else paras.pop(); }
    else break;
  }
  return paras.join('\n\n');
}

/**
 * Turns pasted AI answers (Markdown, arrows, emoji, typographic symbols) into plain text a handwriting set can write.
 * has(ch): whether the active handwriting has that character; replacements fall back to what exists.
 */
export function clean(text: string, has: (ch: string) => boolean): string {
  const pick = (...opts: string[]) => opts.find((o) => [...o].every((c) => c === ' ' || has(c))) ?? opts.at(-1)!;
  // [[...]] is kept away from all rules below: SMILES is full of = # ( ) / \ that they would rewrite.
  const mols: string[] = [];
  // a "Mindmap: topic" line with its list is kept away too and drawn as a mind map (see mindmap.ts)
  const maps: Omit<MapTree, 'bullet'>[] = [];
  // so are diagrams ("Ablauf: A -> B", "Schaubild: topic" with a list, see diagram.ts)
  const diagrams: Omit<Diagram, 'bullet'>[] = [];
  // a node is plain text: an arrow's label becomes "→ (label)", every other marker goes
  const node = (x: string) => flat(clean(x, has)).replace(/\u001b([^\u001c]*)\u001c([→←⇒⇔↔⇌])/g, (_, l: string, a: string) => `${a} (${l})`).replace(/[\u0001-\u0006\u000E\u000F\u0014-\u0018\u001b\u001c\u001f]/g, '').replace(/\u0010/g, ' ').replace(/\s+/g, ' ').trim();
  // incoming control characters are just dropped: only the markers clean() puts in itself may stand in the result
  // [[plot: x^2, -3..3]] too: drawn as a function graph on a line of its own (see plot.ts)
  const plots: string[] = [];
  // a code block with its language (```python) is written as it stands, line by line with its indents: no heading, bold or
  // LaTeX rule touches it. Without a language it is often a formula "in Textform" (Gemini), which the rules should see.
  const codes: string[] = [];
  const src = text.replace(/\r\n?/g, '\n').replace(INCOMING_CONTROL, '')
    .replace(/^[ \t]*```[ \t]*(?!(?:text|plaintext|txt|markdown|md)\b)[A-Za-z][\w+#-]*[ \t]*\n([\s\S]*?)^[ \t]*```[ \t]*$/gm, (_, body: string) => {
      const lines = body.replace(/\n$/, '').split('\n'), lead = (l: string) => /^[ \t]*/.exec(l)![0].replace(/\t/g, '  ').length;
      const st = Math.max(2, Math.min(4, ...lines.map(lead).filter(Boolean)));
      return `${CODE[0]}${codes.push(lines.map((l) => indent(' '.repeat(lead(l)), st) + l.trim()).join('\n')) - 1}${CODE[1]}`;
    })
    // HTML that ChatGPT puts into tables and formulas: <br> (", " inside a table row), <sub>, <sup>, <b>; <https://…> autolinks
    .replace(/^[ \t]*\|.*$/gm, (row) => row.replace(/(?<=[.!?:;,])[ \t]*<br\s*\/?>[ \t]*/gi, ' ').replace(/[ \t]*<br\s*\/?>[ \t]*/gi, ', ')).replace(/[ \t]*<br\s*\/?>[ \t]*/gi, '\n')
    .replace(/<sub>([^<\n]*)<\/sub>/gi, '_{$1}').replace(/<sup>([^<\n]*)<\/sup>/gi, '^{$1}')
    .replace(/<\/?(?:b|strong)>/gi, '**').replace(/<\/?(?:i|em|u|code|span|p|small)>/gi, '')
    .replace(/^([│┃ \t]*)[├└╰┌]─*[ \t]*/gm, (_, sp: string) => '  '.repeat(Math.round(sp.length / 4)) + '- ').replace(/─+/g, '–').replace(/[│┃├└┌┐┘┤┬┴┼╰╭╮╯]/g, '')
    .replace(/<(https?:\/\/[^\s>]+)>/g, '$1').replace(/[?&]utm_[^\s)]*/g, '');
  // a tree made of line characters (├── R (3/5)) -> a nested list; other line characters have no handwriting
    // shortcut: a probability tree drawn freely with them becomes plain lines, [[baum: …]] draws it
  // [[baum: …]] and [[schriftlich: …]]: a probability tree, a calculation on paper (see rechnen.ts)
  const sums: string[] = [];
  const kept = extractPlots(extractRechnen(unflatten(extractDiagrams(extractMindmaps(markBlocks(tidy(extractFiguren(src, (spec) => `${PLOT[0]}${plots.push(spec) - 1}${PLOT[1]}`))), (t) => `${MAP[0]}${maps.push(t) - 1}${MAP[1]}`), (d) => `${DIAGRAM[0]}${diagrams.push(d) - 1}${DIAGRAM[1]}\n`)), (x) => clean(x, has).replace(/\s+/g, ' '), (token) => `${RECHNEN[0]}${sums.push(token) - 1}${RECHNEN[1]}`), (spec) => `${PLOT[0]}${plots.push(spec) - 1}${PLOT[1]}`).replace(/\[\[([^\]\n]+)\]\]/g, (_, s: string) => `${STRUCT[0]}${mols.push(s.trim()) - 1}${STRUCT[1]}`);
  // one indent step is the smallest indent in the text (2 spaces or a tab; Gemini uses 4)
  const step = Math.max(2, Math.min(4, ...[...kept.matchAll(/^([ \t]{2,})(?:[-*+•●▪◦]|\d+[.)])\s/gm)].map((m) => m[1].replace(/\t/g, '  ').length)));
  const level = Math.min(...[...kept.matchAll(/^[ \t]{0,3}(#{1,6})[ \t]/gm)].map((m) => m[1].length)); // deeper headings are sub-headings: HEAD twice
  const text1 = latex(continued(kept, (sp) => indent(sp, step)))
    .replace(/^([^\s|#>*+•-][^\n]*)\n[ \t]*(?:={2,}|-{2,})[ \t]*$/gm, '## $1') // "Titel" underlined with === or ---: a heading
    .replace(/^[ \t]*```.*$/gm, '') // code fences
    .replace(/^[ \t]*(?:([-*_])(?:[ \t]*\1){2,}|[⸺⸻]+)[ \t]*$/gm, '') // horizontal rules, "* * *" and ChatGPT's "⸻" too
    .replace(/^[ \t]{0,3}(#{1,6})[ \t]+(.*\S)[ \t]*$/gm, (_, lv: string, t: string) => (lv.length > level ? HEAD : '') + HEAD + EMPH[0] + t.replace(/\*\*|__/g, '').replace(/[ 	]+#+$/, '') + EMPH[1]) // "## Aufbau ##" too // headings: bigger, underlined
    .replace(/^[ \t]*>[ \t]?/gm, '') // quotes (not \s: that would swallow the empty line before)
    // Markdown tables: the divider row goes, cells are written with a dash between them, the header row underlined
    // ("A | B" over "--|--" without outer pipes gets them first, so one rule handles both)
    .replace(/^(?![ \t]*\|)([^\n|]*\|[^\n]*)\n([ \t]*:?-{2,}:?[ \t]*(?:\|[ \t]*:?-{2,}:?[ \t]*)+)\n((?:[^\n|]*\|[^\n]*(?:\n|$))*)/gm, (_, head: string, div: string, rows: string) =>
      [head, div, ...rows.split('\n').filter(Boolean)].map((r) => (/^[ \t]*:?-{2,}/.test(r) ? r : `| ${r.trim().replace(/\|$/, '').trim()} |`)).join('\n') + '\n')
    // A real table (2 to 6 columns over a divider row) is drawn with lines by the layout; a header's own bold is dropped, the line under it does that.
    .replace(/^[ \t]*\|([^\n]*)\n[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*\n((?:[ \t]*\|[^\n]*(?:\n|$))+)/gm, (m, head: string, rows: string) => {
      const cells = (r: string) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()), top = cells(`|${head}`).map((c) => c.replace(/\*\*|__/g, '')), n = top.length;
      if (n < 2 || (n > 6 && (n > 12 || rows.split('\n').concat(head).some((r) => cells(r).some((c, k) => c.replace(/[$*]/g, '').length > (k ? 8 : 16)))))) return m; // a value table may be wider: its cells are short
      return [top, ...rows.trimEnd().split('\n').map(cells)].map((r) => [...r.slice(0, n - 1), r.slice(n - 1).join(' ')].concat(Array(Math.max(0, n - r.length)).fill('')).slice(0, n).join(` ${TABLE[0]} `) + ` ${TABLE[1]}`).join('\n') + '\n';
    })
    .replace(/^[ \t]*\|?[ \t]*:?-{2,}:?[ \t]*(?:\|[ \t]*:?-{2,}:?[ \t]*)*\|?[ \t]*$\n?/gm, '')
    .replace(/((?:^[ \t]*\|.*\|[ \t]*(?:\n|$))+)/gm, (block: string) => block.trimEnd().split('\n').map((row, i) => {
      const cells = row.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()).filter(Boolean).join(` ${pick('–', '-')} `);
      return i === 0 ? EMPH[0] + cells + EMPH[1] : cells;
    }).join('\n') + '\n')
    // task lists, nested ones too (before the nested bullets, which would leave the "[ ]" behind)
    .replace(/^([ \t]*)[-*+][ \t]+\[([ xX])\][ \t]+/gm, (_, sp: string, x: string) => indent(sp, step) + (x === ' ' ? pick('•', '-') : pick('✓', '•', '-')) + ' ')
    // nested bullets and numbered items: two spaces (or a tab) per step
    .replace(/^([ \t]{2,})[-*+•●▪◦]\s+/gm, (_, sp: string) => indent(sp, step) + pick('-', '•') + ' ')
    .replace(/^([ \t]{2,})(\d+[.)])[ \t]+/gm, (_, sp: string, n: string) => indent(sp, step) + n + ' ')
    .replace(/~~(?=\S)(.+?)(?<=\S)~~/g, (_, t: string) => (t.length > 25 || /[\u0001-\u001f]/.test(t) ? t.split(' ') : [t]).map((w) => (/[\u0001-\u001f\uf700-\uf7ff]/.test(w) ? w : `${FORM[0]}strike${FORM[1]}${w.replace(/\*\*|__/g, '')}${FORM[2]}`)).join(' ')) // strikethrough: crossed out, a long one word by word
    .replace(/^(\s*)[-*+•●▪◦]\s+/gm, `$1${pick('•', '-')} `) // bullets
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // links -> their text
    // highlighter: for key words. A whole marked sentence (more than 6 words) is a yellow block on the page, so it stays plain.
    .replace(/==(?=\S)(.+?)(?<=\S)==/g, (_, t: string) => (t.split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length > 6 ? t : `${MARK[0]}${t}${MARK[1]}`))
    // shortcut: circling is switched off, ((text)) is written as plain text; replace '$1' with `${CIRC[0]}$1${CIRC[1]}` to turn it back on
    .replace(/(?<![\p{L}\p{N})])\(\((?=\S)([^()\n]+?)(?<=\S)\)\)/gu, '$1') // ((text)), but not f((x))
    ;
  return closeUp(thinBold(text1)
    .replace(/(\*\*|__)(.+?)\1/g, `${EMPH[0]}$2${EMPH[1]}`) // bold: underlined
    .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*/g, '$1$2') // italic
    .replace(/(?<=\p{L})\*(\p{L}+)\*/gu, '$1') // Zell*plasma*
    .replace(/`([^`]*)`/g, '$1') // inline code
    .replace(/\$([^$\n]+)\$/g, (m, x: string) => (/^\d.*\s$/.test(x) ? m : x)) // inline math; but "$5 und $10" (prices) stays
    .replace(/\|(?=[:+\-·*/÷] ?[\p{N}\p{L}])(?![^\s()|]*[)|])/gu, '| ') // "|:2", "|-3": the tall bar would swallow the colon or sign; not |-5| and P(-3|-4)
    // Arrows are always the arrow character, whatever the writer's set holds: the layout draws them as pen strokes.
    // Long ones (-->, ==>, --->, ⟶, ⟹) are marked, so the shaft is as long as the writer wants.
    .replace(/\s*(-{3,}>|={3,}>|⟶|⟹|-->|==>)\s*/g, (_, a: string) => ` ${/^[-=]{3,}>$/.test(a) ? ARROW[1] : ARROW[0]}${a[0] === '=' || a === '⟹' ? '⇒' : '→'} `)
    .replace(/\s*(\u001b[^\u001c\n]*\u001c[→⇌])\s*/g, ' $1 ') // an arrow with a label stands alone too
    .replace(/(?<![\u0001\u001f\u001c])[ \t]*(?:⇔|⟺|<=>)\s*/g, ' ⇔ ')
    .replace(/(?<![\u0001\u001f\u001c])\s*(?:↔|⟷|<->)\s*/g, ' ↔ ')
    .replace(/(?<![\u0001\u001f\u001c])[ \t]*(?:⇒|=>)\s*/g, ' ⇒ ')
    .replace(/(?<![\u0001\u001f\u001c])\s*(?:→|➔|➜|->)\s*/g, ' → ')
    .replace(/\s*(?:←|<-)\s*/g, ' ← ')
    .replace(/(?<!\u001c)\s*⇌\s*/g, ' ⇌ ')
    .replace(/»(?=\S)([^«»\n]+)(?<=\S)«/g, '„$1“') // German books: »so«
    .replace(/œ/g, pick('œ', 'oe')).replace(/Œ/g, pick('Œ', 'Oe'))
    .replace(/[“”„‟″«»]/g, (q) => (has(q) ? q : pick('"', "'")))
    .replace(/[‘’‚′‹›]/g, (q) => (has(q) ? q : "'"))
    .replace(/[—―]/g, pick('–', '-'))
    .replace(/−/g, '-') // minus sign
    .replace(/\^\{?(\d*)([+-])\}?(?=[\s,.;:)\]]|$|\p{Lu}|\((?:s|l|g|aq)\))/gmu, (m, d: string, q: string) => pick(digits(d, SUP) + (q === '+' ? '⁺' : '⁻'), m)) // Na^+, SO_4^{2-}
    .replace(/\^\{?-(\d+)\}?/g, (m, d: string) => pick('⁻' + digits(d, SUP), m)) // 10^{-3}, s^-1
    .replace(/\^(?:\{([0-9a-z]+)\}|(\d+|[a-z])(?![a-z]))/g, (m, a?: string, b?: string) => { const r = raise(a ?? b!, SUP, SUP_LETTERS); return r ? pick(r, m) : m; }) // x^2, m^{3}, x^n, e^{2x}
    .replace(/(\p{L})_\{(\d),(\d)\}/gu, (m, l: string, a: string, b: string) => pick(l + SUB[+a] + ',' + SUB[+b], m)) // x_{1,2} -> x₁,₂
    .replace(/(\p{L}|[)\uF70B])_(?:\{([0-9A-Za-z]{1,8})\}|(\d+(?![a-z])|[A-Za-z](?![A-Za-z])))/gu,(m, l: string, a?: string, b?: string) => { const r = raise(a ?? b!, SUB, SUB_LETTERS), plain = '_' + (a ?? b!); return l + (r ? pick(r, plain) : plain); }) // H_2O, a_n, E_{pot}
    .replace(/(?<=[\dA-F])_(?:\{(\d{1,2})\}|(2|8|10|16)(?![\w.-]))/g, (_, a?: string, b?: string) => digits(a ?? b!, SUB)) // 1011_2, 11_{10}
    .replace(/\uF714(\d+)\uF715/g, (_, i: string) => codes[+i])
    .replace(/∣/g, '|')
    .replace(/[[\]{}]/g, (c) => (has(c) ? c : '()()'['[]{}'.indexOf(c)]))
    .replace(/…/g, '...')
    .replace(/‰/g, pick('‰', ' Promille'))
    .replace(/[ℕℤℚℝℂ]/g, (c) => pick(c, 'NZQRC'['ℕℤℚℝℂ'.indexOf(c)]))
    .replace(/©/g, pick('©', '(c)'))
    .replace(/(\d)️?⃣/g, '$1.') // keycap 1️⃣
    .replace(/×/g, pick('×', 'x'))
    .replace(/≈/g, pick('≈', 'ca.'))
    .replace(/[✅✔☑]/gu, pick('✓', ''))
    .replace(/[❌✖❎]/gu, pick('✗', 'x'))
    // emoji (↔ counts as one too, but is an arrow the layout draws); the space in front of one goes too when a punctuation mark follows ("Beispiel 🐍:")
    .replace(/([ \t]*)([\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u{FE0F}\u{200D}\u{20E3}]+)(?=([.,;:!?]?))/gu, (_, sp: string, e: string, next: string) => { const kept = [...e].filter((c) => c === '↔' || has(c)).join(''); return kept ? sp + kept : next ? '' : sp; })
    .replace(/(?<=[\u0002\u0004])[ \t]+|[ \t]+(?=[\u0003\u0005])/g, '') // "## 🧪 Versuch": no space left inside the underline
    .replace(/[ \t]+$/gm, '')
    .replace(/[ \t]{2,}/g, ' ')
    // a structure is one "word" for the layout: spaces around it, its own spaces hidden
    .replace(/[ \t]*\u000E(\d+)\u000F[ \t]*/g, (_, i: string) => ` ${STRUCT[0]}${mols[+i].replace(/ /g, '\u0010')}${STRUCT[1]} `)
    // a stacked fraction too; punctuation right after it stays attached
    .replace(/[ \t]*\u0011([^\u0012\n]*)\u0012([^\u0013\n]*)\u0013[ \t]*/g, (_, a: string, b: string) => ` \u0011${a.trim().replace(/ +/g, '\u0010')}\u0012${b.trim().replace(/ +/g, '\u0010')}\u0013 `)
    .replace(/\u0013 (?=[.,;!?)]|:(?! ?[\d\u0011(])|-\p{L})/gu, '\u0013') // \cfrac{1}{2}-Wert too; but 3/5 : 9/10 is divided
    // a root with all that is under it is one "word" as well, and so is a matrix, a sum with its limits …: their spaces hidden
    .replace(/^.*[\u001e\uF70B].*/gm, (l) => inside(l, ' ', SP))
    // the mind map: one token on a line of its own, its texts cleaned like any other (after the rules above, which would split it)
    .replace(/\u0019(\d+)\u001A/g, (_, i: string) => {
      const t = maps[+i], bullet = pick('•', '-');
      return encodeMap({ bullet, topic: node(t.topic), branches: t.branches.map((b) => ({ title: node(b.title), items: b.items.map((x) => `${bullet} ${node(x)}`) })) });
    })
    .replace(new RegExp(`[ \\t]*${DIAGRAM[0]}(\\d+)${DIAGRAM[1]}[ \\t]*`, 'g'), (_, i: string) => {
      const d = diagrams[+i]; // its texts cleaned like any other (an arrow inside one becomes plain text, see node)
      return `\n${encodeDiagram({ ...d, bullet: pick('•', '-'), topic: node(d.topic), steps: d.steps.map(node), subs: d.subs.map((it) => it.map(node)) })}\n`;
    })
    .replace(new RegExp(`(\n?)[ \\t]*${PLOT[0]}(\\d+)${PLOT[1]}[ \\t]*(\n?)`, 'g'), (_, a: string, i: string, b: string) => (figurSpec(plots[+i]) === null ? `${a}\n${encodePlot(plots[+i])}\n${b}` : `\n${encodePlot(plots[+i])}\n`)) // the graph: one token on a line of its own
    .replace(new RegExp(`\\s*${RECHNEN[0]}(\\d+)${RECHNEN[1]}[ \\t]*\\n?`, 'g'), (_, i: string) => `\n${sums[+i]}\n\n`)
    .replace(/^ +| +$/gm, '')
    // room between topics: an empty line before every heading, and after a boxed result
    .replace(/\n+(?=\u0006)/g, '\n\n')
    .replace(/^([^\n]*\u0017[^\n]*)\n(?=[^\n])/gm, '$1\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim());
}
