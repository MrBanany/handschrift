// Sets the early-access password: node scripts/beta-passwort.mjs   (empty input switches it off). Only its hash is stored.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
const file = new URL('../src/beta.ts', import.meta.url);
const rl = createInterface({ input: process.stdin, output: process.stdout });
const pw = (await rl.question('Neues Beta-Passwort (leer = aus): ')).trim().toLowerCase();
rl.close();
const hash = pw && createHash('sha256').update(`handschrift:${pw}`).digest('hex');
const src = readFileSync(file, 'utf8');
writeFileSync(file, src.replace(/BETA_HASH = '[^']*'/, `BETA_HASH = '${hash}'`));
console.log(pw ? 'Passwort ist gesetzt. Es gilt, sobald die App neu veröffentlicht ist.' : 'Passwort ist aus.');
