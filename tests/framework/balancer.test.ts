import { describe, expect, it } from 'vitest';
import { margin, nextVersion, patchFromChanges, suggest, type Lever } from '../../src/core-framework/balancing/balancer';

const target = { key: 'L1', label: 'Level 1', target: 0.7 };
const lever = (over: Partial<Lever> = {}): Lever => ({
  path: ['balance', 'levels', 'L1', 'enemyEnergy'],
  label: 'Energie',
  value: 1,
  min: 0.6,
  max: 1.6,
  step: 0.05,
  effect: -0.8,
  maxDelta: 0.15,
  ...over,
});

describe('AutoBalancer: suggest', () => {
  it('schweigt bei zu wenig Daten', () => {
    expect(suggest(target, { key: 'L1', wins: 19, n: 19 }, [lever()], 'telemetry')).toBeNull();
    expect(suggest(target, undefined, [lever()], 'telemetry')).toBeNull();
  });

  it('schweigt innerhalb der Toleranz', () => {
    expect(suggest(target, { key: 'L1', wins: 15, n: 20 }, [lever()], 'telemetry')).toBeNull(); // 75 %
  });

  it('macht ein zu leichtes Level schwerer (Gegner stärker)', () => {
    const s = suggest(target, { key: 'L1', wins: 19, n: 20 }, [lever()], 'simulation')!; // 95 %
    expect(s.changes[0]!.to).toBeGreaterThan(1);
    expect(s.expected).toBeLessThan(s.observed);
    expect(s.reason).toContain('Zu leicht');
    expect(s.source).toBe('simulation');
  });

  it('macht ein zu schweres Level leichter, in kleinen Schritten', () => {
    const s = suggest(target, { key: 'L1', wins: 4, n: 20 }, [lever()], 'telemetry')!; // 20 %, Lücke 50 pp
    const c = s.changes[0]!;
    expect(c.to).toBeLessThan(1);
    // höchstens maxShift (15 pp) der Lücke und höchstens maxDelta je Stellschraube
    expect(1 - c.to).toBeLessThanOrEqual(0.15 + 1e-9);
    expect(s.expected - s.observed).toBeLessThanOrEqual(0.15 + 1e-9);
    expect(s.reason).toContain('Zu schwer');
  });

  it('verteilt die Lücke auf mehrere Stellschrauben und rundet aufs Raster', () => {
    const s = suggest(target, { key: 'L1', wins: 10, n: 20 }, [lever(), lever({ path: ['x'], label: 'KI', effect: -0.6 })], 'telemetry')!;
    expect(s.changes).toHaveLength(2);
    for (const c of s.changes) expect(Math.round(c.to / 0.05) * 0.05).toBeCloseTo(c.to, 9);
  });

  it('respektiert Grenzen – am Anschlag kein Vorschlag', () => {
    expect(suggest(target, { key: 'L1', wins: 2, n: 20 }, [lever({ value: 0.6 })], 'telemetry')).toBeNull();
  });

  it('hat eine stabile ID für dieselbe Lage', () => {
    const a = suggest(target, { key: 'L1', wins: 20, n: 20 }, [lever()], 'telemetry')!;
    const b = suggest(target, { key: 'L1', wins: 40, n: 40 }, [lever()], 'telemetry')!;
    expect(a.id).toBe(b.id);
  });
});

describe('AutoBalancer: Hilfen', () => {
  it('baut einen Override aus Änderungen', () => {
    const changes = [
      { path: ['balance', 'levels', '2', 'enemyEnergy'], label: '', from: 1, to: 0.9 },
      { path: ['balance', 'levels', '2', 'aiSpeed'], label: '', from: 1, to: 0.95 },
    ];
    expect(patchFromChanges(changes)).toEqual({ balance: { levels: { '2': { enemyEnergy: 0.9, aiSpeed: 0.95 } } } });
    expect(patchFromChanges(changes, 'from')).toEqual({ balance: { levels: { '2': { enemyEnergy: 1, aiSpeed: 1 } } } });
  });

  it('zählt A/B-Versionen hoch und behält Zusätze', () => {
    expect(nextVersion('t-1', 't-1')).toBe('t-1-ab1');
    expect(nextVersion('t-1-ab1', 't-1')).toBe('t-1-ab2');
    expect(nextVersion('t-1+dev', 't-1')).toBe('t-1-ab1+dev');
    expect(nextVersion('t-1-ab3+dev', 't-1')).toBe('t-1-ab4+dev');
  });

  it('Spanne schrumpft mit mehr Daten', () => {
    expect(margin(0.5, 100)).toBeLessThan(margin(0.5, 20));
  });
});
