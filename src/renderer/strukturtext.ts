// A structural formula that the chatbot "drew" with letters and lines on several rows of text -> [[SMILES voll]], drawn by structure.ts.
// As plain handwriting it falls apart, because its letters are not equally wide.
const VALENCE: Record<string, number> = { __proto__: null as never, C: 4, N: 3, O: 2, S: 2, F: 1, Cl: 1, Br: 1, I: 1, H: 1 };
const ATOM = 'COOH|CHO|(?:H[23]?)?(?:Cl|Br|[CNOSFI])(?:H[234]?)?|H', BOND = '[–—−\\-=≡#─═]+';
const PARTS = new RegExp(`${ATOM}|${BOND}| `, 'g'), STROKES = /^[ |│‖/\\]*[|│‖/\\][ |│‖/\\]*$/;
interface Atom { row: number; from: number; at: number; to: number; el: string; h: number; bonds: { to: Atom; order: number }[] }

/** The SMILES of one drawing, null if anything about it is unclear: then the text stays as it is. */
function smiles(rows: string[]): string | null {
  const atoms: Atom[] = [];
  const join = (a: Atom | undefined, b: Atom | undefined, order: number) => { if (!a || !b) return false; a.bonds.push({ to: b, order }); b.bonds.push({ to: a, order }); return true; };
  rows.forEach((r, row) => {
    if (STROKES.test(r)) return;
    let last: Atom | undefined, order = 0;
    for (const m of r.matchAll(new RegExp(`(${ATOM})|(${BOND})`, 'g'))) {
      if (m[2]) { order = /[=═]/.test(m[2]) ? 2 : /[≡#]/.test(m[2]) ? 3 : 1; continue; }
      const acid = m[1] === 'COOH', g = /^(?:H([23]?))?(C|N|O|S|F|Cl|Br|I)(?:H([234]?))?$/.exec(m[1]), el = acid || m[1] === 'CHO' ? 'C' : g ? g[2] : 'H';
      const a: Atom = { row, from: m.index, at: m.index + Math.max(0, m[1].indexOf(el)), to: m.index + m[1].length - 1, el, bonds: [],
        h: m[1] === 'CHO' ? 1 : g ? (/^H/.test(m[1]) ? +g[1] || 1 : 0) + (/H\d?$/.test(m[1]) ? +g[3] || 1 : 0) : 0 };
      atoms.push(a);
      const extra = (h: number): Atom => { const o: Atom = { row: -1, from: 0, at: 0, to: 0, el: 'O', h, bonds: [] }; atoms.push(o); return o; };
      if (acid || m[1] === 'CHO') join(a, extra(0), 2);
      if (acid) join(a, extra(1), 1);
      if (order) join(last, a, order);
      last = a; order = 0;
    }
  });
  const near = (row: number, x: number) => atoms.filter((a) => a.row === row && x >= a.from - 1 && x <= a.to + 1).sort((a, b) => Math.abs(a.at - x) - Math.abs(b.at - x))[0];
  for (const [row, r] of rows.entries()) if (STROKES.test(r)) for (const m of r.matchAll(/[|│]{1,2}|‖|\/{1,2}|\\{1,2}/g)) {
    const lean = m[0][0] === '/' ? 1 : m[0][0] === '\\' ? -1 : 0, x = m.index + (m[0].length - 1) / 2;
    if (!join(near(row - 1, x + lean), near(row + 1, x - lean), m[0].length > 1 || m[0] === '‖' ? 2 : 1)) return null;
  }
  // every atom has all its bonds and all hang together without a ring: only then is the drawing read right
  if (atoms.some((a) => a.bonds.reduce((s, b) => s + b.order, a.h) !== VALENCE[a.el])) return null;
  const heavy = atoms.filter((a) => a.el !== 'H'), seen = new Set<Atom>();
  const write = (a: Atom, from?: Atom): string => {
    seen.add(a);
    const next = a.bonds.filter((b) => b.to !== from && b.to.el !== 'H').map((b) => (seen.has(b.to) ? '!' : ['', '', '=', '#'][b.order] + write(b.to, a)));
    return a.el + next.map((x, i) => (i < next.length - 1 ? `(${x})` : x)).join('');
  };
  const out = heavy.length > 1 || heavy[0]?.el === 'C' ? write(heavy.find((a) => a.el === 'C' && a.bonds.filter((b) => b.to.el !== 'H').length < 2) ?? heavy[0]) : '!';
  return out.includes('!') || seen.size < heavy.length ? null : out;
}

/** Replaces every such drawing in the text. */
export function strukturtext(text: string): string {
  if (!/^[ |│‖/\\]*[|│‖/\\][ |│‖/\\]*$/m.test(text)) return text;
  const out: string[] = [];
  let run: string[] = [];
  const end = () => {
    const s = run.length > 2 && run.some((r) => STROKES.test(r)) ? smiles(run.map((r) => r.replace(/[₂₃₄]/g, (c) => '234'['₂₃₄'.indexOf(c)]))) : null;
    out.push(...(s ? [`[[${s} voll]]`] : run));
    run = [];
  };
  for (const l of text.split('\n')) {
    if (l.trim() && l.length < 90 && (STROKES.test(l) || !l.replace(/[₂₃₄]/g, (c) => '234'['₂₃₄'.indexOf(c)]).replace(PARTS, ''))) run.push(l);
    else { end(); out.push(l); }
  }
  end();
  return out.join('\n');
}
