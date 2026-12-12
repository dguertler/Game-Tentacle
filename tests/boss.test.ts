import { describe, expect, it } from 'vitest';
import { createGame } from '../src/games/tendril/engine';
import { LEVELS } from '../src/games/tendril/levels';
import { BOSS_MIN_RADIUS, BOSS_SCALE, cellRadius, displayRadius } from '../src/games/tendril/rules';

describe('Boss-Zellen', () => {
  it('jedes Boss-Level hat genau eine Boss-Zelle beim Gegner', () => {
    for (const l of LEVELS.filter((x) => x.boss)) {
      const bosses = l.cells.filter((c) => c.boss);
      expect(bosses, `Level ${l.id}`).toHaveLength(1);
      expect(bosses[0]!.owner).toBe('enemy');
    }
    for (const l of LEVELS.filter((x) => !x.boss)) expect(l.cells.some((c) => c.boss)).toBe(false);
  });

  it('Bosse erscheinen größer, mindestens mit Mindestradius', () => {
    expect(displayRadius({ energy: 90, boss: 'mother' })).toBeCloseTo(cellRadius(90) * BOSS_SCALE);
    expect(displayRadius({ energy: 1, boss: 'nerve' })).toBe(BOSS_MIN_RADIUS);
    expect(displayRadius({ energy: 50 })).toBe(cellRadius(50));
  });

  it('das Boss-Merkmal wird in den Spielzustand übernommen, die Regeln bleiben', () => {
    const level = LEVELS.find((l) => l.boss)!;
    const state = createGame(level);
    const boss = state.cells.find((c) => c.boss);
    expect(boss?.boss).toBe(level.cells.find((c) => c.boss)!.boss);
    expect(boss?.kind).toBe(level.cells.find((c) => c.boss)!.kind ?? 'normal');
  });
});
