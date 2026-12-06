/**
 * Dynamische Schwierigkeit (DDA). Schätzt unsichtbar die Spielstärke aus Ergebnis, Matchdauer
 * und Aktionen pro Minute und leitet daraus eine Stärke-Anpassung für Gegner ab:
 *  - Grundanpassung: geschätzte Stärke × maxAdjust (z. B. ±20 %)
 *  - Wellen (Sägezahn): nach einer Siegesserie ein härteres Match, danach ein leichteres
 *  - Schutz nach Niederlagen: ab n Niederlagen in Folge reagieren Gegner langsamer
 * Spielneutral: Was „Stärke“ konkret bedeutet (Reaktionszeit, Aggression …), legt das Spiel fest.
 */

export interface DdaConfig {
  /** Größte Anpassung der Gegnerstärke (Anteil, z. B. 0.2 = ±20 %). */
  maxAdjust: number;
  /** Gewicht eines neuen Matches in der Stärke-Schätzung (gleitender Mittelwert). */
  learningRate: number;
  /** Ab so vielen Niederlagen in Folge greift der Schutz. */
  protectAfterLosses: number;
  /** Um so viel reagieren Gegner dann langsamer (Anteil). */
  protectSlowdown: number;
  /** Nach so vielen Siegen in Folge kommt ein härteres Match. */
  peakAfterWins: number;
  /** Zusätzliche Stärke im harten Match der Welle. */
  peak: number;
  /** Stärke-Abschlag im Match danach (negativ = leichter). */
  relief: number;
  /** APM, die als durchschnittlich gilt, und die Spanne bis „sehr hoch“. */
  apmMid: number;
  apmSpan: number;
}

export const DEFAULT_DDA: DdaConfig = {
  maxAdjust: 0.2,
  learningRate: 0.3,
  protectAfterLosses: 2,
  protectSlowdown: 0.12,
  peakAfterWins: 3,
  peak: 0.1,
  relief: -0.08,
  apmMid: 12,
  apmSpan: 12,
};

export type WavePhase = 'normal' | 'peak' | 'relief';

export interface DdaState {
  /** Geschätzte Spielstärke −1 (schwach) … 0 (durchschnittlich) … 1 (stark). */
  skill: number;
  winStreak: number;
  lossStreak: number;
  /** Phase der Welle für das nächste Match. */
  phase: WavePhase;
  /** Gewertete Matches. */
  matches: number;
}

export function defaultDda(): DdaState {
  return { skill: 0, winStreak: 0, lossStreak: 0, phase: 'normal', matches: 0 };
}

export interface MatchSample {
  won: boolean;
  durationSec: number;
  /** Typische Dauer eines Matches dieser Art (Bezug für „schnell“/„knapp“). */
  expectedSec: number;
  /** Aktionen pro Minute in diesem Match. */
  apm: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/**
 * Leistung in einem Match, −1 … 1. Ergebnis zählt am meisten; ein schneller Sieg mehr als ein
 * langsamer, eine lange, knappe Niederlage weniger negativ als eine schnelle; dazu die APM.
 */
export function performance(s: MatchSample, cfg: DdaConfig = DEFAULT_DDA): number {
  const result = s.won ? 1 : -1;
  const pace = clamp((s.expectedSec - s.durationSec) / s.expectedSec, -1, 1);
  // Sieg: schneller = besser. Niederlage: früher = schlechter (pace positiv → stärker negativ).
  const speed = s.won ? pace : -Math.max(0, pace);
  const apm = clamp((s.apm - cfg.apmMid) / cfg.apmSpan, -1, 1);
  return clamp(result * 0.55 + speed * 0.25 + apm * 0.2, -1, 1);
}

/**
 * Wertet ein Match aus (verändert nichts, gibt den neuen Zustand zurück).
 * `wave`: Wellen nutzen (aus, wenn der Modus selbst schon einen Sägezahn hat).
 */
export function recordMatch(state: DdaState, s: MatchSample, wave = true, cfg: DdaConfig = DEFAULT_DDA): DdaState {
  const skill = clamp(state.skill + (performance(s, cfg) - state.skill) * cfg.learningRate, -1, 1);
  const winStreak = s.won ? state.winStreak + 1 : 0;
  const lossStreak = s.won ? 0 : state.lossStreak + 1;
  let phase: WavePhase = 'normal';
  if (wave) {
    if (state.phase === 'peak') phase = 'relief';
    else if (state.phase === 'normal' && winStreak >= cfg.peakAfterWins) phase = 'peak';
  }
  return {
    skill,
    winStreak: phase === 'peak' ? 0 : winStreak,
    lossStreak,
    phase,
    matches: state.matches + 1,
  };
}

export interface DdaAdjustment {
  /** Stärke-Anpassung der Gegner, −maxAdjust … +maxAdjust (positiv = stärker). */
  strength: number;
  /** Zusätzliche Verlangsamung der Gegner-Reaktion (Schutz nach Niederlagen), 0 … protectSlowdown. */
  slowdown: number;
  phase: WavePhase;
}

/** Anpassung für das nächste Match. `wave`: Wellen berücksichtigen. */
export function adjustmentFor(state: DdaState, wave = true, cfg: DdaConfig = DEFAULT_DDA): DdaAdjustment {
  const phase = wave ? state.phase : 'normal';
  const waveShift = phase === 'peak' ? cfg.peak : phase === 'relief' ? cfg.relief : 0;
  const strength = clamp(state.skill * cfg.maxAdjust + waveShift, -cfg.maxAdjust, cfg.maxAdjust);
  const slowdown = state.lossStreak >= cfg.protectAfterLosses ? cfg.protectSlowdown : 0;
  return { strength, slowdown, phase };
}

/** Prüft gespeicherte Daten. */
export function sanitizeDda(raw: unknown): DdaState {
  const d = defaultDda();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  if (typeof r.skill === 'number' && Number.isFinite(r.skill)) d.skill = clamp(r.skill, -1, 1);
  for (const k of ['winStreak', 'lossStreak', 'matches'] as const) {
    const v = r[k];
    if (Number.isInteger(v) && (v as number) >= 0) d[k] = v as number;
  }
  if (r.phase === 'peak' || r.phase === 'relief') d.phase = r.phase;
  return d;
}
