import type { PersonalityId } from './personalities';
export type Faction = 'player' | 'enemy' | 'enemy2' | 'enemy3' | 'neutral';
/** Fraktionen, die Tentakel ausfahren können. */
export type ActiveFaction = Exclude<Faction, 'neutral'>;
/** Gegner-Fraktionen: jede mit eigener KI und Farbe; sie bekämpfen auch einander. */
export type EnemyFaction = Exclude<ActiveFaction, 'player'>;
export const ENEMY_FACTIONS: readonly EnemyFaction[] = ['enemy', 'enemy2', 'enemy3'];
export const ACTIVE_FACTIONS: readonly ActiveFaction[] = ['player', ...ENEMY_FACTIONS];

/** Gehört die Zelle einem Gegner (egal welchem)? */
export function isEnemy(owner: Faction): owner is EnemyFaction {
  return owner !== 'player' && owner !== 'neutral';
}

/**
 * Zelltypen: normal; Brutzelle (erzeugt doppelt so viel Energie); Bollwerk (nimmt halben Schaden);
 * Mitochondrium (regeneriert 2,5× so schnell, darf aber nur eigene Zellen versorgen, nie angreifen).
 * Besondere Zelltypen werden freigeschaltet und erscheinen dann auch auf Run-Karten.
 */
export type CellKind = 'normal' | 'nursery' | 'bulwark' | 'mito' | 'synapse' | 'lysosome' | 'nucleus';

/**
 * Aussehen einer Boss-Zelle (nur Darstellung: größer, eigene Grafik). Die Regeln folgen
 * weiter dem Zelltyp `kind`.
 */
export type BossArt = 'mother' | 'powerhouse' | 'nerve' | 'fortress' | 'primal';

/**
 * Zellwand: ein festes Wandstück von (x1, y1) nach (x2, y2). Keine Verbindung kann hindurch –
 * man muss über andere Zellen außen herum gehen.
 */
/** Nebelfeld: verbirgt fremde Zellen darin, bis eine eigene Zelle nah genug ist. */
export interface FogZone { x: number; y: number; r: number; }

/** Säurezone: runder Fleck, der Energie in durchquerenden Tentakeln zersetzt. */
export interface AcidZone { x: number; y: number; r: number; }

/**
 * Membran: Wandstück, durch das Verbindungen nur in eine Richtung wachsen dürfen –
 * in Richtung (nx, ny) (Einheitsvektor, senkrecht zur Membran).
 */
export interface Membrane { x1: number; y1: number; x2: number; y2: number; nx: number; ny: number; }

export interface Wall {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Cell {
  readonly id: number;
  /** Zelltyp; ändert sich nur, wenn ein Lysosom platzt (wird dann normal). */
  kind: CellKind;
  readonly x: number;
  readonly y: number;
  owner: Faction;
  /** Energie in der Zelle selbst (0..maxEnergy). */
  energy: number;
  /** Überlauf aus dem letzten Tick, der über ausgehende Tentakel weitergeleitet wird. */
  overflow: number;
  /** Reihum-Zähler: auf welchen ausgehenden Tentakel der nächste durchgereichte Punkt geht. */
  relay: number;
  /** Bis zu diesem Zeitpunkt (Spielzeit) sendet die Zelle keine Energie (gelähmt). */
  stunUntil: number;
  /** Boss-Zelle (nur Darstellung). */
  readonly boss?: BossArt;
}

/**
 * Veränderungen der Grundregeln für eine Fraktion (z. B. durch Fähigkeiten im Run).
 * Faktoren sind Multiplikatoren (1 = unverändert).
 */
export interface Modifiers {
  /** Wachstumsgeschwindigkeit der Tentakel. */
  growSpeed: number;
  /** Geschwindigkeit der Energiepunkte. */
  packetSpeed: number;
  /** Fluss bzw. Regeneration. */
  flow: number;
  /** Energiekosten pro Länge. */
  cost: number;
  /** Stärke des Cut-Stoßes. */
  burst: number;
  /** Schaden, den eigene Zellen durch gegnerische Punkte und Stöße nehmen. */
  damageTaken: number;
  /** Schaden, den eigene Punkte und Stöße an fremden Zellen anrichten (Evolution „Schlagkraft“). */
  damageDealt: number;
  /** Zusätzlicher Schadens-Faktor für eigene Zellen ab 80 Energie. */
  fortress: number;
  /** So viele Sekunden nach Spielbeginn nehmen eigene Zellen keinen Schaden. */
  shieldSeconds: number;
  /** Anteil des angerichteten Schadens, der an die angreifende Zelle zurückfließt. */
  vampire: number;
  /** Anteil eines Cut-Stoßes, der zusätzlich die nächste fremde Zelle trifft. */
  splinter: number;
  /** Darf gegnerische Tentakel kappen (deren äußerer Teil verfällt). */
  sabotage: boolean;
  /** Schaden eines Kettenblitzes bei jeder Übernahme (0 = aus). */
  chainLightning: number;
  /** Zellen mit 100 Energie dürfen einen vierten Tentakel halten. */
  extraArm: boolean;
  /** So lange lähmt ein Cut-Stoß die getroffene Zelle (Sekunden). */
  cutStun: number;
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
  /** Kosten-Faktor beim Ausfahren (Modifiers.cost); gilt auch für Erstattung und Cut-Stoß. */
  readonly costFactor: number;
  /**
   * Energiepunkte unterwegs: Position jedes Punkts ab der Startzelle (älteste zuerst).
   * Jeder Punkt ist genau 1 Energie.
   */
  packets: number[];
  /** Angesammelte Bruchteile des Flusses, bis ein ganzer Punkt losgeschickt wird. */
  pending: number;
  /** Anteil der Punkte, den Säurezonen auf dem Weg zersetzen (0..1). */
  readonly acidLoss: number;
  /** Position (ab Startzelle), an der Punkte die Säure durchqueren. */
  readonly acidAt: number;
  /** Angesammelter Säure-Verlust, bis ein ganzer Punkt zersetzt wird. */
  acidCarry: number;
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
  | { type: 'dissolve'; tentacleId: number; position: number }
  /** Ein Lysosom platzt bei der Übernahme und schadet allen Zellen im Umkreis. */
  | { type: 'lysis'; cellId: number; hit: number[] }
  | { type: 'capture'; cellId: number; from: Faction; to: ActiveFaction }
  | { type: 'lightning'; from: number; to: number; owner: ActiveFaction; amount: number }
  | { type: 'splinter'; from: number; to: number; owner: ActiveFaction; amount: number }
  | { type: 'shielded'; cellId: number }
  /** Haltezeit erreicht: Die Zielzellen explodieren. */
  | { type: 'detonate'; owner: ActiveFaction; cells: number[] }
  /** Eine Zelle wird vom Geschoss der Explosion ausgelöscht. */
  | { type: 'erase'; cellId: number; owner: ActiveFaction }
  | { type: 'game-over'; status: Exclude<GameStatus, 'playing'> };

/**
 * Explosion nach erreichter Haltezeit: Die Zielzellen (`sources`) schleudern Energie auf alle
 * Zellen der Gegenseite (`targets`), die beim Aufschlag ausgelöscht werden.
 */
export interface Finale {
  owner: ActiveFaction;
  sources: number[];
  targets: number[];
  /** Verstrichene Zeit seit der Explosion in Sekunden. */
  t: number;
}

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
  /** Regel-Veränderungen je Fraktion (Standard: keine). */
  mods: Record<ActiveFaction, Modifiers>;
  /** Ziel des Levels. */
  goal: LevelGoal;
  /** Halten-Ziel: Sekunden, die alle markierten Zellen ununterbrochen `holdOwner` gehören. */
  holdTime: number;
  /** Halten-Ziel: Partei, der gerade alle markierten Zellen gehören (sonst null). */
  holdOwner: ActiveFaction | null;
  /** Halten-Ziel erreicht: Die Zielzellen explodieren, danach ist das Match entschieden. */
  finale: Finale | null;
  /** Vom Gegner eroberte eigene Zellen (für die Sterne). */
  lost: number;
  /** Zellwände des Levels (fest). */
  walls: readonly Wall[];
  /** Säurezonen des Levels (fest). */
  acid: readonly AcidZone[];
  /** Membranen des Levels (fest). */
  membranes: readonly Membrane[];
  /** Nebelfelder des Levels (nur Darstellung für den Spieler). */
  fog: readonly FogZone[];
}

/**
 * Ziel eines Levels. Erobern gilt immer: Hat der Gegner keine Zelle mehr, ist das Level gewonnen.
 *  - hold: alle markierten Zellen `seconds` Sekunden am Stück halten. Das gilt für jede Partei:
 *    Hält der Gegner sie so lange, ist das Match verloren.
 *  - survive: `seconds` Sekunden lang mindestens eine Zelle behalten
 */
export type LevelGoal =
  | { type: 'conquer' }
  | { type: 'hold'; cells: number[]; seconds: number }
  | { type: 'survive'; seconds: number }
  /** Eigenen Zellkern schützen: Fällt er, ist das Match verloren (Sieg wie bei „erobern“). */
  | { type: 'protect' }
  /** Gegnerischen Zellkern zerstören: Seine Eroberung gewinnt sofort. */
  | { type: 'destroy' };

/**
 * Sterne: ★ Ziel erreicht · ★★ Zielzeit (`time`) bzw. bei Überleben mindestens `endCells` eigene
 * Zellen am Ende · ★★★ zusätzlich höchstens `maxLost` eigene Zellen verloren.
 */
export interface StarRule {
  time?: number;
  endCells?: number;
  maxLost: number;
}

export interface CellDef {
  x: number;
  y: number;
  owner: Faction;
  energy: number;
  /** Zelltyp (Standard: normal). */
  kind?: CellKind;
  /** Boss-Zelle: größer und mit eigener Grafik. */
  boss?: BossArt;
}

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface LevelDef {
  id: number;
  name: string;
  /** Ein Satz, der in der Levelauswahl erscheint. */
  hint: string;
  difficulty: Difficulty;
  cells: CellDef[];
  /** Ziel (Standard: alle Gegner erobern). */
  goal?: LevelGoal;
  /** Regeln für den 2. und 3. Stern (nur Kampagne). */
  stars?: StarRule;
  /** Boss-Level am Ende eines Kapitels. */
  boss?: boolean;
  /** Zellwände (Standard: keine). */
  walls?: Wall[];
  /** Säurezonen (Standard: keine). */
  acid?: AcidZone[];
  /** Membranen (Standard: keine). */
  membranes?: Membrane[];
  /** Nebelfelder (Standard: keine). */
  fog?: FogZone[];
  /** Persönlichkeit je Gegner-Fraktion (Standard: ausgewogen). */
  ai?: Partial<Record<EnemyFaction, PersonalityId>>;
}

export type ConnectError =
  | 'game-over'
  | 'invalid-cell'
  | 'same-cell'
  | 'not-owner'
  | 'no-capacity'
  | 'exists'
  /** Eine Zellwand liegt im Weg. */
  | 'blocked'
  /** Eine Membran lässt nur in Pfeilrichtung durch. */
  | 'membrane'
  /** Mitochondrien versorgen nur eigene Zellen. */
  | 'supply-only';

export type ConnectResult = { ok: true; tentacleId: number } | { ok: false; reason: ConnectError };
