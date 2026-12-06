/**
 * Telemetrie: protokolliert jedes Event vom Bus mit Zeit, Sitzung und `configVersion`.
 * Gespeichert wird lokal als Ringpuffer (älteste Einträge fallen raus). Es werden keine
 * persönlichen Daten erfasst – nur eine zufällige Geräte-ID und die Spiel-Events.
 * Eine Cloud-Anbindung (z. B. Supabase) kann über `TelemetryCloudAdapter` nachgerüstet werden.
 */
import type { EventBus, EventMap } from '../events/event-bus';
import { browserStore, readJson, writeJson, type KeyValueStore } from '../storage/key-value';

export interface TelemetryRecord {
  /** Zeitpunkt (ms seit 1970). */
  t: number;
  /** Sitzung (ein App-Start). */
  s: string;
  /** Config-Version zum Zeitpunkt des Events (für A/B-Vergleiche). */
  v: string;
  /** Event-Typ. */
  type: string;
  /** Nutzdaten des Events. */
  p: object;
}

/** Schnittstelle für einen späteren Upload. Wird erst mit Zustimmung der Spieler genutzt. */
export interface TelemetryCloudAdapter {
  upload(deviceId: string, records: readonly TelemetryRecord[]): Promise<void>;
}

export interface TelemetryOptions {
  /** Präfix der Speicherschlüssel, z. B. 'tendril:telemetry'. */
  key: string;
  /** Liefert die aktuelle Config-Version. */
  configVersion: () => string;
  /** Höchstzahl gespeicherter Events. */
  capacity?: number;
  /** Nach so vielen neuen Events wird automatisch gespeichert. */
  flushEvery?: number;
  store?: KeyValueStore | null;
  now?: () => number;
}

const DEFAULT_CAPACITY = 5000;

export class TelemetryLogger {
  readonly deviceId: string;
  readonly sessionId: string;
  private records: TelemetryRecord[];
  private unsaved = 0;
  private readonly capacity: number;
  private readonly flushEvery: number;
  private readonly store: KeyValueStore | null;
  private readonly now: () => number;

  constructor(private readonly options: TelemetryOptions) {
    this.capacity = options.capacity ?? DEFAULT_CAPACITY;
    this.flushEvery = options.flushEvery ?? 20;
    this.store = options.store === undefined ? browserStore() : options.store;
    this.now = options.now ?? Date.now;
    this.deviceId = this.loadDeviceId();
    this.sessionId = randomId();
    this.records = this.loadRecords();
  }

  /** Protokolliert ab jetzt alle Events eines Busses. Gibt eine Funktion zum Abmelden zurück. */
  attach<M extends EventMap>(bus: EventBus<M>): () => void {
    return bus.onAny((type, payload) => this.log(type, payload));
  }

  log(type: string, payload: object = {}): void {
    this.records.push({ t: this.now(), s: this.sessionId, v: this.options.configVersion(), type, p: payload });
    if (this.records.length > this.capacity) this.records.splice(0, this.records.length - this.capacity);
    if (++this.unsaved >= this.flushEvery) this.flush();
  }

  /** Alle gespeicherten Events, älteste zuerst. */
  get all(): readonly TelemetryRecord[] {
    return this.records;
  }

  /** Speichert ausstehende Events (z. B. wenn die App in den Hintergrund geht). */
  flush(): void {
    if (this.unsaved === 0) return;
    // Volle Quota? Dann mit der Hälfte erneut versuchen, statt ganz aufzugeben.
    if (!writeJson(this.store, this.recordsKey, this.records) && this.records.length > 100) {
      this.records = this.records.slice(Math.floor(this.records.length / 2));
      writeJson(this.store, this.recordsKey, this.records);
    }
    this.unsaved = 0;
  }

  /** Löscht alle Events (z. B. aus dem Debug-Dashboard). */
  clear(): void {
    this.records = [];
    this.unsaved = 1;
    this.flush();
  }

  /** Alle Daten als JSON, z. B. zum Kopieren aus dem Debug-Dashboard. */
  export(): string {
    return JSON.stringify({ deviceId: this.deviceId, records: this.records });
  }

  /** Lädt die Events hoch, falls ein Adapter gesetzt ist. */
  async upload(cloud: TelemetryCloudAdapter): Promise<void> {
    this.flush();
    await cloud.upload(this.deviceId, this.records);
  }

  private get recordsKey(): string {
    return `${this.options.key}:events`;
  }

  private loadDeviceId(): string {
    const key = `${this.options.key}:device`;
    const saved = readJson(this.store, key);
    if (typeof saved === 'string' && saved.length > 0) return saved;
    const id = randomId();
    writeJson(this.store, key, id);
    return id;
  }

  private loadRecords(): TelemetryRecord[] {
    const raw = readJson(this.store, this.recordsKey);
    if (!Array.isArray(raw)) return [];
    return raw.filter(isRecord).slice(-this.capacity);
  }
}

function isRecord(r: unknown): r is TelemetryRecord {
  if (!r || typeof r !== 'object') return false;
  const x = r as Record<string, unknown>;
  return (
    typeof x.t === 'number' &&
    typeof x.s === 'string' &&
    typeof x.v === 'string' &&
    typeof x.type === 'string' &&
    !!x.p &&
    typeof x.p === 'object'
  );
}

function randomId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // ältere Browser
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
