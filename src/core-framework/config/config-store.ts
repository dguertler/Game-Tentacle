/**
 * Zentrale Konfiguration: Feature-Flags, A/B-Version (`configVersion`) und spielspezifische
 * Werte (z. B. Balancing). Basis ist die mitgelieferte game.config.json des Spiels; lokale
 * Overrides (später vom AutoBalancer oder aus einer Remote-Config) werden darübergelegt.
 */
import { browserStore, readJson, writeJson, type KeyValueStore } from '../storage/key-value';

export interface FrameworkConfig<G> {
  /** Version der Konfiguration; wird mit jedem Telemetrie-Event geloggt. */
  configVersion: string;
  /** Feature-Flags zum gezielten An- und Abschalten von Systemen. */
  features: Record<string, boolean>;
  /** Spielspezifische Werte. */
  game: G;
}

/** Rekursiv optionale Änderungen an einer Konfiguration. */
export type ConfigPatch<T> = {
  [K in keyof T]?: T[K] extends readonly unknown[] ? T[K] : T[K] extends object ? ConfigPatch<T[K]> : T[K];
};

export class ConfigStore<G> {
  private current: FrameworkConfig<G>;
  private override: ConfigPatch<FrameworkConfig<G>> = {};
  private readonly listeners = new Set<(config: FrameworkConfig<G>) => void>();

  constructor(
    private readonly base: FrameworkConfig<G>,
    private readonly key: string,
    private readonly store: KeyValueStore | null = browserStore(),
  ) {
    const saved = readJson(store, key);
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      this.override = saved as ConfigPatch<FrameworkConfig<G>>;
    }
    this.current = merge(base, this.override);
  }

  get value(): FrameworkConfig<G> {
    return this.current;
  }

  get version(): string {
    return this.current.configVersion;
  }

  /** Gibt es lokale Änderungen gegenüber der mitgelieferten Konfiguration? */
  get hasOverrides(): boolean {
    return Object.keys(this.override).length > 0;
  }

  isEnabled(feature: string): boolean {
    return this.current.features[feature] ?? false;
  }

  /** Legt Änderungen über die Basis und speichert sie (z. B. Vorschlag des AutoBalancers). */
  applyOverride(patch: ConfigPatch<FrameworkConfig<G>>): void {
    this.override = mergePatch(this.override, patch);
    this.commit();
  }

  /** Verwirft alle lokalen Änderungen. */
  resetOverrides(): void {
    this.override = {};
    this.commit();
  }

  onChange(listener: (config: FrameworkConfig<G>) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private commit(): void {
    this.current = merge(this.base, this.override);
    writeJson(this.store, this.key, this.override);
    for (const l of this.listeners) l(this.current);
  }
}

/**
 * Tiefes Zusammenführen ohne die Eingaben zu verändern. Werte werden nur übernommen, wenn sie
 * zum Typ der Basis passen (Arrays zusätzlich in Länge und Elementtyp) – Schutz vor kaputten
 * oder manipulierten Overrides. Neue Feature-Flags (boolesche Werte) dürfen hinzukommen.
 */
export function merge<T>(base: T, patch: unknown): T {
  if (patch === undefined) return clone(base);
  if (Array.isArray(base)) {
    const ok =
      Array.isArray(patch) && patch.length === base.length && patch.every((v, i) => typeof v === typeof base[i]);
    return clone(ok ? (patch as T) : base);
  }
  if (isPlainObject(base)) {
    if (!isPlainObject(patch)) return clone(base);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(base)) out[k] = merge(v, patch[k]);
    for (const [k, v] of Object.entries(patch)) if (!(k in base) && typeof v === 'boolean') out[k] = v;
    return out as T;
  }
  if (typeof patch !== typeof base) return base;
  if (typeof patch === 'number' && !Number.isFinite(patch)) return base;
  return patch as T;
}

/** Fasst zwei Overrides zusammen (der zweite gewinnt). */
function mergePatch<T>(a: T, b: unknown): T {
  if (!isPlainObject(a) || !isPlainObject(b)) return clone(b as T);
  const out: Record<string, unknown> = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = k in out ? mergePatch(out[k], v) : clone(v);
  return out as T;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function clone<T>(v: T): T {
  return v === undefined || v === null || typeof v !== 'object' ? v : (JSON.parse(JSON.stringify(v)) as T);
}
