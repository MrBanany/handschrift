import { expect, it } from 'vitest';
import { AI_PROMPT } from '../src/prompt';
import { clean as cleanFor } from '../src/renderer/clean';
import { EMPH } from '../src/renderer/markers';
import { decodePlot, parsePlot } from '../src/renderer/plot';
import { KURVE_OHNE_CODEBLOCK, PHYSIK_CODEBLOCK } from './ki-vorgabe';

const clean = (t: string) => cleanFor(t, () => true);

it('die Vorgabe verlangt einen Codeblock und verbietet ihn nicht', () => {
  expect(AI_PROMPT).toContain('in genau einem Codeblock');
  expect(AI_PROMPT).not.toMatch(/Nie:.*Codebl|faul/);
});
it('echte Antwort im Codeblock: nichts vom Zaun, alle drei Ergebnisse doppelt unterstrichen', () => {
  const out = clean(PHYSIK_CODEBLOCK);
  expect(out).not.toMatch(/`|\$|\\|^text/m);
  expect(out.split(EMPH[0] + EMPH[0])).toHaveLength(4);
  for (const r of ['-4', '-4800', '50']) expect(out).toContain(`= ${r}`);
});
it('echter Graph aus der Antwort wird gezeichnet', () => {
  const spec = clean(KURVE_OHNE_CODEBLOCK).split('\n').map(decodePlot).find((s) => s !== null)!;
  expect(parsePlot(spec)).not.toBeNull();
});
