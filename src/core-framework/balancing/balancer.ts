/**
 * AutoBalancer: vergleicht beobachtete Siegquoten (Telemetrie oder Simulation) mit Zielquoten
 * und schlägt kleine Änderungen an Stellschrauben vor. Er ändert selbst nichts – ein Mensch
 * bestätigt jeden Vorschlag. Spielneutral: Was eine Stellschraube ist und wie stark sie wirkt,
 * legt das Spiel fest.
 *
 * Vorgehen (bewusst vorsichtig):
 *  - erst ab einer Mindestzahl an Matches,
 *  - nur außerhalb einer Toleranz um das Ziel,
 *  - je Vorschlag höchstens ein Teil der Lücke (kleine Schritte, dann neu messen),
 *  - die Lücke wird gleichmäßig auf die Stellschrauben eines Ziels verteilt.
 */

export interface BalanceTarget {
  /** Schlüssel, unter dem Beobachtungen gezählt werden (z. B. Level-ID). */
  key: string;
  label: string;
  /** Gewünschte Siegquote 0–1. */
  target: number;
}

export interface Observation {
  key: string;
  wins: number;
  /** Entschiedene Matches (Siege + Niederlagen). */
  n: number;
}

export interface Lever {
  /** Pfad in der Spiel-Config, z. B. ['balance', 'levels', '2', 'enemyEnergy']. */
  path: readonly string[];
  label: string;
  value: number;
  min: number;
  max: number;
  /** Raster der Werte (z. B. 0.05). */
  step: number;
  /** Geschätzte Änderung der Siegquote je +1 im Wert (negativ = macht es schwerer). */
  effect: number;
  /** Größte Änderung des Werts pro Vorschlag. */
  maxDelta?: number;
}

export interface Change {
  path: readonly string[];
  label: string;
  from: number;
  to: number;
}

export type DataSource = 'telemetry' | 'simulation';

export interface Suggestion {
  /** Stabil für dieselbe Lage (Ziel, Quelle, Änderungen) – zum Verwerfen. */
  id: string;
  key: string;
  label: string;
  source: DataSource;
  n: number;
  observed: number;
  target: number;
  /** Geschätzte Siegquote nach der Änderung. */
  expected: number;
  /** ± Spanne der Beobachtung (95 %, Wilson). */
  margin: number;
  changes: Change[];
  reason: string;
}

export interface BalancerOptions {
  /** Mindestzahl entschiedener Matches für einen Vorschlag. */
  minSamples: number;
  /** Abweichung vom Ziel, die noch als „passt“ gilt. */
  tolerance: number;
  /** Höchstens so viel der Lücke wird pro Vorschlag geschlossen. */
  maxShift: number;
}

export const DEFAULT_BALANCER: BalancerOptions = { minSamples: 20, tolerance: 0.05, maxShift: 0.15 };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Rundet auf das Raster und entfernt Gleitkomma-Reste. */
function snap(v: number, step: number): number {
  return Number((Math.round(v / step) * step).toFixed(6));
}

/** Halbe Breite des 95-%-Wilson-Intervalls einer Quote (auch bei 0 % und 100 % sinnvoll). */
export function margin(p: number, n: number): number {
  if (n <= 0) return 1;
  const z2 = 1.96 * 1.96;
  return (1.96 * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
}

/** Quote als Prozent mit geschütztem Leerzeichen, z. B. „70 %“. */
export const formatRate = (v: number): string => `${Math.round(v * 100)}\u00a0%`;

/**
 * Vorschlag für ein Ziel – oder null, wenn zu wenig Daten, die Quote im Ziel liegt oder keine
 * Stellschraube mehr Spielraum hat.
 */
export function suggest(
  target: BalanceTarget,
  obs: Observation | undefined,
  levers: readonly Lever[],
  source: DataSource,
  options: Partial<BalancerOptions> = {},
): Suggestion | null {
  const o = { ...DEFAULT_BALANCER, ...options };
  if (!obs || obs.n < o.minSamples || levers.length === 0) return null;
  const observed = obs.wins / obs.n;
  const gap = target.target - observed;
  if (Math.abs(gap) <= o.tolerance + 1e-9) return null;

  const shift = clamp(gap, -o.maxShift, o.maxShift);
  const share = shift / levers.length;
  const changes: Change[] = [];
  let expectedShift = 0;
  for (const l of levers) {
    if (l.effect === 0) continue;
    let delta = share / l.effect;
    if (l.maxDelta !== undefined) delta = clamp(delta, -l.maxDelta, l.maxDelta);
    const to = snap(clamp(l.value + delta, l.min, l.max), l.step);
    if (to === l.value) continue;
    changes.push({ path: l.path, label: l.label, from: l.value, to });
    expectedShift += (to - l.value) * l.effect;
  }
  if (changes.length === 0) return null;

  const expected = clamp(observed + expectedShift, 0, 1);
  const m = margin(observed, obs.n);
  const dir = gap > 0 ? 'Zu schwer' : 'Zu leicht';
  const from = source === 'telemetry' ? 'echte Matches' : 'simulierte Matches';
  return {
    id: `${target.key}|${source}|${changes.map((c) => `${c.path.join('.')}=${c.to}`).join(',')}`,
    key: target.key,
    label: target.label,
    source,
    n: obs.n,
    observed,
    target: target.target,
    expected,
    margin: m,
    changes,
    reason: `${dir}: Siegquote ${formatRate(observed)} (±${formatRate(m)}, ${obs.n} ${from}), Ziel ${formatRate(target.target)}.`,
  };
}

/** Baut aus Änderungen ein verschachteltes Objekt für einen Config-Override. */
export function patchFromChanges(changes: readonly Change[], pick: 'from' | 'to' = 'to'): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const c of changes) {
    let node = root;
    c.path.forEach((k, i) => {
      if (i === c.path.length - 1) node[k] = c[pick];
      else node = (node[k] ??= {}) as Record<string, unknown>;
    });
  }
  return root;
}

/**
 * Nächste A/B-Version: `basis-ab1`, `basis-ab2` … Andere Zusätze (z. B. `+dev`) bleiben erhalten.
 */
export function nextVersion(current: string, base: string): string {
  const m = /-ab(\d+)/.exec(current);
  const n = m ? Number(m[1]) + 1 : 1;
  const suffix = current.startsWith(base) ? current.slice(base.length).replace(/-ab\d+/, '') : '';
  return `${base}-ab${n}${suffix}`;
}
