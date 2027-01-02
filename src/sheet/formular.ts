import type { PDFDocument } from 'pdf-lib';
import type { PDFPageProxy } from 'pdfjs-dist';
import { order, type Found, type Spot } from './detect';

interface Box { x: number; y: number; w: number; h: number }
/** What kind of form field a PDF has at a place (mm from the top left). free: to be filled in. lines: may have several. framed: has an edge or a background of its own. */
export interface Form extends Box { kind: 'text' | 'tick' | 'choice' | 'other'; free: boolean; lines: boolean; framed: boolean; choice?: string[] }

/** As pdfjs hands over a form field, as far as it is needed here. */
interface Widget {
  subtype: string; fieldType?: string; rect: number[]; hidden?: boolean; readOnly?: boolean; password?: boolean; fieldValue?: unknown; multiLine?: boolean;
  checkBox?: boolean; radioButton?: boolean; options?: { displayValue?: string | null }[]; borderColor?: unknown; backgroundColor?: unknown;
}

const TICK = 5.9; // mm; anything bigger counts as a box for text

/** The form fields of a PDF page that can be seen. Turned and cropped pages come out as they are shown. */
export async function formOf(page: PDFPageProxy): Promise<Form[]> {
  const view = page.getViewport({ scale: 25.4 / 72 }), out: Form[] = [];
  for (const a of (await page.getAnnotations()) as Widget[]) {
    if (a.subtype !== 'Widget' || a.hidden) continue;
    const [p, q] = view.convertToViewportPoint(a.rect[0], a.rect[1]), [r, s] = view.convertToViewportPoint(a.rect[2], a.rect[3]), w = Math.abs(r - p), h = Math.abs(s - q), x = Math.min(p, r), y = Math.min(q, s);
    if (w < 1.5 || h < 1.5 || x + w / 2 < 0 || y + h / 2 < 0 || x + w / 2 > view.width || y + h / 2 > view.height) continue;
    const kind = a.fieldType === 'Tx' ? 'text' : a.fieldType === 'Ch' ? 'choice' : a.checkBox || a.radioButton ? 'tick' : 'other'; // other: buttons, signatures
    const value = [a.fieldValue].flat().filter((v) => typeof v === 'string').join(''), empty = kind === 'tick' ? !value || value === 'Off' : !/[^\s._…]/.test(value);
    const choice = kind === 'choice' ? a.options?.map((o) => (o.displayValue ?? '').trim()).filter(Boolean) : undefined;
    out.push({ x, y, w, h, kind, free: empty && !a.readOnly && !a.password && kind !== 'other', lines: !!a.multiLine, framed: !!(a.borderColor || a.backgroundColor), ...(choice?.length ? { choice } : {}) });
  }
  return out;
}

const across = (a: Box, b: Box) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), down = (a: Box, b: Box) => Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
const covers = (a: Box, b: Box) => across(a, b) > 0 && down(a, b) > 0 && across(a, b) * down(a, b) > 0.5 * Math.min(a.w * a.h, b.w * b.h);

/** The fields the file names itself, and what was found in the picture everywhere else. */
export function withForm(found: Found, form: Form[]): Found {
  if (!form.length) return found;
  const spots = form.filter((f) => f.free).map((f): Spot => {
    const { x, y, w, h, choice } = f, low = y + h;
    if (f.kind === 'tick') { const s = Math.min(w, h, TICK); return { x: x + (w - s) / 2, y: y + (h - s) / 2, w: s, h: s, rows: 0 }; }
    const at = { x, y, w, h, rows: 0, ...(choice ? { choice } : {}) };
    if (f.framed || found.spots.some((s) => !s.rows && covers(s, f))) return at;
    // printed lines below the field: the writing stands on them
    const many = f.lines && found.spots.find((s) => s.rows > 1 && covers(s, f) && Math.abs(s.h - h) < 0.3 * h);
    if (many) return { ...at, y: many.y, h: many.h, rows: many.rows };
    const line = h < 14 && found.rules.find((r) => Math.abs(r.y - low) < 1.6 && Math.min(r.x1, x + w) - Math.max(r.x0, x) > 0.6 * w);
    if (!line) return at;
    const more = { x, y: line.y - 7, w, h: y - line.y + 7 }; // form fields are often flatter than handwriting needs
    const top = more.h > 0 && more.y > 0 && !found.busy(more.x, more.y, more.w, more.h) && !form.some((o) => o !== f && across(o, more) > 0 && down(o, more) > 0) ? more.y : y;
    return { ...at, y: top, h: line.y - top, rows: 1 };
  });
  return { ...found, spots: order([...found.spots.filter((s) => !form.some((f) => covers(s, f))), ...spots]) };
}

/**
 * Makes the form fields part of the page: what stands in them stays, and nothing lies over the handwriting any more (a field is drawn above
 * the page and often has a background). pdf-lib's own flatten() shows hidden fields and puts some appearances in the wrong place.
 */
export async function flatten(doc: PDFDocument) {
  const { PDFName, PDFDict, PDFStream, PDFArray, PDFNumber, PDFBool, concatTransformationMatrix, drawObject, pushGraphicsState, popGraphicsState } = await import('pdf-lib');
  const key = PDFName.of, isWidget = (a: unknown) => a instanceof PDFDict && a.lookup(key('Subtype')) === key('Widget');
  const pages = doc.getPages().map((page) => ({ page, refs: page.node.Annots()?.asArray() ?? [] })).filter(({ refs }) => refs.some((r) => isWidget(doc.context.lookup(r))));
  if (!pages.length) return;
  const old = doc.catalog.lookup(key('AcroForm'));
  if (old instanceof PDFDict) { // text that the file leaves to the viewer to draw
    const stale = old.lookup(key('NeedAppearances')) === PDFBool.True, form = doc.getForm();
    if (stale) for (const f of form.getFields()) form.markFieldAsDirty(f.ref);
    form.updateFieldAppearances();
  }
  const numbers = (a: unknown, or: number[]) => (a instanceof PDFArray ? a.asArray().map((n) => { const v = doc.context.lookup(n); return v instanceof PDFNumber ? v.asNumber() : 0; }) : or);
  for (const { page, refs } of pages) {
    for (const ref of refs) {
      const a = doc.context.lookup(ref);
      if (!(a instanceof PDFDict) || !isWidget(a)) continue;
      const flags = a.lookup(key('F')), states = a.lookup(key('AP')), state = a.lookup(key('AS'));
      if (flags instanceof PDFNumber && flags.asNumber() & (2 | 32)) continue; // hidden
      let name = key('N'), look = states instanceof PDFDict ? states.lookup(name) : undefined, from = states;
      if (look instanceof PDFDict && state instanceof PDFName) { from = look; name = state; look = look.lookup(name); }
      if (!(look instanceof PDFStream) || !(from instanceof PDFDict)) continue;
      // PDF 32000-1, 12.5.5: the box of the appearance, turned by its matrix, fills the rectangle of the field
      const [x0, y0, x1, y1] = numbers(a.lookup(key('Rect')), [0, 0, 0, 0]), b = numbers(look.dict.lookup(key('BBox')), [0, 0, 0, 0]), m = numbers(look.dict.lookup(key('Matrix')), [1, 0, 0, 1, 0, 0]);
      const at = [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]), xs = at.map((p) => p[0]), ys = at.map((p) => p[1]);
      const l = Math.min(...xs), u = Math.min(...ys), w = Math.max(...xs) - l, h = Math.max(...ys) - u;
      if (!w || !h) continue;
      const sx = Math.abs(x1 - x0) / w, sy = Math.abs(y1 - y0) / h, raw = from.get(name)!;
      const id = page.node.newXObject('Feld', raw instanceof PDFStream ? doc.context.register(raw) : (raw as Parameters<typeof page.node.newXObject>[1]));
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(sx, 0, 0, sy, Math.min(x0, x1) - l * sx, Math.min(y0, y1) - u * sy), drawObject(id), popGraphicsState());
    }
    page.node.set(key('Annots'), doc.context.obj(refs.filter((r) => !isWidget(doc.context.lookup(r)))));
  }
  doc.catalog.delete(key('AcroForm'));
}
