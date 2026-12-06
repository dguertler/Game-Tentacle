import { describe, expect, it } from 'vitest';
import { RULES, cellRadius, maxTentaclesFor, regenFor, tentacleEnergy } from '../src/games/tendril/rules';

describe('Regeln', () => {
  it('Stufen: <10 → 0, 10–39 → 1, 40–79 → 2, ab 80 → 3 Tentakel', () => {
    expect(maxTentaclesFor(9.9)).toBe(0);
    expect(maxTentaclesFor(10)).toBe(1);
    expect(maxTentaclesFor(39.9)).toBe(1);
    expect(maxTentaclesFor(40)).toBe(2);
    expect(maxTentaclesFor(79)).toBe(2);
    expect(maxTentaclesFor(80)).toBe(3);
    expect(maxTentaclesFor(100)).toBe(3);
  });

  it('Radius wächst monoton mit der Energie', () => {
    expect(cellRadius(0)).toBe(RULES.cellRadiusMin);
    expect(cellRadius(100)).toBe(RULES.cellRadiusMax);
    expect(cellRadius(50)).toBeGreaterThan(cellRadius(20));
  });

  it('Tentakel-Energie ist proportional zur Länge', () => {
    expect(tentacleEnergy(400)).toBeCloseTo(16);
    expect(tentacleEnergy(800)).toBeCloseTo(2 * tentacleEnergy(400));
  });

  it('Punkte pro Sekunde steigen mit der Energie der Zelle', () => {
    expect(regenFor(0)).toBe(1);
    expect(regenFor(50)).toBe(2);
    expect(regenFor(100)).toBe(3);
    expect(regenFor(150)).toBe(3);
    expect(regenFor(80)).toBeGreaterThan(regenFor(40));
  });
});
