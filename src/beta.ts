// Early access: with a BETA_HASH the app asks for a password first. Empty = no password, the app opens as always.
// Set it with: node scripts/beta-passwort.mjs
// shortcut: this runs in the browser and the repository is public, so it only keeps passers-by out; real protection needs a server.
export const BETA_HASH = '';

export async function hashOf(password: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`handschrift:${password.trim().toLowerCase()}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const KEY = 'beta';
/** Resolves once the app may open. Who already used the app on this device gets in without a password. */
export async function betaGate(hash = BETA_HASH): Promise<void> {
  const box = document.getElementById('beta')!;
  const ok = async (pw: string) => { const yes = (await hashOf(pw)) === hash; if (yes) localStorage.setItem(KEY, hash); return yes; };
  const linked = /^#beta=(.+)$/.exec(location.hash)?.[1]; // a link that brings the password along
  if (linked) history.replaceState(null, '', location.pathname + location.search);
  if (!hash || localStorage.getItem(KEY) === hash || localStorage.getItem('welcomed') || localStorage.getItem('set')) return;
  let word = linked ?? '';
  try { word = decodeURIComponent(word); } catch { /* a stray % in the link: taken as it is */ }
  if (word && await ok(word)) return;
  const input = box.querySelector('input')!, no = box.querySelector<HTMLElement>('.warn')!;
  const rest = [...document.body.children].filter((el) => el !== box && el.tagName !== 'SCRIPT') as HTMLElement[];
  rest.forEach((el) => { el.inert = true; });
  box.hidden = false;
  await new Promise<void>((open) => {
    box.querySelector('form')!.onsubmit = async (e) => {
      e.preventDefault();
      if (await ok(input.value)) return open();
      no.hidden = false;
      input.select();
    };
    input.oninput = () => { no.hidden = true; };
  });
  box.hidden = true;
  rest.forEach((el) => { el.inert = false; });
}
