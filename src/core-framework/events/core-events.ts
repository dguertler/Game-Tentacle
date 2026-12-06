/**
 * Events, die jedes Spiel auf Basis des Frameworks meldet. Spiele erweitern diese Zuordnung
 * um eigene Events (z. B. node_captured); die Meta-Systeme des Frameworks verlassen sich
 * nur auf diese hier.
 */
export type MatchResult = 'won' | 'lost' | 'aborted';

export interface CoreEvents {
  [type: string]: object;
  /** Ein Match beginnt. `mode` z. B. 'campaign', 'run', 'arena'. */
  match_started: { gameId: string; levelId: string; mode: string };
  /** Ein Match endet: gewonnen, verloren oder abgebrochen (Menü/Neustart). */
  match_ended: { gameId: string; levelId: string; mode: string; result: MatchResult; durationMs: number };
  /** Eine bewusste Aktion des Spielers (für APM und Skill-Schätzung). */
  player_action: { kind: string };
}
