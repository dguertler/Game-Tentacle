import { describe, expect, it } from 'vitest';
import { FIXED_DT, MAX_FRAME_TIME, consumeTime } from '../src/core-framework/loop/loop';

describe('consumeTime', () => {
  it('führt bei 60 Hz genau einen Schritt pro Frame aus', () => {
    const r = consumeTime(0, FIXED_DT);
    expect(r.steps).toBe(1);
    expect(r.accumulator).toBeCloseTo(0, 9);
  });

  it('führt bei 120 Hz im Schnitt einen Schritt pro zwei Frames aus', () => {
    let acc = 0;
    let total = 0;
    for (let i = 0; i < 120; i++) {
      const r = consumeTime(acc, 1 / 120);
      acc = r.accumulator;
      total += r.steps;
    }
    expect(total).toBe(60);
  });

  it('holt bei 30 Hz zwei Schritte pro Frame nach', () => {
    expect(consumeTime(0, 1 / 30).steps).toBe(2);
  });

  it('deckelt große Zeitsprünge (Spiral of Death)', () => {
    const r = consumeTime(0, 5);
    expect(r.steps).toBe(Math.floor(MAX_FRAME_TIME / FIXED_DT + 1e-6));
  });

  it('ignoriert negative Frame-Zeiten', () => {
    expect(consumeTime(0, -1).steps).toBe(0);
  });

  it('liefert alpha zwischen 0 und 1', () => {
    const r = consumeTime(0, FIXED_DT * 1.5);
    expect(r.alpha).toBeGreaterThanOrEqual(0);
    expect(r.alpha).toBeLessThan(1);
  });
});
