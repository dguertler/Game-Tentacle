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
  /**
   * Schritt eines Tutorials. `result`: started, completed, skipped (Rest übersprungen) oder
   * timeout (Zeitgrenze, es geht trotzdem weiter). Grundlage der Abbruch-Messung.
   */
  tutorial_step: { step: string; index: number; total: number; result: 'started' | 'completed' | 'skipped' | 'timeout' };
  /** Ein einmaliger Tipp wurde gezeigt. */
  tip_shown: { id: string };
  run_ended: { result: MatchResult; stage: number; totalStages: number; picks: string[] };
  /** XP gutgeschrieben. `track` z. B. 'account' oder 'run'; `level` = Level danach. */
  xp_gained: { track: string; amount: number; level: number; source: string };
  /** Ein Fortschrittsbalken hat ein neues Level erreicht. */
  level_up: { track: string; level: number };
  /** Etwas wurde dauerhaft freigeschaltet (z. B. Fähigkeit, Skin, Zelltyp). */
  unlock_granted: { kind: string; id: string; level: number };
  /** Schwierigkeit für ein Match festgelegt (DDA). `strength` positiv = Gegner stärker. */
  difficulty_applied: { skill: number; strength: number; slowdown: number; phase: string };
  /** Eine Belohnungs-Werbung wurde angeboten (Knopf sichtbar). */
  ad_offered: { placement: string };
  /** Werbung gestartet; `completed` = bis zum Ende angesehen. VIPs überspringen sie (`vip`). */
  ad_watched: { placement: string; completed: boolean; vip: boolean };
  /** Kauf mit Echtgeld (simuliert) versucht bzw. abgeschlossen. */
  purchase: { productId: string; price: string; completed: boolean };
  /** Spielwährung verdient. */
  currency_earned: { amount: number; source: string };
  /** Spielwährung ausgegeben. */
  currency_spent: { amount: number; itemId: string };
  /** Zweite Chance im Run genutzt (verlorene Stufe wird wiederholt). */
  second_chance_used: { stage: number };
  /** Ein Fähigkeiten-Angebot wurde mit einer Marke neu gewürfelt. */
  reroll_used: { stage: number; left: number };
}
