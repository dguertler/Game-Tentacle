/**
 * Übersetzt die DDA-Anpassung des Frameworks in Einstellungen der Tendril-KI.
 * Die Spielregeln bleiben unverändert (Bestzeiten bleiben vergleichbar); nur der Gegner
 * denkt schneller/langsamer und greift mehr/weniger an.
 */
import type { DdaAdjustment } from '../../core-framework/difficulty/difficulty';
import type { AiConfig } from './ai';
import type { Difficulty } from './types';

/** Typische Matchdauer je Schwierigkeitsgrad (Bezug für „schneller Sieg“ / „knappe Niederlage“). */
export const EXPECTED_SECONDS: Record<Difficulty, number> = { easy: 90, medium: 120, hard: 150 };

export function tuneAi(base: AiConfig, adj: DdaAdjustment): AiConfig {
  const s = adj.strength;
  const slower = 1 + adj.slowdown;
  return {
    ...base,
    // Stärker = kürzere Bedenkzeit; Schutz nach Niederlagen = längere.
    thinkInterval: base.thinkInterval * (1 - s) * slower,
    startDelay: base.startDelay * (1 - s * 0.5) * slower,
    aggression: Math.min(1, Math.max(0, base.aggression * (1 + s))),
  };
}
