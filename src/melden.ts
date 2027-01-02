// One way to say "saved" and "deleted". What every dialog needs for the keyboard is in zugang.ts.
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** localStorage.setItem that survives a full storage: writing and exporting must go on. false = not stored. */
export function keep(key: string, value: string) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}
export const FULL = 'Nicht gespeichert: Der Speicher im Browser ist voll.';
export const UNDO = 'Rückgängig';

let timer = 0, back: (() => unknown) | null = null;
const hide = () => { $('toast').classList.remove('show'); clearTimeout(timer); back = null; };
/** A short message under the top bar, always in the same place. acts: buttons in it; "Rückgängig" also answers to Ctrl+Z. */
export function toast(msg: string, acts: [name: string, go: () => unknown][] = []) {
  const t = $('toast');
  back = acts.find(([name]) => name === UNDO)?.[1] ?? null;
  t.replaceChildren(Object.assign(document.createElement('span'), { textContent: msg }), ...acts.map(([name, go]) => {
    const b = Object.assign(document.createElement('button'), { textContent: name });
    b.onclick = () => { hide(); void go(); };
    return b;
  }));
  t.classList.toggle('act', acts.length > 0);
  t.classList.add('show');
  const wait = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(() => (acts.length && t.matches(':focus-within') ? wait(2000) : hide()), ms); };
  wait(acts.length ? 9000 : Math.max(3500, msg.length * 70)); // long tips stay long enough to read
}
/** Something else was done: an offer to take the step before back no longer fits. */
export const dropUndo = () => { if ($('toast').classList.contains('act')) hide(); };
/** Another page: plain messages go, "Rückgängig" keeps its seconds. */
export const clearToast = () => { if (!back) hide(); };
globalThis.addEventListener?.('keydown', (e) => {
  const el = e.target as HTMLInputElement;
  if (!back || e.key !== 'z' || e.shiftKey || !(e.ctrlKey || e.metaKey) || (el.matches?.('input, textarea') && el.value)) return; // in a text Ctrl+Z belongs to the typing
  e.preventDefault();
  const go = back; hide(); void go();
});

let last = -Infinity;
/** True for the second tap of a double tap: after a delete the next thing has moved under the finger. */
export function tooSoon(now = performance.now()) {
  if (now - last < 500) return true;
  last = now;
  return false;
}

const waits = new Map<string, number>();
/** "Gespeichert" beside what is being typed or set: only once `stored` has looked and found it there. */
export function savedNote(id: string, stored: () => boolean) {
  const el = $(id);
  if (!el.classList.contains('bad')) el.textContent = 'Wird gespeichert …';
  clearTimeout(waits.get(id));
  waits.set(id, window.setTimeout(() => { const ok = stored(); el.textContent = ok ? 'Gespeichert' : 'Nicht gespeichert'; el.classList.toggle('bad', !ok); }, 500));
}

/** Asks before something is gone for good. save: offers a backup first and returns what to say then ('' = not saved). */
export function ask(title: string, text: string, go: string, save?: () => Promise<string>): Promise<boolean> {
  $('askTitle').textContent = title; $('askText').textContent = text; $('askGo').textContent = go;
  $('askSave').hidden = !save;
  $('askSave').onclick = async () => { const said = await save!(); if (said) { $('askText').textContent = said; $('askSave').hidden = true; $('askNo').focus(); } };
  $('ask').hidden = false;
  return new Promise((done) => {
    const end = (yes: boolean) => () => { $('ask').hidden = true; done(yes); };
    $('askGo').onclick = end(true); $('askNo').onclick = end(false);
  });
}
