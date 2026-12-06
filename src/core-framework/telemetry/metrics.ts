/**
 * Kennzahlen aus den Telemetrie-Events. Rein funktional, damit sie im Dashboard, im
 * AutoBalancer und in Tests gleich berechnet werden. Grundlage sind nur die Core-Events
 * (`match_started`, `match_ended`, `player_action`); Spiele können eigene Auswertungen ergänzen.
 */
import type { TelemetryRecord } from './telemetry';

/** Ein neues Match innerhalb dieser Zeit nach dem Ende gilt als „sofort nochmal“. */
export const IMMEDIATE_REPLAY_MS = 15_000;
const DAY_MS = 86_400_000;

export interface Rate {
  /** Anteil 0–1, `null` ohne Daten. */
  value: number | null;
  /** Anzahl der zugrunde liegenden Fälle. */
  n: number;
}

export interface LevelStats {
  levelId: string;
  played: number;
  winRate: Rate;
  abortRate: Rate;
  /** Durchschnittliche Dauer gewonnener Matches in Sekunden. */
  avgWinSeconds: number | null;
}

export interface Metrics {
  events: number;
  sessions: number;
  /** Aktive Kalendertage (UTC). */
  activeDays: number;
  /** Tage zwischen erstem und letztem Event. */
  spanDays: number;
  /** Anteil der Tage nach dem ersten, an denen gespielt wurde (grobe Retention-Schätzung). */
  returnRate: Rate;
  matches: { started: number; won: number; lost: number; aborted: number };
  winRate: Rate;
  abortRate: Rate;
  immediateReplayRate: Rate;
  /** Spieler-Aktionen pro Minute Spielzeit. */
  apm: number | null;
  avgSessionMinutes: number | null;
  matchesPerSession: number | null;
  byLevel: LevelStats[];
  /** Siegquote je Config-Version (A/B-Vergleich). */
  byConfigVersion: { version: string; winRate: Rate }[];
}

interface Ended {
  t: number;
  s: string;
  v: string;
  levelId: string;
  result: string;
  durationMs: number;
}

export function computeMetrics(records: readonly TelemetryRecord[]): Metrics {
  const ended: Ended[] = [];
  const starts: TelemetryRecord[] = [];
  const sessions = new Map<string, { first: number; last: number }>();
  const days = new Set<number>();
  let actions = 0;

  for (const r of records) {
    const span = sessions.get(r.s);
    if (span) span.last = Math.max(span.last, r.t);
    else sessions.set(r.s, { first: r.t, last: r.t });
    days.add(Math.floor(r.t / DAY_MS));
    if (r.type === 'match_started') starts.push(r);
    else if (r.type === 'player_action') actions++;
    else if (r.type === 'match_ended') {
      const p = r.p as Record<string, unknown>;
      ended.push({
        t: r.t,
        s: r.s,
        v: r.v,
        levelId: String(p.levelId ?? '?'),
        result: String(p.result ?? '?'),
        durationMs: typeof p.durationMs === 'number' ? p.durationMs : 0,
      });
    }
  }

  const won = ended.filter((e) => e.result === 'won');
  const lost = ended.filter((e) => e.result === 'lost');
  const decided = [...won, ...lost];

  // Sofort nochmal: nach einem Sieg/einer Niederlage startet in derselben Sitzung kurz danach ein neues Match.
  let replays = 0;
  for (const e of decided) {
    if (starts.some((s) => s.s === e.s && s.t >= e.t && s.t - e.t <= IMMEDIATE_REPLAY_MS)) replays++;
  }

  const playMs = ended.reduce((sum, e) => sum + e.durationMs, 0);
  const sessionMs = [...sessions.values()].reduce((sum, s) => sum + (s.last - s.first), 0);
  const dayList = [...days].sort((a, b) => a - b);
  const spanDays = dayList.length > 0 ? dayList[dayList.length - 1]! - dayList[0]! : 0;

  return {
    events: records.length,
    sessions: sessions.size,
    activeDays: days.size,
    spanDays,
    returnRate: rate(Math.max(0, days.size - 1), spanDays),
    matches: { started: starts.length, won: won.length, lost: lost.length, aborted: ended.length - decided.length },
    winRate: rate(won.length, decided.length),
    abortRate: rate(ended.length - decided.length, ended.length),
    immediateReplayRate: rate(replays, decided.length),
    apm: playMs > 0 ? actions / (playMs / 60_000) : null,
    avgSessionMinutes: sessions.size > 0 ? sessionMs / sessions.size / 60_000 : null,
    matchesPerSession: sessions.size > 0 ? starts.length / sessions.size : null,
    byLevel: groupBy(ended, (e) => e.levelId).map(([levelId, list]) => levelStats(levelId, list)),
    byConfigVersion: groupBy(ended, (e) => e.v).map(([version, list]) => {
      const w = list.filter((e) => e.result === 'won').length;
      const l = list.filter((e) => e.result === 'lost').length;
      return { version, winRate: rate(w, w + l) };
    }),
  };
}

function levelStats(levelId: string, list: Ended[]): LevelStats {
  const won = list.filter((e) => e.result === 'won');
  const lost = list.filter((e) => e.result === 'lost').length;
  return {
    levelId,
    played: list.length,
    winRate: rate(won.length, won.length + lost),
    abortRate: rate(list.length - won.length - lost, list.length),
    avgWinSeconds: won.length > 0 ? won.reduce((s, e) => s + e.durationMs, 0) / won.length / 1000 : null,
  };
}

export function rate(hits: number, n: number): Rate {
  return { value: n > 0 ? hits / n : null, n };
}

function groupBy<T>(list: T[], key: (item: T) => string): [string, T[]][] {
  const map = new Map<string, T[]>();
  for (const item of list) {
    const k = key(item);
    const group = map.get(k);
    if (group) group.push(item);
    else map.set(k, [item]);
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
}
