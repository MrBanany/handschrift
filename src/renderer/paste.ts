// What really arrives when a chatbot answer is copied -> the Markdown with LaTeX that clean() understands.
// The "Kopieren" button gives Markdown and passes through. Text marked by hand in the chat is the hard case: its formulas
// arrive three times in a row ("x2=9x^2 = 9x2=9") or one sign per line, tables with tabs, the app's own labels in between.

// ---------- HTML of the clipboard, only read, never put into the page ----------
const SOURCE = 'annotation[encoding="application/x-tex"]';
const DROP = /^(?:button|svg|head|title|select|textarea|img|input|style|script|noscript)$/;
const BLOCK = /^(?:p|div|section|article|blockquote|main|header|footer|figure|dl|dt|dd)$/;
function md(n: Node): string {
  if (n.nodeType === 3) return (n.textContent ?? '').replace(/[ \t\r\n]+/g, ' ');
  if (n.nodeType !== 1) return '';
  const e = n as Element, tag = e.localName, cls = ` ${e.getAttribute('class') ?? ''} `, is = (c: string) => cls.includes(` ${c} `);
  if (DROP.test(tag) || is('sr-only')) return '';
  const src = is('katex-display') || is('katex') || tag === 'math' ? e.querySelector(SOURCE)?.textContent?.trim() : '';
  if (src) return is('katex-display') || e.getAttribute('display') === 'block' ? `\n\n$$${src}$$\n\n` : `$${src.replace(/\s*\n\s*/g, ' ')}$`;
  const inner = () => [...e.childNodes].map(md).join(''), line = () => inner().replace(/\s*\n\s*/g, ' ').trim();
  if (/^h[1-6]$/.test(tag)) { const t = line().replace(/\*\*/g, ''); return t && `\n\n${'#'.repeat(+tag[1])} ${t}\n\n`; }
  switch (tag) {
    case 'br': return '\n';
    case 'hr': return '\n\n';
    case 'b': case 'strong': { // Google Docs wraps the whole text in <b style="font-weight:normal">
      const t = inner(), b = t.trim();
      return !b || b.includes('\n') || b.includes('**') || /font-weight:\s*normal/.test(e.getAttribute('style') ?? '') ? t : t.replace(b, () => `**${b}**`);
    }
    case 'sup': return e.querySelector('a') ? '' : `^{${line()}}`; // a link up there is a footnote
    case 'sub': return `_{${line()}}`;
    case 'pre': {
      const code = e.querySelector('code') ?? e, lang = /language-([\w+#-]+)/.exec(code.getAttribute('class') ?? '')?.[1] ?? '';
      return `\n\n\`\`\`${lang}\n${(code.textContent ?? '').replace(/\n$/, '')}\n\`\`\`\n\n`;
    }
    case 'ul': case 'ol': {
      let i = Number(e.getAttribute('start') ?? 1);
      const items = [...e.children].map((k) => {
        const t = md(k).trim().replace(/\n\s*\n/g, '\n');
        return k.localName === 'li' ? t && `${tag === 'ol' ? `${i++}.` : '-'} ${t.replace(/\n/g, '\n   ')}` : t.replace(/^/gm, '   '); // some nest the list beside the item
      });
      return `\n\n${items.filter((t) => t.trim()).join('\n')}\n\n`;
    }
    case 'table': return `\n\n${table([...e.querySelectorAll('tr')].map((r) => [...r.children].map((c) => md(c).replace(/\s*\n\s*/g, ' ').trim())))}\n\n`;
  }
  return BLOCK.test(tag) ? `\n\n${inner()}\n\n` : inner();
}
const table = (rows: string[][]) => {
  const row = (r: string[]) => `| ${r.map((c) => c.trim().replace(/(?<!\\)\|/g, '∣')).join(' | ')} |`;
  return rows.length ? [row(rows[0]), `|${'---|'.repeat(rows[0].length)}`, ...rows.slice(1).map(row)].join('\n') : '';
};

// ---------- formulas in marked text ----------
const INVISIBLE = /[\u00AD\u200B-\u200F\u2060-\u2064\u202A-\u202E\u2066-\u2069\uFEFF]/, ALL_INVISIBLE = new RegExp(INVISIBLE, 'g');
const SAME: Record<string, string> = { '−': '-', '∣': '|', '∗': '*', '′': "'", '⋅': '·', '‘': "'", '’': "'" };
const LOOSE = '√()[]{}|'; // drawn, not written, in the third copy
const ACCENT = /[\u20d7→‾ˉ¯^~˙¨⏟⏞]/;

/**
 * KaTeX puts a formula on the page as MathML, LaTeX source and drawn HTML, and marking text copies all three: "x2=9x^2 = 9x2=9",
 * often with a line break after every sign. Finds such triples (spaces and breaks ignored) and keeps the source as $…$.
 */
function untriple(text: string): string {
  const c: string[] = [], at: number[] = [];
  let left = 2e7; // signs still to compare: thousands of $ or { in a row would otherwise hold up the page for minutes
  for (const m of text.matchAll(/\S/gu)) if (!INVISIBLE.test(m[0])) { c.push(SAME[m[0]] ?? m[0]); at.push(m.index); }
  /** Reads LaTeX from t as long as it spells c[i..t): where it ends, or -1. */
  const spells = (i: number, t: number) => {
    let p = i, e = t, depth = 0;
    while (e < c.length && (p < t || depth > 0)) {
      if (--left < 0) return -1;
      const x = c[e];
      if (x === '\\') {
        const name = /^[A-Za-z]*/.exec(text.slice(at[e] + 1, at[e] + 30))![0];
        if (!name) { if (c[e + 1] === c[p] && p < t) p++; e += 2; continue; } // \{ \% \, and the row break
        e += 1 + name.length;
        if (name === 'begin' || name === 'end') { while (e < c.length && c[e] !== '}') e++; e++; if (p < t && '([{|)]}'.includes(c[p])) p++; continue; }
        if (c.slice(p, p + name.length).join('') === name && p + name.length <= t) p += name.length;
        else if (p < t && c[p].charCodeAt(0) > 127) p++;
        continue;
      }
      if (x === '{') { depth++; e++; continue; }
      if (x === '}') { if (--depth < 0) return -1; e++; continue; }
      if (p < t && x === c[p]) { p++; e++; continue; }
      if ('^_&'.includes(x)) { e++; continue; }
      if (p < t && ACCENT.test(c[p])) { p++; continue; }
      return -1;
    }
    while (p < t && ACCENT.test(c[p])) p++;
    return p === t && depth === 0 ? e : -1;
  };
  /** The drawn copy after e: the same signs in any order (a fraction's bottom comes first). */
  const drawn = (i: number, t: number, e: number) => {
    const need = c.slice(i, t).filter((x) => !ACCENT.test(x));
    for (; e < c.length && need.length; e++) {
      const k = need.indexOf(c[e]);
      if (k >= 0) need.splice(k, 1); else if (!/[\u239B-\u23AE]/.test(c[e])) break;
    }
    return need.every((x) => LOOSE.includes(x)) ? e : -1;
  };
  type Hit = [from: number, to: number, src: string];
  const hits: Hit[] = [], small: Hit[] = [];
  for (let i = 0; i < c.length && left > 0; i++) {
    for (let t = i + 1; t <= Math.min(c.length - 1, i + 200); t++) {
      if (c[t] !== c[i] && c[t] !== '\\' && c[t] !== '{') continue; // the source starts like the formula does
      const e = spells(i, t);
      if (e < 0) continue;
      const src = text.slice(at[t], at[e - 1] + 1).replace(/\s*\n\s*/g, ' '), real = /[\\^_]/.test(src), sure = real || (t - i >= 3 && /[=<>+(]/.test(src) && /[\p{L}\d]/u.test(src)), tiny = /^(?:\d*\p{L}|\p{L}\d|[A-Z]{2})$/u.test(src);
      if (!sure && !tiny) continue; // before looking for the third copy: that is the slow part
      const end = drawn(i, t, e);
      if (end < 0 && !(real && t - i >= 3)) continue;
      const stop = end < 0 ? e : end, hit: Hit = [at[i], at[stop - 1] + 1, src];
      if (sure) hits.push(hit);
      // "xxx" is a single x, but only as a word of its own and when the text has sure triples too; "222" may be a number
      else if (!/[\p{L}\d]/u.test((text[hit[0] - 1] ?? '') + (text[hit[1]] ?? ''))) small.push(hit);
      else continue;
      i = stop - 1;
      break;
    }
  }
  if (!hits.length) return text;
  for (const [a, b, src] of [...hits, ...small].sort((x, y) => y[0] - x[0])) {
    const after = text.slice(b).replace(new RegExp(`^(?:\\n?${INVISIBLE.source})+`), '');
    text = glue(text.slice(0, a), `$${src}$`, after, text.slice(a, b).includes('\n'));
  }
  return text;
}
/** A formula that came in pieces goes back into its sentence: the single breaks around it were not the writer's. */
const glue = (before: string, f: string, after: string, broken: boolean) => (broken
  ? before.replace(/(?<=[\p{Ll},(])[ \t]*\n$/u, ' ') + f + after.replace(/^[ \t]*\n[ \t]*(?=[.,;:!?)])/, '').replace(/^[ \t]*\n[ \t]*(?=\p{Ll}{2})/u, ' ')
  : before + f + after);

const OP = /[=+−·⋅×:<>≤≥≈≠→⇒±]/, NAMES = /sin|cos|tan|log|lim|max|min/g;
const isPiece = (l: string) => l.length > 0 && l.length <= 14 && !/\p{L}{3}|^(?:[-*•–] |\d+[.)]$|\p{L}\)$|#|\|)|[.!?;]$|[\t$\\]/u.test(l.replace(NAMES, ''));
/**
 * Drawn formulas without their source (Gemini), one sign per line: "x\n2\n=\n9" -> x^{2}=9. KaTeX leaves a zero-width space behind
 * everything that hangs below the line, which tells x₁ from x² and marks a fraction (bottom first: "2\n1\n" + the space).
 * shortcut: nested fractions stay as they come; without the zero-width spaces a fraction can't be told from two numbers.
 */
function unexplode(text: string): string {
  const bare = (l: string) => l.replace(ALL_INVISIBLE, '').trim();
  const lines = text.split('\n'), out: string[] = [], indexed = /\p{L}\n[01]\n\s*[=,]/u.test(text);
  for (let i = 0; i < lines.length; i++) {
    let j = i;
    while (j < lines.length && (isPiece(bare(lines[j])) || (j > i && !bare(lines[j]) && INVISIBLE.test(lines[j])))) j++;
    const run = lines.slice(i, j), p = run.map(bare);
    if (p.filter(Boolean).length < 3 || p.filter((x) => x && x.length <= 2).length < 2 || !p.some((x) => OP.test(x))) { out.push(lines[i]); continue; }
    let f = '';
    const below = (k: number) => INVISIBLE.test(run[k] ?? '') || (run[k + 1] !== undefined && !p[k + 1]);
    for (let k = 0; k < p.length; k++) {
      const [a, b] = [p[k], p[k + 1]], base = /[\p{L})]$/u.test(f), plain = (x?: string) => !!x && !OP.test(x[0]) && !OP.test(x.at(-1)!);
      if (!a) continue;
      if (plain(a) && plain(b) && !below(k) && below(k + 1) && (f || !/^\p{L}$/u.test(a))) { f += /\p{L}$/u.test(f) ? `_{${a}}^{${b}}` : `\\frac{${b}}{${a}}`; k++; }
      else if (base && /^[\p{L}\d]{1,3}$/u.test(a) && below(k)) f += `_{${a}}`;
      else if (base && /^(?:\d{1,2}|n)$/.test(a)) f += /^[01]$/.test(a) || (indexed && f.length === 1) ? `_{${a}}` : `^{${a}}`;
      else f += a;
    }
    f = f.replace(/[=<>≤≥≈≠→⇒±]|(?<=[\p{L}\d)}])[+−·⋅]/gu, ' $& ').trim(); // spaces as the chat shows them
    // the line before and the one behind may be the sentence it stands in
    const before = out.pop(), next = lines[j];
    const whole = glue(before === undefined ? '' : before + '\n', `$${f}$`, next === undefined ? '' : '\n' + next, true).split('\n');
    if (next !== undefined) lines[j] = whole.pop()!;
    out.push(...whole);
    i = j - 1;
  }
  return out.join('\n')
    // the first sign still stands in the sentence: "Aus x\n2\n=9 folgt"
    .replace(/(?<![\p{L}\d])(\p{L}|\p{L}\([a-z]\)|\d\p{L})\n(\d)(\n\u200B)?\n(?=[ ]?[=+−·⋅<>≤≥])/gu, (_, b: string, d: string, z?: string) => `${b}${z || d < '2' ? '_' : '^'}${d}`);
}

// ---------- what the chat window adds ----------
const LABELS = /^[ \t]*(?:(?:ChatGPT|Gemini|Copilot|Claude|You|Du|Sie)(?: (?:said|hat gesagt|hast gesagt|sagten?|haben gesagt))[ \t]*:?|(?:Code |In Zwischenablage )?[Kk]opier(?:en|t)!?|Copy(?: code)?|Copied!?|Bearbeiten|Code ausführen|Run code|Gedankengang anzeigen|Show thinking|Thought for [^\n]{1,30}|Nachgedacht für [^\n]{1,30}|(?:ChatGPT|Gemini|Copilot|Claude|KI-Antworten?)[^\n.]{0,40} (?:Fehler (?:machen|enthalten)|make mistakes)\.[^\n]{0,120})[ \t]*$\n?/gmu;
const LANG = /^[ \t]*(?:python|javascript|java|html|css|sql|bash|json|c\+\+|plaintext|text|latex|markdown)[ \t]*\n(?=[ \t]*(?:Code kopieren|Kopieren|Copy code|Copy)[ \t]*$)/gmi;

/** Marked code has its language and "Code kopieren" above it but no fence: without one the indents would be lost. */
const MARKED_CODE = /^[ \t]*(python|javascript|java|html|css|sql|bash|json|c\+\+)[ \t]*\r?\n[ \t]*(?:Code kopieren|Kopieren|Copy code|Copy)[ \t]*\n((?:[^\n]+(?:\n|$)|\n(?=[ \t]+\S))+)/gmi;
const fence = (m: string, lang: string, body: string) => (/^[ \t]/m.test(body) ? `\`\`\`${lang.toLowerCase()}\n${body.replace(/\n?$/, '\n')}\`\`\`\n` : m);

/** Rows of a marked table come with tabs between the cells. */
const tabTables = (t: string) => t.replace(/(?:^(?![ \t]|[•◦▪‣·*–-]\t|\d+[.)]\t)[^\t\n]+(?:\t[^\t\n]*)+(?:\n|$)){2,}/gm, (block) => {
  const rows = block.trimEnd().split('\n').map((r) => r.split('\t'));
  return rows.every((r) => r.length === rows[0].length) && rows[0].length <= 6 ? `${table(rows)}\n${block.endsWith('\n') ? '\n' : ''}` : block;
});

/** The copied text as Markdown, from its HTML where that still holds the formulas' source. Markdown and plain sentences come back as they are. */
export function fromClipboard(plain: string, html = ''): string {
  let t = plain.replace(/\r\n?/g, '\n');
  // Safari drops hidden parts from the HTML: without the source it is no better than the plain text. The copy button's Markdown is best as it is.
  if (html.includes('application/x-tex') && !/\\[([]|\$[^$\n]+\$|^#{1,6} |\*\*[^*\n]+\*\*/m.test(t)) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (doc.querySelector(SOURCE)) t = md(doc.body).replace(/[ \t]+$/gm, '').replace(/^ (?! )/gm, '').replace(/\n{3,}/g, '\n\n').trim() || t;
  }
  t = t.replace(/\uE200[^\uE201\n]*\uE201/g, '').replace(/[ \t]?\b(?:file)?cite(?:turn\d+[a-z]+\d+)+/g, '') // ChatGPT's own citation codes
    .replace(MARKED_CODE, fence).replace(LANG, '').replace(LABELS, '')
    .replace(/^([ \t]*(?:[•◦▪‣·–-]|\d+[.)]))\t[ \t]*/gm, '$1 ')
    .replace(/(?<=[.!?][ \t]*\n+)[ \t]*\p{Lu}[\p{L}.-]{3,30}\n\+\d{1,2}[ \t]*$\n?/gmu, ''); // a source chip: "Wikipedia" over "+1"
  if (!/\\[([]/.test(t)) t = unexplode(untriple(t)); // \( \) come from the copy button: nothing is broken there
  return tabTables(t).replace(ALL_INVISIBLE, (x) => (x === '\u200D' ? x : '')); // the joiner holds emoji together
}
