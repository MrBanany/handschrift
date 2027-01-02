export const toPng = (c: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Das Bild ließ sich nicht erstellen. Schließ andere Apps und versuch es noch einmal.'))), 'image/png'));

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** Share sheet on iPad/Android (e.g. straight into GoodNotes), download elsewhere. */
export async function shareFiles(files: File[]) {
  const can = !!navigator.canShare?.({ files });
  if (can) await navigator.share({ files });
  else files.forEach((f) => download(f, f.name));
  return can; // false: saved as a download
}

/** Safari needs the ClipboardItem created synchronously inside the tap, with a pending blob. async: a browser without it rejects instead of throwing. */
export const copyPng = async (blob: Promise<Blob>) => navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
