/**
 * Ein Run: mehrere Stufen hintereinander. Nach jedem Sieg (außer dem letzten) wird eine
 * Fähigkeit gewählt; eine Niederlage beendet den Run. Spielneutral und speicherbar.
 */
import type { InventoryEntry } from '../inventory/inventory';

export interface RunSnapshot {
  /** Seed für die Karten des Runs. */
  seed: number;
  /** Aktuelle Stufe, 0-basiert. */
  stage: number;
  totalStages: number;
  /** Gewählte Fähigkeiten. */
  inventory: InventoryEntry[];
  /** Reihenfolge der Auswahlen (für die Telemetrie). */
  picks: string[];
  /** Wartet der Run auf eine Fähigkeiten-Auswahl, bevor die nächste Stufe startet? */
  awaitingPick: boolean;
  /** Das offene Angebot (gesichert, damit Neuladen kein neues Angebot würfelt). */
  offer: string[];
  /** Im Run gesammelte XP (Run-Level). */
  xp: number;
  /** Marken zum Neu-Würfeln eines Angebots (je Run-Level-Aufstieg eine). */
  rerolls: number;
  /** Bereits eingesetzte Marken (macht jedes neue Würfeln anders). */
  rerollsUsed: number;
  /** Stufe, in deren Auswahl der Bonus-Reroll (z. B. per Werbung) genutzt wurde; −1 = noch nie. */
  bonusRerollStage: number;
  /** Wurde die zweite Chance (verlorene Stufe wiederholen) in diesem Run genutzt? */
  secondChanceUsed: boolean;
}

export function createRunSnapshot(seed: number, totalStages: number): RunSnapshot {
  return { seed, stage: 0, totalStages, inventory: [], picks: [], awaitingPick: false, offer: [], xp: 0, rerolls: 0, rerollsUsed: 0, bonusRerollStage: -1, secondChanceUsed: false };
}

/** Prüft gespeicherte Daten; ungültige ergeben null. */
export function sanitizeRun(raw: unknown): RunSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const int = (v: unknown, min: number): v is number => Number.isInteger(v) && (v as number) >= min;
  if (!int(r.seed, -(2 ** 31)) || !int(r.totalStages, 1) || !int(r.stage, 0)) return null;
  if ((r.stage as number) >= (r.totalStages as number)) return null;
  const inventory = Array.isArray(r.inventory)
    ? r.inventory.filter(
        (e): e is InventoryEntry =>
          !!e && typeof e === 'object' && typeof (e as InventoryEntry).id === 'string' && int((e as InventoryEntry).stacks, 1),
      )
    : [];
  const picks = Array.isArray(r.picks) ? r.picks.filter((p): p is string => typeof p === 'string') : [];
  return {
    seed: r.seed as number,
    stage: r.stage as number,
    totalStages: r.totalStages as number,
    inventory,
    picks,
    awaitingPick: r.awaitingPick === true,
    offer: Array.isArray(r.offer) ? r.offer.filter((o): o is string => typeof o === 'string') : [],
    xp: int(r.xp, 0) ? r.xp : 0,
    rerolls: int(r.rerolls, 0) ? r.rerolls : 0,
    rerollsUsed: int(r.rerollsUsed, 0) ? r.rerollsUsed : 0,
    bonusRerollStage: int(r.bonusRerollStage, -1) ? r.bonusRerollStage : -1,
    secondChanceUsed: r.secondChanceUsed === true,
  };
}

export function isFinalStage(run: RunSnapshot): boolean {
  return run.stage >= run.totalStages - 1;
}
