import type { Variant } from '../glyphstore/types';

interface Host { frame(v: Variant): HTMLElement; line(width: number): HTMLElement | null; write(key: string): void; missing(): void; done(): void }
const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

/** Of the samples just read: which to keep. A doubtful one is left out when the same character came out well elsewhere, and only shown when it is all there is. */
export function sift(read: Variant[], doubt: Set<string>, have: Set<string>): { keep: Variant[]; ask: Variant[] } {
  const good = new Set([...have, ...read.filter((v) => !doubt.has(v.src)).map((v) => v.key)]);
  const keep = read.filter((v) => !doubt.has(v.src) || !good.has(v.key));
  return { keep, ask: keep.filter((v) => doubt.has(v.src)) };
}

/** What came out of reading the template: a line written with it, samples to look at again, and the one next step. */
export function showResult(box: HTMLElement, total: number, ask: Variant[], open: number, problems: string[], host: Host) {
  box.hidden = false;
  box.replaceChildren(mk('h3', { textContent: total ? `${total} Zeichen eingelesen` : problems.length ? 'Nichts eingelesen' : 'Nichts geändert' }), ...problems.map((p) => mk('p', { className: 'note warn', textContent: p })));
  const line = total ? host.line(box.clientWidth) : null;
  if (line) box.append(mk('figure', { className: 'scan-sample' }, mk('figcaption', { textContent: 'So schreibt die App damit' }), line));
  if (ask.length) {
    const row = mk('div', { className: 'variants' }, ...ask.map((v) => { const b = mk('button', { type: 'button' }, `${v.key} `, host.frame(v)); b.setAttribute('aria-label', `${v.key} neu schreiben`); b.onclick = () => host.write(v.key); return b; }));
    box.append(mk('p', { textContent: 'Diese sind vielleicht abgeschnitten oder zu blass. Tippe an, was du neu schreiben willst.' }), row);
  }
  if (total) box.append(mk('div', { className: 'row' }, mk('button', { type: 'button', className: 'primary', textContent: open ? `${open === 1 ? 'Das fehlende Zeichen' : `Die ${open} fehlenden Zeichen`} schreiben` : 'Losschreiben', onclick: open ? host.missing : host.done })));
  box.scrollIntoView({ block: 'nearest' });
}
