import { expect, test } from 'vitest';
import { pruefe } from '../src/renderer/pruefen';
import { ANSWERS } from './ki-answers';
import { ECHT } from './ki-echt';
import { FAECHER } from './ki-faecher';
import { GEMINI } from './ki-gemini';
import { MEHR } from './ki-mehr';

const lines = (t: string) => pruefe(t).map((s) => s.line);

test('finds a wrong sum, also in LaTeX and in the middle of a chain', () => {
  expect(pruefe('a) 12 · 4 = 46')).toEqual([{ at: 0, line: '12 · 4 = 46', says: 'Die App kommt auf 48.' }]);
  expect(lines('12 · 48 = 575')).toHaveLength(1);
  expect(lines(String.raw`$$\frac{6}{2} + 1 = 5$$`)).toEqual(['6/2 + 1 = 5']);
  expect(lines('A = 3 · 4 = 14')).toEqual(['3 · 4 = 14']);
  expect(lines(String.raw`Also gilt $2^3 + 1 = 10$ und weiter.`)).toHaveLength(1);
  expect(lines('**7 - 9 = 2**')).toHaveLength(1);
});

test('puts x into the equation above it', () => {
  expect(pruefe('2x + 4 = 10 | -4\n2x = 6 | :2\nx = 4')).toEqual([{ at: 29, line: 'x = 4', says: 'Eingesetzt in 2x + 4 = 10 geht es nicht auf.' }]);
  expect(lines('x² - 6x + 5 = 0\nx_{1,2} = 3 ± 2\nx_1 = 5\nx_2 = 2')).toEqual(['x = 2']);
  expect(lines('x² - 6x + 5 = 0\nx_1 = 5\nx_2 = 1\n\n3x = 7\nx = 2,33')).toEqual([]);
  expect(lines('2x = 6\nx = 3\nb) 5x = 10\nx = 2')).toEqual([]);
});

test.each(['10 : 3 = 3,33', '2/3 = 0,67', '√2 = 1,41', '2 1/2 + 1 = 3 1/2', '1.000 + 1 = 1001', '3 cm · 4 cm = 12 cm²', '10 : 3 = 3 Rest 1', '- 3 + 5 = 2', '101 + 11 = 1000',
  '2 · 3 + 4 = 12 falsch', '6 : 2(1+2) = 1', 'sin(30) = 0,5', '20 % · 50 = 10', 'f(2) = 2 · 2 + 1 = 5', '-2² = 4', '14:30 Uhr = Start', '5 = 2 · 1 + 1', '3,7 · 2,9 = 10,7', '0,1 + 0,2 = 0,3',
  '```python\nx = 2 + 2 = 5\n```', 'x = 3\nx + 1 = 9', '1/2x = 4\nx = 8', '12 · 4 = 48', 'x + 2 = 5\nFür x setzen wir jetzt etwas ein\nx = 9', String.raw`\sqrt[3]{8} = 2`, String.raw`$$\frac{2}{3} : \frac{4}{9} = \frac{2}{3} \cdot \frac{9}{4} = \frac{3}{2}$$`, '3x = 9\nx = 3, y = 1', '7x = 14\nx = 2\n\n3b)\n2(y + 1) + 3y = 12\ny = 2\nx = 2 + 1 = 3', '7x = 14\n3b)\nx = 3', String.raw`2\frac{1}{2} = 2{,}5`])('says nothing about %s', (t) => expect(pruefe(t)).toEqual([]));

test('no false alarm in the real answers of the chatbots', () => {
  for (const [name, t] of Object.entries({ ...ANSWERS, ...ECHT, ...FAECHER, ...GEMINI, ...MEHR })) expect(pruefe(t), name).toEqual([]);
});
