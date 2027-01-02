import { lazy, optimize } from '../glyphstore/optimize';
import type { Variant } from '../glyphstore/types';
import { isPdf, loadPdfjs } from '../import/load';
import { drawPage } from '../renderer/draw';
import { inkX, layout, profile } from '../renderer/layout';
import { QUICK_KEYS, SINGLES } from '../template/layout';
import type { Found } from './collect';
import { isDerived } from './derive';
import { pageImages } from './bilder';
import { SCAN_PROMPT } from './prompt';
import type { Learned, Original } from './stil';
import { countWords, parseTranscript, SCAN_MAX, type Transcript } from './transcript';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

interface Host {
  name: () => string; // the handwriting the letters go into
  load: (name: string) => Promise<Variant[]>;
  save: (name: string, vs: Variant[], style?: Learned) => Promise<void>;
  refuse: (name: string) => string | null; // why this name can't be used
  frame?: (v: Variant) => HTMLElement; // not used any more: picture() shows the whole descender and has no marks
  toast: (msg: string) => void;
}

/** How the pages went to the AI: share sheet, prompt copied by hand, or the answer was there already. */
type Via = '' | 'share' | 'copy' | 'had';

/** The app's own errors are German sentences that say what to do; anything else (a browser's or a library's) means nothing to the reader. */
const plain = (e: unknown, otherwise: string) => ((e as Error | null)?.constructor === Error ? (e as Error).message : otherwise);

// ---------- the chosen pages survive a restart ----------
// An iPad ends web apps in the background, and that is where this one is while the AI reads. Kept in this browser only, until the letters are saved, a day at most.
const KEEP = 'scan-wartet', HOUR = 36e5;
interface Kept { at: number; name: string; via: Via; open: boolean; files: [name: string, type: string][] }
const store = () => caches.open(KEEP), slot = (i: number) => `./${KEEP}/${i}`;
const forget = () => { localStorage.removeItem(KEEP); if ('caches' in window) caches.delete(KEEP).catch(() => {}); };
const keep = (k: Omit<Kept, 'at'>) => { try { localStorage.setItem(KEEP, JSON.stringify({ at: Date.now(), ...k })); } catch { /* storage full: the pages are picked again then */ } };
const keepFiles = async (files: File[]) => { if (!('caches' in window)) return; await caches.delete(KEEP); const c = await store(); await Promise.all(files.map((f, i) => c.put(slot(i), new Response(f)))); };
const keptFiles = async (k: Kept) => {
  const c = await store();
  return Promise.all(k.files.map(async ([name, type], i) => { const r = await c.match(slot(i)); if (!r) throw new Error(KEEP); return new File([await r.blob()], name, { type }); }));
};

/** A small picture of the first page with writing on it, and the number of pages. Throws if a file can't be read. */
async function peek(files: File[]): Promise<{ src: string; pages: number }> {
  const W = 430, TRIES = 3; // an empty first page or two is common, looking further is not worth the wait
  let src = '', pages = 0, tried = 0, most = -1;
  const shot = async (h: number, draw: (c: HTMLCanvasElement, ctx: CanvasRenderingContext2D) => unknown) => {
    const c = mk('canvas', { width: W, height: Math.round(Math.min(h, 3 * W)) }), ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await draw(c, ctx);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let ink = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 480) ink++;
    if (ink > most) { most = ink; src = c.toDataURL('image/jpeg', 0.75); }
    tried = ink > 0.003 * c.width * c.height ? TRIES : tried + 1;
    c.width = 0;
  };
  for (const f of files) {
    if (!isPdf(f)) {
      pages++;
      if (tried < TRIES) { const b = await createImageBitmap(f); await shot((W * b.height) / b.width, (_, ctx) => ctx.drawImage(b, 0, 0, W, (W * b.height) / b.width)); b.close(); }
      continue;
    }
    const task = (await loadPdfjs()).getDocument({ data: new Uint8Array(await f.arrayBuffer()) });
    try {
      const doc = await task.promise;
      pages += doc.numPages;
      for (let i = 1; i <= doc.numPages && tried < TRIES; i++) {
        const page = await doc.getPage(i), viewport = page.getViewport({ scale: W / page.getViewport({ scale: 1 }).width });
        await shot(viewport.height, (canvas, canvasContext) => page.render({ canvas, canvasContext, viewport }).promise);
      }
    } catch (e) { throw (e as Error).name === 'PasswordException' ? new Error('Die PDF ist mit einem Passwort geschützt. Exportiere sie ohne Passwort.') : e; }
    finally { await task.destroy(); }
  }
  return { src, pages };
}

// ---------- one line written with the letters found ----------
const LINES = ['Das hat die App geschrieben, mit meinen Buchstaben.', 'So sieht meine Schrift in der App aus.', 'Das hat die App geschrieben.', 'Hier schreibt die App.', 'hier schreibt die App', 'das ist meine Schrift', 'das ist neu'];
/** The first of the lines that these samples can write without a gap, on lined paper as wide as `width` CSS px; null if there is none. */
export function sampleLine(vs: Variant[], width: number, lines = LINES.slice(width < 500 ? 1 : 0)): HTMLCanvasElement | null {
  const have = new Set(vs.map((v) => v.key)), text = lines.find((l) => [...l].every((c) => c === ' ' || have.has(c)));
  if (!text) return null;
  const pairs = vs.filter((v) => v.connected !== undefined && /^\p{L}{2,}$/u.test(v.key)), cursive = pairs.length >= 5 && pairs.filter((v) => v.connected).length >= pairs.length / 2; // same guess as in main.ts
  const tuned = optimize(vs.filter((v) => text.includes(v.key)), 0.4), lib = new Map<string, Variant[]>();
  for (const v of tuned.variants) { lazy(v, 'prof', () => profile(v.alpha, v.w, v.h, v.baseline)); lib.set(v.key, [...(lib.get(v.key) ?? []), v]); }
  const pageW = Math.max(78, Math.min(150, width / 5.4)), lineH = 9, margin = 4, by = new Map(tuned.variants.map((v) => [v.src, v]));
  const { pages, missing } = layout(text, lib, { xh: 2.9, lineH, margin, pageW, pageH: 60, hasty: 0.3, seed: 1, letterGap: tuned.letterGap, cursive });
  if (missing.size || pages.length !== 1) return null;
  return drawPage(pages[0], {
    ink: $<HTMLInputElement>('ink').value || '#1c2340', weight: 0, background: 'lined', crop: false, lineH, margin, pageW,
    pageH: margin * 2 + lineH * pages[0].lines.length, pxPerMm: (width * Math.min(2, devicePixelRatio)) / pageW,
  }, (src) => by.get(src)!);
}

/** A line of the pages and the same words written by the app with what it learned there, in the same scale. */
async function sideBySide(o: Original, st: Learned, vs: Variant[], width: number): Promise<[HTMLCanvasElement, HTMLCanvasElement] | null> {
  const { library } = await import('./stil'), { lib, variants } = library(vs), xh = st.xh ?? 2.6, mm = o.mm || o.xh / xh, margin = 3, lineH = 3.2 * xh, by = new Map(variants.map((v) => [v.src, v]));
  const { pages: [page], missing } = layout(o.text, lib, { xh, lineH, margin, pageW: 600, pageH: 90, hasty: 0.3, seed: 1, letterGap: st.letterGap, wordGap: st.wordGap, pen: st.pen });
  if (missing.size) return null;
  const pageW = margin * 2 + Math.max(o.w / mm, ...page.glyphs.map(({ g, m }) => inkX(g, m)[1] - margin)), pageH = lineH + margin + 1.8 * xh, px = (width * Math.min(2, devicePixelRatio)) / pageW, ink = $<HTMLInputElement>('ink').value || '#1c2340';
  const app = drawPage(page, { ink, weight: 0, background: 'blank', crop: false, lineH, margin, pageW, pageH, pxPerMm: px }, (src) => by.get(src)!);
  const own = mk('canvas', { width: o.w, height: o.h }), c = own.getContext('2d')!, d = c.createImageData(o.w, o.h), [r, g, b] = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16));
  o.alpha.forEach((a, i) => d.data.set([r, g, b, a], i * 4));
  c.putImageData(d, 0, 0);
  const page1 = mk('canvas', { width: app.width, height: app.height }), x = page1.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, page1.width, page1.height);
  x.imageSmoothingQuality = 'high';
  x.drawImage(own, margin * px, (margin + lineH - o.base / mm) * px, (o.w / mm) * px, (o.h / mm) * px);
  return [page1, app];
}

/** One sample as ink on nothing, with room for long descenders. Every picture has its base line at the same height: the strip below it draws that line (style.css .scan-strip). */
const ABOVE = 125, BELOW = 78, SHOWN = 0.45; // template px around the base line, and CSS px per template px
function picture(v: Variant): HTMLCanvasElement {
  const c = mk('canvas', { width: v.w, height: ABOVE + BELOW }), img = new ImageData(v.w, v.h);
  for (let i = 0; i < v.alpha.length; i++) img.data[i * 4 + 3] = v.alpha[i];
  c.getContext('2d')!.putImageData(img, 0, Math.round(ABOVE - v.baseline));
  c.style.width = `${v.w * SHOWN}px`;
  return c;
}

const GROUPS: [string, (k: string) => boolean][] = [
  ['Kleinbuchstaben', (k) => /^\p{Ll}$/u.test(k)],
  ['Großbuchstaben', (k) => /^\p{Lu}$/u.test(k)],
  ['Zahlen und Zeichen', (k) => [...k].length === 1],
  ['Verbindungen und kurze Wörter', () => true],
];

/**
 * "Aus Notizen übernehmen". Three steps, only the next one is open: pages in, over to the AI, its answer back in. A usable answer starts
 * the cutting by itself; then the letters are looked through and saved like samples from the template.
 */
export function setupScan(host: Host) {
  const text = $<HTMLTextAreaElement>('scanText'), sheet = $('scan').querySelector<HTMLElement>('.sheet')!;
  let files: File[] = [], images: File[] = [], via: Via = '', at = 0; // at: a step opened again by hand, 0 = the next one
  let forName = ''; // the handwriting the pages were sent to the AI for: another one may be in use when the answer comes
  const name = () => forName || host.name();
  let manual = false, pages = 0, read: Transcript = { pages: new Map(), complete: true };
  let found: Found[] = [], learned: Learned | undefined, original: Original | null = null, notes: string[] = [], own: Variant[] = [], job = 0, saving = false, pending = false;
  const off = new Set<Found>();

  // ---------- which part is on screen ----------
  type Part = 'steps' | 'work' | 'result';
  let part: Part = 'steps', unseen = false;
  const show = (p: Part) => {
    part = p;
    $('scanSteps').hidden = p !== 'steps'; $('scanWork').hidden = p !== 'work'; $('scanResult').hidden = p !== 'result';
    sheet.classList.toggle('wide', p === 'result');
    $('scanTitle').textContent = p === 'result' ? 'Deine Buchstaben' : 'Aus Notizen übernehmen';
    sheet.scrollTop = 0;
    paint(); // also in the result: the name in the head may have changed meanwhile
    const el = document.activeElement;
    if (!$('scan').hidden && !(el && sheet.contains(el) && el.getClientRects().length)) sheet.focus({ preventScroll: true }); // the button just used may be gone now
  };
  const note = () => { if (files.length) keep({ name: name(), via, open: !$('scan').hidden, files: files.map((f) => [f.name, f.type]) }); };
  const toSend = () => (images.length ? images : files); // pictures of the pages: ChatGPT takes no PDF without an account
  const canShare = () => navigator.maxTouchPoints > 0 && !!navigator.canShare?.({ files: toSend() }); // computers have no AI app to share with
  const paint = () => {
    const next = !files.length ? 1 : !via ? 2 : 3, now = at || next, made = images.length > 0 && images !== files, one = made ? images.length === 1 ? 'das Bild' : 'die Bilder' : files.length === 1 ? `„${files[0].name}“` : 'dieselben Dateien';
    for (const n of [1, 2, 3]) {
      const li = $(`scanStep${n}`), head = li.querySelector<HTMLButtonElement>('.scan-head')!;
      li.className = n === now ? 'now' : n < next ? 'done' : 'later';
      head.disabled = n > next && !(n === 3 && files.length); // who has the answer already goes straight to it
      head.setAttribute('aria-expanded', String(n === now));
      if (n === now) head.setAttribute('aria-current', 'step'); else head.removeAttribute('aria-current');
    }
    $('scanName').textContent = `für „${name()}“`;
    $('scanFiles').textContent = files.length > 1 ? `${files.length} Dateien` : files[0]?.name ?? '';
    $('scanMany').hidden = pages <= 8;
    $('scanMany').textContent = `Das sind ${pages} Seiten. Das geht, aber 5 bis 6 reichen.`;
    const share = !manual && canShare();
    $('scanShare').hidden = $('scanManual').hidden = !share;
    $('scanPrompt').hidden = share;
    $('scanImages').hidden = share || !made;
    $('scanHow').textContent = `${share ? 'Wähle ChatGPT oder Gemini, der Prompt ist dann schon kopiert.' : `${made ? 'Speichere die Seiten als Bilder. ' : ''}Füge den Prompt in ChatGPT oder Gemini ein und häng ${one} an.`} ChatGPT geht ohne Anmeldung, bei Gemini musst du angemeldet sein.${!made && files.some(isPdf) ? ' Eine PDF geht nur mit Anmeldung.' : ''}`;
    $('scanSent').textContent = via === 'share' ? 'gesendet' : via === 'copy' ? 'Prompt kopiert' : '';
    $('scanNext').textContent = via === 'copy' ? `Schick der KI den Prompt, häng ${one} an und kopiere dann ihre ganze Antwort.` : 'Kopiere die ganze Antwort der KI und komm hierher zurück.';
    $('scanHint').textContent = via ? 'Jetzt fehlt nur noch die Antwort der KI.' : 'Die App holt deine Buchstaben aus Seiten, die du schon geschrieben hast. Die Seiten schickst du dafür an eine KI.';
  };
  const go = (n = 0) => { at = n; show('steps'); note(); };
  const send = (how: Via) => { via = how; forName = name(); };
  for (const n of [1, 2, 3]) $(`scanStep${n}`).querySelector<HTMLButtonElement>('.scan-head')!.onclick = () => { if (n === 3 && !via) send('had'); go(n); };

  const open = () => {
    const no = host.refuse(name());
    if (no) { host.toast(no); return $('setName').focus(); }
    $('scan').hidden = false;
    if (unseen) { unseen = false; void look(); }
    show(part);
    note();
    sheet.focus({ preventScroll: true });
  };
  const close = () => {
    $('scan').hidden = true;
    if (part === 'work') { job++; part = 'steps'; paint(); judge(false); } // closing stops the work
    note();
    $('scanOpen').focus({ preventScroll: true });
  };
  $('scanOpen').onclick = open;
  $('scanClose').onclick = close;
  $('scanBack').onclick = () => { go(); judge(false); };
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('scan').hidden) close(); });

  // ---------- 1. the pages ----------
  const wrong = (msg = '') => { $('scanFileError').hidden = !msg; $('scanFileError').textContent = msg; };
  const look = async () => { // the picture of the first page comes a moment later; a file that can't be read shows now and not after the AI has done its work
    const mine = files, thumb = $<HTMLImageElement>('scanThumb'), page = $<HTMLImageElement>('scanPage');
    thumb.hidden = true; page.removeAttribute('src'); pages = 0; images = []; $('scanStrip').replaceChildren(); $('scanBad').hidden = true;
    try {
      const p = await peek(mine);
      if (mine !== files) return;
      thumb.src = page.src = p.src; thumb.hidden = false; pages = p.pages;
      paint();
      const strip = $('scanStrip'), bad: string[] = [];
      strip.replaceChildren();
      const made = await pageImages(mine, pages, (nr, small, fault) => {
        if (mine !== files) return;
        small.setAttribute('aria-hidden', 'true');
        strip.append(mk('li', { className: fault ? 'bad' : '' }, small, mk('span', { textContent: fault || 'lesbar' })));
        if (fault && fault !== 'leer') bad.push(`Seite ${nr} ist ${fault}.`);
        $('scanBad').hidden = !bad.length; $('scanBad').textContent = `${bad.join(' ')} Fotografiere sie lieber noch einmal, hell und gerade von oben.`;
      }).catch(() => mine); // ready before the tap: the share sheet opens only right inside it
      if (mine !== files) return;
      images = made;
      paint();
    } catch (e) {
      if (mine !== files) return;
      files = []; via = forName = ''; forget();
      wrong(plain(e, 'Diese Datei lässt sich nicht öffnen. Es gehen Fotos (JPG, PNG) und PDF.'));
      if (part === 'work') job++;
      go();
    }
  };
  const pickPages = (got: File[]) => {
    if (!got.length) return;
    const no = got.find((f) => !isPdf(f) && !/^image\//.test(f.type) && !/\.(jpe?g|png|hei[cf]|webp)$/i.test(f.name));
    if (no) { wrong(`„${no.name}“ geht hier nicht. Nimm Fotos (JPG, PNG) oder eine PDF.`); return go(1); }
    files = got.sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
    wrong();
    keepFiles(files).catch(() => {});
    void look();
    if (countWords(read) && read.complete) return void cut(); // other pages for an answer that is there already
    via = forName = ''; // a new start, for the handwriting in use
    go();
  };
  $<HTMLInputElement>('scanPages').onchange = (e) => { const i = e.target as HTMLInputElement, got = [...i.files ?? []]; i.value = ''; pickPages(got); };
  const hasFiles = (e: DragEvent) => part === 'steps' && !!e.dataTransfer?.types.includes('Files');
  sheet.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); sheet.classList.add('drop'); } });
  sheet.addEventListener('dragleave', (e) => { if (!sheet.contains(e.relatedTarget as Node | null)) sheet.classList.remove('drop'); });
  sheet.addEventListener('drop', (e) => { sheet.classList.remove('drop'); if (hasFiles(e)) { e.preventDefault(); pickPages([...e.dataTransfer!.files]); } });

  // ---------- 2. over to the AI ----------
  const sent = (how: Via) => { send(how); tell(); go(); };
  // Copy and share both have to start inside the tap. Some apps drop the text that comes with a file, so the prompt is on the clipboard as well.
  $('scanShare').onclick = () => {
    void navigator.clipboard?.writeText(SCAN_PROMPT).catch(() => {});
    pending = true;
    navigator.share({ files: toSend(), text: SCAN_PROMPT }).then(() => { if (pending) sent('share'); }, (e: Error) => {
      if (pending && e.name !== 'AbortError') { manual = true; paint(); }
    }).finally(() => { pending = false; });
  };
  // gone to the AI app: some of them never report back to the share sheet
  document.addEventListener('visibilitychange', () => { if (document.hidden && pending) { pending = false; sent('share'); } });
  $('scanImages').onclick = () => { for (const f of images) { const a = mk('a', { href: URL.createObjectURL(f), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000); } };
  $('scanManual').onclick = () => { manual = true; paint(); };
  $('scanPrompt').onclick = () => (async () => navigator.clipboard.writeText(SCAN_PROMPT))().then(() => { host.toast('Prompt kopiert.'); sent('copy'); }, () => host.toast('Kopieren ging nicht. Tippe noch einmal auf den Knopf.'));

  // ---------- 3. the answer ----------
  /** A line below the button: what is wrong, or what was recognised. go: label of a button to carry on anyway. */
  const tell = (msg = '', kind: 'warn' | 'info' = 'warn', label = '', then: () => void = () => void cut()) => {
    const s = $('scanState'), b = $<HTMLButtonElement>('scanGo');
    s.hidden = !msg; s.className = `note ${kind}`; s.textContent = msg;
    b.hidden = !label; b.textContent = label; b.onclick = then;
    b.classList.toggle('primary', kind === 'info'); $('scanPaste').classList.toggle('primary', kind !== 'info'); // one main button at a time
  };
  const gist = () => `${many(read.pages.size, 'Seite', 'Seiten')}, ${many([...read.pages.values()].reduce((s, l) => s + l.length, 0), 'Zeile', 'Zeilen')}`;
  /** auto: a complete answer was put in at once, so go on without another tap. */
  const judge = (auto: boolean) => {
    read = parseTranscript(text.value);
    const loose = !/^\W*(seite|page)\W*\d|^\s*\d+\s*\|/im.test(text.value), all = countWords(read), n = loose && all < 15 ? 0 : all;
    if (!text.value.trim()) return tell();
    if (!n) { read = { pages: new Map(), complete: true }; return tell('Darin finde ich keine abgeschriebenen Zeilen. Kopiere die ganze Antwort der KI.'); }
    if (!read.complete) return tell(`${gist()} erkannt, aber das Ende fehlt. Schreib der KI „weiter“, kopiere den Rest und füge ihn hier auch noch ein.`, 'warn', 'Ohne den Rest weitermachen');
    if (n < 15) return tell(`Nur ${many(n, 'Wort', 'Wörter')} erkannt. Mit einer vollen Seite klappt es besser.`, 'warn', 'Trotzdem weitermachen');
    if (auto) return void cut();
    tell(`${gist()} erkannt.`, 'info', 'Buchstaben ausschneiden');
  };
  const take = (t: string) => {
    if (!t.trim()) return tell('Es ist nichts kopiert. Kopiere zuerst die Antwort der KI.');
    if (t.trim() === SCAN_PROMPT.trim()) return tell('Das ist noch der Prompt. Kopiere zuerst die Antwort der KI.');
    // the rest of a long answer goes below the first part; the same answer once more takes its place
    const both = `${text.value.trim()}\n${t}`, rest = !read.complete && countWords(parseTranscript(both)) > Math.max(countWords(read), countWords(parseTranscript(t)));
    text.value = (rest ? both : t).slice(0, SCAN_MAX);
    judge(true);
  };
  $('scanPaste').hidden = !navigator.clipboard?.readText;
  $<HTMLDetailsElement>('scanOther').open = !navigator.clipboard?.readText;
  $('scanPaste').onclick = () => navigator.clipboard.readText().then(take, () => {
    $<HTMLDetailsElement>('scanOther').open = true;
    tell('Das Einfügen wurde nicht erlaubt. Tippe noch einmal auf den Knopf und dann auf „Einsetzen“. Oder nimm das Textfeld hier unten.');
  });
  $<HTMLInputElement>('scanFile').onchange = async (e) => { const i = e.target as HTMLInputElement, f = i.files?.[0]; i.value = ''; if (f) take(await f.text()); };
  text.onpaste = (e) => { const t = e.clipboardData?.getData('text/plain'); if (t && text.selectionStart === 0 && text.selectionEnd === text.value.length) { e.preventDefault(); take(t); } };
  text.oninput = (e) => judge(/^insertFromPaste/.test((e as InputEvent).inputType ?? ''));

  // ---------- cutting ----------
  const painted = () => new Promise<void>((ok) => { requestAnimationFrame(() => setTimeout(ok)); setTimeout(ok, 250); }); // the animation has to be on screen before the long work starts
  const cut = async () => {
    const my = ++job;
    at = 0; send(via || 'had');
    tell();
    $('scanSay').textContent = 'Seiten werden geöffnet …';
    $('scanRead').textContent = `${gist()} erkannt, das Ausschneiden dauert ein paar Sekunden.`;
    show('work');
    await painted();
    try {
      own = await host.load(name());
      const { readNotes } = await import('./run'), r = await readNotes(files, read, own, (m) => { if (my === job) $('scanSay').textContent = m; });
      if (my !== job) return;
      found = r.found; notes = r.notes; learned = r.style; original = r.line ?? null; off.clear();
      for (const f of found) if (!f.sure) off.add(f); // unsure ones are shown, but only taken when tapped
      if (off.size < found.length) return letters();
      go();
      tell(notes[0] ?? 'Ich habe keine Buchstaben gefunden. Passt die Antwort zu diesen Seiten?', 'warn', found.length ? 'Trotzdem ansehen' : '', letters);
    } catch (e) {
      if (my !== job) return;
      if ((e as Error | null)?.constructor === Error) { wrong((e as Error).message); return go(1); } // about the file: another one starts the work again
      go();
      tell('Das hat nicht geklappt. Versuch es noch einmal. Hilft das nicht, schließ die App ganz und öffne sie neu.', 'warn', 'Noch einmal versuchen');
    }
  };

  // ---------- the letters ----------
  let later = 0;
  const line = async () => {
    const box = $('scanSample'), vs = [...own, ...found.filter((f) => !off.has(f)).map((f) => f.v)], my = job;
    const two = original && learned ? await sideBySide(original, learned, vs, box.parentElement!.clientWidth).catch(() => null) : null; // only an extra, as below
    if (my !== job) return;
    if (two) {
      two.forEach((c, i) => { c.setAttribute('role', 'img'); c.setAttribute('aria-label', i ? 'Dieselben Wörter, von der App geschrieben' : 'Eine Zeile von deiner Seite'); });
      box.hidden = false;
      return box.replaceChildren(mk('figcaption', { textContent: 'Von deiner Seite' }), two[0], mk('figcaption', { textContent: 'Von der App' }), two[1]);
    }
    let c: HTMLCanvasElement | null = null;
    try { c = sampleLine(vs, box.parentElement!.clientWidth); } catch { /* only an extra: never in the way of the letters */ }
    box.hidden = !c;
    if (!c) return;
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Beispielzeile mit den ausgewählten Buchstaben');
    box.replaceChildren(mk('figcaption', { textContent: 'So schreibt die App damit' }), c);
  };
  const count = () => {
    const on = found.filter((f) => !off.has(f)), keys = new Set([...own, ...on.map((f) => f.v)].map((v) => v.key)), miss = QUICK_KEYS.filter((k) => !keys.has(k)), save = $<HTMLButtonElement>('scanSave');
    $('scanSum').textContent = miss.length ? `${QUICK_KEYS.length - miss.length} von ${QUICK_KEYS.length} Zeichen sind da` : 'Alle Grundzeichen sind da';
    $<HTMLProgressElement>('scanBar').value = 1 - miss.length / QUICK_KEYS.length;
    $('scanMiss').hidden = !miss.length || !on.length;
    $('scanMiss').textContent = `${miss.length === 1 ? 'Dieses schreibst' : `Diese ${miss.length} schreibst`} du gleich selbst: ${miss.join(' ')}`;
    save.disabled = saving || !on.length;
    save.textContent = saving ? 'Wird gespeichert …' : !on.length ? 'Nichts ausgewählt' : miss.length ? `Passt, noch ${miss.length} Zeichen schreiben` : 'Passt';
  };
  const from = (f: Found) => (isDerived(f.v) ? 'aus deinen Buchstaben zusammengesetzt' : `aus „${f.word}“`);
  const hit = (f: Found) => {
    const pic = picture(f.v), b = mk('button', { type: 'button', className: 'scan-hit', title: from(f) }, pic, mk('i'));
    b.style.setProperty('--w', pic.style.width);
    const set = () => b.setAttribute('aria-pressed', String(!off.has(f)));
    b.setAttribute('aria-label', `${f.v.key} ${from(f)}`);
    b.onclick = () => { off.delete(f) || off.add(f); set(); count(); clearTimeout(later); later = window.setTimeout(line, 250); };
    set();
    return b;
  };
  const rows = (of: [string, Found[]][], cls = '') => mk('div', { className: `scan-keys ${cls}` }, ...of.map(([key, l]) => {
    const row = mk('div', { className: 'scan-key' }, mk('b', { textContent: key }), mk('div', { className: 'scan-strip' }, ...l.map(hit)));
    row.setAttribute('role', 'group'); row.setAttribute('aria-label', key);
    return row;
  }));
  const letters = () => {
    const by = new Map<string, Found[]>(), mine = new Set(own.map((v) => v.key)), place = (k: string) => { const i = SINGLES.indexOf(k); return i >= 0 ? i : 500 + [...k].length; };
    for (const f of found) by.set(f.v.key, [...(by.get(f.v.key) ?? []), f]);
    const all = [...by].map(([k, l]): [string, Found[]] => [k, [...l].sort((a, b) => Number(b.sure) - Number(a.sure))]).sort(([a], [b]) => place(a) - place(b) || a.localeCompare(b, 'de'));
    // worth a look: characters with no good sample at all. Everything else unsure is just a spare.
    const ask = all.filter(([k, l]) => [...k].length === 1 && !mine.has(k) && !l.some((f) => f.sure)).map(([k, l]): [string, Found[]] => [k, l.slice(0, 3)]), asked = new Set(ask.map(([k]) => k));
    let left = all.filter(([k]) => !asked.has(k));
    $('scanNotes').replaceChildren(...notes.map((n) => mk('p', { className: 'note warn', textContent: n })));
    const parts: Node[] = [];
    if (ask.length) {
      const box = mk('section', { className: 'scan-ask' }, mk('h3', { textContent: 'Nicht sicher erkannt' }), mk('p', { className: 'muted small', textContent: 'Tippe an, was gut aussieht, dann musst du es nicht selbst schreiben.' }), rows(ask));
      if (ask.length > 5) box.append(mk('button', { type: 'button', className: 'link', textContent: 'Alle auswählen', onclick: (e) => { box.querySelectorAll<HTMLButtonElement>('.scan-hit[aria-pressed=false]').forEach((b) => b.click()); (e.target as HTMLElement).remove(); } }));
      parts.push(box);
    }
    const made = left.filter(([, l]) => l.every((f) => isDerived(f.v)));
    left = left.filter((q) => !made.includes(q));
    if (made.length) parts.push(mk('section', {}, mk('h3', { textContent: 'Zusammengesetzt' }), mk('p', { className: 'muted small', textContent: 'Diese Zeichen fehlten auf deinen Seiten, die App hat sie aus deinen eigenen Strichen gebaut.' }), rows(made)));
    for (const [title, is] of GROUPS) {
      const of = left.filter(([k]) => is(k));
      left = left.filter(([k]) => !is(k));
      if (!of.length) continue;
      if (title !== GROUPS[3][0]) { parts.push(mk('section', {}, mk('h3', { textContent: title }), rows(of))); continue; }
      const more = mk('details', {}, mk('summary', { textContent: `${title} (${of.length})` })); // extras: only drawn when somebody wants to see them
      more.ontoggle = () => { if (more.open && !more.querySelector('.scan-keys')) more.append(rows(of, 'short')); };
      parts.push(more);
    }
    parts.splice(ask.length ? 1 : 0, 0, mk('p', { className: 'scan-tip', textContent: 'Sieht ein Buchstabe falsch aus, tippe ihn an, dann kommt er nicht mit.' }));
    // nothing has to be checked: what is unsure stays out by itself
    $('scanGrid').replaceChildren(mk('details', { open: !original }, mk('summary', { textContent: ask.length ? `Buchstaben ansehen (${ask.length} unsicher)` : 'Buchstaben ansehen' }), mk('div', { className: 'scan-all' }, ...parts)));
    count();
    show('result');
    line();
  };
  $('scanSave').onclick = async () => {
    saving = true; count();
    try {
      await host.save(name(), found.filter((f) => !off.has(f)).map((f) => f.v), learned);
      found = []; notes = []; files = []; via = forName = ''; manual = false; text.value = ''; read = { pages: new Map(), complete: true }; off.clear();
      tell(); $('scanGrid').replaceChildren(); $('scanThumb').hidden = true;
      $('scan').hidden = true;
      go();
      forget();
    } catch (e) { host.toast(plain(e, 'Speichern ging nicht. Versuch es noch einmal.')); }
    finally { saving = false; if (found.length) count(); }
  };

  // ---------- back after a restart ----------
  let back: Promise<void> | undefined;
  const kept = ((): Kept | null => { try { return JSON.parse(localStorage.getItem(KEEP) ?? 'null'); } catch { return null; } })();
  if (kept && Date.now() - kept.at < 24 * HOUR && 'caches' in window) {
    forName = kept.name; // not into the name field: what is written with the pen belongs to the handwriting in use
    back = keptFiles(kept).then((got) => {
      if (files.length) return;
      files = got; via = kept.via;
      unseen = true; // drawing the pages loads the PDF reader: not at every start, only when somebody looks
      paint();
      if (kept.open && kept.via && Date.now() - kept.at < HOUR) open();
    }).catch(() => { forName = ''; forget(); });
  } else if (kept) forget();
  paint();
  return {
    /** An answer another app shared with this one (Android). False: there are no pages it could be for. */
    answer: async (t: string) => {
      await back;
      if (!files.length) return false;
      open(); take(t);
      return true;
    },
    /** The handwriting has another name now. */
    renamed: (from: string, to: string) => { if (forName === from) { forName = to; note(); paint(); } },
  };
}
