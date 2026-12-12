import { CONFIG_DEFAULTS } from './config';

/**
 * Alle Balancing-Werte an einer Stelle. Einheiten: Energie, Welteinheiten, Sekunden.
 * Die Welt ist 1000×1600 Einheiten groß. Die Werte kommen aus game.config.json und können
 * zur Laufzeit ersetzt werden (lokale Overrides, später der AutoBalancer).
 */
export interface Rules {
  maxEnergy: number;
  /**
   * Energiepunkte pro Sekunde – je Verbindung bzw. als Regeneration einer Zelle ohne Verbindung.
   * Wächst linear mit der Energie der Zelle: 0 → flowMin, 100 → flowMax. Jede weitere Verbindung
   * sendet mit derselben Rate, zwei Verbindungen schicken also doppelt so viele Punkte.
   * Neutrale Zellen erzeugen nichts.
   */
  flowMin: number;
  flowMax: number;
  /** Wachstumsgeschwindigkeit eines Tentakels. */
  growSpeed: number;
  /** Rückzugsgeschwindigkeit eines Tentakels. */
  retractSpeed: number;
  /** Energie pro Welteinheit Tentakel-Länge (0,04 → 1 Energie pro 25 Einheiten). */
  costPerUnit: number;
  /** Fluggeschwindigkeit eines Bursts nach einem Cut. */
  burstSpeed: number;
  /** Ab welcher Energie eine Zelle 1, 2 bzw. 3 Tentakel halten darf. */
  tierThresholds: readonly [number, number, number];
  cellRadiusMin: number;
  cellRadiusMax: number;
  /** Krümmung der Tentakel (0 = gerade Verbindungen). */
  tentacleBend: number;
  /** Geschwindigkeit der Energiepunkte entlang eines Tentakels. */
  packetSpeed: number;
}

/** Aktuell gültige Regeln (veränderliches Objekt, damit alle Module dieselben Werte sehen). */
export const RULES: Rules = { ...CONFIG_DEFAULTS.game.rules };

/** Übernimmt neue Regeln, z. B. nach einer Config-Änderung. */
export function applyRules(next: Rules): void {
  Object.assign(RULES, next);
}

/**
 * Wie viele ausgehende Tentakel eine Zelle mit dieser Energie halten darf.
 * Mit `extraArm` (Fähigkeit „Vierter Arm“) ab voller Energie einen mehr.
 */
export function maxTentaclesFor(energy: number, extraArm = false): number {
  const [t1, t2, t3] = RULES.tierThresholds;
  if (extraArm && energy >= RULES.maxEnergy) return 4;
  if (energy >= t3) return 3;
  if (energy >= t2) return 2;
  if (energy >= t1) return 1;
  return 0;
}

/** Stufe 0–3 einer Zelle mit dieser Energie (entspricht der Tentakel-Kapazität). */
export function tierFor(energy: number): number {
  return maxTentaclesFor(energy);
}

/** Energiepunkte pro Sekunde und Verbindung (bzw. Regeneration) bei dieser Zell-Energie. */
export function regenFor(energy: number): number {
  const k = Math.min(Math.max(energy / RULES.maxEnergy, 0), 1);
  return RULES.flowMin + (RULES.flowMax - RULES.flowMin) * k;
}

/** Radius einer Zelle in Welteinheiten, wächst mit der Energie. */
export function cellRadius(energy: number): number {
  const k = Math.min(Math.max(energy / RULES.maxEnergy, 0), 1);
  // Wurzel: kleine Zellen wachsen sichtbar, große nicht übermäßig.
  return RULES.cellRadiusMin + (RULES.cellRadiusMax - RULES.cellRadiusMin) * Math.sqrt(k);
}

/** Boss-Zellen erscheinen so viel größer als normale Zellen gleicher Energie. */
export const BOSS_SCALE = 1.7;

/** Bosse sind nie kleiner als dieser Radius, auch wenn ihre Energie sinkt. */
export const BOSS_MIN_RADIUS = 80;

/** Dargestellter Radius (Bosse größer); gilt auch für die Treffer-Fläche beim Tippen. */
export function displayRadius(c: { energy: number; boss?: string | undefined }): number {
  const r = cellRadius(c.energy);
  return c.boss ? Math.max(r * BOSS_SCALE, BOSS_MIN_RADIUS) : r;
}

/** Energie, die in einem Tentakel der angegebenen Länge steckt. */
export function tentacleEnergy(length: number): number {
  return Math.max(length, 0) * RULES.costPerUnit;
}
