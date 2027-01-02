import { fileName } from './export/name';
/** "Verlauf": the last sheets, kept on this device only (localStorage "history"). Entries from before 2027 are plain strings. */
export interface Sheet { t: string; at?: number; link?: boolean }
export const VERLAUF_MAX = 20;
/** Texts that came with a link and were never used: only the last few, or a foreign page could push the user's own sheets out. */
export const LINK_MAX = 3;

export function parse(json: string | null): Sheet[] {
  try {
    const a: unknown = JSON.parse(json ?? '[]');
    return Array.isArray(a) ? a.map((x) => (typeof x === 'string' ? { t: x } : x as Sheet)).filter((x) => typeof x?.t === 'string' && !!x.t.trim()) : [];
  } catch { return []; }
}

/** Newest first, every text once, at most VERLAUF_MAX. */
export function add(list: Sheet[], text: string, at: number, link = false): Sheet[] {
  const t = text.trim(), old = list.find((h) => h.t === t);
  if (!t) return list;
  let links = 0;
  return [{ t, at, ...(link && (!old || old.link) && { link }) }, ...list.filter((h) => h !== old && h.t !== t)].filter((h) => !h.link || ++links <= LINK_MAX).slice(0, VERLAUF_MAX);
}

/** What the list calls a text: the same rule as for its file, see export/name.ts. */
export const title = (t: string, at?: number) => {
  const name = fileName(t, undefined, at ? new Date(at) : undefined);
  if (!/(?:^| )\d+\.\d+$/.test(name)) return name;
  // only subject or date: in the list the first line says more
  return (t.split('\n').map((l) => l.replace(/^[#>*\-\s]+|[*_`$]+/g, '').trim()).find(Boolean) ?? 'Ohne Titel').slice(0, 60);
};

export function when(at: number | undefined, now: number) {
  if (!at) return '';
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} Min.`;
  if (min < 24 * 60) return `vor ${Math.floor(min / 60)} Std.`;
  if (min < 48 * 60) return 'gestern';
  return new Date(at).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
}

/** Stores the list; where the storage is full the oldest sheets go until the rest fits. Returns what is stored. */
export function trim(list: Sheet[], store: (json: string) => boolean): Sheet[] {
  while (!store(JSON.stringify(list)) && list.length) list = list.slice(0, -1);
  return list;
}
