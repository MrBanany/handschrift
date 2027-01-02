// The short tour: a "video" of 75 seconds made of a mock of the app (HTML/SVG), played on a clock.
// Everything is a function of the time t, so pause, jump and the still pictures (reduced motion) all come for free.
import { AI_PROMPT } from './prompt';
import { HALLO, LETTERS, MAIN, SHEET, type Stroke } from './tour-ink';
import { stages, timeText } from './import/auto';
import { CELL, GUIDES, QUICK_KEYS, quickBoxes } from './template/layout';

const W = 440, H = 700; // stage size; it is scaled to the screen as a whole
const $ = (id: string) => document.getElementById(id)!;

type Target = string | (() => [number, number]); // data-t name of an element, or a point on the stage
type Tap = [at: number, target: Target, to?: Target, dur?: number]; // to + dur: press and drag
type On = [from: number, to: number, sel: string, cls?: string];
type Sub = [from: number, text: string, still: number]; // still: the moment that shows it best, for the pictures of reduced motion
interface Scene { name: string; dur: number; subs: Sub[]; on: On[]; taps: Tap[] }
const E = 1e9; // until the scene ends

// ---------- the stage ----------
const QUESTION = 'Löse x² − 6x + 5 = 0.';
const KI_TEXT = '**Löse** $x^2 - 6x + 5 = 0$\n$$x_{1,2} = \\frac{6}{2} \\pm \\sqrt{9-5}$$\n$$x_{1,2} = 3 \\pm 2$$\n**Lösung:** $x_1 = 5$ und $x_2 = 1$';
const PACK = 'Arbeitsblatt für die KI.jpg'; // sheet/picture packPictures: one picture, the task on the left, the sheet beside it
const SAY = 'Folge dem Auftrag links im angehängten Bild …'; // sheet/prompt SAY, shortened
const WS_TEXT = 'ARBEITSBLATT 1\n1| 5\n2| 6\n3| 2x = 14 | :2\n3| x = 7\n4| gleichschenklig\nENDE';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const PEN = 0.6; // one pen width for all ink but the small raised and lowered figures: the baked widths vary per stroke and looked uneven
const paths = (ss: Stroke[]) => ss.map(([w, d]) => `<path stroke-width="${w < 0.45 ? w : PEN}" d="${d}"/>`).join('');
const squares = (h: number) => Array.from({ length: Math.ceil(h / 5) - 1 }, (_, i) => `<path class="rule" d="M0 ${5 * i + 3}H130"/>`).join('') + Array.from({ length: 25 }, (_, i) => `<path class="rule" d="M${5 * i + 5} 0V${h}"/>`).join('');
const paper = (inner: string, h: number) => `<svg viewBox="0 0 130 ${h}">${squares(h)}${inner}</svg>`;
/** The worksheet, 150 mm wide: what is printed, and where the app finds room for an answer (x, y, width, height, lines). */
const SPOTS = [[66, 31, 30, 8, 1], [66, 42, 30, 8, 1], [10, 66, 130, 18, 2], [10, 105, 62, 8, 1]];
const PRINT: [number, number, string, string?][] = [[10, 13, 'Gleichungen und Dreiecke', 'h'], [10, 26, '1. Löse die Gleichungen.', 'b'], [16, 38, 'a)  x + 7 = 12'], [56, 38, 'x ='], [16, 49, 'b)  3x = 18'], [56, 49, 'x ='],
  [10, 62, '2. Löse mit Rechenweg: 2x − 5 = 9', 'b'], [10, 95, '3. Ergänze den Satz.', 'b'], [10, 102, 'Ein Dreieck mit zwei gleich langen Seiten heißt'], [74, 112, '.']];
export const sheet = (answers = SHEET) => `<svg viewBox="0 0 150 124">${PRINT.map(([x, y, t, c = '']) => `<text class="print ${c}" x="${x}" y="${y}">${t}</text>`).join('')}
  ${SPOTS.map(([x, y, w, h, rows]) => Array.from({ length: rows }, (_, i) => `<path class="print" d="M${x} ${y + (h * (i + 1)) / rows}h${w}"/>`).join('')).join('')}
  ${SPOTS.map(([x, y, w, h, rows], i) => `<g class="tv-spot"><rect class="zone" x="${x}" y="${y}" width="${w}" height="${h}"/><path class="foot" d="M${x} ${y + h}h${w}"/><g class="nr"><rect x="${x + 0.5}" y="${y + h / rows - 5.6}" width="5" height="5" rx="1.4"/><text x="${x + 3}" y="${y + h / rows - 1.7}">${i + 1}</text></g></g>`).join('')}
  <g class="ink">${answers.map((ss) => `<g class="tv-ans">${paths(ss)}</g>`).join('')}</g></svg>`;
/** The fill-in field of import/pencil.ts: same box, same lines, one character at a time. */
const field = () => `<svg viewBox="-11.5 -1.5 23 25"><rect class="band" x="${-CELL.w / 2}" y="${GUIDES.xh}" width="${CELL.w}" height="${GUIDES.base - GUIDES.xh}"/>
  ${LETTERS.map(([k]) => `<text class="tv-ghost tv-k-${k}" y="${GUIDES.base}">${k}</text>`).join('')}
  ${[GUIDES.asc, GUIDES.desc].map((y) => `<path class="far" d="M${-CELL.w / 2} ${y}h${CELL.w}"/>`).join('')}<path class="mid" d="M${-CELL.w / 2} ${GUIDES.xh}h${CELL.w}"/><path class="base" d="M${-CELL.w / 2} ${GUIDES.base}h${CELL.w}"/>
  <text class="name" x="${-CELL.w / 2 - 0.4}" y="${GUIDES.xh + 0.25}">Mittellinie</text><text class="name" x="${-CELL.w / 2 - 0.4}" y="${GUIDES.base + 0.25}">Grundlinie</text>
  <rect class="box" x="${-CELL.w / 2}" width="${CELL.w}" height="${CELL.h}"/>
  <g class="ink">${LETTERS.map(([k, ss]) => `<g class="tv-k-${k}">${ss.map((d) => `<path stroke-width="0.55" d="${d}"/>`).join('')}</g>`).join('')}</g></svg>`;
/** What is written so far, side by side. */
const row = () => `<svg viewBox="0 0 176 20">${LETTERS.map(([k, ss], i) => `<g class="ink tv-r-${k}" transform="translate(${6 + 5.5 * i} ${13 - GUIDES.base})">${ss.map((d) => `<path stroke-width="0.6" d="${d}"/>`).join('')}</g>`).join('')}<path class="rule line" d="M0 13H176"/></svg>`;
const ICON = {
  gear: '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5"/><path d="M12 8v4.5l3 1.8"/></svg>',
  bin: '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7M10.3 10.5v5.5M13.7 10.5v5.5"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5"/></svg>',
  pick: '<svg viewBox="0 0 24 24"><path d="M8 10l4-4 4 4M8 14l4 4 4-4"/></svg>',
  sheet: '<svg viewBox="0 0 24 24"><path d="M6 3h8.5L19 7.5V21H6z"/><path d="M14 3v5h5M9 12.5h7M9 16.5h4"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M5 5h14v10.5h-8L7 19v-3.5H5z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  pen: '<svg viewBox="0 0 24 24"><path d="M4 20l4-1L19 8l-3-3L5 16l-1 4z"/></svg>',
  eraser: '<svg viewBox="0 0 24 24"><path d="M8 20h12"/><path d="M4.5 14.5l9-9a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 18H8z"/><path d="M9 10l5 5"/></svg>',
  lasso: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="8" ry="5" stroke-dasharray="3 2.5"/><path d="M8 13.5c-1 2 0 4 2 5"/></svg>',
  file: '<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 13c1.5-1 2.5-2.5 3-1s.5 2.5 3 1"/></svg>',
};

/** That picture, small: the task as text on the left, the sheet with its numbers on the right. */
const PICTURE = `<svg viewBox="0 0 120 62" style="width:120px;height:62px;stroke:none"><rect width="120" height="62" rx="5" fill="#fff"/><path d="M66 0V62" stroke="#1b1d22" stroke-width="1"/>
  <path d="${Array.from({ length: 9 }, (_, i) => `M7 ${8 + 5.6 * i}h${[30, 50, 46, 52, 38, 50, 44, 52, 26][i]}`).join('')}" stroke="#8a90a0" stroke-width="1.6"/><path d="M73 9h26M73 17h16M73 24h16M73 33h30M73 51h24" stroke="#8a90a0" stroke-width="1.6"/>
  ${[[92, 14], [92, 21], [73, 37], [73, 54]].map(([x, y]) => `<rect x="${x}" y="${y}" width="${y > 30 ? 40 : 18}" height="5" fill="#dfe4f8"/><rect x="${x}" y="${y}" width="5" height="5" rx="1.2" fill="#3550c8"/>`).join('')}</svg>`;
/** The share sheet of the iPad with one file and the app that is tapped. */
const share = (id: string, file: string, kind: string, app: string, icon: string) => `<div class="tv-share tv-share-${id}"><div class="tv-sheet">
    <div class="tv-file">${id === 'gn' ? ICON.file : ICON.sheet}<span><b>${file}</b><span class="muted small">${kind}</span></span></div>
    <div class="tv-apps"><span data-t="app-${id}"><i class="${id}">${icon}</i>${app}</span><span><i></i>Dateien</span><span><i></i>Mail</span><span><i></i>Nachrichten</span></div>
    <div class="tv-rows"><span>Kopieren</span><span>In Dateien sichern</span></div>
  </div></div>`;
/** One step of the worksheet screen: the steps on top, then what is to do. */
const panel = (step: number, inner: string) => `<div class="tv-panel tv-p${step}"><div class="tv-steps">${['Felder', 'KI', 'Antwort', 'Fertig'].map((n, i) => `<span class="${i + 1 === step ? 'now' : i + 1 < step ? 'past' : ''}">${i + 1}. ${n}</span>`).join('')}</div>${inner}</div>`;

function stage() {
  return `
<div class="tv" aria-hidden="true">
  <div class="tv-top"><span class="tv-pick"><b>Mathe</b>${ICON.pick}<i></i><svg class="tv-hallo" viewBox="1 3 14 8.6"><g class="ink">${paths(HALLO)}</g></svg>Meine Handschrift${ICON.pick}</span>
    <span class="button icon">${ICON.gear}</span></div>
  <div class="tv-body tv-blank">
    <div class="tv-pad"><p class="muted">Text eintippen oder einfügen, zum Beispiel eine KI-Antwort</p>
      <span class="button primary" data-t="paste">Kopierten Text einfügen</span>
      <div class="tv-textbar"><span class="button">Beispiel ansehen</span><span class="button" data-t="ai">KI-Vorgabe kopieren</span></div></div>
    <span class="tv-link">Mit KI: so geht's</span>
    <div class="tv-paper"><span class="muted">Hier steht gleich dein Text, in deiner Handschrift.</span>${paper('', 90)}</div>
  </div>
  <div class="tv-body tv-full">
    <div class="tv-pad"><p class="tv-ki">${esc(KI_TEXT)}</p>
      <div class="tv-textbar"><span class="button">Text einfügen</span><span class="button">KI-Vorgabe kopieren</span><i></i>${ICON.clock}${ICON.bin}</div></div>
    <div class="tv-bar look-open" data-paper="grid" style="--ink:#1c2340"><i class="look-paper"></i><i class="look-ink"></i>Papier und Tinte${ICON.down}<span class="muted small">1 Seite</span></div>
    <div class="tv-paper" data-t="paper">${paper(`<g class="ink tv-main">${paths(MAIN)}</g>`, 90)}</div>
    <div class="tv-actions"><span class="button primary" data-t="gn">In GoodNotes öffnen</span><span class="button" data-t="png">Bild kopieren</span><span class="button" data-t="pdf">PDF</span></div>
  </div>
  <div class="tv-tabbar"><span class="on">Text</span><span data-t="sheet">Arbeitsblatt</span><span>Meine Schrift</span></div>

  <div class="tv-fill">
    <div class="tv-fill-bar"><span class="button">Schließen</span><span class="small tv-count" style="text-align:center;line-height:1.3"><b></b><br><span></span></span><span class="button">Übernehmen</span><i></i></div>
    <p class="tv-ask">Schreib ein kleines <b></b></p>
    <div class="tv-row">${row()}</div>
    <div class="tv-opts"><span><i>${ICON.check}</i>Automatisch weiter</span><span class="tv-link">Alle Kästchen zeigen</span></div>
    <div class="tv-field" data-t="field">${field()}</div>
    <div class="tv-fill-foot"><span class="button">Rückgängig</span><i></i><span class="button">‹</span><span class="button" data-t="next">Weiter ›</span></div>
  </div>

  <div class="tv-share tv-end" style="align-items:center;padding:0 12px"><div class="tv-sheet" style="border-radius:20px">
    <b style="font-size:20px;line-height:1.3">Geschafft, deine Handschrift ist fertig</b><span>Alles ist gespeichert.</span><span class="button primary" data-t="take">Text in deiner Schrift ansehen</span><span class="tv-link" style="text-align:center">Zurück zum letzten Zeichen</span></div></div>

  <div class="tv-ws">
    <div class="tv-ws-bar"><span><b>Arbeitsblatt</b><span class="muted small">Gleichungen.pdf</span></span><span class="button">Anderes Blatt</span></div>
    <div class="tv-ws-start"><div class="tv-ex"><img src="${new URL('./sheet/beispiel.png', import.meta.url).href}" alt=""></div><b>Arbeitsblatt ausfüllen</b><p>Die App findet die Lücken, deine KI löst sie, und alles steht in deiner Handschrift auf dem Blatt.</p><span class="button primary" data-t="load">PDF oder Fotos auswählen</span><span class="muted small" style="text-align:center">Mehrere Seiten gehen auf einmal.</span></div>
    <div class="tv-ws-page">${sheet()}</div>
    ${panel(1, `<b>${SPOTS.length} Felder gefunden</b><p>Fehlt eins oder ist eins zu viel? Tippe ein Feld an.</p><div class="tv-btns"><span class="button">Feld hinzufügen</span><span class="button primary" data-t="on">Weiter</span></div>`)}
    ${panel(2, '<b>An eine KI schicken</b><p>Blatt und Auftrag stecken zusammen in einem Bild.</p><ol><li>Exportieren und ChatGPT wählen (ohne Konto).</li><li>Im Chat den kopierten Satz einfügen und abschicken.</li><li>Die Antwort kopieren und hierher zurückkommen.</li></ol><span class="button primary" data-t="export">Für die KI exportieren</span>')}
    ${panel(3, '<b>Antwort einfügen</b><p>Füg im Chat den kopierten Satz ein und schick alles ab. Kopiere dann die ganze Antwort und füg sie hier ein.</p><span class="button primary" data-t="answer">Antwort einfügen</span>')}
    ${panel(4, '<b>Alles ausgefüllt</b><p class="muted small">Geschrieben mit „Meine Handschrift“. Tippe eine Antwort an, um sie zu ändern. Prüf alles, auch KIs machen Fehler.</p><div class="tv-btns"><span class="button primary" data-t="give">PDF teilen</span><span class="button">In GoodNotes öffnen</span></div>')}
  </div>
  <div class="tv-bubble tv-bubble-app" data-t="ins-app">Einsetzen</div>
  <div class="tv-bubble tv-bubble-ws" data-t="ins-ws">Einsetzen</div>
  <div class="tv-toast">Kopiert. Füge es in Gemini oder ChatGPT ein und schreib deine Frage dahinter. Einmal pro Chat reicht.</div>

  <div class="tv-chat">
    <div class="tv-chat-head"><b>KI-Chat</b><span class="muted small">zum Beispiel ChatGPT oder Gemini</span></div>
    <div class="tv-chat-log"><span class="tv-chat-new muted small">Neuer Chat</span>
      <div class="tv-log tv-log-ki"><div class="tv-msg me"><span class="tv-msg-prompt">${esc(AI_PROMPT.slice(0, 150))} …</span><span>${QUESTION}</span></div>
      <div class="tv-msg ai"><b>Löse</b> x² − 6x + 5 = 0<p>x<sub>1,2</sub> = <span class="tv-frac"><i>6</i><i>2</i></span> ± √<span class="tv-root">9 − 5</span></p><p>x<sub>1,2</sub> = 3 ± 2</p><b>Lösung:</b> x<sub>1</sub> = 5 und x<sub>2</sub> = 1
        <span class="tv-tools"><span class="tv-copy" data-t="copy">${ICON.copy}${ICON.check}</span><span class="muted small tv-copied">Kopiert</span></span></div></div>
      <div class="tv-log tv-log-ws"><div class="tv-msg me"><span class="tv-chip">${PICTURE}</span><span>${SAY}</span></div>
      <div class="tv-msg ai"><div class="tv-code"><span class="muted small">Text<span class="tv-copy" data-t="copy-ws">${ICON.copy}${ICON.check}</span></span>${esc(WS_TEXT)}</div></div></div>
    </div>
    <div class="tv-chat-input" data-t="input"><span class="tv-in"><span class="tv-in-file tv-chip">${PICTURE}</span><span class="tv-in-empty">Nachricht schreiben</span><span class="tv-in-prompt">${esc(AI_PROMPT.slice(0, 60))} …</span><span class="tv-in-say">${SAY}</span><span class="tv-in-q"></span></span><span class="tv-send" data-t="send">${ICON.send}</span></div>
    <div class="tv-bubble tv-bubble-chat" data-t="ins-chat">Einsetzen</div>
    <div class="tv-bubble tv-bubble-say" data-t="ins-say" style="left:150px;bottom:46px">Einsetzen</div>
  </div>

  ${share('gn', 'Bio Blutkreislauf.goodnotes', 'GoodNotes-Datei', 'GoodNotes', ICON.pen)}
  ${share('ki', PACK, 'Ein Bild mit Auftrag und Blatt', 'ChatGPT', ICON.chat)}

  <div class="tv-nb">
    <div class="tv-nb-bar"><span class="muted small">Notizbuch</span><span class="tv-nb-tools"><i data-t="pen">${ICON.pen}</i><i data-t="eraser">${ICON.eraser}</i><i>${ICON.lasso}</i></span></div>
    <div class="tv-nb-page" data-t="nbpage">${paper(`<g class="ink">${paths(MAIN)}</g>`, 150)}</div>
  </div>

  <div class="tv-ripple"></div><div class="tv-finger"></div>
</div>`;
}

// ---------- the script ----------
/** a point on a paper (mm) in stage units */
const onPaper = (t: string, x: number, y: number) => (): [number, number] => {
  const svg = stageEl!.querySelector(`[data-t="${t}"] svg`)!, r = svg.getBoundingClientRect(), s = stageRect();
  const k = r.width / 130;
  return [(r.left - s.left) / scale + (x * k) / scale, (r.top - s.top) / scale + (y * k) / scale];
};

const RUB = [58.5, 96]; // mm: what the eraser takes away, "und x2 = 1"
/** When each of the first characters is written (from, to; ms in scene 1), and when the rest is there. */
const WRITE = [[1000, 2100], [3300, 4500], [5500, 6400]], FULL = 7800;
/** When the fields of the worksheet are found and when their answers are written (ms in its scene). */
const FOUND = 3900, ANSWER = 21700, ANSWER_END = 24700;
const LOTS = stages(quickBoxes(new Set())).length; // the stages of a new handwriting, as import/pencil.ts counts them
const WS = 4; // the scene of the worksheet
const SCENES: Scene[] = [
  { name: 'Handschrift anlegen', dur: 10500,
    subs: [[0, 'Schreib jedes Zeichen einmal, mit Stift oder Finger.', 1700], [2700, 'Das nächste Zeichen kommt von selbst.', 4500], [5200, 'In 6 kleinen Etappen. Pause geht jederzeit.', 7000], [FULL, 'Fertig. Ab jetzt schreibt die App wie du.', 8800]],
    on: [[0, 9900, '.tv-fill'], [0, 9900, '[data-t=next]', 'primary'], [FULL, 9900, '.tv-end'], [0, E, '.tv-blank']],
    taps: [[9600, 'take']] },
  { name: 'KI fragen', dur: 14000,
    subs: [[0, 'Für Hausaufgaben: Tippe auf „KI-Vorgabe kopieren“.', 900], [2900, 'Füge die Vorgabe in ChatGPT oder Gemini ein.', 5400], [5500, 'Schreib deine Aufgabe dahinter.', 7700], [10000, 'Kopiere die Antwort.', 12600]],
    on: [[0, E, '.tv-blank'], [1500, 2900, '.tv-toast'], [2900, E, '.tv-chat'], [0, E, '.tv-log-ki'],
      [4200, 5000, '.tv-bubble-chat'], [5000, 7900, '.tv-in-prompt'], [0, 5000, '.tv-in-empty'], [7900, E, '.tv-in-empty'],
      [0, 8100, '.tv-chat-new'], [8100, E, '.tv-log-ki .me'], [9100, E, '.tv-log-ki .ai'], [11700, E, '[data-t=copy]', 'done'], [11700, 13700, '.tv-copied']],
    taps: [[1300, 'ai'], [4000, 'input'], [4800, 'ins-chat'], [7900, 'send'], [11500, 'copy']] },
  { name: 'Einfügen', dur: 10300,
    subs: [[0, 'Zurück in der App: Tippe auf „Kopierten Text einfügen“.', 900], [2800, 'Die App schreibt alles in deiner Handschrift.', 5600], [6300, 'Auch Brüche, Wurzeln und Hochzahlen.', 9900]],
    on: [[0, 500, '.tv-chat'], [0, 500, '.tv-log-ki'], [0, 500, '.tv-log-ki .me'], [0, 500, '.tv-log-ki .ai'], [0, 500, '.tv-in-empty'], [0, 2400, '.tv-blank'], [2400, E, '.tv-full'], [1600, 2400, '.tv-bubble-app']],
    taps: [[1400, 'paste'], [2200, 'ins-app']] },
  { name: 'GoodNotes, Bild oder PDF', dur: 12000,
    subs: [[0, 'Tippe auf „In GoodNotes öffnen“.', 900], [1900, 'Wähle im Menü GoodNotes.', 2800], [4200, 'Dort kannst du radieren und verschieben wie bei echter Schrift.', 8000], [9300, 'Ohne GoodNotes nimmst du das Bild oder die PDF.', 10500]],
    on: [[0, E, '.tv-full'], [1600, 3900, '.tv-share-gn'], [3700, 9100, '.tv-nb'], [0, 5500, '[data-t=pen]', 'on'], [5500, 9100, '[data-t=eraser]', 'on'],
      [9500, E, '[data-t=pdf]', 'ring'], [9500, E, '[data-t=png]', 'ring']],
    taps: [[1400, 'gn'], [3400, 'app-gn'], [5300, 'eraser'], [6400, onPaper('nbpage', RUB[0], 46.5), onPaper('nbpage', RUB[1], 46.5), 1400]] },
  { name: 'Arbeitsblatt', dur: 28000,
    subs: [[0, 'Für ein Arbeitsblatt: Tippe auf den Reiter „Arbeitsblatt“.', 900], [1900, 'Wähle eine PDF oder Fotos, auch mehrere.', 2500], [3600, 'Die App findet die freien Felder.', 5400], [6600, 'Tippe auf „Für die KI exportieren“.', 7300], [8600, 'Auftrag und Blatt stecken zusammen in einem Bild.', 9400],
      [10900, 'Füg in ChatGPT nur den kopierten Satz dazu ein.', 12500], [13000, 'Schick beides ab.', 13400], [15100, 'Kopiere die Antwort.', 16700], [17800, 'Zurück in der App: Tippe auf „Antwort einfügen“.', 18700], [20900, 'Die Felder füllen sich in deiner Handschrift.', 24800], [25200, 'Lies kurz drüber. Dann „PDF teilen“ oder „In GoodNotes öffnen“.', 26200]],
    on: [[0, 1700, '.tv-blank'], [1600, E, '.tv-ws'], [1600, 3500, '.tv-ws-start'], [3500, E, '.tv-ws-page'], [0, 3500, '.tv-ws', 'start'],
      [3500, 6600, '.tv-p1'], [6600, 11000, '.tv-p2'], [11000, 21100, '.tv-p3'], [21100, E, '.tv-p4'], [21100, E, '.tv-ws', 'done'],
      [8300, 10900, '.tv-share-ki'], [10700, 17800, '.tv-chat'], [10700, 17800, '.tv-log-ws'], [10700, 13900, '.tv-chat-new'], [10700, 13900, '.tv-in-file'], [10700, 12800, '.tv-in-empty'], [12000, 12800, '.tv-bubble-say'], [12800, 13900, '.tv-in-say'], [13900, 17800, '.tv-in-empty'],
      [14000, 17800, '.tv-log-ws .me'], [14900, 17800, '.tv-log-ws .ai'], [16600, 17800, '[data-t=copy-ws]', 'done'], [20200, 21100, '.tv-bubble-ws']],
    taps: [[1400, 'sheet'], [3200, 'load'], [6400, 'on'], [8000, 'export'], [10400, 'app-ki'], [11800, 'input'], [12600, 'ins-say'], [13800, 'send'], [16400, 'copy-ws'], [20000, 'answer'], [20900, 'ins-ws'], [27000, 'give']] },
];
const START = SCENES.reduce<number[]>((a, s, i) => [...a, i ? a[i - 1] + SCENES[i - 1].dur : 0], []);
const TOTAL = START[SCENES.length - 1] + SCENES[SCENES.length - 1].dur;
/** Every sentence with its picture, the steps of reduced motion. */
const STILLS = SCENES.flatMap((s, i) => s.subs.map(([, , at]) => START[i] + at));

// ---------- clock and drawing ----------
let stageEl: HTMLElement | null = null, scale = 1, t = 0, playing = false, raf = 0, last = 0, still = false, opener: HTMLElement | null = null;
const stageRect = () => stageEl!.getBoundingClientRect();
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);
const sceneAt = (time: number) => { let i = SCENES.length - 1; while (i > 0 && START[i] > time) i--; return i; };

/** pen strokes of one ink group, with their length (mm) for the writing animation */
function pens(g: Element) {
  return [...g.querySelectorAll<SVGPathElement>('path')].map((p) => {
    const n = (p.getAttribute('d') ?? '').match(/-?[\d.]+/g)!.map(Number);
    let len = 0;
    for (let i = 2; i < n.length; i += 2) len += Math.hypot(n[i] - n[i - 2], n[i + 1] - n[i - 1]);
    p.style.strokeDasharray = `${len + 0.01} ${len + 1}`;
    return { p, len: len + 0.01, x: Math.min(...n.filter((_, i) => i % 2 === 0)), y: n[1] };
  });
}
let ink: { fill: ReturnType<typeof pens>[]; main: ReturnType<typeof pens>; nb: ReturnType<typeof pens>; sheet: ReturnType<typeof pens>[] } | null = null;
/** f = 0..1 of the group written, in writing order; a short pause for every pen lift */
function write(list: ReturnType<typeof pens>, f: number) {
  const LIFT = 1.2, sum = list.reduce((a, s) => a + s.len + LIFT, 0);
  let left = f * sum;
  for (const s of list) {
    const k = clamp((left - LIFT) / s.len);
    left -= s.len + LIFT;
    s.p.style.strokeDashoffset = String(s.len * (1 - k));
    s.p.style.visibility = k > 0 ? '' : 'hidden'; // a zero-length dash would still show a round cap
  }
}

function pointOf(tg: Target): [number, number] {
  if (typeof tg !== 'string') return tg();
  const el = stageEl!.querySelector<HTMLElement>(`[data-t="${tg}"]`)!;
  let x = el.offsetWidth / 2, y = el.offsetHeight / 2; // where it is at rest: a screen sliding away must not take the finger along
  for (let e: HTMLElement | null = el; e && e !== stageEl; e = e.offsetParent as HTMLElement | null) { x += e.offsetLeft; y += e.offsetTop; }
  return [x, y];
}

/** The tap circle: glides from target to target, presses, and drags (eraser). Returns the element being pressed. */
function finger(taps: Tap[], lt: number) {
  const f = stageEl!.querySelector<HTMLElement>('.tv-finger')!, rip = stageEl!.querySelector<HTMLElement>('.tv-ripple')!;
  let pos: [number, number] = [0, 0], op = 0, down = false, pressed: string | null = null;
  let i = taps.length - 1;
  while (i >= 0 && taps[i][0] > lt) i--;
  if (still || !taps.length) { f.style.opacity = rip.style.opacity = '0'; return null; }
  if (i < 0) {
    const nx = taps[0], p = pointOf(nx[1]), q = clamp((lt - nx[0] + 900) / 800);
    pos = [p[0] + 40 * (1 - ease(q)), p[1] + 60 * (1 - ease(q))]; op = q;
  } else {
    const c = taps[i], end = c[0] + (c[3] ?? 0), endP = pointOf(c[2] ?? c[1]), nx = taps[i + 1];
    if (lt < end) { const a = pointOf(c[1]), q = (lt - c[0]) / c[3]!; pos = [a[0] + (endP[0] - a[0]) * q, a[1] + (endP[1] - a[1]) * q]; down = true; }
    else if (nx) {
      const from = Math.max(end + 250, nx[0] - 800), q = ease(clamp((lt - from) / Math.max(1, nx[0] - 100 - from))), b = pointOf(nx[1]);
      pos = [endP[0] + (b[0] - endP[0]) * q, endP[1] + (b[1] - endP[1]) * q];
    } else pos = endP;
    op = nx ? 1 : 1 - clamp((lt - end - 700) / 400);
    if (Math.abs(lt - c[0]) < 140) down = true;
    if (lt - c[0] < 260 && typeof c[1] === 'string') pressed = c[1];
    const r = clamp((lt - c[0]) / 550);
    rip.style.transform = `translate(${(c[2] ? pointOf(c[1]) : endP).map((v) => v - 22 + 'px').join(',')}) scale(${0.4 + r * 1.2})`;
    rip.style.opacity = String(0.55 * (1 - r));
  }
  f.style.transform = `translate(${pos[0] - 19}px, ${pos[1] - 19}px) scale(${down ? 0.82 : 1})`;
  f.style.opacity = String(op);
  return pressed;
}

const toggles: [Element, string][] = [];
function draw() {
  if (!stageEl || !ink) return;
  const cur = sceneAt(t), sc = SCENES[cur], lt = t - START[cur];
  // states: on while inside [from, to) of the current scene
  const want = new Set<string>();
  sc.on.forEach(([a, b, sel, cls = 'on']) => { if (lt >= a && lt < b) stageEl!.querySelectorAll(sel).forEach((el) => want.add(toggles.findIndex(([e, c]) => e === el && c === cls) + '')); });
  toggles.forEach(([el, cls], i) => el.classList.toggle(cls, want.has(i + '')));
  // scene 1: one character after the other, each comes up as the one before is done; then all are there
  const cs = cur ? LETTERS.length - 1 : Math.max(0, WRITE.filter(([from]) => lt >= from - 600).length - 1), full = cur > 0 || lt >= FULL, done = WRITE.filter(([, to]) => lt >= to).length;
  LETTERS.forEach(([k], i) => {
    stageEl!.querySelectorAll<SVGElement>(`.tv-k-${k}`).forEach((el) => { el.style.display = i === cs ? '' : 'none'; });
    stageEl!.querySelector<SVGElement>(`.tv-r-${k}`)!.style.display = lt >= WRITE[i][1] || cur ? '' : 'none';
    write(ink!.fill[i], cur ? 1 : clamp((lt - WRITE[i][0]) / (WRITE[i][1] - WRITE[i][0])));
  });
  const of = QUICK_KEYS.length, count = stageEl.querySelector('.tv-count')!;
  count.firstElementChild!.textContent = `Etappe ${full ? LOTS : 1} von ${LOTS}`;
  count.lastElementChild!.textContent = full ? '' : `noch ${timeText(of - done, 5000)}`;
  stageEl.querySelector('.tv-ask b')!.textContent = LETTERS[cs][0];
  stageEl.querySelector<HTMLElement>('.tv-fill-bar i')!.style.width = full ? '100%' : `${(100 * done) / of}%`;
  // the AI answer from scene 3 on
  write(ink.main, cur < 2 ? 0 : cur === 2 ? clamp((lt - 2600) / 6700) : 1);
  // GoodNotes: everything there, the eraser takes the end of the last line away as it passes
  const ex = cur === 3 && lt >= 6400 ? RUB[0] + (RUB[1] - RUB[0]) * clamp((lt - 6400) / 1400) : 0;
  ink.nb.forEach((s) => { s.p.style.visibility = ex && s.y > 41 && s.x >= RUB[0] && s.x < ex ? 'hidden' : ''; });
  // the worksheet: its fields show up one by one, later each is written in turn and its number goes
  const lens = ink.sheet.map((l) => l.reduce((a, p) => a + p.len + 4, 0)), all = lens.reduce((a, b) => a + b, 0), at = clamp((lt - ANSWER) / (ANSWER_END - ANSWER)) * all;
  stageEl.querySelectorAll('.tv-spot').forEach((g, i) => {
    const f = cur === WS ? clamp((at - lens.slice(0, i).reduce((a, b) => a + b, 0)) / lens[i]) : 0;
    g.classList.toggle('on', cur === WS && lt >= FOUND + 250 * i);
    g.classList.toggle('full', f > 0);
    write(ink!.sheet[i], f);
  });
  // typing the question
  const q = cur === 1 && lt >= 5700 && lt < 7900 ? QUESTION.slice(0, Math.round(QUESTION.length * clamp((lt - 5700) / 1700))) : '';
  const qe = stageEl.querySelector('.tv-in-q')!;
  if (qe.textContent !== q) qe.textContent = q;
  // finger and the button under it
  const pressed = finger(sc.taps, lt);
  stageEl.querySelectorAll('.tv-down').forEach((el) => el.getAttribute('data-t') !== pressed && el.classList.remove('tv-down'));
  if (pressed) stageEl.querySelector(`[data-t="${pressed}"]`)?.classList.add('tv-down');
  // subtitles, scene, progress
  const sub = [...sc.subs].reverse().find((s) => s[0] <= lt)![1];
  if ($('tourSub').textContent !== sub) $('tourSub').textContent = sub;
  $('tourScene').textContent = `${cur + 1} / ${SCENES.length} · ${sc.name}`;
  [...$('tourSeg').children].forEach((b, i) => {
    (b.firstElementChild as HTMLElement).style.width = `${100 * clamp((t - START[i]) / SCENES[i].dur)}%`;
    b.classList.toggle('on', i === cur);
  });
}

function tick(now: number) {
  if (playing) {
    t = Math.min(TOTAL, t + (now - last > 1000 ? 16 : Math.max(0, now - last))); // back from a hidden tab: carry on, don't jump; the first frame can be older than the tap
    if (t >= TOTAL) setPlaying(false);
  }
  last = now;
  draw();
  if (playing) raf = requestAnimationFrame(tick);
}
const PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>', PAUSE = '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
  AGAIN = '<svg viewBox="0 0 24 24" style="fill:none"><path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v4.5h4.5"/></svg>';
function setPlaying(on: boolean) {
  if (on && t >= TOTAL) t = 0;
  playing = on;
  const b = $('tourPlay');
  b.innerHTML = on ? PAUSE : t >= TOTAL ? AGAIN : PLAY;
  b.setAttribute('aria-label', on ? 'Pause' : t >= TOTAL ? 'Nochmal ansehen' : 'Abspielen');
  cancelAnimationFrame(raf);
  last = performance.now();
  raf = requestAnimationFrame(tick);
}
/** jump without the in-between transitions */
function seek(to: number) {
  t = Math.max(0, Math.min(TOTAL, to));
  stageEl!.classList.add('jump');
  draw();
  void stageEl!.offsetWidth;
  stageEl!.classList.remove('jump');
  if (!playing) setPlaying(false);
}
const goScene = (i: number) => { const k = Math.max(0, Math.min(SCENES.length - 1, i)); seek(START[k] + (still ? SCENES[k].subs[0][2] : 0)); };
/** One part on or back; with reduced motion one sentence. */
const go = (by: 1 | -1) => {
  if (!still) return goScene(sceneAt(t) + by);
  const k = STILLS.filter((s) => s <= t).length - 1 + by;
  if (k >= STILLS.length) closeTour(); else seek(STILLS[Math.max(0, k)]);
};

function fit() {
  const view = $('tourView'), sheet = view.closest('.sheet') as HTMLElement;
  const side = matchMedia('(min-width: 820px) and (max-height: 900px) and (orientation: landscape)').matches;
  const chrome = side ? sheet.querySelector('.sheet-head')!.getBoundingClientRect().height + 56 : sheet.getBoundingClientRect().height - view.getBoundingClientRect().height + 8;
  view.style.width = '';
  scale = Math.min(side ? Infinity : view.clientWidth / W, (innerHeight - 24 - chrome) / H, 1.5);
  if (side) view.style.width = `${Math.round(W * scale)}px`; // landscape: the stage sets the column, text and buttons sit beside it
  view.style.height = `${Math.round(H * scale)}px`;
  stageEl!.style.transform = `translateX(-50%) scale(${scale})`;
}

function build() {
  $('tourView').innerHTML = stage();
  stageEl = $('tourView').querySelector('.tv');
  ink = { fill: LETTERS.map(([k]) => pens(stageEl!.querySelector(`.tv-field g.tv-k-${k}`)!)), main: pens(stageEl!.querySelector('.tv-main')!), nb: pens(stageEl!.querySelector('.tv-nb .ink')!), sheet: [...stageEl!.querySelectorAll('.tv-ans')].map(pens) };
  for (const sc of SCENES) for (const [, , sel, cls = 'on'] of sc.on) stageEl!.querySelectorAll(sel).forEach((el) => {
    if (!toggles.some(([e, c]) => e === el && c === cls)) toggles.push([el, cls]);
  });
  $('tourSeg').replaceChildren(...SCENES.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.flexGrow = String(s.dur);
    b.setAttribute('aria-label', `Teil ${i + 1}: ${s.name}`);
    b.append(document.createElement('i'));
    b.onclick = () => goScene(i);
    return b;
  }));
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') { e.stopPropagation(); closeTour(); } // not the worksheet screen under it as well
  else if (e.key === 'ArrowRight') go(1);
  else if (e.key === 'ArrowLeft') go(-1);
  else if (e.key === ' ' && !still && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); setPlaying(!playing); }
}

/** part: 'blatt' starts at the worksheet. */
export function openTour(part?: 'blatt') {
  opener = document.activeElement as HTMLElement | null;
  if (!stageEl) build();
  still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $('tour').classList.toggle('still', still);
  $('tour').hidden = false;
  fit();
  addEventListener('resize', fit);
  addEventListener('keydown', onKey, true);
  goScene(part === 'blatt' ? WS : 0);
  if (still) $('tourNext').focus();
  else { setPlaying(true); $('tourPlay').focus(); }
}

export function closeTour() {
  playing = false;
  cancelAnimationFrame(raf);
  $('tour').hidden = true;
  removeEventListener('resize', fit);
  removeEventListener('keydown', onKey, true);
  opener?.focus();
}

if (import.meta.env.DEV) Object.assign(window, { tourSeek: (ms: number) => { setPlaying(false); seek(ms); } });
$('tourClose').onclick = closeTour;
$('tour').onclick = (e) => { if (e.target === $('tour')) closeTour(); };
$('tourPlay').onclick = () => setPlaying(!playing);
$('tourView').onclick = () => { if (!still) setPlaying(!playing); };
$('tourPrev').onclick = () => go(-1);
$('tourNext').onclick = () => go(1);
