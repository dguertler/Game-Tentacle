/*
 * Fortschritt und Einstellungen von Tendril. Gespeichert über den versionierten SaveStore des
 * Frameworks; Stände aus der ersten Version (Schlüssel `tendril:v1`) werden übernommen.
 */
import { browserStore, type KeyValueStore } from '../../core-framework/storage/key-value';
import { SaveStore, type SaveSchema } from '../../core-framework/storage/save-store';
import { sanitizeRun, type RunSnapshot } from '../../core-framework/run/run';

export type { KeyValueStore };

export interface Progress {
  /** IDs geschaffter Levels. */
  completed: number[];
  /** Bestzeit pro Level-ID in Sekunden. */
  bestTimes: Record<string, number>;
  tutorialDone: boolean;
  sound: boolean;
  haptics: boolean;
  /** Laufender Run (wird nach jeder Stufe gesichert), sonst null. */
  run: RunSnapshot | null;
  /** Auswahlen seit dem letzten epischen/legendären Angebot (Pity-Timer, über Runs hinweg). */
  pity: number;
  runStats: RunStats;
}

export interface RunStats {
  started: number;
  won: number;
  /** Höchste Zahl geschaffter Stufen in einem Run. */
  bestStage: number;
}


export function defaultProgress(): Progress {
  return {
    completed: [],
    bestTimes: {},
    tutorialDone: false,
    sound: true,
    haptics: true,
    run: null,
    pity: 0,
    runStats: { started: 0, won: 0, bestStage: 0 },
  };
}

/** Prüft und ergänzt gelesene Daten, statt ihnen blind zu vertrauen. */
export function sanitize(raw: unknown): Progress {
  const p = defaultProgress();
  if (!raw || typeof raw !== 'object') return p;
  const r = raw as Record<string, unknown>;
  if (Array.isArray(r.completed)) {
    p.completed = r.completed.filter((n): n is number => Number.isInteger(n) && (n as number) > 0);
  }
  if (r.bestTimes && typeof r.bestTimes === 'object') {
    for (const [k, v] of Object.entries(r.bestTimes as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) p.bestTimes[k] = v;
    }
  }
  if (typeof r.tutorialDone === 'boolean') p.tutorialDone = r.tutorialDone;
  if (typeof r.sound === 'boolean') p.sound = r.sound;
  if (typeof r.haptics === 'boolean') p.haptics = r.haptics;
  p.run = sanitizeRun(r.run);
  if (Number.isInteger(r.pity) && (r.pity as number) >= 0) p.pity = r.pity as number;
  if (r.runStats && typeof r.runStats === 'object') {
    const st = r.runStats as Record<string, unknown>;
    for (const k of ['started', 'won', 'bestStage'] as const) {
      const v = st[k];
      if (Number.isInteger(v) && (v as number) >= 0) p.runStats[k] = v as number;
    }
  }
  return p;
}

export const PROGRESS_SCHEMA: SaveSchema<Progress> = {
  key: 'tendril:save',
  version: 3,
  defaults: defaultProgress,
  sanitize,
  // Version 1 hatte dasselbe Datenformat, nur ohne Umschlag.
  // v2 → v3: Run-Modus (fehlende Felder ergänzt sanitize mit Standardwerten).
  migrations: { 1: (data) => data, 2: (data) => data },
  legacy: [{ key: 'tendril:v1', version: 1 }],
};

export class ProgressStore {
  private readonly save: SaveStore<Progress>;

  constructor(store: KeyValueStore | null = browserStore()) {
    this.save = new SaveStore(PROGRESS_SCHEMA, store);
  }

  get data(): Progress {
    return this.save.data;
  }

  isCompleted(levelId: number): boolean {
    return this.data.completed.includes(levelId);
  }

  /** Das erste Level ist immer offen, jedes weitere, sobald das vorherige geschafft ist. */
  isUnlocked(previousId: number | undefined): boolean {
    return previousId === undefined || this.isCompleted(previousId);
  }

  bestTime(levelId: number): number | undefined {
    return this.data.bestTimes[String(levelId)];
  }

  /** Trägt einen Sieg ein. Gibt true zurück, wenn es eine neue Bestzeit ist. */
  recordWin(levelId: number, seconds: number): boolean {
    if (!this.isCompleted(levelId)) this.data.completed.push(levelId);
    const best = this.bestTime(levelId);
    const isBest = best === undefined || seconds < best;
    if (isBest) this.data.bestTimes[String(levelId)] = seconds;
    this.save.save();
    return isBest;
  }

  set<K extends 'tutorialDone' | 'sound' | 'haptics' | 'run' | 'pity'>(key: K, value: Progress[K]): void {
    this.data[key] = value;
    this.save.save();
  }

  /** Speichert nach direkten Änderungen (z. B. an runStats). */
  commit(): void {
    this.save.save();
  }
}
