/**
 * AutoBalancer für Tendril: Zielquoten, Stellschrauben und Datenquellen.
 * Die Rechenregeln stecken spielneutral im Framework (`core-framework/balancing`).
 *
 * Datenquellen: Telemetrie der aktuellen Config-Version zuerst (echte Spieler); wo sie für ein
 * Level noch nicht reicht, die Simulation (Ersatzspieler-KI). Vorschläge werden nur angewendet,
 * wenn ein Mensch bestätigt; jede Anwendung bekommt eine neue configVersion (A/B) und lässt sich
 * zurücknehmen.
 */
import {
  DEFAULT_BALANCER,
  formatRate,
  nextVersion,
  patchFromChanges,
  suggest,
  type BalanceTarget,
  type Change,
  type Lever,
  type Observation,
  type Suggestion,
} from '../../core-framework/balancing/balancer';
import type { ConfigStore } from '../../core-framework/config/config-store';
import { browserStore, readJson, writeJson, type KeyValueStore } from '../../core-framework/storage/key-value';
import { computeDraftStats, computeMetrics } from '../../core-framework/telemetry/metrics';
import type { TelemetryRecord } from '../../core-framework/telemetry/telemetry';
import { ABILITIES, TUNABLE_ABILITIES } from './abilities';
import { CONFIG_DEFAULTS, type TendrilGameConfig } from './config';
import { LEVELS } from './levels';
import { RUN_STAGES, STAGE_PROFILES } from './run-levels';
import type { Proxy } from './simulation';
import type { Difficulty } from './types';

/** Zielquoten (Siege der Spieler). */
export const TARGET_RATES: Record<Difficulty | 'boss' | 'run', number> = {
  easy: 0.85,
  medium: 0.7,
  hard: 0.55,
  boss: 0.45,
  run: 0.3,
};

const DIFF_LABEL: Record<Difficulty, string> = { easy: 'Leicht', medium: 'Mittel', hard: 'Schwer' };

/** Ein Ziel je Level bzw. Run-Stufe (Schlüssel = Telemetrie-Level-ID). */
export function levelTargets(): BalanceTarget[] {
  return [
    ...LEVELS.map((l) => ({
      key: String(l.id),
      label: `Level ${l.id} „${l.name}“ (${l.boss ? 'Boss' : DIFF_LABEL[l.difficulty]})`,
      target: l.boss ? TARGET_RATES.boss : TARGET_RATES[l.difficulty],
    })),
    ...STAGE_PROFILES.slice(0, RUN_STAGES).map((p, i) => ({
      key: `run-${i + 1}`,
      label: `Run-Stufe ${i + 1} (${p.kind === 'boss' ? 'Mini-Boss' : DIFF_LABEL[p.difficulty]})`,
      target: p.kind === 'boss' ? TARGET_RATES.boss : TARGET_RATES[p.difficulty],
    })),
  ];
}

export const RUN_TARGET: BalanceTarget = { key: 'run', label: 'Ganzer Run', target: TARGET_RATES.run };

type Game = TendrilGameConfig;

/** Stellschrauben eines Levels: Gegner-Startenergie und KI-Tempo. */
export function levelLevers(game: Game, key: string): Lever[] {
  const l = game.balance.levels[key];
  if (!l) return [];
  return [
    { path: ['balance', 'levels', key, 'enemyEnergy'], label: 'Gegner-Startenergie', value: l.enemyEnergy, min: 0.6, max: 1.6, step: 0.05, effect: -0.8, maxDelta: 0.15 },
    { path: ['balance', 'levels', key, 'aiSpeed'], label: 'KI-Tempo', value: l.aiSpeed, min: 0.6, max: 1.6, step: 0.05, effect: -0.6, maxDelta: 0.15 },
  ];
}

/** Stellschraube einer Fähigkeit: ihre Stärke. */
export function abilityLever(game: Game, id: string): Lever {
  return {
    path: ['balance', 'abilities', id],
    label: 'Stärke',
    value: game.balance.abilities[id] ?? 1,
    min: 0.5,
    max: 1.5,
    step: 0.05,
    effect: 0.25,
    maxDelta: 0.25,
  };
}

export interface LevelStatus {
  target: BalanceTarget;
  telemetry: Observation;
  simulation: Observation | null;
}

export interface BalancerState {
  status: LevelStatus[];
  run: Observation;
  suggestions: Suggestion[];
  /** Entschiedene Matches der aktuellen Config-Version. */
  versionMatches: number;
}

/** Nur Daten der aktuellen Config-Version (sonst würden alte Werte die Messung verfälschen). */
export function forVersion(records: readonly TelemetryRecord[], version: string): TelemetryRecord[] {
  return records.filter((r) => r.v === version);
}

/**
 * Berechnet Status und Vorschläge. `sim`: Simulationsergebnisse (für die aktuelle Version) oder null.
 */
export function analyze(game: Game, records: readonly TelemetryRecord[], sim: readonly Observation[] | null): BalancerState {
  const m = computeMetrics(records);
  const d = computeDraftStats(records);
  const obsFromTelemetry = (key: string): Observation => {
    const l = m.byLevel.find((x) => x.levelId === key);
    const n = l?.winRate.n ?? 0;
    return { key, n, wins: Math.round((l?.winRate.value ?? 0) * n) };
  };

  const status = levelTargets().map((target) => ({
    target,
    telemetry: obsFromTelemetry(target.key),
    simulation: sim?.find((o) => o.key === target.key) ?? null,
  }));

  const suggestions: Suggestion[] = [];
  for (const s of status) {
    const levers = levelLevers(game, s.target.key);
    // Echte Daten haben Vorrang; die Simulation springt nur ein, wo sie noch nicht reichen.
    const pick = s.telemetry.n >= DEFAULT_BALANCER.minSamples ? suggest(s.target, s.telemetry, levers, 'telemetry') : suggest(s.target, s.simulation ?? undefined, levers, 'simulation');
    if (pick) suggestions.push(pick);
  }

  // Ganzer Run: nur wenn keine Stufe schon einen Vorschlag hat (sonst doppelt gedreht).
  const run: Observation = { key: 'run', n: d.runWinRate.n, wins: Math.round((d.runWinRate.value ?? 0) * d.runWinRate.n) };
  if (!suggestions.some((s) => s.key.startsWith('run-'))) {
    const levers = levelTargets()
      .filter((t) => t.key.startsWith('run-'))
      .flatMap((t) => levelLevers(game, t.key).filter((l) => l.label === 'Gegner-Startenergie'))
      .map((l) => ({ ...l, effect: -0.25, label: `${l.label} Stufe ${l.path[2]!.slice(4)}` }));
    const s = suggest(RUN_TARGET, run, levers, 'telemetry');
    if (s) suggestions.push(s);
  }

  // Fähigkeiten: Runs mit der Fähigkeit sollten etwa so oft gewinnen wie alle Runs.
  if (d.runWinRate.value !== null && d.runWinRate.n >= DEFAULT_BALANCER.minSamples) {
    const avg = d.runWinRate.value;
    for (const a of d.abilities) {
      if (!TUNABLE_ABILITIES.includes(a.id)) continue;
      const name = ABILITIES.find((x) => x.id === a.id)?.name ?? a.id;
      const target: BalanceTarget = { key: `ability:${a.id}`, label: `Fähigkeit „${name}“`, target: avg };
      const obs: Observation = { key: target.key, n: a.runWinRate.n, wins: Math.round((a.runWinRate.value ?? 0) * a.runWinRate.n) };
      const s = suggest(target, obs, [abilityLever(game, a.id)], 'telemetry', { tolerance: 0.1 });
      if (s) {
        const strong = s.observed > avg;
        s.reason = `Zu ${strong ? 'stark' : 'schwach'}: Runs mit ihr gewinnen ${formatRate(s.observed)} (±${formatRate(s.margin)}, ${s.n} Runs), alle Runs ${formatRate(avg)}.`;
        suggestions.push(s);
      }
    }
  }

  return { status, run, suggestions, versionMatches: m.matches.won + m.matches.lost };
}

// ---------------------------------------------------------------- Anwenden, Zurücknehmen

export interface AppliedChange {
  id: string;
  label: string;
  versionBefore: string;
  versionAfter: string;
  changes: Change[];
  at: number;
}

interface Saved {
  history: AppliedChange[];
  dismissed: string[];
}

/** Hält Verlauf und verworfene Vorschläge (lokal gespeichert). */
export class BalancerLog {
  private data: Saved;

  constructor(
    private readonly config: ConfigStore<TendrilGameConfig>,
    private readonly key = 'tendril:balancer',
    private readonly store: KeyValueStore | null = browserStore(),
  ) {
    const raw = readJson(store, key) as Partial<Saved> | null;
    this.data = {
      history: Array.isArray(raw?.history) ? raw.history : [],
      dismissed: Array.isArray(raw?.dismissed) ? raw.dismissed.filter((x): x is string => typeof x === 'string') : [],
    };
  }

  get history(): readonly AppliedChange[] {
    return this.data.history;
  }

  /** Verworfen gilt nur für dieselbe Config-Version (neue Daten → neue Entscheidung). */
  isDismissed(s: Suggestion): boolean {
    return this.data.dismissed.includes(`${this.config.version}#${s.id}`);
  }

  dismiss(s: Suggestion): void {
    this.data.dismissed.push(`${this.config.version}#${s.id}`);
    this.data.dismissed = this.data.dismissed.slice(-200);
    this.save();
  }

  /** Wendet einen Vorschlag an: neue Werte und neue configVersion. Gibt die neue Version zurück. */
  apply(s: Suggestion): string {
    const before = this.config.version;
    const after = nextVersion(before, CONFIG_DEFAULTS.configVersion);
    this.config.applyOverride({ configVersion: after, game: patchFromChanges(s.changes) as Partial<TendrilGameConfig> });
    this.data.history.push({ id: s.id, label: s.label, versionBefore: before, versionAfter: after, changes: s.changes, at: Date.now() });
    this.save();
    return after;
  }

  /** Nimmt die letzte Anwendung zurück (alte Werte und alte Version). */
  undo(): AppliedChange | null {
    const last = this.data.history.pop();
    if (!last) return null;
    this.config.applyOverride({ configVersion: last.versionBefore, game: patchFromChanges(last.changes, 'from') as Partial<TendrilGameConfig> });
    this.save();
    return last;
  }

  /** Setzt alle Balancing-Werte auf game.config.json zurück (andere Overrides bleiben). */
  resetAll(): void {
    const version = this.config.version.replace(/-ab\d+/, '');
    this.config.applyOverride({ configVersion: version, game: { balance: structuredClone(CONFIG_DEFAULTS.game.balance) } });
    this.data.history = [];
    this.save();
  }

  private save(): void {
    writeJson(this.store, this.key, this.data);
  }
}

export const PROXY_LABEL: Record<Exclude<Proxy, 'passive'>, string> = {
  easy: 'Anfänger',
  medium: 'Durchschnitt',
  hard: 'Profi',
};
