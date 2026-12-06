/**
 * XP-Quellen eines Matches. Gleiche Regeln für Kampagne und Run; im Run fließen die XP
 * zusätzlich ins Run-Level.
 */

export const XP_RULES = {
  /** Je übernommener Zelle (gedeckelt, damit Hin-und-her-Übernahmen nichts bringen). */
  capture: 3,
  captureCap: 15,
  win: 40,
  /** Auch eine Niederlage bringt etwas – Fortschritt ohne Frust. */
  loss: 10,
  /** Sieg schneller als `fastSeconds`. */
  fastWin: 15,
  fastSeconds: 90,
  /** Erster Sieg in einem Kampagnen-Level. */
  firstClear: 25,
  /** Je neu verdientem Stern (Kampagne). */
  star: 10,
} as const;

export interface MatchSummary {
  won: boolean;
  /** Vom Spieler übernommene Zellen. */
  captures: number;
  seconds: number;
  firstClear: boolean;
  /** Neu verdiente Sterne (über das bisherige Bestergebnis hinaus). */
  newStars?: number;
}

export interface XpLine {
  label: string;
  amount: number;
}

export function matchXp(m: MatchSummary): XpLine[] {
  const lines: XpLine[] = [];
  lines.push(m.won ? { label: 'Sieg', amount: XP_RULES.win } : { label: 'Gekämpft', amount: XP_RULES.loss });
  const captures = Math.min(m.captures, XP_RULES.captureCap);
  if (captures > 0) lines.push({ label: `Übernahmen ×${captures}`, amount: captures * XP_RULES.capture });
  if (m.won && m.seconds < XP_RULES.fastSeconds) lines.push({ label: 'Schneller Sieg', amount: XP_RULES.fastWin });
  if (m.won && m.firstClear) lines.push({ label: 'Erstes Mal geschafft', amount: XP_RULES.firstClear });
  if (m.newStars) lines.push({ label: `Neue Sterne ×${m.newStars}`, amount: m.newStars * XP_RULES.star });
  return lines;
}

export function total(lines: readonly XpLine[]): number {
  return lines.reduce((s, l) => s + l.amount, 0);
}
