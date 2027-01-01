/** "Verlauf": the last sheets, kept on this device only (localStorage "history"). Entries from before 2027 are plain strings. */
export interface Sheet { t: string; at?: number }
export const VERLAUF_MAX = 20;

export function parse(json: string | null): Sheet[] {
  try {
    const a: unknown = JSON.parse(json ?? '[]');
    return Array.isArray(a) ? a.map((x) => (typeof x === 'string' ? { t: x } : x as Sheet)).filter((x) => typeof x?.t === 'string' && !!x.t.trim()) : [];
  } catch { return []; }
}

/** Newest first, every text once, at most VERLAUF_MAX. */
export function add(list: Sheet[], text: string, at: number): Sheet[] {
  const t = text.trim();
  return t ? [{ t, at }, ...list.filter((h) => h.t !== t)].slice(0, VERLAUF_MAX) : list;
}

/** The first line with something to read, without the Markdown signs of an AI answer. */
export const title = (t: string) =>
  (t.split('\n').map((l) => l.replace(/^[#>*\-\s]+|[*_`$]+/g, '').trim()).find(Boolean) ?? 'Ohne Titel').slice(0, 60);

export function when(at: number | undefined, now: number) {
  if (!at) return '';
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} Min.`;
  if (min < 24 * 60) return `vor ${Math.floor(min / 60)} Std.`;
  if (min < 48 * 60) return 'gestern';
  return new Date(at).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
}
