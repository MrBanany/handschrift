import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deleteSet, exportAll, exportBackup, importBackup, listSets, loadSet, renameSet, saveMany, staleSets } from '../src/glyphstore/db';
import type { Variant } from '../src/glyphstore/types';
import { memoryStorage } from '../src/ohne-speicher';
import { trim } from '../src/verlauf';

/** localStorage that can be full. */
const disk = memoryStorage();
let full = false;
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: new Proxy(disk, {
  get: (t, k) => (k === 'setItem' && full ? () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); } : typeof t[k as keyof Storage] === 'function' ? (t[k as keyof Storage] as () => void).bind(t) : t[k as keyof Storage]),
}) });
const glyph = (src: string, key = 'a', fill = 3): Variant => ({ src, key, w: 4, h: 3, baseline: 2, entry: null, exit: null, strokeW: 1.5, alpha: new Uint8Array(12).fill(fill) });
const file = (x: BlobPart) => new File([x], 'x.json');
const put = IDBObjectStore.prototype.put, open = indexedDB.open;
/** The nth put from now on fails the way a full iPad lets it fail: at the request, not at the end. */
const failAt = (n: number) => { IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a) { if (!--n) { const r = put.apply(this, a); this.transaction.abort(); return r; } return put.apply(this, a); }; };
beforeEach(async () => { for (const s of await listSets()) await deleteSet(s); disk.clear(); });
afterEach(() => { full = false; IDBObjectStore.prototype.put = put; indexedDB.open = open; });

describe('Sicherung laden', () => {
  it('bricht das Laden mittendrin ab, ist gar nichts geschrieben', async () => {
    await saveMany('Anna', [glyph('1'), glyph('2')]); await saveMany('Ben', [glyph('3')]);
    const f = file(await exportAll(['Anna', 'Ben']));
    await deleteSet('Anna'); await deleteSet('Ben');
    failAt(3);
    await expect(importBackup(f)).rejects.toThrow('fehlgeschlagen');
    expect(await listSets()).toEqual([]);
  });
  it('eine kaputte Probe kostet nicht die ganze Handschrift', async () => {
    await saveMany('Anna', [glyph('1'), glyph('2')]);
    const o = JSON.parse(await (await exportBackup('Anna')).text());
    await deleteSet('Anna');
    o.variants.splice(1, 0, { ...o.variants[0], src: 'kaputt', w: -1 });
    expect(await importBackup(file(JSON.stringify(o)))).toMatchObject({ sets: ['Anna'], count: 2, broken: 1 });
    expect(await loadSet('Anna')).toHaveLength(2);
  });
  it('sagt bei jeder unbrauchbaren Datei, was los ist und was hilft', async () => {
    await saveMany('Anna', [glyph('1')]);
    const whole = await (await exportBackup('Anna')).text();
    await expect(importBackup(file(''))).rejects.toThrow(/leer.*noch einmal/s);
    await expect(importBackup(file(whole.slice(0, whole.length / 2)))).rejects.toThrow(/unvollständig.*noch einmal/s);
    await expect(importBackup(file('{"a":1}'))).rejects.toThrow(/kein.*Handschrift-Backup.*\.handschrift\.json/is);
    await expect(importBackup(file('null'))).rejects.toThrow('.handschrift.json');
    await expect(importBackup(file('{"format":"handschrift","sets":[]}'))).rejects.toThrow('keine Handschrift');
    await expect(importBackup(file('{"format":"handschrift","set":"Leer","variants":[]}'))).rejects.toThrow('keine Handschrift');
    await expect(importBackup(file('{"format":"handschrift","sets":[null]}'))).rejects.toThrow(/Kein gültiges.*noch einmal/s);
  });
  it('liest eine riesige fremde Datei gar nicht erst ein', async () => {
    const f = file('xx'); let read = false;
    Object.defineProperty(f, 'size', { value: 3e9 });
    f.text = async () => { read = true; return 'xx'; };
    await expect(importBackup(f)).rejects.toThrow('.handschrift.json');
    expect(read).toBe(false);
  });
});

describe('Speicher', () => {
  it('voller Browser-Speicher: die Handschrift ist gespeichert, also gibt es keinen Fehler', async () => {
    full = true;
    await saveMany('Anna', [glyph('1')]);
    await renameSet('Anna', 'Berta');
    expect(await listSets()).toEqual(['Berta']);
    const f = file(await exportBackup('Berta'));
    expect((await importBackup(f, () => 'Kopie')).count).toBe(1);
  });
  it('Umbenennen verliert nichts, was ein zweiter Tab gerade dazuschreibt', async () => {
    await saveMany('Anna', [glyph('1')]);
    await Promise.all([renameSet('Anna', 'Berta'), ...Array.from({ length: 8 }, async (_, i) => { for (let n = 0; n < i; n++) await listSets(); await saveMany('Anna', [glyph(`neu${i}`)]); })]);
    const all = (await Promise.all((await listSets()).map(loadSet))).flat().map((v) => v.src);
    expect(new Set(all).size).toBe(9);
  });
  it('Umbenennen, das abbricht, lässt die alte Handschrift ganz und keine halbe neue', async () => {
    await saveMany('Anna', [glyph('1'), glyph('2')]);
    failAt(2);
    await expect(renameSet('Anna', 'Berta')).rejects.toThrow('fehlgeschlagen');
    expect(await listSets()).toEqual(['Anna']);
    expect(await loadSet('Anna')).toHaveLength(2);
  });
  it('verbindet sich neu, wenn die Verbindung ohne Nachricht weg ist (auch der Entwurf)', async () => {
    const seen: IDBDatabase[] = [];
    const again = await import('../src/glyphstore/db?neu' as string) as typeof import('../src/glyphstore/db');
    indexedDB.open = function (this: IDBFactory, ...a) { const r = open.apply(indexedDB, a); r.addEventListener('success', () => seen.push(r.result)); return r; };
    await again.saveMany('Anna', [glyph('1')]); await again.saveDraft(0, [[1, 2, 3]]);
    seen.forEach((d) => d.close());
    await again.saveMany('Anna', [glyph('2')]);
    expect(await again.loadDraft(1)).toEqual([[[1, 2, 3]]]);
    expect(await again.loadSet('Anna')).toHaveLength(2);
    await again.clearDraft();
  });
  it('ohne Datenbank: deutsche Meldung mit nächstem Schritt, und danach geht es wieder', async () => {
    const again = await import('../src/glyphstore/db?ohne' as string) as typeof import('../src/glyphstore/db');
    indexedDB.open = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
    await expect(again.listSets()).rejects.toMatchObject({ name: 'Speicher', message: expect.stringMatching(/Schließ.*privaten/s) });
    indexedDB.open = open;
    expect(await again.listSets()).toEqual([]);
  });
  it('der echte Grund steht in der Meldung, auch wenn schon die Anfrage scheitert', async () => {
    await saveMany('Anna', [glyph('1')]);
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, v) { return this.add(v); };
    await expect(saveMany('Anna', [glyph('1')])).rejects.toThrow('ConstraintError');
  });
  it('erinnert ans Sichern, auch wenn die Uhr beim Schreiben falsch ging', () => {
    disk.setItem('dirty:Anna', String(Date.now() + 400 * 864e5));
    expect(staleSets(3)).toEqual(['Anna']);
  });
  it('voller Speicher: im Verlauf gehen die ältesten Texte, nicht der neueste', () => {
    const list = Array.from({ length: 20 }, (_, i) => ({ t: `Text ${i}` }));
    const kept: string[] = [];
    expect(trim(list, (s) => s.length < 60 && !!kept.push(s))[0].t).toBe('Text 0');
    expect(JSON.parse(kept[0]).length).toBeGreaterThan(0);
  });
});
