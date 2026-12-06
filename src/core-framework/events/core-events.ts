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
  /** XP gutgeschrieben. `track` z. B. 'account' oder 'run'; `level` = Level danach. */
  xp_gained: { track: string; amount: number; level: number; source: string };
  /** Ein Fortschrittsbalken hat ein neues Level erreicht. */
  level_up: { track: string; level: number };
  /** Etwas wurde dauerhaft freigeschaltet (z. B. Fähigkeit, Skin, Zelltyp). */
  unlock_granted: { kind: string; id: string; level: number };
  /** Schwierigkeit für ein Match festgelegt (DDA). `strength` positiv = Gegner stärker. */
  difficulty_applied: { skill: number; strength: number; slowdown: number; phase: string };
  /** Ein Fähigkeiten-Angebot wurde mit einer Marke neu gewürfelt. */
  reroll_used: { stage: number; left: number };
}
