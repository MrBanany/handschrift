import { INTRO } from '../renderer/clean';

/** The name of one page's file: numbered with leading zeros, so ten files stay in order; a single page has no number. */
export const pageName = (title: string, i: number, pages: number) => (pages > 1 ? `${title}-${String(i + 1).padStart(String(pages).length, '0')}` : title);

/**
 * How a pupil would call the file ("Bio Blutkreislauf", "Mathe S. 42 Nr. 3"): GoodNotes calls the document like it.
 * Heading, else the task (page, number), else a topic or a noun the text keeps coming back to, else subject and date.
 * No AI, no server; rather plain than wrong: a first line that is no heading is never taken over (it may be the pupil's name).
 */
const FACH: Record<string, string> = { mathe: 'Mathe', deutsch: 'Deutsch', englisch: 'Englisch' }; // the chosen subject, see ../fach.ts
const said = /^(Mathe|Bio|Chemie|Physik|Geschichte|Erdkunde|Geografie|Geographie|Englisch|Deutsch|Französisch|Latein|Spanisch|Politik|Religion|Ethik|Informatik|Wirtschaft)(?:matik|logie)?(?:\s*[:–—|]\s*|\s+-\s+|$)/i;

/** School topics: what is looked for, what the file is called, and the subject it tells (none: the name says it all). */
const TOPICS: [string, string, string?][] = [
  ['Nullstellen?', 'Nullstellen', 'Mathe'], ['Scheitelpunkt', 'Scheitelpunkt', 'Mathe'], ['Ableitung', 'Ableitungen', 'Mathe'], ['Integral', 'Integrale', 'Mathe'],
  ['Wahrscheinlichkeit', 'Wahrscheinlichkeit', 'Mathe'], ['Prozent(?:rechnung|satz|wert)', 'Prozentrechnung', 'Mathe'], ['Zins(?:rechnung|eszins|satz)', 'Zinsrechnung', 'Mathe'],
  ['Satz des Pythagoras|Pythagoras', 'Pythagoras', 'Mathe'], ['Bruchrechnung|Hauptnenner', 'Brüche', 'Mathe'], ['Lineare[nr]? Funktion', 'Lineare Funktionen', 'Mathe'],
  ['Flächeninhalt', 'Flächeninhalt', 'Mathe'], ['Quadratische[nr]? (?:Funktion|Gleichung)|pq-Formel|Mitternachtsformel', 'Quadratische Funktionen', 'Mathe'], ['Gleichungssystem', 'Gleichungssysteme', 'Mathe'], ['Vektor', 'Vektoren', 'Mathe'],
  ['Blutkreislauf', 'Blutkreislauf', 'Bio'], ['[FP]h?otosynthese', 'Fotosynthese', 'Bio'], ['Mitose|Zellteilung', 'Zellteilung', 'Bio'], ['Meiose', 'Meiose', 'Bio'], ['Zellatmung', 'Zellatmung', 'Bio'],
  ['Enzym', 'Enzyme', 'Bio'], ['Evolution', 'Evolution', 'Bio'], ['Ökosystem', 'Ökosystem', 'Bio'], ['Verdauung', 'Verdauung', 'Bio'],
  ['Redox', 'Redoxreaktionen', 'Chemie'], ['Periodensystem', 'Periodensystem', 'Chemie'], ['Neutralisation|Säuren? und (?:Base|Lauge)', 'Säuren und Basen', 'Chemie'], ['Atommodell', 'Atommodell', 'Chemie'],
  ['Stromkreis|Ohmsche[sn] Gesetz', 'Stromkreis', 'Physik'], ['Newtonsche|Beschleunigung', 'Mechanik', 'Physik'],
  ['Französische[n]? Revolution', 'Franz. Revolution', 'Geschichte'], ['(?:Erste[nr]?|1\\.) Weltkrieg', '1. Weltkrieg', 'Geschichte'], ['(?:Zweite[nr]?|2\\.) Weltkrieg', '2. Weltkrieg', 'Geschichte'],
  ['Weimarer Republik', 'Weimarer Republik', 'Geschichte'], ['Kalte[nr]? Krieg', 'Kalter Krieg', 'Geschichte'], ['Industrialisierung', 'Industrialisierung', 'Geschichte'], ['Nationalsozialismus', 'Nationalsozialismus', 'Geschichte'],
  ['Klimawandel|Treibhauseffekt', 'Klimawandel', 'Erdkunde'], ['Vulkan', 'Vulkane', 'Erdkunde'], ['Plattentektonik', 'Plattentektonik', 'Erdkunde'],
  ['Gedichtanalyse|Gedichtinterpretation|Gedicht', 'Gedichtanalyse'], ['Kurzgeschichte', 'Kurzgeschichte'], ['Inhaltsangabe', 'Inhaltsangabe'], ['Erörterung', 'Erörterung'], ['Charakterisierung', 'Charakterisierung'],
];
const topics = TOPICS.map(([re, name, fach]) => ({ re: new RegExp(`(?<![\\p{L}])(?:${re})`, 'giu'), name, fach }));

// headings that are the AI's or the form's, not a topic
const AI = /^(?:(?:die|eine|kurze|ausführliche)\s+)?(?:(?:Zusammenfassung|(?:Muster)?Lösung(?:en|sweg)?|Erklärung|Antwort(?:en)?|Übersicht|Schritt[- ]für[- ]Schritt(?:[- ]?(?:Anleitung|Erklärung|Lösung))?|Summary|Solution|Answer)(?:\s*[:–—-]\s*|\s+(?:zu[rm]?|der|des|über|von|für|of|to)\s+(?:(?:der|dem|den)\s+)?|$))+/i;
const EMPTY = /^(?:Aufgabe|Nr\.?|Nummer|Teil|Schritt|Seite|S\.|Arbeitsblatt|Übung|Hausaufgaben?|Einleitung|Hauptteil|Schluss|Fazit|Ergebnis|Gegeben|Gesucht|Rechnung|Beispiel|Merke|Definition|Vorgehen|Ansatz|Probe|Begründung|Analyse|Lösung(?:en)?|Name|Klasse|Datum|Von)?[\s\d.:)/a-h-]*$/i;
const SENTENCE = /[?!=]|[.,;]\s+\p{Ll}|^(?:So|Wie|Was|Warum|Wieso|Hier|Ich|Wir|Du|Es|Bestimme|Berechne|Erkläre|Beschreibe|Nenne|Löse|How|What|Why)\b|(?<!\p{L})(?:ist|sind|wird|werden|du|wir|man)(?!\p{L})/iu;

const sanitize = (s: string) => {
  const plain = s.replace(/\\[a-zA-Z]+/g, ' ').replace(/[*_`$#^{}~=]{2,}|[*`$#{}\\_„“”]/g, '').replace(/\//g, '-')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u20E3\uFE0F]/gu, '') // emojis of the chat
    .replace(/[\p{C}:?"<>|]/gu, ' ').replace(/\s+/g, ' ').trim(); // characters Windows and iCloud do not allow
  const short = plain.length > 40 ? plain.slice(0, 41).replace(/\s\S*$/, '').slice(0, 40) : plain;
  return short.replace(/^[.\s-]+|[.,;\s-]+$/g, '');
};

/** A heading cut down to its topic, '' if it has none. */
function heading(line: string): string {
  let h = sanitize(line.replace(/\([^)]*\)/g, '')).replace(said, '').replace(/^\d{1,2}[.)]?\s+/, '').replace(/^Vor- und Nachteile(?:\s+(?:von|der|des))?\s*/i, '').replace(/^(?:Aufgabe|Nr\.?|Übung|Arbeitsblatt)\s*\d*\s*[a-h]?[).]?(?:\s*[–—-]\s*|\s+|$)/i, '').replace(AI, '')
    .replace(/^(?:der|die|das|ein|eine|the)\s+/i, '').replace(/Französische[n]?\s/g, 'Franz. ');
  const long = () => h.length > 32 || h.split(' ').length > 4;
  if (long()) h = h.split(/\s+[–—-]\s+|,|\s+(?=(?:und|in|im|bei|beim|für|mit|am|an|von)\s)/)[0];
  return long() || SENTENCE.test(h) || EMPTY.test(h) || /\d\s*[+·*]|^\W*\p{L}\W/u.test(h) ? '' : h;
}

/** "S. 42 Nr. 3" */
function task(lines: string[]): { page: string; nr: string } {
  const t = lines.join('\n');
  const page = /(?<!\p{L})(?:S\.|Seite|p\.)\s*(\d{1,3})(?!\d)/u.exec(t)?.[1];
  const nr = /(?<!\p{L})(?:Nr\.?|Nummer|Aufgabe)\s*(\d{1,2}\s?[a-h]?)(?![\p{L}\d])/u.exec(t)?.[1];
  return { page: page ? `S. ${page}` : '', nr: nr ? `Nr. ${nr.replace(' ', '')}` : '' };
}

/** A noun that comes up three times, once behind an article: people's names have none. */
function noun(text: string): string {
  const seen = new Map<string, number>();
  for (const [w] of text.matchAll(/(?<![\p{L}-])\p{Lu}\p{Ll}{5,}/gu)) seen.set(w, (seen.get(w) ?? 0) + 1);
  const dull = /^(?:Aufgabe|Lösung|Beispiel|Ergebnis|Antwort|Schritt|Gleichung|Rechnung|Seite|Möglichkeit|Unterschied|Bedeutung|Anfang|Beginn|Menschen|Jahrhundert|Zeitpunkt|Grund|Ursache|Folge|Zusammen)/;
  return [...seen].filter(([w, n]) => n >= 3 && !dull.test(w) && new RegExp(`(?<!\\p{L})(?:[Dd](?:er|ie|as|em|en|es)|[Ee]ine?[mnrs]?|[Ii]m|[Zz]u[mr]) ${w}(?!\\p{L})`, 'u').test(text))
    .sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

const count = (text: string, re: RegExp) => text.match(re)?.length ?? 0;
/** The subject, only where the text leaves no doubt. */
function subject(lines: string[], text: string): string {
  const head = lines.slice(0, 3).map((l) => said.exec(l.replace(/^[\s#*>]+|[\s*]+$/g, '').replace(/^Fach\s*:\s*/i, ''))?.[1]).find(Boolean);
  if (head) return head;
  const en = count(text, /(?<!\p{L})(?:the|and|is|are|was|of|to|my|we|they|have)(?!\p{L})/giu), de = count(text, /(?<!\p{L})(?:der|die|das|und|ist|sind|ein|nicht|ich|mit)(?!\p{L})/giu);
  if (en >= 4 && en > 3 * de) return 'Englisch';
  return lines.filter((l) => /\d.*=|=.*\d|\\frac|\\sqrt/.test(l)).length >= Math.max(2, lines.length / 2) ? 'Mathe' : '';
}

/** sheet: the printed text of a worksheet – "Aufgabe 1" stands on every one, so a number counts only with its page. */
export function fileName(text: string, fach = 'andere', now = new Date(), sheet = false): string {
  // what says who the pupil is stays out of everything below
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => /[\p{L}\p{N}]/u.test(l) && !INTRO.test(l) && !/^\W*(?:Name|Vorname|Klasse|Datum|Von)\b\s*[:_]/i.test(l) && !l.startsWith('```'));
  const all = lines.join('\n');
  const marked = lines.find((l) => /^#{1,6}\s/.test(l)) ?? lines.slice(0, 2).find((l) => /^\*\*[^*]+\*\*:?$/.test(l));
  // an unmarked first line counts only if it can hardly be a name: "Der Blutkreislauf", "Gewaltenteilung"
  const bare = lines.length > 1 && lines[0].length <= 45 && (said.test(lines[0]) || /^(?:(?:Der|Die|Das|The)\s[^.!?:]+|\p{Lu}\p{Ll}{9,})$/u.test(lines[0])) ? lines[0] : '';
  const title = (marked ?? bare).replace(/^[#\s*]+|[*:\s]+$/g, '');

  const inTitle = topics.find((t) => t.re.exec((t.re.lastIndex = 0, title)));
  let hit = inTitle, name = inTitle?.name ?? (title.includes('?') ? '' : heading(title));
  const ref = task([title, ...lines.slice(0, 2)]);
  let nr = sheet && !ref.page ? '' : `${ref.page} ${ref.nr}`.trim();
  if (!name && !nr) {
    const top = lines.slice(0, 2).join('\n');
    hit = topics.map((t) => ({ ...t, n: count(all, t.re), early: count(top, t.re) })).filter((t) => t.n >= 2 || t.early).sort((a, b) => b.n - a.n)[0];
    name = hit?.name ?? noun(all);
  }

  const subj = FACH[fach] ?? hit?.fach ?? subject(lines, all);
  if (!name && !nr) nr = subj ? `${now.getDate()}.${now.getMonth() + 1}` : '';
  if (!name && !subj && nr.startsWith('Nr.')) nr = `Aufgabe ${nr.slice(4)}`;
  const parts = [subj && !name.startsWith(subj) ? subj : '', name, nr].filter(Boolean).join(' ');
  return sanitize(parts) || `Hausaufgabe ${now.getDate()}.${now.getMonth() + 1}`;
}

/** A worksheet: the user's own file name stays; a camera's or scanner's says nothing, then the printed text decides. */
export function sheetName(file: string, text: string, fach?: string, now?: Date): string {
  const own = file.replace(/\.[^.]+$/, '').replace(/(?:\s+(?:fertig|für die KI))+$/i, '').trim();
  const dull = /^(?:(?:img|image|bild|foto|photo|dsc[fn]?|pxl|scan(?:ned)?|screenshot|bildschirmfoto|whatsapp|signal|camscanner|adobe scan|dokument|document|unbenannt|untitled|download|file|datei|attachment|arbeitsblatt|kopie|document scan|scanned document)(?![\p{L}])[^\p{L}]*(?:(?:image|at|um|am|pm|von|kopie)(?![\p{L}])[^\p{L}]*)*|[\W_\d]*|[\da-f]{8}-[\da-f-]{20,})$/iu;
  return dull.test(own) ? fileName(text, fach, now, true) : sanitize(own) || fileName(text, fach, now, true);
}
