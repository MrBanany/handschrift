/** Files for a .hochladen label (style.css), picked or dropped on it. take gets all of them, also wrong ones: it says which file does work. */
export function hochladen(zone: HTMLElement, take: (files: File[]) => void) {
  const input = zone.querySelector('input')!, over = (on: boolean) => zone.classList.toggle('drueber', on);
  input.onchange = () => { const files = [...input.files ?? []]; input.value = ''; if (files.length) take(files); };
  zone.ondragover = (e) => { e.preventDefault(); over(true); };
  zone.ondragleave = () => over(false);
  zone.ondrop = (e) => { e.preventDefault(); over(false); const files = [...e.dataTransfer?.files ?? []]; if (files.length) take(files); };
}
