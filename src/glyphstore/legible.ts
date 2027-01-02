import { components } from '../segmentation/analyze';
import { isDerived } from '../scan/derive';
import type { Variant } from './types';

/** Marks that have to stand apart for a sign to be read at all: two dots on ä, one on i, the dot of ! and ?. */
const PARTS: [string, number][] = [['äöüÄÖÜ', 3], ['ij!?:;="', 2]];
const need = new Map(PARTS.flatMap(([keys, n]) => [...keys].map((k): [string, number] => [k, n])));

/** Certainly hard to read: a dot or stroke of the sign is missing, or runs into another (ä with one line above it). Nothing is guessed about shapes. */
export function unclear(v: Variant): boolean {
  const n = need.get(v.key);
  if (!n) return false;
  const { comps } = components(v.alpha.map((a) => +(a >= 100)), v.w, v.h);
  return comps.filter((c) => c.size > 4).length < n;
}

/** Without the samples that are hard to read, as long as two better ones of the sign are left: the writing itself stays stored. */
export function readable(all: Variant[]): Variant[] {
  const bad = new Set(all.filter(unclear)), good = new Map<string, number>();
  for (const v of all) if (!bad.has(v)) good.set(v.key, (good.get(v.key) ?? 0) + 1);
  return bad.size ? all.filter((v) => !bad.has(v) || (good.get(v.key) ?? 0) < 2) : all;
}

/** Signs of which every written sample is hard to read: worth writing again. */
export function hardToRead(raw: Variant[]): string[] {
  const own = raw.filter((v) => need.has(v.key) && !isDerived(v));
  return [...new Set(own.map((v) => v.key))].filter((k) => own.every((v) => v.key !== k || unclear(v)));
}
