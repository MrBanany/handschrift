/** The look of the sheet per school subject: the chosen subject remembers whatever is set while it is on. "andere" is how the app always was. */
export const LOOK = ['hasty', 'xh', 'lineH', 'margin', 'weight', 'ink', 'headInk', 'markInk', 'background', 'rand', 'page'] as const;
export type Look = Record<(typeof LOOK)[number], string>;
export type Looks = Record<string, Look>;

/** What a subject starts with; the rest (size, format …) is taken over from the sheet on show. */
export const START: Record<string, { name: string; ink: string; background: string; says: string }> = {
  mathe: { name: 'Mathe', ink: '#1f4fbf', background: 'grid', says: 'kariert, blau' },
  deutsch: { name: 'Deutsch', ink: '#151515', background: 'lined', says: 'liniert, schwarz' },
  englisch: { name: 'Englisch', ink: '#1c2340', background: 'lined', says: 'liniert, dunkelblau' },
};

/** Leaving `from` with the look `now` for `to`: what is stored then, and what to show (fresh: chosen for the first time). */
export function change(looks: Looks, from: string, to: string, now: Look): { looks: Looks; look: Look; fresh: boolean } {
  const all = { ...looks, [from]: now }, { ink, background } = START[to] ?? now;
  return { looks: all, look: all[to] ?? { ...now, ink, background }, fresh: !all[to] && to in START };
}
