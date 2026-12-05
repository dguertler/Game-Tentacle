/*
 * Fortschritt und Einstellungen in localStorage. Versionierter Schlüssel; jeder Zugriff ist
 * abgesichert (privater Modus, volle Quota, kaputte Daten), damit das Spiel nie daran scheitert.
 */

export interface Progress {
  /** IDs geschaffter Levels. */
  completed: number[];
  /** Bestzeit pro Level-ID in Sekunden. */
  bestTimes: Record<string, number>;
  tutorialDone: boolean;
  sound: boolean;
  haptics: boolean;
}

const KEY = 'tendril:v1';

export function defaultProgress(): Progress {
  return { completed: [], bestTimes: {}, tutorialDone: false, sound: true, haptics: true };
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
  return p;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStore(): KeyValueStore | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // z. B. Safari mit blockierten Cookies
  }
}

export class ProgressStore {
  readonly data: Progress;

  constructor(private readonly store: KeyValueStore | null = defaultStore()) {
    this.data = this.load();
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
    this.save();
    return isBest;
  }

  set<K extends 'tutorialDone' | 'sound' | 'haptics'>(key: K, value: Progress[K]): void {
    this.data[key] = value;
    this.save();
  }

  private load(): Progress {
    try {
      const raw = this.store?.getItem(KEY);
      return raw ? sanitize(JSON.parse(raw)) : defaultProgress();
    } catch {
      return defaultProgress();
    }
  }

  private save(): void {
    try {
      this.store?.setItem(KEY, JSON.stringify(this.data));
    } catch {
      // Speichern ist optional; das Spiel läuft weiter.
    }
  }
}
