/**
 * Erfahrungspunkte, Level und Freischaltungen. Spielneutral: Das Spiel legt Kurven,
 * XP-Quellen und die Freischalt-Tabelle fest, dieses Modul rechnet nur.
 *
 * Kurve: Für den Aufstieg von Level n auf n+1 braucht man `base + step * (n - 1)` XP.
 * Frühe Level kommen schnell, spätere langsamer (lineares Wachstum der Schritte).
 */

export interface XpCurve {
  /** XP für den Aufstieg von Level 1 auf 2. */
  base: number;
  /** Jeder weitere Aufstieg kostet so viel mehr. */
  step: number;
  /** Höchstes Level (optional). */
  maxLevel?: number;
}

export interface LevelInfo {
  level: number;
  /** Gesamt-XP. */
  xp: number;
  /** XP innerhalb des aktuellen Levels. */
  into: number;
  /** XP, die das aktuelle Level bis zum nächsten braucht (0 bei Höchstlevel). */
  needed: number;
  /** Fortschritt zum nächsten Level, 0..1 (1 bei Höchstlevel). */
  fraction: number;
  maxed: boolean;
}

export interface XpGain {
  amount: number;
  before: LevelInfo;
  after: LevelInfo;
  /** Neu erreichte Level, aufsteigend. */
  levelsGained: number[];
}

/** XP, die der Aufstieg von `level` auf `level + 1` kostet. */
export function stepCost(curve: XpCurve, level: number): number {
  return Math.max(1, Math.round(curve.base + curve.step * (level - 1)));
}

/** Gesamt-XP, ab der `level` erreicht ist (Level 1 = 0). */
export function xpForLevel(curve: XpCurve, level: number): number {
  let total = 0;
  for (let l = 1; l < level; l++) total += stepCost(curve, l);
  return total;
}

export function levelInfo(curve: XpCurve, xp: number): LevelInfo {
  const total = Math.max(0, Math.floor(xp));
  let level = 1;
  let rest = total;
  while (curve.maxLevel === undefined || level < curve.maxLevel) {
    const cost = stepCost(curve, level);
    if (rest < cost) {
      return { level, xp: total, into: rest, needed: cost, fraction: rest / cost, maxed: false };
    }
    rest -= cost;
    level++;
  }
  return { level, xp: total, into: 0, needed: 0, fraction: 1, maxed: true };
}

/** Rechnet einen XP-Gewinn durch (verändert nichts). */
export function gainXp(curve: XpCurve, xp: number, amount: number): XpGain {
  const gained = Math.max(0, Math.floor(amount));
  const before = levelInfo(curve, xp);
  const after = levelInfo(curve, xp + gained);
  const levelsGained: number[] = [];
  for (let l = before.level + 1; l <= after.level; l++) levelsGained.push(l);
  return { amount: gained, before, after, levelsGained };
}

/**
 * Welcher Balken ist am nächsten an seinem nächsten Level? Diesen hebt der Endbildschirm hervor
 * (unfertige Ziele motivieren zum Weiterspielen). Balken im Höchstlevel zählen nicht.
 */
export function closestToNext<K extends string>(bars: readonly { id: K; info: LevelInfo }[]): K | null {
  let best: K | null = null;
  let bestFraction = -1;
  for (const b of bars) {
    if (b.info.maxed) continue;
    if (b.info.fraction > bestFraction) {
      best = b.id;
      bestFraction = b.info.fraction;
    }
  }
  return best;
}

/** Ein Eintrag der Freischalt-Tabelle. `kind` z. B. 'ability', 'skin', 'cell'. */
export interface Unlock<K extends string = string> {
  level: number;
  kind: K;
  id: string;
  label: string;
}

/** Ist `id` (der Art `kind`) bei diesem Level freigeschaltet? Nicht gelistete Dinge sind immer frei. */
export function isUnlocked<K extends string>(table: readonly Unlock<K>[], kind: K, id: string, level: number): boolean {
  const entry = table.find((u) => u.kind === kind && u.id === id);
  return !entry || entry.level <= level;
}

/** Freischaltungen, die zwischen den beiden Levels (ausschließlich `from`) dazukommen. */
export function unlocksBetween<K extends string>(table: readonly Unlock<K>[], from: number, to: number): Unlock<K>[] {
  return table.filter((u) => u.level > from && u.level <= to).sort((a, b) => a.level - b.level);
}

/** Die nächste noch gesperrte Freischaltung. */
export function nextUnlock<K extends string>(table: readonly Unlock<K>[], level: number): Unlock<K> | undefined {
  return [...table].sort((a, b) => a.level - b.level).find((u) => u.level > level);
}
