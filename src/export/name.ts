import { INTRO } from '../renderer/clean';

/**
 * File name for an export, from the text's first heading, else its first line ("Aufgabe 3: f(x) = x²" -> "Aufgabe 3 f(x) = x²"):
 * GoodNotes calls the document like the file, and ten of them named "handschrift" cannot be told apart.
 */
export function fileName(text: string): string {
  const first = /^\s*#{1,6}\s+(.+)$/m.exec(text)?.[1] ?? text.split('\n').find((l) => /[\p{L}\p{N}]/u.test(l) && !INTRO.test(l.trim())) ?? '';
  const plain = first.replace(/\\[a-zA-Z]+/g, ' ').replace(/[*_`$#^{}~=]{2,}|[*`$#{}\\]/g, '').replace(/\//g, '-')
    .replace(/[\p{C}:?"<>|]/gu, ' ').replace(/\s+/g, ' ').trim(); // characters Windows and iCloud do not allow
  const short = plain.length > 40 ? plain.slice(0, 41).replace(/\s\S*$/, '').slice(0, 40) : plain;
  return short.replace(/^[.\s-]+|[.,;\s-]+$/g, '') || 'handschrift';
}
