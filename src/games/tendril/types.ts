export type Faction = 'player' | 'enemy' | 'neutral';
/** Fraktionen, die Tentakel ausfahren können. */
export type ActiveFaction = Exclude<Faction, 'neutral'>;

export interface Cell {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  owner: Faction;
  /** Energie in der Zelle selbst (0..maxEnergy). */
  energy: number;
  /** Überlauf aus dem letzten Tick, der über ausgehende Tentakel weitergeleitet wird. */
  overflow: number;
  /** Reihum-Zähler: auf welchen ausgehenden Tentakel der nächste durchgereichte Punkt geht. */
  relay: number;
}

/**
 * - growing: wächst Richtung Ziel, die Startzelle bezahlt das Wachstum.
 * - attached: hat das Ziel erreicht, leitet den Energiefluss weiter.
 * - clashing: steht einem gegnerischen Tentakel auf derselben Achse gegenüber.
 * - retracting: zieht sich zur Startzelle zurück und erstattet seine Energie.
 */
export type TentacleState = 'growing' | 'attached' | 'clashing' | 'retracting';

export interface Tentacle {
  readonly id: number;
  readonly from: number;
  readonly to: number;
  readonly owner: ActiveFaction;
  /** Abstand der Zellmittelpunkte (Weltkoordinaten). */
  readonly length: number;
  /** Aktuelle Ausdehnung ab der Startzelle (0..length). */
  extent: number;
  state: TentacleState;
  /** Gegnerischer Tentakel im Clash, sonst -1. */
  opponent: number;
  /**
   * Energiepunkte unterwegs: Position jedes Punkts ab der Startzelle (älteste zuerst).
   * Jeder Punkt ist genau 1 Energie.
   */
  packets: number[];
  /** Angesammelte Bruchteile des Flusses, bis ein ganzer Punkt losgeschickt wird. */
  pending: number;
}

/** Energie-Schub nach einem Cut, fliegt schnell ins Ziel. */
export interface Burst {
  readonly id: number;
  readonly from: number;
  readonly to: number;
  readonly owner: ActiveFaction;
  readonly amount: number;
  readonly length: number;
  /** Position entlang der Achse from→to (Welteinheiten ab Startzelle). */
  position: number;
}

export type GameStatus = 'playing' | 'won' | 'lost';

export type GameEvent =
  | { type: 'connect'; tentacleId: number; owner: ActiveFaction }
  | { type: 'attach'; tentacleId: number }
  | { type: 'clash'; a: number; b: number }
  | { type: 'annihilate'; tentacleId: number; position: number }
  | { type: 'retract'; tentacleId: number; reason: RetractReason }
  | { type: 'cut'; tentacleId: number; fraction: number; burst: number }
  | { type: 'burst-hit'; cellId: number; owner: ActiveFaction; amount: number }
  | { type: 'packet-hit'; cellId: number; owner: ActiveFaction; tentacleId: number }
  | { type: 'relay'; cellId: number; tentacleId: number }
  | { type: 'capture'; cellId: number; from: Faction; to: ActiveFaction }
  | { type: 'game-over'; status: Exclude<GameStatus, 'playing'> };

export type RetractReason = 'manual' | 'cut' | 'no-energy' | 'capacity' | 'captured' | 'clash-lost' | 'reversed';

export interface GameState {
  cells: Cell[];
  tentacles: Tentacle[];
  bursts: Burst[];
  /** Ereignisse seit dem letzten Abholen (für Effekte, Sound, Haptik). */
  events: GameEvent[];
  time: number;
  status: GameStatus;
  nextId: number;
}

export interface CellDef {
  x: number;
  y: number;
  owner: Faction;
  energy: number;
}

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface LevelDef {
  id: number;
  name: string;
  /** Ein Satz, der in der Levelauswahl erscheint. */
  hint: string;
  difficulty: Difficulty;
  cells: CellDef[];
}

export type ConnectError =
  | 'game-over'
  | 'invalid-cell'
  | 'same-cell'
  | 'not-owner'
  | 'no-capacity'
  | 'exists';

export type ConnectResult = { ok: true; tentacleId: number } | { ok: false; reason: ConnectError };
