// First start: try it on one page, then straight into the app with the sample handwriting. The own handwriting comes when the user asks for it,
// in steps: home screen, letters, first text (index.html #start).
// The home screen comes before the own handwriting: that app has its own storage, letters written in Safari would be missing there.
// In the app on the home screen the start page was seen already: it begins with the own handwriting.
import { BETA_HASH } from './beta';
import { hochladen } from './hochladen';
import { installGuide } from './install';
import { keep } from './melden';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const SHARE = '<svg class="share-icon" viewBox="0 0 24 24" role="img" aria-label="Quadrat mit Pfeil nach oben"><path d="M12 15V3.5M8 7l4-3.8L16 7M8.5 10H6v11h12V10h-2.5"/></svg>';
const PLUS = '<svg class="share-icon" viewBox="0 0 24 24" role="img" aria-label="Plus im Quadrat"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
const APP = '<img class="app-icon" src="./icon-192.png" width="34" height="34" alt="" />';
const LETTERS = 'abcdefghijklm\nnopqrstuvwxyz\näöüß ÄÖÜ\nABCDEFGHI\nJKLMNOPQR\nSTUVWXYZ\n0123456789';
type Step = 'try' | 'install' | 'own';
type How = 'own' | 'notes' | 'sample';
interface Host {
  standalone: boolean;
  /** How many characters the own handwriting takes, and how long. */
  plan(): { n: number; time: string };
  /** Writes the text on a lined page; part: only the first share of the letters (0–1). False while the sample is not ready. */
  write(canvas: HTMLCanvasElement, text: string, part: number, lines: number): boolean;
  /** text: what stood on the start page, null if it was not open. sheet: a worksheet picked there. */
  begin(how: How, text: string | null, sheet?: File): void;
  toast(msg: string): void;
}

/** Chrome on Android can install by one tap; the offer comes early and only once. */
let offer: (Event & { prompt(): void; userChoice: Promise<{ outcome: string }> }) | null = null;
globalThis.addEventListener?.('beforeinstallprompt', (e) => { e.preventDefault(); offer = e as typeof offer; });

const guideHere = () => installGuide(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
/** The home screen step is still to come before the first own letter. */
export const installFirst = (standalone: boolean) => !standalone && !localStorage.getItem('installTold') && !!guideHere();
/** The steps to the own handwriting and the one being done. */
export function way(install: boolean, at: Step) {
  const now = install && at === 'own' ? 1 : 0;
  return [...(install ? ['Zum Home-Bildschirm'] : []), 'Zeichen schreiben', 'Erster Text'].map((name, i) => ({ name, state: i < now ? 'past' : i === now ? 'now' : '' }));
}

/** want: not the start page but right to the steps, on to this. */
export function openStart(host: Host, want?: 'own' | 'notes') {
  const page = $('start'), text = $<HTMLTextAreaElement>('startText');
  const guide = host.standalone ? null : guideHere(), first = !want && !host.standalone;
  const rest = [...document.body.children].filter((el) => el !== page && !['tour', 'toast'].includes(el.id) && el.tagName !== 'SCRIPT') as HTMLElement[];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame = 0, touched = false, ready = false, at: Step = 'try';

  // the page writes itself once, letter by letter; from the first key on the text just follows the keys
  const draw = (part = 1) => { if (at === 'try' ? host.write($('startPaper'), text.value, part, innerWidth < 900 ? 4 : 6) : at === 'own' && host.write($('startLetters'), LETTERS, part, 8)) page.classList.add('ready'); };
  const run = () => {
    cancelAnimationFrame(frame);
    if (!ready) return;
    const from = performance.now(), tick = (now: number) => {
      const part = still || (touched && at === 'try') ? 1 : Math.min(1, Math.max(0, now - from) / 2600);
      draw(part);
      frame = part < 1 ? requestAnimationFrame(tick) : 0;
    };
    tick(from);
  };
  const show = (step: Step) => {
    at = step;
    page.querySelectorAll<HTMLElement>('[data-step]').forEach((el) => { el.hidden = el.dataset.step !== step; });
    page.dataset.at = step;
    page.scrollTo(0, 0);
    $('introTour').hidden = step !== 'try'; $('startLater').hidden = step === 'try';
    if (step === 'try') return run();
    page.querySelector(`[data-step=${step}] .front-way`)!.replaceChildren(...way(!!guide, step).map(({ name, state }) => { const li = document.createElement('li'); li.textContent = name; li.className = state; if (state === 'now') li.ariaCurrent = 'step'; return li; }));
    page.querySelector<HTMLElement>(`[data-step=${step}] h1`)!.focus();
    run();
  };
  /** The steps to the own handwriting, the home screen first if it is still to come. */
  const toOwn = () => { if (guide && installFirst(host.standalone)) { keep('installTold', '1'); show('install'); } else show('own'); };
  const size = () => { if (ready) { cancelAnimationFrame(frame); frame = 0; draw(); } };
  const close = () => { cancelAnimationFrame(frame); removeEventListener('resize', size); page.hidden = true; rest.forEach((el) => { el.inert = false; }); keep('welcomed', '1'); };
  const begin = (how: How, sheet?: File) => { close(); host.begin(how, first ? text.value.trim() : null, sheet); };
  text.oninput = () => { touched = true; size(); };
  text.onfocus = () => { if (!touched) text.select(); }; // typing replaces the example
  addEventListener('resize', size);

  if (guide) {
    $('startInstallTitle').textContent = guide.title;
    $('startInstallWhy').textContent = guide.why + (BETA_HASH ? ' Halte dein Passwort bereit, sie fragt dort noch einmal danach.' : '');
    $('startSteps').innerHTML = guide.steps.map((s) => `<li>${s.replace('[teilen]', SHARE).replace('[plus]', PLUS).replace('[symbol]', APP)}</li>`).join(''); // fixed texts from install.ts
    $('startLink').hidden = !guide.copyLink;
    $('startLink').onclick = () => navigator.clipboard.writeText(location.origin + location.pathname).then(() => host.toast('Link kopiert.'), () => host.toast('Kopieren ging nicht.'));
    keep('installHidden', '1'); $('install').hidden = true; // told here, the hint on the writing page would only repeat it
    $('startInstall').hidden = !offer; $('startSteps').hidden = !!offer;
    $('startInstall').onclick = async () => {
      const mine = offer!; offer = null;
      mine.prompt();
      const yes = (await mine.userChoice).outcome === 'accepted';
      $('startInstall').hidden = true; $('startSteps').hidden = yes; // declined: the way through the menu is still open
      if (yes) $('startInstallWhy').textContent = 'Installiert. Öffne sie jetzt über das neue Symbol auf dem Home-Bildschirm und schreib dort weiter.';
    };
  }
  const { n, time } = host.plan();
  $('startCount').textContent = String(n); $('startTime').textContent = time;
  $('startGo').onclick = () => begin('sample');
  $('startOwn').onclick = () => toOwn();
  $('startLater').onclick = () => (want ? close() : begin('sample'));
  $('startSkip').onclick = () => { if (want === 'notes') begin('notes'); else show('own'); };
  $('start-own').onclick = () => begin('own');
  $('start-notes').onclick = () => begin('notes');
  hochladen($('startFile'), ([file]) => begin('sample', file)); // the worksheet screen shows it, or says which file works
  rest.forEach((el) => { el.inert = true; });
  page.hidden = false;
  if (first) show('try'); else toOwn();
  if (first) {
    const fill = () => $('startSheet').querySelectorAll<SVGPathElement>('.ink path').forEach((p, i) => { p.setAttribute('pathLength', '1'); p.style.animation = 'none'; void p.getBoundingClientRect(); p.style.animation = ''; p.style.animationDelay = `${300 + 45 * i}ms`; });
    void Promise.all([import('./tour'), import('./start-ink')]).then(([{ sheet }, { ANSWERS }]) => { $('startSheet').innerHTML = sheet(ANSWERS).replace(/<g class="tv-spot">.*?<\/g><\/g>/gs, ''); fill(); }, () => {});
    $('startSheet').onclick = fill;
  }
  return { ready: () => { if (!ready) { ready = true; run(); } else if (!frame) draw(); }, close }; // called again when the sample is complete: what stands there is not written anew
}
