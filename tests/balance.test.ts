import { afterEach, describe, expect, it } from 'vitest';
import { ConfigStore } from '../src/core-framework/config/config-store';
import { memoryStore } from '../src/core-framework/storage/key-value';
import type { TelemetryRecord } from '../src/core-framework/telemetry/telemetry';
import { Inventory } from '../src/core-framework/inventory/inventory';
import { ABILITIES, resolveModifiers, startBonus, type AbilityTag } from '../src/games/tendril/abilities';
import { AI_PRESETS } from '../src/games/tendril/ai';
import { analyze, BalancerLog, levelTargets } from '../src/games/tendril/autobalance';
import { applyBalance, balanceKey, balancedAi, balancedLevel, BALANCE } from '../src/games/tendril/balance';
import { CONFIG_DEFAULTS } from '../src/games/tendril/config';
import { LEVELS } from '../src/games/tendril/levels';
import { generateRunLevel } from '../src/games/tendril/run-levels';
import { simulateAll } from '../src/games/tendril/simulation';

const base = structuredClone(CONFIG_DEFAULTS.game.balance);
afterEach(() => applyBalance(base));

const V = CONFIG_DEFAULTS.configVersion;
let t = 0;
const rec = (type: string, p: object, v = V): TelemetryRecord => ({ t: ++t, s: 's1', v, type, p });
const matches = (levelId: string, won: number, lost: number, v = V): TelemetryRecord[] => [
  ...Array.from({ length: won }, () => rec('match_ended', { levelId, result: 'won', durationMs: 60000 }, v)),
  ...Array.from({ length: lost }, () => rec('match_ended', { levelId, result: 'lost', durationMs: 60000 }, v)),
];

describe('Balancing-Stellschrauben', () => {
  it('Schlüssel entsprechen den Telemetrie-Level-IDs', () => {
    expect(balanceKey(LEVELS.find((l) => l.id === 2)!, 'campaign')).toBe('2');
    expect(balanceKey(generateRunLevel(1, 2), 'run')).toBe('run-3');
    expect(Object.keys(CONFIG_DEFAULTS.game.balance.levels).sort()).toEqual(levelTargets().map((x) => x.key).sort());
  });

  it('skaliert Gegner-Startenergie und KI-Tempo', () => {
    const def = LEVELS[0]!;
    expect(balancedLevel(def, '1')).toBe(def); // neutral = unverändert
    applyBalance({ ...base, levels: { ...base.levels, '1': { enemyEnergy: 1.5, aiSpeed: 2 } } });
    const enemy = def.cells.find((c) => c.owner === 'enemy')!;
    const balanced = balancedLevel(def, '1');
    expect(balanced.cells.find((c) => c.owner === 'enemy')!.energy).toBe(Math.round(enemy.energy * 1.5));
    expect(balanced.cells.find((c) => c.owner === 'player')!.energy).toBe(def.cells.find((c) => c.owner === 'player')!.energy);
    expect(def.cells.find((c) => c.owner === 'enemy')!.energy).toBe(enemy.energy); // Original unberührt
    const ai = balancedAi(AI_PRESETS.easy, '1');
    expect(ai.thinkInterval).toBeCloseTo(AI_PRESETS.easy.thinkInterval / 2);
  });

  it('Fähigkeits-Stärke skaliert nur den Bonus', () => {
    const inv = new Inventory<AbilityTag>(ABILITIES);
    inv.add('membrane');
    inv.add('capital');
    expect(resolveModifiers(inv).damageTaken).toBeCloseTo(0.75);
    expect(startBonus(inv)).toBe(10);
    applyBalance({ ...base, abilities: { ...base.abilities, membrane: 0.5, capital: 1.5 } });
    expect(resolveModifiers(inv).damageTaken).toBeCloseTo(0.875);
    expect(startBonus(inv)).toBe(15);
  });

  it('Config-Overrides für Balancing werden geprüft übernommen', () => {
    const c = new ConfigStore(CONFIG_DEFAULTS, 'cfg', memoryStore());
    c.applyOverride({ game: { balance: { levels: { '2': { enemyEnergy: 0.9 } } } } } as never);
    expect(c.value.game.balance.levels['2']!.enemyEnergy).toBe(0.9);
    expect(c.value.game.balance.levels['2']!.aiSpeed).toBe(1);
    c.applyOverride({ game: { balance: { levels: { '2': { enemyEnergy: 'viel' } } } } } as never);
    expect(c.value.game.balance.levels['2']!.enemyEnergy).toBe(1); // ungültig → Basiswert
  });
});

describe('AutoBalancer für Tendril', () => {
  it('ohne Daten keine Vorschläge', () => {
    expect(analyze(CONFIG_DEFAULTS.game, [], null).suggestions).toEqual([]);
  });

  it('echte Daten: zu schweres Level 2 → Gegner schwächer', () => {
    const a = analyze(CONFIG_DEFAULTS.game, matches('2', 8, 12), null); // 40 %, Ziel 70 %
    const s = a.suggestions.find((x) => x.key === '2')!;
    expect(s.source).toBe('telemetry');
    expect(s.changes.every((c) => c.to < c.from)).toBe(true);
    expect(a.status.find((x) => x.target.key === '2')!.telemetry.n).toBe(20);
  });

  it('Simulation springt nur ein, wo echte Daten fehlen', () => {
    const sim = [
      { key: '1', wins: 20, n: 20 },
      { key: '2', wins: 20, n: 20 },
    ];
    const a = analyze(CONFIG_DEFAULTS.game, matches('2', 14, 6), sim); // Level 2 echt: 70 % = im Ziel
    expect(a.suggestions.find((x) => x.key === '2')).toBeUndefined();
    expect(a.suggestions.find((x) => x.key === '1')!.source).toBe('simulation');
  });

  it('Fähigkeit, mit der Runs viel öfter gewinnen, wird abgeschwächt', () => {
    const runs: TelemetryRecord[] = [];
    for (let i = 0; i < 40; i++) {
      const withIt = i < 20;
      const won = withIt ? i < 14 : i < 22; // mit: 70 %, ohne: 10 % → alle: 40 %
      runs.push(rec('run_ended', { result: won ? 'won' : 'lost', stage: 4, totalStages: 4, picks: withIt ? ['vampire'] : ['swift'] }));
    }
    const a = analyze(CONFIG_DEFAULTS.game, runs, null);
    const v = a.suggestions.find((x) => x.key === 'ability:vampire')!;
    expect(v.changes[0]!.to).toBeLessThan(1);
    expect(v.reason).toContain('Zu stark');
    const s = a.suggestions.find((x) => x.key === 'ability:swift')!;
    expect(s.changes[0]!.to).toBeGreaterThan(1);
  });

  it('ganzer Run zu schwer → alle Stufen etwas leichter', () => {
    const runs = Array.from({ length: 20 }, (_, i) => rec('run_ended', { result: i < 2 ? 'won' : 'lost', stage: 2, totalStages: 4, picks: [] }));
    const s = analyze(CONFIG_DEFAULTS.game, runs, null).suggestions.find((x) => x.key === 'run')!;
    expect(s.changes).toHaveLength(4);
    expect(s.changes.every((c) => c.to < 1)).toBe(true);
  });

  it('Anwenden → neue Version, Zurücknehmen → alter Stand', () => {
    const config = new ConfigStore(CONFIG_DEFAULTS, 'cfg', memoryStore());
    const log = new BalancerLog(config, 'bal', memoryStore());
    const s = analyze(config.value.game, matches('2', 8, 12), null).suggestions[0]!;
    const v = log.apply(s);
    expect(v).toBe(`${V}-ab1`);
    expect(config.version).toBe(v);
    expect(config.value.game.balance.levels['2']!.enemyEnergy).toBeLessThan(1);
    // Daten der neuen Version gibt es noch nicht → kein neuer Vorschlag aus alten Daten
    expect(analyze(config.value.game, matches('2', 8, 12).filter((r) => r.v === config.version), null).suggestions).toEqual([]);
    log.undo();
    expect(config.version).toBe(V);
    expect(config.value.game.balance.levels['2']!.enemyEnergy).toBe(1);
    log.apply(s);
    log.resetAll();
    expect(config.version).toBe(V);
    expect(config.value.game.balance).toEqual(CONFIG_DEFAULTS.game.balance);
    expect(log.history).toHaveLength(0);
  });

  it('Verworfen gilt nur für die aktuelle Version', () => {
    const config = new ConfigStore(CONFIG_DEFAULTS, 'cfg', memoryStore());
    const log = new BalancerLog(config, 'bal', memoryStore());
    const s = analyze(config.value.game, matches('2', 8, 12), null).suggestions[0]!;
    log.dismiss(s);
    expect(log.isDismissed(s)).toBe(true);
    config.applyOverride({ configVersion: 'andere' });
    expect(log.isDismissed(s)).toBe(false);
  });
});

describe('Simulation', () => {
  it('liefert eine Beobachtung je Level und Run-Stufe', async () => {
    const obs = await simulateAll(1, 'medium');
    expect(obs.map((o) => o.key)).toEqual(levelTargets().map((x) => x.key));
    for (const o of obs) expect(o.wins).toBeLessThanOrEqual(o.n);
  });

  it('stärkerer Gegner gewinnt öfter (Stellschraube wirkt)', async () => {
    const before = await simulateAll(4, 'easy');
    const levels = Object.fromEntries(Object.keys(base.levels).map((k) => [k, { enemyEnergy: 1.6, aiSpeed: 1.6 }]));
    applyBalance({ ...base, levels });
    const after = await simulateAll(4, 'easy');
    const wins = (o: { wins: number }[]) => o.reduce((s, x) => s + x.wins, 0);
    expect(wins(after)).toBeLessThan(wins(before));
    expect(BALANCE.levels['1']!.enemyEnergy).toBe(1.6);
  }, 60_000);
});
