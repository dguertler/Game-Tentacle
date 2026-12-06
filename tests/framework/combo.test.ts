import { describe, expect, it } from 'vitest';
import { ComboCounter, semitones } from '../../src/core-framework/feedback/synth';

describe('ComboCounter', () => {
  it('steigt bei schneller Folge, fällt nach einer Pause zurück und ist gedeckelt', () => {
    const c = new ComboCounter(2, 3);
    expect(c.hit(0)).toBe(0);
    expect(c.hit(1)).toBe(1);
    expect(c.hit(2.5)).toBe(2);
    expect(c.hit(3)).toBe(3);
    expect(c.hit(3.5)).toBe(3);
    expect(c.hit(10)).toBe(0);
  });

  it('rechnet Halbtöne in Frequenz-Faktoren um', () => {
    expect(semitones(0)).toBe(1);
    expect(semitones(12)).toBeCloseTo(2);
  });
});
