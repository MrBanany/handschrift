/** Longest text taken from a link or the clipboard: about ten written pages, far below what a URL can carry. */
export const TEXT_MAX = 20_000;

/**
 * Text handed over in the address by a link or an iOS shortcut: `#text=…` (stays on the device) or `?text=…`.
 * Returns the text (null if there is none) and the address without it, so a reload does not bring it back.
 */
export function takeText(href: string) {
  const url = new URL(href), hash = new URLSearchParams(url.hash.slice(1));
  const text = hash.get('text') ?? url.searchParams.get('text');
  url.searchParams.delete('text');
  if (hash.has('text')) { hash.delete('text'); url.hash = hash.toString(); } // any other #anchor stays as it is
  return { text: text === null ? null : text.slice(0, TEXT_MAX), rest: url.href };
}

/** link: only the address of a chat came, not the answer itself. */
export interface Shared { text: string; link: boolean; files: File[] }
const CHAT = /^[^\n]*https?:\/\/(?:chatgpt\.com|chat\.openai\.com|gemini\.google\.com|g\.co\/gemini|claude\.ai|copilot\.microsoft\.com)\/\S*$/;

/** What an Android app shared with this one. Apps put the text where they like, mostly into "text". */
export function readShared(form: FormData): Shared {
  const text = ['text', 'title', 'url'].map((n) => String(form.get(n) ?? '').trim()).find(Boolean) ?? '';
  return {
    text: text.replace(/^"([\s\S]+)"\s+https?:\/\/\S+$/, '$1'), // Chrome shares marked text in quotes, with the page's address behind it
    link: /^https?:\/\/\S+$/.test(text) || CHAT.test(text),
    files: form.getAll('blatt').filter((f): f is File => f instanceof File && f.size > 0),
  };
}

/** Fetches what public/sw.js has put down, once. Undefined: this start did not come from the share menu. */
export async function takeShared(): Promise<Shared | undefined> {
  const url = new URL(location.href);
  if (!url.searchParams.has('geteilt')) return;
  url.searchParams.delete('geteilt');
  window.history.replaceState(null, '', url.href); // a reload must not bring it back
  const none: Shared = { text: '', link: false, files: [] };
  try {
    const kept = await caches.match('./teilen-wartet');
    return kept ? readShared(await kept.formData()) : none;
  } catch { return none; } finally { await caches.delete('teilen-wartet').catch(() => {}); }
}

/** What the AI read on pages of handwriting (src/scan/prompt.ts). Its lines look like a worksheet's answers. */
export const isScanAnswer = (t: string) => /^\W*SEITE \d+\W*$/m.test(t) && /^\s*\**\d{1,3}\**\| /m.test(t) && !/^\W*ARBEITSBLATT \d+\W*$/m.test(t);
/** An answer in the worksheet's format (src/sheet/prompt.ts), not just a text with numbers in it. */
export const isSheetAnswer = (t: string) => /^\W*ARBEITSBLATT \d+\W*$/m.test(t) || /^\s*\**\d{1,3}\**\| /m.test(t) || /^\W*KEIN BILD\W*$/.test(t);
