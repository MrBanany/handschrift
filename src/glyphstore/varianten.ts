import { MORE, isDerived } from '../scan/derive';
import { better, hand } from './grow';
import { unclear } from './legible';
import type { Variant } from './types';

// Further samples of letters that were written only once or twice, made without being asked. What was done is remembered per handwriting
// (`more:<set>`): a letter gets them once, so what the user deletes stays away.

/** Per letter: the sample its variants were made from. 0: the user deleted them all, nothing is made any more. */
export type Done = Record<string, number> | 0;
export const readDone = (text: string | null): Done => { try { const v = JSON.parse(text ?? '{}'); return v === 0 || (v && typeof v === 'object') ? v : {}; } catch { return {}; } };

const ENOUGH = 3, LETTER = /^[a-zäöüßA-ZÄÖÜ0-9]$/u;
const mark = (v: Variant) => v.alpha.reduce((h, a) => (Math.imul(h, 31) + a) | 0, v.w);

/** What is to be done: letters with one or two written samples that were not served yet, or whose sample was written anew since (gone: its old variants). n 0: they have some already, that is only noted. */
export function wanting(raw: Variant[], done: Done): { bases: Variant[]; n: number; gone: string[] }[] {
  if (done === 0) return [];
  const by = new Map<string, Variant[]>();
  for (const v of raw) if (LETTER.test(v.key)) by.set(v.key, [...(by.get(v.key) ?? []), v]);
  return [...by].flatMap(([key, all]) => {
    const own = all.filter((v) => !isDerived(v)), more = all.filter((v) => v.src.startsWith(MORE)).map((v) => v.src), was = done[key], bases = own.filter((v) => !unclear(v));
    if (!bases.length || own.length >= ENOUGH || (was !== undefined && own.some((v) => mark(v) === was))) return [];
    if (was === undefined && more.length) return [{ bases, n: 0, gone: [] }];
    return [{ bases, n: ENOUGH - own.length, gone: Array.from({ length: ENOUGH - 1 }, (_, i) => `${MORE}${key}:${i}`) }];
  });
}

/** Makes them one at a time; before each, `rest` waits for a quiet moment and says whether to go on. null: stopped, nothing is to be stored. */
export async function makeMore(raw: Variant[], done: Done, rest: () => Promise<boolean>): Promise<{ add: Variant[]; gone: string[]; done: Done } | null> {
  const todo = wanting(raw, done), add: Variant[] = [], now = { ...(done || {}) };
  if (!todo.length) return null;
  const h = hand(raw.filter((v) => !isDerived(v)));
  for (const { bases, n } of todo) {
    for (let i = 0; i < n; i++) for (const base of bases) {
      if (!(await rest())) return null;
      const v = better(base, i, h);
      if (v) { add.push(v); break; } // else from the other sample, or none: only good ones are kept
    }
    now[bases[0].key] = mark(bases[0]);
  }
  return { add, gone: todo.flatMap((t) => t.gone), done: now };
}
