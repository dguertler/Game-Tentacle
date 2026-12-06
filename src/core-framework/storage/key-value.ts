/** Minimale Speicher-Schnittstelle (localStorage, Speicher im Test, Capacitor Preferences …). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** localStorage, falls verfügbar (z. B. nicht in Safari mit blockierten Cookies). */
export function browserStore(): KeyValueStore | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Speicher im Arbeitsspeicher, z. B. für Tests. */
export function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

/** Liest JSON abgesichert; kaputte Daten oder Zugriffsfehler ergeben `null`. */
export function readJson(store: KeyValueStore | null, key: string): unknown {
  try {
    const raw = store?.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

/** Schreibt JSON abgesichert. Gibt false zurück, wenn es nicht geklappt hat (z. B. volle Quota). */
export function writeJson(store: KeyValueStore | null, key: string, value: unknown): boolean {
  try {
    store?.setItem(key, JSON.stringify(value));
    return !!store;
  } catch {
    return false;
  }
}
