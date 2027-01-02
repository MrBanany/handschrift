import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// main.ts needs the whole page: what went wrong there between two parts is held on to in its source. Scans after a restart: befunde.test.ts.
const src = (f: string) => readFileSync(`src/${f}`, 'utf8');

it('automatische Varianten warten, solange eine fertige Datei auf den zweiten Tipp wartet', () => {
  expect(src('main.ts')).toMatch(/my === moreNo && \(making \|\| ready \|\| packed \|\|/);
});
