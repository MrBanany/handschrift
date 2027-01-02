import { createHash } from 'node:crypto';
import { appendFileSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig } from 'vite';

// public/sw.js names its cache after the build: the hash of the built index.html changes whenever any hashed file does.
let outDir = 'dist';
const swBuildId = {
  name: 'sw-build-id',
  apply: 'build' as const,
  configResolved: (c: { build: { outDir: string }; root: string }) => { outDir = resolve(c.root, c.build.outDir); },
  closeBundle() {
    const id = createHash('sha1').update(readFileSync(join(outDir, 'index.html'))).digest('hex').slice(0, 10);
    const sw = join(outDir, 'sw.js');
    // fonts and the PDF parts are loaded later, so index.html does not name them: hand sw.js the list
    const assets = readdirSync(join(outDir, 'assets')).map((f) => ({ f: `./assets/${f}`, n: statSync(join(outDir, 'assets', f)).size })).sort((a, b) => a.n - b.n).map(({ f }) => f);
    writeFileSync(sw, readFileSync(sw, 'utf8').replace('__BUILD__', id).replace('__ASSETS__', assets.join(',')));
  },
};

// Packages that lie ready-made inside another one: vite does not see them, so their licenses are added to its list by hand.
export const INSIDE = [
  ['chroma-js - 2 (BSD-3-Clause AND Apache-2.0), in smiles-drawer', 'node_modules/chroma-js/LICENSE'],
  ['core-js - 3.51.0 (MIT), in pdfjs-dist', 'docs/lizenz-core-js.txt'],
];
const moreLicenses = {
  name: 'more-licenses',
  apply: 'build' as const,
  closeBundle() {
    for (const [name, file] of INSIDE) appendFileSync(join(outDir, 'lizenzen-pakete.md'), `\n## ${name}\n\n${readFileSync(file, 'utf8').trim()}\n`);
  },
};

// Usage counter (GoatCounter): put the site code here, e.g. 'handschrift' for handschrift.goatcounter.com. Empty = the script is not in the page, nothing is sent.
// The script also sends the address after the "?": a handed-over ?text=… moves behind the "#" first, so it never reaches the counter.
// A fixed version with its checksum (https://www.goatcounter.com/help/countjs-versions): a changed script does not run, for it could read every handwriting.
const GC_CODE = 'mrbanany';
const COUNT_JS = 'https://gc.zgo.at/count.v5.js';
const counter = {
  name: 'goatcounter',
  transformIndexHtml: () => GC_CODE ? [
    { tag: 'script', children: `if (/[?&]text=/.test(location.search)) history.replaceState(null, '', location.pathname + '#' + (location.hash ? location.hash.slice(1) + '&' : '') + location.search.slice(1)); window.goatcounter = { path: location.pathname };`, injectTo: 'head' as const },
    { tag: 'script', attrs: { async: true, src: COUNT_JS, integrity: 'sha384-atnOLvQb9t+jTSipvd75X2yginT4PjVbqDdlJAmxMm+wYElFmeR6EmLP5bYeoRVQ', crossorigin: 'anonymous', 'data-goatcounter': `https://${GC_CODE}.goatcounter.com/count` }, injectTo: 'head' as const },
  ] : [],
};

/** What the page may load and where it may send something: only its own files and the counter. Scripts written into the page count by their checksum. */
export function policy(html: string) {
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1].replace(/\r\n?/g, '\n')).digest('base64')}'`); // browsers read \r\n as \n
  const gc = GC_CODE && ` https://${GC_CODE}.goatcounter.com`;
  return [
    "default-src 'none'", `script-src 'self' ${inline.join(' ')}${GC_CODE && ` ${COUNT_JS}`}`, "style-src 'self' 'unsafe-inline'", `img-src 'self' blob: data:${gc}`, "font-src 'self' data:", "media-src blob:",
    `connect-src 'self'${gc}`, "worker-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'self'",
  ].join('; ');
}
// Only in the built page: the development server needs scripts and a connection of its own.
const csp = {
  name: 'csp',
  apply: 'build' as const,
  transformIndexHtml: { order: 'post' as const, handler: (html: string) => html.replace('<meta charset="UTF-8" />', (m) => `${m}\n  <meta http-equiv="Content-Security-Policy" content="${policy(html)}" />`) },
};

// Relative base: works on GitHub Pages under any repository name.
export default defineConfig({ base: './', plugins: [swBuildId, moreLicenses, counter, csp], build: { license: { fileName: 'lizenzen-pakete.md' } },
  // the clock also runs while other programs have the processor; tests with a speed limit measure computing time (tests/cpu.ts)
  test: { testTimeout: 60_000, hookTimeout: 60_000 } });
