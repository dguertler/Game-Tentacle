/**
 * Alle Balancing-Werte an einer Stelle. Einheiten: Energie, Welteinheiten, Sekunden.
 * Die Welt ist 1000×1600 Einheiten groß.
 */
export const RULES = {
  maxEnergy: 100,
  /**
   * Energiepunkte pro Sekunde – je Verbindung bzw. als Regeneration einer Zelle ohne Verbindung.
   * Wächst linear mit der Energie der Zelle: 0 → flowMin, 100 → flowMax. Jede weitere Verbindung
   * sendet mit derselben Rate, zwei Verbindungen schicken also doppelt so viele Punkte.
   * Neutrale Zellen erzeugen nichts.
   */
  flowMin: 1,
  flowMax: 3,
  /** Wachstumsgeschwindigkeit eines Tentakels. */
  growSpeed: 280,
  /** Rückzugsgeschwindigkeit eines Tentakels. */
  retractSpeed: 560,
  /** Energie pro Welteinheit Tentakel-Länge (400 Einheiten ≈ 16 Energie). */
  costPerUnit: 1 / 25,
  /** Fluggeschwindigkeit eines Bursts nach einem Cut. */
  burstSpeed: 1800,
  /** Ab welcher Energie eine Zelle 1, 2 bzw. 3 Tentakel halten darf. */
  tierThresholds: [10, 40, 80] as const,
  cellRadiusMin: 28,
  cellRadiusMax: 66,
  /** Krümmung der Tentakel (0 = gerade Verbindungen). */
  tentacleBend: 0,
  /** Geschwindigkeit der Energiepunkte entlang eines Tentakels. */
  packetSpeed: 260,
} as const;

/** Wie viele ausgehende Tentakel eine Zelle mit dieser Energie halten darf. */
export function maxTentaclesFor(energy: number): number {
  const [t1, t2, t3] = RULES.tierThresholds;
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

/** Energie, die in einem Tentakel der angegebenen Länge steckt. */
export function tentacleEnergy(length: number): number {
  return Math.max(length, 0) * RULES.costPerUnit;
}
