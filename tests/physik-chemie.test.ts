import { describe, expect, it } from 'vitest';
import { clean } from '../src/renderer/clean';
import { figurSpec, figurText, planFigur, type FigurPlan } from '../src/renderer/figur';
import { flat } from '../src/renderer/latex';
import { decodePlot } from '../src/renderer/plot';
import { molecule } from '../src/renderer/structure';

const opts = { width: 180, xh: 2.6, lineH: 8.7, maxRows: 28, measure: (t: string, size: number) => [...t].length * 0.95 * 2.6 * size };
const plan = (spec: string) => planFigur(spec, opts);
const texts = (p: FigurPlan) => p.labels.map((l) => l.text).join(' ');
const say = (t: string) => flat(clean(t, () => true)).replace(/\u0010/g, ' ');

const GOOD = [
  'schaltplan Batterie 9V, Schalter, Lampe, R1=100Ω', 'schaltplan Batterie 4,5V, Amperemeter, parallel(R1=100Ω, R2=200Ω), Voltmeter an R1', 'schaltplan Batterie = 6 V, Schalter S, parallel(Lampe L1, Lampe L2), Voltmeter über Batterie',
  'schaltplan Batterie 12 V, Schalter geschlossen, Amperemeter, Motor, R_1 = 20\\,\\Omega, parallel(reihe(R2=10Ω, R3=30Ω), R4=50Ω), LED', 'schaltplan Netzgerät 12V, Sicherung, Kondensator C=10µF, Spule, Diode, Potentiometer',
  'schaltplan Batterie, R1 || R2 || R3, Lampe', 'schaltplan R1=100Ω, parallel(R2, R3)', 'schaltplan Batterie, Lampe', 'schaltplan Batterie -> Schalter -> Lampe 1 -> Lampe 2', 'schaltplan U0=12V, R1=1kΩ, R_ges=?', 'schaltplan Lampe, Batterie 9 Volt'.replace(' Volt', 'V'),
  'kräfte F_G=50N unten, F_N=50N oben, F_Z=30N rechts, F_R=10N links', 'kräfte schiefe Ebene 30°, F_G, F_N, F_H, F_R', 'kräfte schiefe Ebene 20°, F_G=100N, F_N=94N, F_H=34N', 'kräfte Punkt, F1=3N rechts, F2=4N oben, F_res=5N 53°', 'kräfte schiefe Ebene 45°, F_G, F_N, F_H', 'kräfte F_G, F_N',
];
describe('physics sketches', () => {
  it.each(GOOD)('%s', (spec) => {
    const p = plan(spec)!;
    expect(p).not.toBeNull();
    expect(p.width).toBeLessThanOrEqual(opts.width);
    const all = [...p.edges, ...p.ticks, ...p.axes];
    expect(all.flat(2).every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
    const boxes = p.labels.map((l) => [l.x, l.y - 2.6 * l.size, l.x + opts.measure(l.text, l.size), l.y]);
    boxes.forEach(([x0, y0, x1, y1], i) => {
      for (const [a, b] of all) for (let t = 0; t <= 20; t++) { const x = a[0] + ((b[0] - a[0]) * t) / 20, y = a[1] + ((b[1] - a[1]) * t) / 20; expect(x > x0 && x < x1 && y > y0 && y < y1, p.labels[i].text).toBe(false); }
      for (const d of boxes.slice(i + 1)) expect(x0 < d[2] && d[0] < x1 && y0 < d[3] && d[1] < y1, p.labels[i].text).toBe(false);
    });
  });
  it.each(GOOD)('%s: also in a wide handwriting on squared paper', (spec) => {
    expect(planFigur(spec, { ...opts, xh: 3.5, measure: (t, size) => [...t].length * 1.3 * 3.5 * size })).not.toBeNull();
  });
  it('keeps names and values', () => {
    expect(texts(plan('schaltplan Batterie, Lampe 1, Lampe 2, Voltmeter an Lampe 2')!)).toBe('Batterie Lampe 2 V Lampe 1');
    expect(texts(plan(GOOD[1])!)).toBe('4,5 V A R₁ = 100 Ω V R₂ = 200 Ω');
    expect(texts(plan('schaltplan Batterie, Lampe')!)).toBe('Batterie Lampe');
  });
  it('what it does not understand is written in words, never as code', () => {
    for (const bad of ['schaltplan Batterie, Toaster, Lampe', 'schaltplan', 'schaltplan Batterie', 'schaltplan Batterie, parallel(R1, R2', 'schaltplan Batterie, Lampe, Voltmeter an R7', 'kräfte', 'kräfte F_X', 'kräfte schiefe Ebene 89°, F_G', 'kräfte F_G=viel unten']) expect(plan(bad), bad).toBeNull();
    expect(figurText('schaltplan Batterie, Toaster=5\\,\\Omega')).toBe('Schaltplan: Batterie, Toaster = 5 Ω');
    const line = clean('a)\n[[Schaltplan: Batterie, Lampe]]\nb)', () => true).split('\n')[1];
    expect(figurSpec(decodePlot(line)!)).toBe('Schaltplan Batterie, Lampe');
  });
});

describe('formulas of physics and chemistry', () => {
  it('nuclides in every spelling', () => {
    for (const t of ['$^{238}_{92}\\mathrm{U}$', '${}^{238}_{92}\\text{U}$', '$_{92}^{238}U$', '$\\ce{^{238}_{92}U}$', '²³⁸₉₂U', '$\\mathrm{^{238}_{92}U}$']) expect(say(t), t).toBe('²³⁸₉₂U');
    expect(say('$3\\,^{1}_{0}n + \\,^{0}_{-1}e^-$')).toBe('3 ¹₀n + ⁰₋₁e⁻');
    expect(say('${}^{14}\\text{C}$')).toBe('¹⁴C');
    expect(say('$x^2_1$ $10^2$')).toBe('x₁² 10²'); // numbers behind a letter stay there
  });
  it('ions, states, conditions, crystal water', () => {
    expect(say('$\\text{SO}^{2-}_4 + \\text{H}^+_{(aq)}$')).toBe('SO₄²⁻ + H⁺(aq)');
    expect(say('$\\ce{CuSO4 * 5H2O}$')).toBe('CuSO₄ · 5H₂O');
    expect(say('$E^0_{\\text{Anode}}$')).toMatch(/^E\S+⁰$/);
    expect(clean('$\\ce{N2 <=>[Fe][450 °C] NH3}$', () => true)).toBe('N₂ \u001bFe,\u0010450\u0010°C\u001c⇌ NH₃');
    expect(say('$\\overset{+1}{\\text{H}}_2 \\overset{-2}{\\text{O}}$')).not.toMatch(/₂ /);
  });
  it('number systems and logic', () => {
    expect(say('$1011_2 = 11_{10}$, 1_000, 2024_01.pdf')).toBe('1011₂ = 11₁₀, 1_000, 2024_01.pdf');
    expect(say('$\\neg A \\oplus B$')).toBe('¬A ⊕ B');
  });
  it('[ … ] that lost its backslashes', () => {
    expect(say('Also:\n[\nE = \\frac{1}{2} m\n]\nFertig')).not.toMatch(/[[\]]/);
    expect(say('[\nApfel,\nBirne\n]')).toContain('[');
  });
});

it('draws chains straight, with right angles, no two atoms on one spot', () => {
  for (const name of ['Ethanol', 'Methan', 'Butan', 'Essigsäure', 'Propan-2-ol', 'Glycin', 'Milchsäure', 'Essigsäureethylester', 'Glycerin', 'Chloroform']) {
    const m = molecule(name)!;
    for (const b of m.bonds) expect(Math.min(Math.abs(m.atoms[b.a].x - m.atoms[b.b].x), Math.abs(m.atoms[b.a].y - m.atoms[b.b].y)), name).toBeLessThan(1e-9);
    m.atoms.forEach((a, i) => m.atoms.slice(i + 1).forEach((c) => expect(Math.hypot(a.x - c.x, a.y - c.y), name).toBeGreaterThan(0.9)));
  }
  expect(molecule('Ethen')!.atoms.length).toBe(6); // a double bond keeps its angles
});
