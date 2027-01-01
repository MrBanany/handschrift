// First start: try it, put it on the home screen, then choose how to begin. Three steps on one page (index.html #start).
// The home screen comes before the own handwriting: that app has its own storage, letters written in Safari would be missing there.
import { BETA_HASH } from './beta';
import { installGuide } from './install';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const SHARE = '<svg class="share-icon" viewBox="0 0 24 24" role="img" aria-label="Quadrat mit Pfeil nach oben"><path d="M12 15V3.5M8 7l4-3.8L16 7M8.5 10H6v11h12V10h-2.5"/></svg>';
const PLUS = '<svg class="share-icon" viewBox="0 0 24 24" role="img" aria-label="Plus im Quadrat"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
const APP = '<img class="app-icon" src="./icon-192.png" width="34" height="34" alt="" />';
type Step = 'try' | 'install' | 'choose';
interface Host {
  standalone: boolean;
  /** Writes the text on the demo page; part: only the first share of the letters (0–1). False while the sample is not ready. */
  write(canvas: HTMLCanvasElement, text: string, part: number): boolean;
  /** text: what was typed on this page, empty if nothing was. */
  begin(how: 'own' | 'notes' | 'sample', text: string): void;
  toast(msg: string): void;
}

export function openStart(host: Host) {
  const page = $('start'), text = $<HTMLTextAreaElement>('startText'), canvas = $<HTMLCanvasElement>('startPaper');
  const guide = host.standalone ? null : installGuide(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
  const rest = [...document.body.children].filter((el) => el !== page && !['tour', 'toast'].includes(el.id) && el.tagName !== 'SCRIPT') as HTMLElement[];
  let frame = 0, touched = false;

  const show = (step: Step) => {
    page.querySelectorAll<HTMLElement>('[data-step]').forEach((el) => { el.hidden = el.dataset.step !== step; });
    page.dataset.at = step;
    page.scrollTo(0, 0);
    if (step !== 'try') page.querySelector<HTMLElement>(`[data-step=${step}] h1`)!.focus();
  };
  const close = () => { cancelAnimationFrame(frame); page.hidden = true; rest.forEach((el) => { el.inert = false; }); localStorage.setItem('welcomed', '1'); };

  // the page writes itself once, letter by letter; from the first key on it just follows the text
  const full = () => { if (host.write(canvas, text.value, 1)) page.classList.add('ready'); };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let from = 0;
  const run = (now: number) => {
    if (touched || still) return full();
    from ||= now;
    const part = Math.min(1, (now - from) / 3600);
    host.write(canvas, text.value, part);
    page.classList.add('ready');
    if (part < 1) frame = requestAnimationFrame(run);
  };
  text.oninput = () => { touched = true; full(); };
  addEventListener('resize', () => { if (!page.hidden && page.classList.contains('ready')) full(); });

  if (guide) {
    $('startInstallTitle').textContent = guide.title;
    $('startInstallWhy').textContent = guide.why + (BETA_HASH ? ' Halte dein Passwort bereit, sie fragt dort noch einmal danach.' : '');
    $('startSteps').innerHTML = guide.steps.map((s) => `<li>${s.replace('[teilen]', SHARE).replace('[plus]', PLUS).replace('[symbol]', APP)}</li>`).join(''); // fixed texts from install.ts
    $('startLink').hidden = !guide.copyLink;
    $('startLink').onclick = () => navigator.clipboard.writeText(location.origin + location.pathname).then(() => host.toast('Link kopiert.'), () => host.toast('Kopieren ging nicht.'));
    localStorage.setItem('installHidden', '1'); // told here, the hint on the writing page would only repeat it
  }
  $('startGo').onclick = () => show(guide ? 'install' : 'choose');
  $('startSkip').onclick = () => show('choose');
  for (const how of ['own', 'notes', 'sample'] as const) $(`start-${how}`).onclick = () => { close(); host.begin(how, touched ? text.value.trim() : ''); };
  rest.forEach((el) => { el.inert = true; });
  page.hidden = false;
  show('try');
  return { ready: () => { frame = requestAnimationFrame(run); }, close };
}
