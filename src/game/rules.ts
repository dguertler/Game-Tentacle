/**
 * Alle Balancing-Werte an einer Stelle. Einheiten: Energie, Welteinheiten, Sekunden.
 * Die Welt ist 1000×1600 Einheiten groß.
 */
export const RULES = {
  maxEnergy: 100,
  /**
   * Regeneration eigener Zellen pro Sekunde, nach Stufe (0–3 Tentakel). Größere Zellen
   * regenerieren schneller, damit Wachstum sich lohnt und 1-gegen-1-Angriffe kein Patt sind.
   * Neutrale Zellen regenerieren nicht.
   */
  regenByTier: [1.5, 2, 2.5, 3] as const,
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
  /** Ein Clash gilt erst als verloren, wenn die Front so viele Punkte hinter der eigenen Zelle liegt. */
  clashSlackPackets: 1.5,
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

/** Regeneration pro Sekunde für eine Zelle mit dieser (effektiven) Energie. */
export function regenFor(energy: number): number {
  return RULES.regenByTier[tierFor(energy)] ?? 0;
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
