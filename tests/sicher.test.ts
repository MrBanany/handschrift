import 'fake-indexeddb/auto';
import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import config, { policy } from '../vite.config';
import { takeText } from '../src/handover';
import { LINK_MAX, VERLAUF_MAX, add } from '../src/verlauf';

test('policy: scripts in the page count by their checksum, line ends as the browser reads them', () => {
  const sum = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;
  const p = policy('<script>\r\n  a();\r\n</script><script type="module" src="./x.js"></script><script>b()</script>');
  const scripts = /script-src ([^;]+)/.exec(p)![1];
  expect(scripts).toContain(`${sum('\n  a();\n')} ${sum('b()')}`);
  expect(scripts).not.toContain('unsafe');
  expect(p).toContain("default-src 'none'");
});

test('?text= is behind the # before the counter script looks at the address', () => {
  const counter = (config as { plugins: { name: string; transformIndexHtml: () => { children?: string; attrs?: Record<string, unknown> }[] }[] }).plugins.find((p) => p.name === 'goatcounter')!;
  const [first, script] = counter.transformIndexHtml();
  expect(script.attrs?.integrity).toMatch(/^sha384-/);
  const moved = (href: string) => {
    let at = href;
    new Function('location', 'history', 'window', first.children!)(new URL(href), { replaceState: (_: unknown, __: string, to: string) => { at = new URL(to, href).href; } }, {});
    return at;
  };
  const base = 'https://example.org/handschrift/';
  expect(moved(`${base}?x=1`)).toBe(`${base}?x=1`);
  const at = moved(`${base}?text=a%20%2B%20b&x=1`);
  expect(new URL(at).search).toBe('');
  expect(takeText(at).text).toBe('a + b');
  expect(takeText(moved(`${base}?text=query#text=hash`)).text).toBe('hash');
});

test('a page that keeps opening the app with new texts cannot push the own sheets out of the history', () => {
  let list = Array.from({ length: VERLAUF_MAX - LINK_MAX }, (_, i) => `eigenes ${i}`).reduce((l, t, i) => add(l, t, i), add([], 'x', 0).slice(1));
  const own = list.map((h) => h.t);
  for (let i = 0; i < 50; i++) list = add(list, `fremd ${i}`, 100 + i, true);
  expect(list.filter((h) => !h.link).map((h) => h.t)).toEqual(own);
  expect(list.filter((h) => h.link).map((h) => h.t)).toEqual(['fremd 49', 'fremd 48', 'fremd 47']);
  list = add(list, 'fremd 48', 200); // used after all: it stays like any other sheet
  expect(list[0]).toEqual({ t: 'fremd 48', at: 200 });
  expect(add(list, own[0], 300, true)[0].link).toBeUndefined(); // the same text from a link does not turn an own sheet into one of a link
});
