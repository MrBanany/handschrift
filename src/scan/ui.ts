import type { Variant } from '../glyphstore/types';
import { QUICK_KEYS, SINGLES } from '../template/layout';
import { SCAN_PROMPT } from './prompt';
import { countWords, parseTranscript, SCAN_MAX, type Transcript } from './transcript';
import type { Found } from './collect';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

interface Host {
  name: () => string; // the handwriting the letters go into
  load: (name: string) => Promise<Variant[]>;
  save: (name: string, vs: Variant[]) => Promise<void>;
  refuse: (name: string) => string | null; // why this name can't be used
  frame: (v: Variant) => HTMLElement;
  toast: (msg: string) => void;
}

/** "Aus Notizen übernehmen": pages and the AI's transcript in, letters to look through, then saved like samples from the template. */
export function setupScan(host: Host) {
  const text = $<HTMLTextAreaElement>('scanText'), go = $<HTMLButtonElement>('scanGo');
  let files: File[] = [], read: Transcript = { pages: new Map(), complete: true }, found: Found[] = [], busy = false;
  const off = new Set<Found>();

  const refresh = () => {
    read = parseTranscript(text.value);
    const loose = !/^\W*(seite|page)\W*\d|^\s*\d+\s*\|/im.test(text.value), all = countWords(read), n = loose && all < 15 ? 0 : all, lines = [...read.pages.values()].reduce((s, l) => s + l.length, 0), state = $('scanState');
    const few = n > 0 && n < 15, cut = n > 0 && !read.complete;
    state.hidden = !text.value.trim();
    state.className = `note ${!n || cut || few ? 'warn' : 'info'}`;
    state.textContent = !n ? 'Darin finde ich keine abgeschriebenen Zeilen. Kopiere die ganze Antwort der KI.'
      : `Erkannt: ${many(read.pages.size, 'Seite', 'Seiten')}, ${many(lines, 'Zeile', 'Zeilen')}, ${many(n, 'Wort', 'Wörter')}.`
        + (cut ? ' Das Ende fehlt. Schreib der KI „weiter“ und füge den Rest darunter ein. Oder mach so weiter.' : few ? ' Das ist wenig. Mit einer vollen Seite klappt es besser.' : '');
    $('scanFiles').textContent = files.length ? files.map((f) => f.name).join(', ') : '';
    go.disabled = busy || !files.length || !n;
  };

  const step = (done: boolean) => { $('scanSteps').hidden = done; $('scanResult').hidden = !done; $('scan').querySelector('.sheet')!.scrollTop = 0; };
  const close = () => { $('scan').hidden = true; };
  $('scanOpen').onclick = () => { $('scanName').textContent = host.name(); step(false); refresh(); $('scan').hidden = false; };
  $('scanClose').onclick = close;
  $('scanBack').onclick = () => step(false);

  $('scanPrompt').onclick = () => navigator.clipboard.writeText(SCAN_PROMPT).then(
    () => host.toast('Prompt kopiert. Füge ihn in ChatGPT, Gemini oder Claude ein und häng dieselben Seiten an.'),
    () => host.toast('Kopieren ging nicht. Tippe noch einmal auf den Knopf.'),
  );
  $<HTMLInputElement>('scanPages').onchange = (e) => { const i = e.target as HTMLInputElement; if (i.files?.length) files = [...i.files].sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true })); i.value = ''; refresh(); };
  const add = (t: string) => { // the rest of a long answer goes below the first part
    const before = text.value.trim();
    text.value = (before && !read.complete && countWords(read) ? `${before}\n${t}` : t).slice(0, SCAN_MAX);
    refresh();
  };
  $('scanPaste').hidden = !navigator.clipboard?.readText;
  $('scanPaste').onclick = () => navigator.clipboard.readText().then(
    (t) => (t.trim() === SCAN_PROMPT.trim() ? host.toast('Das ist noch der Prompt. Kopiere zuerst die Antwort der KI.') : t.trim() ? add(t) : host.toast('In der Zwischenablage ist kein Text.')),
    () => host.toast('Einfügen ging nicht. Tippe ins Textfeld und wähle dort „Einsetzen“.'),
  );
  $<HTMLInputElement>('scanFile').onchange = async (e) => { const i = e.target as HTMLInputElement, f = i.files?.[0]; i.value = ''; if (f) add(await f.text()); };
  text.oninput = refresh;

  const count = () => {
    const on = found.filter((f) => !off.has(f)), keys = new Set(on.map((f) => f.v.key)), miss = QUICK_KEYS.filter((k) => !keys.has(k));
    $('scanSum').textContent = `${many(on.length, 'Probe', 'Proben')} für ${many(keys.size, 'Zeichen', 'Zeichen')} ausgewählt.`;
    $('scanMiss').hidden = !on.length;
    $('scanMiss').textContent = miss.length ? `Auf diesen Seiten nicht dabei: ${miss.join(' ')}. Die schreibst du danach kurz selbst.` : 'Alle Grundzeichen sind dabei.';
    $<HTMLButtonElement>('scanSave').disabled = !on.length || busy;
  };
  const show = (notes: string[]) => {
    const by = new Map<string, Found[]>();
    for (const f of found) by.set(f.v.key, [...(by.get(f.v.key) ?? []), f]);
    const order = (k: string) => { const i = SINGLES.indexOf(k); return i >= 0 ? i : 500 + [...k].length; };
    $('scanNotes').replaceChildren(...notes.map((n) => mk('p', { className: 'note warn', textContent: n })));
    if (off.size > found.length / 2) $('scanNotes').append(mk('button', { textContent: 'Trotzdem alle auswählen', onclick: () => { off.clear(); show(notes); } }));
    $('scanGrid').replaceChildren(...[...by].sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b, 'de')).map(([key, l]) => mk('div', { className: 'glyph' }, mk('b', { textContent: key }), mk('div', { className: 'variants' }, ...l.map((f) => {
      const box = host.frame({ ...f.v, entry: null, exit: null });
      const paint = () => { box.classList.toggle('out', off.has(f)); box.setAttribute('aria-pressed', String(!off.has(f))); };
      box.title = `aus „${f.word}“`; box.tabIndex = 0; box.setAttribute('role', 'button'); box.setAttribute('aria-label', `${key} aus ${f.word}`);
      box.onclick = () => { off.has(f) ? off.delete(f) : off.add(f); paint(); count(); };
      box.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); box.click(); } };
      paint();
      return box;
    })))));
    count();
    step(true);
  };

  go.onclick = async () => {
    const no = host.refuse(host.name());
    if (no) return host.toast(no);
    busy = true; refresh();
    const label = go.textContent, say = (m: string) => { go.textContent = m; };
    try {
      say('Wird vorbereitet …');
      const { readNotes } = await import('./run'), r = await readNotes(files, read, await host.load(host.name()), say);
      found = r.found; off.clear();
      for (const f of found) if (!f.sure) off.add(f); // unsure ones are shown, but only taken when tapped
      if (found.length) show(r.notes); else host.toast(r.notes[0] ?? 'Keine Buchstaben gefunden. Passt die Antwort zu diesen Seiten?');
    } catch (e) { host.toast(`Hat nicht geklappt: ${(e as Error).message}`); }
    finally { busy = false; go.textContent = label; refresh(); if (found.length) count(); }
  };
  $('scanSave').onclick = async () => {
    busy = true; count();
    try { await host.save(host.name(), found.filter((f) => !off.has(f)).map((f) => f.v)); found = []; files = []; text.value = ''; close(); }
    catch (e) { host.toast((e as Error).message); }
    finally { busy = false; refresh(); }
  };
}
