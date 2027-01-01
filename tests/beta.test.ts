import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { BETA_HASH, hashOf } from '../src/beta';

it('App und scripts/beta-passwort.mjs bilden denselben Hash; Groß/klein und Leerzeichen am Rand sind egal', async () => {
  const h = createHash('sha256').update('handschrift:lasso').digest('hex');
  expect(await hashOf(' Lasso ')).toBe(h);
  expect(readFileSync('scripts/beta-passwort.mjs', 'utf8')).toContain("update(`handschrift:${pw}`)");
  expect(BETA_HASH).toMatch(/^([0-9a-f]{64})?$/);
});
