import { pruefe } from './renderer/pruefen';

const fine = new Set<string>(); // "Stimmt so": not asked again while the page is open

/** Under the page's bar: the first calculation that is wrong for certain, with the way to it. Empty when there is none, which promises nothing. */
export function slipNote(box: HTMLElement, area: HTMLTextAreaElement) {
  const found = pruefe(area.value).filter((s) => !fine.has(s.line)), [slip] = found;
  box.hidden = !slip;
  if (!slip) return box.replaceChildren();
  const button = (textContent: string, onclick: () => void) => Object.assign(document.createElement('button'), { type: 'button', textContent, onclick });
  const row = document.createElement('span');
  row.className = 'row';
  row.append(button('Zeigen', () => {
    area.parentElement!.classList.add('open');
    area.setSelectionRange(slip.at, slip.at); // only the cursor: marked text would be the only part that is exported
    area.focus();
    area.scrollTop = area.scrollHeight * (slip.at / area.value.length) - area.clientHeight / 2;
  }), button('Stimmt so', () => { fine.add(slip.line); slipNote(box, area); }));
  box.replaceChildren(Object.assign(document.createElement('span'), { textContent: `Rechne nach: ${slip.line}. ${slip.says}${found.length > 1 ? ` (1 von ${found.length})` : ''}` }), row);
}

/** Words as a teacher counts them ("150 bis 200 Wörter"); formulas and drawings are none. */
export const countWords = (text: string) => text.replace(/\[\[[\s\S]*?\]\]|\$\$?[^$]+\$\$?|<[^<>\n]*>/g, ' ').split('\n').filter((l) => !/[=≈]/.test(l)).join(' ').split(/\s+/).filter((w) => /\p{L}/u.test(w)).length;

/** "2 Seiten · 214 Wörter"; the words only where somebody may have to count them. */
export function lengthNote(pages: number, text: string) {
  const n = countWords(text);
  return `${pages === 1 ? '1 Seite' : `${pages} Seiten`}${n >= 40 ? ` · ${n} Wörter` : ''}`;
}

/** Word and text files for the text box: picked while it is empty, or dropped on it at any time. */
export function openFiles(pad: HTMLElement, take: (text: string) => void, tell: (msg: string) => void) {
  const input = pad.querySelector<HTMLInputElement>('input[type=file]')!, over = (on: boolean) => pad.classList.toggle('drueber', on);
  const read = async (f?: File) => {
    if (!f) return;
    try {
      const text = await (await import('./import/word')).fileText(f);
      if (text.trim()) take(text); else tell('In dieser Datei steht kein Text.');
    } catch (e) { tell((e as Error).constructor === Error ? (e as Error).message : 'Die Datei ließ sich nicht öffnen. Kopiere den Text und füg ihn hier ein.'); }
  };
  input.onchange = () => { const f = input.files?.[0]; input.value = ''; void read(f); };
  const files = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files'); // words dragged inside the text stay the browser's
  pad.ondragover = (e) => { if (files(e)) { e.preventDefault(); over(true); } };
  pad.ondragleave = () => over(false);
  pad.ondrop = (e) => { over(false); if (files(e)) { e.preventDefault(); void read(e.dataTransfer!.files[0]); } };
}
