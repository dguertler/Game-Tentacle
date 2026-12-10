import { describe, expect, it } from 'vitest';
import { createGame, defaultModifiers } from '../src/games/tendril/engine';
import {
  applyEvolution,
  effectText,
  emptyRanks,
  evenRanks,
  EVOLUTION,
  levelEvolution,
  pointsForLevel,
  requiredEvolution,
  spentPoints,
} from '../src/games/tendril/evolution';
import { LEVELS } from '../src/games/tendril/levels';
import { ProgressStore, sanitize, type KeyValueStore } from '../src/games/tendril/progress';
import { evolutionTip } from '../src/games/tendril/tips';

function memoryStore(): KeyValueStore {
  const data: Record<string, string> = {};
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

describe('Evolution: Regeln', () => {
  it('ohne Stufen bleiben die Regeln unverändert', () => {
    expect(applyEvolution(defaultModifiers(), emptyRanks())).toEqual(defaultModifiers());
  });

  it('jeder Wert verbessert genau seine Regel', () => {
    const base = defaultModifiers();
    const r = (stat: keyof ReturnType<typeof emptyRanks>) => applyEvolution(base, { ...emptyRanks(), [stat]: 5 });
    expect(r('regen').flow).toBeGreaterThan(base.flow);
    expect(r('strike').damageDealt).toBeGreaterThan(base.damageDealt);
    expect(r('stream').packetSpeed).toBeGreaterThan(base.packetSpeed);
    expect(r('growth').growSpeed).toBeGreaterThan(base.growSpeed);
    expect(r('growth').cost).toBeLessThan(base.cost);
    expect(r('membrane').damageTaken).toBeLessThan(base.damageTaken);
    expect(r('cut').burst).toBeGreaterThan(base.burst);
  });

  it('Membran senkt den Schaden nie unter 30 %', () => {
    const m = applyEvolution(defaultModifiers(), { ...emptyRanks(), membrane: 99 });
    expect(m.damageTaken).toBeGreaterThanOrEqual(0.3);
  });

  it('Schlagkraft erhöht den angerichteten Schaden in der Engine', () => {
    const level = LEVELS[0]!;
    const mods = { player: applyEvolution(defaultModifiers(), { ...emptyRanks(), strike: 10 }) };
    const state = createGame(level, mods);
    expect(state.mods.player.damageDealt).toBeCloseTo(1 + EVOLUTION.perRank.strike * 10);
    expect(state.mods.enemy.damageDealt).toBe(1);
  });

  it('verteilt Gegnerpunkte gleichmäßig', () => {
    const r = evenRanks(8);
    expect(spentPoints(r)).toBe(8);
    expect(Math.max(...Object.values(r)) - Math.min(...Object.values(r))).toBeLessThanOrEqual(1);
    expect(spentPoints(evenRanks(1000))).toBe(EVOLUTION.maxRank * 6);
  });

  it('zeigt die Wirkung als Prozent', () => {
    expect(effectText('regen', 4)).toBe(`+${Math.round(EVOLUTION.perRank.regen * 400)} %`);
    expect(effectText('membrane', 2).startsWith('−')).toBe(true);
  });
});

describe('Evolution: Soll-Stufen', () => {
  it('Level 1 braucht keine Evolution, die Stufe steigt nie', () => {
    expect(requiredEvolution(1)).toBe(0);
    let prev = 0;
    for (let n = 1; n <= LEVELS.length; n++) {
      const e = requiredEvolution(n);
      expect(e).toBeGreaterThanOrEqual(prev);
      prev = e;
    }
    expect(prev).toBeGreaterThan(10);
  });

  it('jedes Kampagnen-Level hat eine Stufe', () => {
    for (const l of LEVELS) expect(Number.isInteger(levelEvolution(l.id))).toBe(true);
    expect(levelEvolution(LEVELS[0]!.id)).toBe(0);
  });

  it('ein Punkt je Konto-Levelaufstieg', () => {
    expect(pointsForLevel(1)).toBe(0);
    expect(pointsForLevel(5)).toBe(4);
  });

  it('Tipp bei fehlenden Punkten', () => {
    expect(evolutionTip(0)).toBeNull();
    expect(evolutionTip(1)).toContain('fehlt 1 Evolutionspunkt');
    expect(evolutionTip(3)).toContain('fehlen 3 Evolutionspunkte');
  });
});

describe('Evolution: Speicherstand', () => {
  it('verteilt nur freie Punkte und bis zur Höchststufe', () => {
    const p = new ProgressStore(memoryStore());
    expect(p.evoPoints()).toEqual({ total: 0, spent: 0, free: 0 });
    expect(p.raiseStat('regen')).toBe(false);
    p.addAccountXp(100_000);
    const { total } = p.evoPoints();
    expect(total).toBeGreaterThan(EVOLUTION.maxRank);
    for (let i = 0; i < EVOLUTION.maxRank; i++) expect(p.raiseStat('regen')).toBe(true);
    expect(p.raiseStat('regen')).toBe(false);
    expect(p.evoPoints().free).toBe(total - EVOLUTION.maxRank);
    p.resetEvolution();
    expect(p.evoPoints().free).toBe(total);
  });

  it('Doppel-XP zählt Matches herunter', () => {
    const p = new ProgressStore(memoryStore());
    expect(p.useXpBoost()).toBe(false);
    p.addXpBoost(5);
    p.addXpBoost(5);
    expect(p.data.xpBoost).toBe(10);
    expect(p.useXpBoost()).toBe(true);
    expect(p.data.xpBoost).toBe(9);
  });

  it('setzt manipulierte Stufen zurück', () => {
    const bad = sanitize({ accountXp: 0, evolution: { regen: 5 }, xpBoost: -3 });
    expect(spentPoints(bad.evolution)).toBe(0);
    expect(bad.xpBoost).toBe(0);
  });
});
