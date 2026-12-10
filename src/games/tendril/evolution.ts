/**
 * Evolution: dauerhafte Verbesserungen aus Konto-Levelaufstiegen.
 *
 * Jeder Aufstieg gibt einen Evolutionspunkt; der Spieler verteilt sie auf sechs Werte.
 * Kampagnen-Gegner tragen eine eigene Evolutionsstufe E(n), gleichmäßig verteilt. Bei
 * Gleichstand gilt die bisherige Abstimmung der Level; liegt der Spieler darunter, wird das
 * Level spürbar schwerer. E(n) folgt einem XP-Modell: Bis `hardnessFrom` reichen die XP aus
 * den Kampagnen-Siegen, danach verlangt das Spiel zunehmend XP aus Wiederholungen und Runs.
 */
import { levelInfo } from '../../core-framework/progression/progression';
import { CONFIG_DEFAULTS } from './config';
import { levelNumber } from './levels';
import { defaultModifiers } from './engine';
import type { Modifiers } from './types';
import { ACCOUNT_CURVE } from './unlocks';

export type EvoStat = 'regen' | 'strike' | 'stream' | 'growth' | 'membrane' | 'cut';

/** Reihenfolge in der Oberfläche und bei gleichmäßiger Verteilung. */
export const EVO_STATS: readonly EvoStat[] = ['regen', 'strike', 'stream', 'growth', 'membrane', 'cut'];

export type EvoRanks = Record<EvoStat, number>;

export interface EvolutionConfig {
  maxRank: number;
  /** Wirkung je Stufe (Anteil, 0.06 = 6 %). */
  perRank: Record<EvoStat, number>;
  /** Wachstum senkt zusätzlich die Baukosten je Stufe. */
  growthCost: number;
  /** Strömung erhöht zusätzlich den Durchfluss je Stufe (Tempo allein bringt kaum mehr Punkte). */
  streamFlow: number;
  /** Mittlere XP für den ersten Sieg eines Kampagnen-Levels (Grundlage von E(n)). */
  xpPerLevel: number;
  /** Faktor auf die Soll-XP am Ende der Kurve (1 = nur Kampagne, 1.5 = 50 % mehr). */
  hardness: number;
  /** Bis zu diesem Level (Position) gilt Faktor 1. */
  hardnessFrom: number;
  /** Über so viele Level steigt der Faktor bis `hardness`. */
  hardnessSpan: number;
}

/** Aktuelle Werte (veränderlich wie RULES, für Debug und Simulation). */
export const EVOLUTION: EvolutionConfig = structuredClone(CONFIG_DEFAULTS.game.evolution);

export interface EvoStatInfo {
  label: string;
  /** Kurzer Satz, was eine Stufe bewirkt. */
  text: string;
}

export const EVO_INFO: Record<EvoStat, EvoStatInfo> = {
  regen: { label: 'Regeneration', text: 'Deine Zellen laden schneller auf.' },
  strike: { label: 'Schlagkraft', text: 'Deine Punkte richten mehr Schaden an.' },
  stream: { label: 'Strömung', text: 'Deine Punkte fließen schneller und dichter.' },
  growth: { label: 'Wachstum', text: 'Verbindungen wachsen schneller und kosten weniger.' },
  membrane: { label: 'Membran', text: 'Deine Zellen nehmen weniger Schaden.' },
  cut: { label: 'Schnitt', text: 'Der Stoß beim Kappen ist stärker.' },
};

export function emptyRanks(): EvoRanks {
  return { regen: 0, strike: 0, stream: 0, growth: 0, membrane: 0, cut: 0 };
}

export function spentPoints(ranks: EvoRanks): number {
  return EVO_STATS.reduce((s, k) => s + ranks[k], 0);
}

/** Evolutionspunkte bei einem Konto-Level: einer je Aufstieg. */
export function pointsForLevel(accountLevel: number): number {
  return Math.max(0, accountLevel - 1);
}

/** Wirkung einer Stufe als Text, z. B. „+18 %“. */
export function effectText(stat: EvoStat, rank: number): string {
  const p = Math.round(EVOLUTION.perRank[stat] * rank * 100);
  return stat === 'membrane' ? `−${p} %` : `+${p} %`;
}

/** Übersetzt Evolutionsstufen in Spielregeln (auf `base` aufgesetzt, neues Objekt). */
export function applyEvolution(base: Modifiers, ranks: EvoRanks): Modifiers {
  const r = EVOLUTION.perRank;
  return {
    ...base,
    flow: base.flow * (1 + r.regen * ranks.regen) * (1 + EVOLUTION.streamFlow * ranks.stream),
    damageDealt: base.damageDealt * (1 + r.strike * ranks.strike),
    packetSpeed: base.packetSpeed * (1 + r.stream * ranks.stream),
    growSpeed: base.growSpeed * (1 + r.growth * ranks.growth),
    cost: base.cost * Math.max(0.5, 1 - EVOLUTION.growthCost * ranks.growth),
    damageTaken: base.damageTaken * Math.max(0.3, 1 - r.membrane * ranks.membrane),
    burst: base.burst * (1 + r.cut * ranks.cut),
  };
}

/** Punkte gleichmäßig verteilt (so trägt der Gegner seine Evolution). */
export function evenRanks(points: number): EvoRanks {
  const out = emptyRanks();
  const n = Math.max(0, Math.min(Math.floor(points), EVOLUTION.maxRank * EVO_STATS.length));
  for (let i = 0; i < n; i++) out[EVO_STATS[i % EVO_STATS.length]!]++;
  return out;
}

/** Faktor der Soll-XP vor dem Level an Position `n` (1-basiert). */
export function hardnessAt(n: number): number {
  const { hardness, hardnessFrom, hardnessSpan } = EVOLUTION;
  if (n <= hardnessFrom) return 1;
  return 1 + (hardness - 1) * Math.min(1, (n - hardnessFrom) / Math.max(1, hardnessSpan));
}

/**
 * Evolutionsstufe der Gegner im Level an Position `n`: so viele Punkte, wie die Soll-XP vor
 * diesem Level ergeben. Level 1 hat Stufe 0.
 */
export function requiredEvolution(n: number): number {
  const xp = EVOLUTION.xpPerLevel * Math.max(0, n - 1) * hardnessAt(n);
  return pointsForLevel(levelInfo(ACCOUNT_CURVE, xp).level);
}

/** Evolutionsstufe eines Kampagnen-Levels (nach ID). */
export function levelEvolution(id: number): number {
  return requiredEvolution(levelNumber(id));
}

/** Regeln eines Gegners mit Evolutionsstufe `points`. */
export function enemyModifiers(points: number): Modifiers {
  return applyEvolution(defaultModifiers(), evenRanks(points));
}
