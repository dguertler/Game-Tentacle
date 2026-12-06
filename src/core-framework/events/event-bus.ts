/**
 * Typisierter Event-Bus: entkoppelt die Spielmechanik von den Meta-Systemen.
 * Das Spiel meldet nur, was passiert ist; Progression, Telemetrie usw. hören zu.
 * Ein fehlerhafter Zuhörer darf das Spiel nie anhalten – Fehler werden isoliert.
 */

/** Zuordnung Event-Name → Nutzdaten. */
export type EventMap = { [type: string]: object };

export type Listener<P> = (payload: P) => void;
export type AnyListener<M extends EventMap> = <K extends keyof M & string>(type: K, payload: M[K]) => void;

export class EventBus<M extends EventMap> {
  private readonly listeners = new Map<keyof M, Set<Listener<never>>>();
  private readonly anyListeners = new Set<AnyListener<M>>();

  /** Meldet einen Zuhörer an. Gibt eine Funktion zum Abmelden zurück. */
  on<K extends keyof M & string>(type: K, listener: Listener<M[K]>): () => void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    const entry = listener as Listener<never>;
    set.add(entry);
    return () => {
      set.delete(entry);
    };
  }

  /** Hört auf alle Events (z. B. für die Telemetrie). */
  onAny(listener: AnyListener<M>): () => void {
    this.anyListeners.add(listener);
    return () => {
      this.anyListeners.delete(listener);
    };
  }

  emit<K extends keyof M & string>(type: K, payload: M[K]): void {
    const set = this.listeners.get(type);
    if (set) {
      for (const listener of [...set]) this.call(() => (listener as Listener<M[K]>)(payload), type);
    }
    for (const listener of [...this.anyListeners]) this.call(() => listener(type, payload), type);
  }

  clear(): void {
    this.listeners.clear();
    this.anyListeners.clear();
  }

  private call(fn: () => void, type: string): void {
    try {
      fn();
    } catch (err) {
      console.error(`[event-bus] Zuhörer für „${type}“ ist fehlgeschlagen`, err);
    }
  }
}
