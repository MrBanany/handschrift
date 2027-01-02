// Maths typed without LaTeX, as chatbots give it in plain text: 2*3, sqrt(50), x >= -3, F1 · a1 -> the signs a pupil writes.
import { isProgram } from './steps';

/** One letter and a number count as x₁, t₁ when they are calculated with: "t1 = 3 s", or x1 and x2 are both there. Not A B C: those are cells and points. */
function indices(t: string): string {
  const seen = new Map<string, Set<string>>(), used = new Set<string>(), sure = new Set<string>();
  for (const m of t.matchAll(/(?<![\p{L}\p{N}_^\\.,/-])([D-Za-z])(\d)(?![\p{L}\p{N}_^])/gu)) {
    (seen.get(m[1]) ?? seen.set(m[1], new Set()).get(m[1])!).add(m[2]);
    const next = t.slice(m.index + 2, m.index + 6);
    if (/^ ?[=≈·*]/.test(next)) used.add(m[1]);
    if (/^ ?[=≈] ?[-+√(\d]/.test(next)) sure.add(m[1]);
  }
  const ok = (l: string) => sure.has(l) || (used.has(l) && seen.get(l)!.has('1') && seen.get(l)!.has('2'));
  if (![...seen.keys()].some(ok)) return t;
  return t.replace(/(?<![\p{L}_^\\.,-]|\p{L}\d)([D-Za-z])(\d)(?![\p{L}\p{N}_^])/gu, (m, l: string, d: string) => (ok(l) ? `${l}_${d}` : m));
}

const CATION = '(?:(?:Mg|Ca|Ba|Sr|Fe|Cu|Zn|Pb|Al|Mn|Sn|Ni|Co|Cr|Hg)[1-4]|Li|Na|Ag|Cu|NH4|H3O|K|H)\\+', ANION = '(?:(?:SO4|SO3|CO3|PO4|HPO4|Cr2O7|O|S)[23]|NO3|NO2|MnO4|HCO3|HSO4|ClO4|CH3COO|OH|CN|Cl|Br|F|I)-';
const ION = new RegExp(`(?<![\\p{L}\\p{N}_^\\\\])(\\d*)(${CATION}|${ANION})(?![\\p{L}\\p{N}])`, 'gu');
/** Ions whose raised signs got lost on the way: Fe2+, SO42-, Na+ -> Fe^{2+} … Only in a text about ions: "K+" and "F-" may be anything else. */
function ions(t: string): string {
  if (!/\bIon|-Ion|Elektron|Oxidation|Reduktion|[→⇌]|->|<=>/.test(t)) return t;
  return t.split('\n').map((l) => (/\\ce|\^/.test(l) ? l : l.replace(ION, (_, n: string, f: string) => {
    const [, name, charge, sign] = /^((?:SO4|SO3|CO3|PO4|HPO4|Cr2O7|NH4|H3O|NO3|NO2|MnO4|HCO3|HSO4|ClO4|CH3COO)|[A-Za-z]+)(\d?)([+-])$/.exec(f)!;
    return `${n}${name.replace(/\d/g, '_{$&}')}^{${charge}${sign}}`;
  }).replace(/(?<![\p{L}\p{N}])(\d*[ ]?)e-(?![\p{L}\p{N}])/gu, '$1e^{-}'))).join('\n');
}

/** Program code keeps its signs: a text with a line of it is left alone. */
export function typed(text: string): string {
  if (/\bSELECT\b/.test(text) || text.split('\n').some(isProgram)) return text;
  return ions(indices(text.replace(/(?<![\p{L}.\\])sqrt(?=\()/gu, '√')
    .replace(/(?<![<=-])<=(?![>=])/g, '≤').replace(/(?<![-=>])>=(?!=)/g, '≥').replace(/(?<=\S) != (?=\S)/g, ' ≠ ').replace(/(?<=[\p{L}\d)] )\+\/?-(?= ?[\d√(\p{L}])/gu, '±')
    .replace(/(?<![\p{L}\p{N}])([xzt])_?1([,/])2(?= ?=)/gu, '$1_{1$22}') // x1,2 = …, x_1/2 = …
    // S(2 | -3): with its spaces the bar would count as the one of "| -3", a step
    .replace(/(?<=\p{Lu}[₀-₉'′]*)\([^()\n]*(?:\||\\mid(?![a-z])) ?[+\-−–][^()\n]*\)/gu, (m) => m.replace(/ ?(?:\||\\mid(?![a-z])) ?/g, '|'))
    // ℝ\{0}, A \ B: without the numbers taken out it would say something else
    .replace(/(?<=[ℝℕℤℚR]) ?\\ ?(?=\{[^{}\n]*(?<!\\)\})/g, ' ∖ ').replace(/(?<=(?<![\p{L}\\])\p{Lu} )\\(?= \p{Lu}(?!\p{L}))/gu, '∖')
    // before the rule for italics, which would take the stars of (x-1)*(x+1)*2 away
    .replace(/(?<=[\d)²³])\\?\*(?=-?\d|[(√]|\p{L}(?!\p{L}|\*(?![\p{L}\d(])))|(?<=(?:^|[^\p{L}*]|[\d)\p{L}]\*)\p{L})\*(?=\d|\p{L}(?![\p{L}*]))/gmu, '·')
    .replace(/(?<=[\p{L}\d)²³}$]) \\?\* (?=[\p{L}\d(√$\\])/gu, ' · ')));
}
