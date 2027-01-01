import { describe, expect, it } from 'vitest';
import { SYMBOLS } from '../src/glyphstore/symbols';

describe('made-up signs', () => {
  it('has every capital Greek letter that is no Latin one', () => {
    for (const c of 'ΓΔΘΛΞΠΣΦΨΩ') expect(SYMBOLS[c], c).toBeDefined();
  });
});
