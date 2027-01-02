// Keyboard and screen reader: one place for what every dialog needs, and for which choice is on.
// Works from `hidden` and the class `on`, so the code that opens dialogs or switches buttons needs to know nothing of it.

/** Dialogs that Escape closes, and the button that does it. The notes, the worksheet and the tour have their own. */
const CLOSE: Record<string, string> = { review: 'reviewClose', settings: 'settingsClose', swap: 'swapClose', setup: 'setupClose', howto: 'howtoClose', ask: 'askNo', pencil: 'pencilClose', pencilFew: 'pencilFewOn', pencilEnd: 'pencilEndBack' };
/** For the back button, which has to know all of them. */
const BACK: Record<string, string> = { ...CLOSE, scan: 'scanClose', tour: 'tourClose' };
const OPENER = 'button, a, summary, [role=button]';

type Open = { el: HTMLElement; from: HTMLElement | null; off: HTMLElement[] };
const stack: Open[] = [];
/** The back button closes what is open instead of leaving the app: one entry in the history stands for "something is open". */
const OPEN = 'offen';
let leaving = false; // our own history.back() is on its way
function guard() {
  if (stack.length && history.state !== OPEN) {
    history.scrollRestoration = 'manual'; // going back must not move the page
    history.pushState(OPEN, '');
  } else if (!stack.length && history.state === OPEN && !leaving) { leaving = true; history.back(); }
}
function wentBack() {
  history.scrollRestoration = 'auto';
  if (leaving) { leaving = false; return guard(); } // closed by its own button; something else may be open by now
  const close = BACK[stack[stack.length - 1]?.el.id];
  if (!close) return;
  document.getElementById(close)!.click();
  setTimeout(guard); // it may ask first, or lie on top of another one
}
let used: HTMLElement | null = null; // the last button used: Safari does not focus a button that is tapped

function changed() {
  const open = [...document.querySelectorAll<HTMLElement>('.overlay:not([hidden]), .pencil:not([hidden])')];
  const gone = stack.filter((o) => !open.includes(o.el)), come = open.filter((el) => !stack.some((o) => o.el === el));
  if (!gone.length && !come.length) return;
  for (const o of gone.reverse()) {
    stack.splice(stack.indexOf(o), 1);
    o.off.forEach((el) => { el.inert = false; });
  }
  const back = gone[gone.length - 1]?.from, now = document.activeElement; // may still be the button in the dialog that just closed
  if (!come.length && back?.isConnected && back.getClientRects().length && (!now || now === document.body || !now.getClientRects().length)) back.focus({ preventScroll: true });
  for (const el of come) {
    const off: HTMLElement[] = [];
    el.inert = false; // the dialog below had switched it off with the rest of the page
    for (let at = el; at !== document.body && at.parentElement; at = at.parentElement) for (const other of at.parentElement.children) {
      if (other === at || other.id === 'toast' || !(other instanceof HTMLElement) || other.inert) continue; // messages are still read out; what someone else switched off stays theirs
      other.inert = true; off.push(other);
    }
    stack.push({ el, from: used, off });
    if (el.contains(document.activeElement)) continue;
    const box = el.matches('[role=dialog]') ? el : el.querySelector<HTMLElement>('[role=dialog]') ?? el;
    box.tabIndex = -1;
    box.focus({ preventScroll: true });
  }
  guard();
}

/** Which one of a group is on is only a colour: say it as well. */
const press = (b: Element) => {
  const on = b.classList.contains('on');
  if (b.closest('.tabbar')) { if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); } else b.setAttribute('aria-pressed', String(on));
};

export function setupAccess() {
  for (const row of document.querySelectorAll('.field > .seg, .field > .swatches')) { row.setAttribute('role', 'group'); row.setAttribute('aria-label', row.previousElementSibling!.textContent!); }
  const seen = new MutationObserver((all) => all.forEach((m) => { if ((m.target as Element).matches('button')) press(m.target as Element); }));
  for (const group of document.querySelectorAll('.seg, .swatches, .tabbar')) {
    group.querySelectorAll('button').forEach(press);
    seen.observe(group, { subtree: true, attributeFilter: ['class'] });
  }
  addEventListener('popstate', wentBack);
  addEventListener('click', (e) => { used = (e.target as Element).closest<HTMLElement>(OPENER); }, true);
  new MutationObserver(changed).observe(document.body, { subtree: true, childList: true, attributeFilter: ['hidden'] });
  addEventListener('keydown', (e) => {
    const at = e.target as HTMLElement;
    if (at.matches?.('[role=button]') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); at.click(); }
    const close = e.key === 'Escape' && !e.isComposing && CLOSE[stack[stack.length - 1]?.el.id];
    if (close) document.getElementById(close)!.click();
  });
}
