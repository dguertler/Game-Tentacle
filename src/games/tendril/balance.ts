/**
 * Balancing-Stellschrauben von Tendril (aus game.config.json, änderbar über den AutoBalancer):
 *  - je Level/Run-Stufe: Startenergie der Gegnerzellen und Tempo der Gegner-KI
 *  - je Fähigkeit: Stärke (1 = wie beschrieben, 0.5 = halber Bonus, 1.5 = anderthalbfach)
 * Grundregeln (rules) gehören nicht dazu.
 */
import { CONFIG_DEFAULTS } from './config';
import type { AiConfig } from './ai';
import { isEnemy, type LevelDef } from './types';

export interface LevelBalance {
  /** Faktor auf die Startenergie der Gegnerzellen. */
  enemyEnergy: number;
  /** Faktor auf das Denktempo der Gegner-KI (2 = doppelt so schnell). */
  aiSpeed: number;
}

export interface BalanceConfig {
  /** Schlüssel wie die Telemetrie-Level-ID: "1", "2", "3", "run-1" … "run-4". */
  levels: Record<string, LevelBalance>;
  /** Stärke je Fähigkeits-ID. */
  abilities: Record<string, number>;
}

/** Aktuelle Werte (veränderliches Objekt wie RULES). */
export const BALANCE: BalanceConfig = structuredClone(CONFIG_DEFAULTS.game.balance);

export function applyBalance(next: BalanceConfig): void {
  BALANCE.levels = structuredClone(next.levels);
  BALANCE.abilities = { ...next.abilities };
}

const NEUTRAL: LevelBalance = { enemyEnergy: 1, aiSpeed: 1 };

export function levelBalance(key: string): LevelBalance {
  return BALANCE.levels[key] ?? NEUTRAL;
}

/** Stärke einer Fähigkeit (1, wenn nicht einstellbar). */
export function power(id: string): number {
  return BALANCE.abilities[id] ?? 1;
}

/** Level mit angepasster Gegner-Startenergie (neues Objekt). */
export function balancedLevel(def: LevelDef, key: string): LevelDef {
  const f = levelBalance(key).enemyEnergy;
  if (f === 1) return def;
  return {
    ...def,
    cells: def.cells.map((c) => (isEnemy(c.owner) ? { ...c, energy: Math.max(1, Math.min(100, Math.round(c.energy * f))) } : c)),
  };
}

/** KI mit angepasstem Tempo. */
export function balancedAi(base: AiConfig, key: string): AiConfig {
  const s = levelBalance(key).aiSpeed;
  if (s === 1) return base;
  return { ...base, thinkInterval: base.thinkInterval / s, startDelay: base.startDelay / s };
}

/** Balancing-Schlüssel eines Matches (gleich der Level-ID in der Telemetrie). */
export function balanceKey(def: LevelDef, mode: 'campaign' | 'run'): string {
  return mode === 'run' ? `run-${def.id - 99}` : String(def.id);
}
