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
  /** Ein Run beginnt (oder wird fortgesetzt). */
  run_started: { gameId: string; totalStages: number; resumed: boolean };
  /** Eine Run-Stufe wurde gewonnen. */
  run_stage_cleared: { stage: number; totalStages: number };
  /** Fähigkeiten-Angebot nach einem Sieg. */
  draft_offered: { options: string[]; rarities: string[]; pityTriggered: boolean; rerolled: boolean };
  /** Eine Fähigkeit wurde gewählt. */
  ability_picked: { id: string; rarity: string; options: string[]; stage: number };
  /** Ein Run endet. `stage` = erreichte Stufe (1-basiert). */
  run_ended: { result: MatchResult; stage: number; totalStages: number; picks: string[] };
}
