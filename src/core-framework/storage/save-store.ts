/**
 * Versionierter Speicherstand. Gespeichert wird ein Umschlag mit `schemaVersion`; beim Laden
 * werden ältere Stände Schritt für Schritt migriert und danach geprüft (sanitize), statt den
 * Daten blind zu vertrauen. Speichern ist optional: Das Spiel läuft auch ohne Speicher weiter.
 */
import { browserStore, readJson, writeJson, type KeyValueStore } from './key-value';

export interface SaveEnvelope {
  schemaVersion: number;
  /** Zeitpunkt des Speicherns (ms seit 1970), für den Abgleich mit der Cloud. */
  savedAt: number;
  data: unknown;
}

export interface SaveSchema<T> {
  /** Schlüssel im Speicher. */
  key: string;
  /** Aktuelle Schema-Version. */
  version: number;
  defaults(): T;
  /** Prüft und ergänzt Daten der aktuellen Version. */
  sanitize(raw: unknown): T;
  /** Migration von Version n auf n + 1, Schlüssel = n. */
  migrations?: Record<number, (data: unknown) => unknown>;
  /** Ältere Schlüssel ohne Umschlag (rohe Daten) mit ihrer Version. */
  legacy?: { key: string; version: number }[];
}

/** Schnittstelle für eine spätere Cloud-Sicherung (z. B. Supabase). */
export interface CloudSaveAdapter {
  pull(key: string): Promise<SaveEnvelope | null>;
  push(key: string, envelope: SaveEnvelope): Promise<void>;
}

export class SaveStore<T> {
  data: T;
  private savedAt = 0;

  constructor(
    private readonly schema: SaveSchema<T>,
    private readonly store: KeyValueStore | null = browserStore(),
    private readonly now: () => number = Date.now,
  ) {
    this.data = this.load();
  }

  save(): void {
    this.savedAt = this.now();
    writeJson(this.store, this.schema.key, this.envelope());
  }

  /** Setzt alles auf die Standardwerte zurück. */
  reset(): void {
    this.data = this.schema.defaults();
    this.save();
  }

  /** Gleicht mit der Cloud ab: Der neuere Stand gewinnt. */
  async sync(cloud: CloudSaveAdapter): Promise<'pulled' | 'pushed' | 'unchanged'> {
    const remote = await cloud.pull(this.schema.key);
    if (remote && remote.savedAt > this.savedAt) {
      const upgraded = this.upgrade(remote);
      if (upgraded !== null) {
        this.data = upgraded;
        this.savedAt = remote.savedAt;
        writeJson(this.store, this.schema.key, this.envelope());
        return 'pulled';
      }
    }
    if (!remote || remote.savedAt < this.savedAt) {
      await cloud.push(this.schema.key, this.envelope());
      return 'pushed';
    }
    return 'unchanged';
  }

  private envelope(): SaveEnvelope {
    return { schemaVersion: this.schema.version, savedAt: this.savedAt, data: this.data };
  }

  private load(): T {
    const raw = readJson(this.store, this.schema.key);
    if (isEnvelope(raw)) {
      this.savedAt = raw.savedAt;
      return this.upgrade(raw) ?? this.schema.defaults();
    }
    // Älterer Speicherstand ohne Umschlag? Dann übernehmen und im neuen Format sichern.
    for (const legacy of this.schema.legacy ?? []) {
      const old = readJson(this.store, legacy.key);
      if (old === null) continue;
      const upgraded = this.upgrade({ schemaVersion: legacy.version, savedAt: 0, data: old });
      if (upgraded === null) continue;
      this.data = upgraded;
      this.save();
      return upgraded;
    }
    return this.schema.defaults();
  }

  /** Migriert einen Umschlag auf die aktuelle Version. `null`, wenn das nicht geht. */
  private upgrade(env: SaveEnvelope): T | null {
    let version = env.schemaVersion;
    let data = env.data;
    // Ein Stand aus einer neueren App-Version lässt sich nicht sicher lesen.
    if (version > this.schema.version) return null;
    while (version < this.schema.version) {
      const step = this.schema.migrations?.[version];
      if (!step) return null;
      try {
        data = step(data);
      } catch {
        return null;
      }
      version++;
    }
    return this.schema.sanitize(data);
  }
}

function isEnvelope(raw: unknown): raw is SaveEnvelope {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  return Number.isInteger(r.schemaVersion) && typeof r.savedAt === 'number' && 'data' in r;
}
