import { describe, expect, it } from 'vitest';
import {
  closestToNext,
  gainXp,
  isUnlocked,
  levelInfo,
  nextUnlock,
  stepCost,
  unlocksBetween,
  xpForLevel,
  type Unlock,
} from '../../src/core-framework/progression/progression';

const curve = { base: 100, step: 30 };

describe('XP-Kurve', () => {
  it('Aufstiege werden linear teurer', () => {
    expect(stepCost(curve, 1)).toBe(100);
    expect(stepCost(curve, 2)).toBe(130);
    expect(xpForLevel(curve, 1)).toBe(0);
    expect(xpForLevel(curve, 3)).toBe(230);
  });

  it('levelInfo zerlegt Gesamt-XP in Level und Fortschritt', () => {
    expect(levelInfo(curve, 0)).toMatchObject({ level: 1, into: 0, needed: 100, fraction: 0 });
    expect(levelInfo(curve, 99)).toMatchObject({ level: 1, into: 99 });
    expect(levelInfo(curve, 100)).toMatchObject({ level: 2, into: 0, needed: 130 });
    expect(levelInfo(curve, 295)).toMatchObject({ level: 3, into: 65, needed: 160 });
    expect(levelInfo(curve, -5).level).toBe(1);
  });

  it('respektiert ein Höchstlevel', () => {
    const capped = { ...curve, maxLevel: 3 };
    expect(levelInfo(capped, 10_000)).toMatchObject({ level: 3, maxed: true, fraction: 1, needed: 0 });
  });

  it('gainXp meldet alle übersprungenen Level', () => {
    const g = gainXp(curve, 90, 250);
    expect(g.before.level).toBe(1);
    expect(g.after.level).toBe(3);
    expect(g.levelsGained).toEqual([2, 3]);
    expect(gainXp(curve, 0, -20).amount).toBe(0);
  });
});

describe('Hervorgehobener Balken', () => {
  it('wählt den Balken, der am nächsten an seinem nächsten Level ist', () => {
    const a = levelInfo(curve, 50); // 50 %
    const b = levelInfo(curve, 190); // 90/130 ≈ 69 %
    expect(closestToNext([{ id: 'run', info: a }, { id: 'account', info: b }])).toBe('account');
  });

  it('ignoriert Balken im Höchstlevel', () => {
    const maxed = levelInfo({ ...curve, maxLevel: 2 }, 500);
    expect(closestToNext([{ id: 'run', info: maxed }, { id: 'account', info: levelInfo(curve, 1) }])).toBe('account');
    expect(closestToNext([{ id: 'run', info: maxed }])).toBeNull();
  });
});

describe('Freischaltungen', () => {
  const table: Unlock<'skin' | 'ability'>[] = [
    { level: 4, kind: 'ability', id: 'b', label: 'B' },
    { level: 2, kind: 'skin', id: 'a', label: 'A' },
  ];

  it('nicht gelistete Dinge sind immer frei', () => {
    expect(isUnlocked(table, 'ability', 'x', 1)).toBe(true);
    expect(isUnlocked(table, 'ability', 'b', 3)).toBe(false);
    expect(isUnlocked(table, 'ability', 'b', 4)).toBe(true);
  });

  it('findet neue und nächste Freischaltungen', () => {
    expect(unlocksBetween(table, 1, 4).map((u) => u.id)).toEqual(['a', 'b']);
    expect(unlocksBetween(table, 2, 3)).toEqual([]);
    expect(nextUnlock(table, 1)?.id).toBe('a');
    expect(nextUnlock(table, 4)).toBeUndefined();
  });
});
