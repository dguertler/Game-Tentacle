/**
 * Tägliche Inhalte: Tages-Run (gleicher Seed und Modifikator für den ganzen Tag), drei
 * Tagesziele mit Sporen-Belohnung und eine Serie mit einem Schutztag. Reine Logik ohne DOM,
 * der Tag ist der lokale Kalendertag des Geräts.
 */
import { createRng } from '../../core-framework/util/random';
import type { Modifiers } from './types';

// ------------------------------------------------------------------------------- Tage

/** Lokaler Kalendertag als `JJJJ-MM-TT`. */
export function dayKey(date = new Date()): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

/** Fortlaufende Tagesnummer (für Abstände zwischen zwei Tagen). */
export function dayIndex(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round(Date.UTC(y!, (m ?? 1) - 1, d ?? 1) / 86_400_000);
}

/** Seed des Tages (gleich für alle Spieler an diesem Tag). */
export function daySeed(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  return (h ^ 0x7e5d) >>> 0;
}

// ------------------------------------------------------------------------- Tages-Run

export interface DailyModifier {
  id: string;
  label: string;
  text: string;
  /** Wirkt auf alle Parteien gleich. */
  apply(m: Modifiers): Modifiers;
}

export const DAILY_MODIFIERS: readonly DailyModifier[] = [
  { id: 'swift', label: 'Flinke Ranken', text: 'Alle Ranken wachsen 50 % schneller.', apply: (m) => ({ ...m, growSpeed: m.growSpeed * 1.5 }) },
  { id: 'rich', label: 'Nährboden', text: 'Alle Zellen regenerieren 30 % schneller.', apply: (m) => ({ ...m, flow: m.flow * 1.3 }) },
  { id: 'thin', label: 'Dünne Membran', text: 'Alle Zellen nehmen 25 % mehr Schaden.', apply: (m) => ({ ...m, damageTaken: m.damageTaken * 1.25 }) },
  { id: 'light', label: 'Leichte Ranken', text: 'Verbindungen kosten 30 % weniger.', apply: (m) => ({ ...m, cost: m.cost * 0.7 }) },
  { id: 'rush', label: 'Eilpost', text: 'Energiepunkte fliegen 40 % schneller.', apply: (m) => ({ ...m, packetSpeed: m.packetSpeed * 1.4 }) },
];

export function dailyModifier(key: string): DailyModifier {
  return DAILY_MODIFIERS[daySeed(key) % DAILY_MODIFIERS.length]!;
}

/** Sporen für den ersten geschafften Tages-Run eines Tages. */
export const DAILY_RUN_REWARD = 100;

// ------------------------------------------------------------------------ Tagesziele

export type GoalType = 'capture' | 'win' | 'stars3' | 'cut' | 'dailyStage' | 'fastWin';

interface GoalTemplate {
  type: GoalType;
  /** Mögliche Zielwerte mit ihrer Belohnung (Sporen). */
  tiers: readonly { target: number; reward: number }[];
  text(target: number): string;
  /** Nur anbieten, wenn der Run-Modus schon offen ist. */
  needsRun?: boolean;
}

const TEMPLATES: readonly GoalTemplate[] = [
  { type: 'capture', tiers: [{ target: 20, reward: 20 }, { target: 30, reward: 30 }, { target: 40, reward: 40 }], text: (n) => `Erobere ${n} Zellen` },
  { type: 'win', tiers: [{ target: 2, reward: 20 }, { target: 3, reward: 30 }], text: (n) => `Gewinne ${n} Matches` },
  { type: 'stars3', tiers: [{ target: 1, reward: 30 }], text: () => 'Hol 3 Sterne in einem Level' },
  { type: 'cut', tiers: [{ target: 3, reward: 20 }, { target: 5, reward: 30 }], text: (n) => `Kappe ${n}-mal eine eigene Ranke` },
  { type: 'dailyStage', tiers: [{ target: 1, reward: 30 }, { target: 2, reward: 40 }], text: (n) => `Schaffe ${n} ${n === 1 ? 'Stufe' : 'Stufen'} im Tages-Run`, needsRun: true },
  { type: 'fastWin', tiers: [{ target: 1, reward: 30 }], text: () => 'Gewinne ein Match in unter 90 Sekunden' },
];

/** Bonus, wenn alle drei Ziele des Tages geschafft sind. */
export const DAILY_ALL_BONUS = 50;
export const FAST_WIN_SECONDS = 90;

export interface DailyGoal {
  type: GoalType;
  target: number;
  reward: number;
  progress: number;
}

export interface DailyState {
  /** Tag, für den `goals` gelten. */
  day: string;
  goals: DailyGoal[];
  bonusPaid: boolean;
  /** Serie: Zahl der gezählten Tage und der zuletzt gezählte Tag. */
  streak: number;
  streakDay: string;
  /** Tag des laufenden Tages-Runs ('' = der laufende Run ist kein Tages-Run). */
  runDay: string;
  /** Tag, an dem die Tages-Run-Belohnung zuletzt gezahlt wurde. */
  runRewardDay: string;
  /** Beste geschaffte Stufen im Tages-Run am Tag `runBestDay`. */
  runBest: number;
  runBestDay: string;
}

export function defaultDaily(): DailyState {
  return { day: '', goals: [], bonusPaid: false, streak: 0, streakDay: '', runDay: '', runRewardDay: '', runBest: 0, runBestDay: '' };
}

export function goalText(g: Pick<DailyGoal, 'type' | 'target'>): string {
  return TEMPLATES.find((t) => t.type === g.type)!.text(g.target);
}

/** Drei verschiedene Ziele für den Tag (fest je Tag, damit Neuladen nichts ändert). */
export function goalsFor(key: string, runAvailable: boolean): DailyGoal[] {
  const rng = createRng(daySeed(key) ^ 0x60a1);
  const pool = TEMPLATES.filter((t) => runAvailable || !t.needsRun);
  const goals: DailyGoal[] = [];
  while (goals.length < 3 && pool.length > 0) {
    const t = pool.splice(Math.floor(rng() * pool.length), 1)[0]!;
    const tier = t.tiers[Math.floor(rng() * t.tiers.length)]!;
    goals.push({ type: t.type, target: tier.target, reward: tier.reward, progress: 0 });
  }
  return goals;
}

/** Neuer Tag → neue Ziele. Gibt true zurück, wenn sich etwas geändert hat. */
export function rollOver(s: DailyState, today: string, runAvailable: boolean): boolean {
  if (s.day === today) return false;
  s.day = today;
  s.goals = goalsFor(today, runAvailable);
  s.bonusPaid = false;
  return true;
}

export type DailyEvent =
  | { kind: 'capture' }
  | { kind: 'cut' }
  | { kind: 'win'; stars: number; seconds: number }
  | { kind: 'dailyStage' };

export interface DailyResult {
  /** Gerade geschaffte Ziele. */
  completed: DailyGoal[];
  /** Ausgezahlte Sporen (Ziele + ggf. Bonus). */
  reward: number;
  bonus: boolean;
  /** Serie heute neu gezählt. */
  streakUp: boolean;
}

function advance(g: DailyGoal, e: DailyEvent): boolean {
  switch (g.type) {
    case 'capture':
      return e.kind === 'capture';
    case 'cut':
      return e.kind === 'cut';
    case 'dailyStage':
      return e.kind === 'dailyStage';
    case 'win':
      return e.kind === 'win';
    case 'stars3':
      return e.kind === 'win' && e.stars >= 3;
    case 'fastWin':
      return e.kind === 'win' && e.seconds < FAST_WIN_SECONDS;
  }
}

/** Wertet ein Ereignis für die Tagesziele aus (der Aufrufer zahlt `reward` aus). */
export function record(s: DailyState, today: string, e: DailyEvent, runAvailable: boolean): DailyResult {
  rollOver(s, today, runAvailable);
  const completed: DailyGoal[] = [];
  let reward = 0;
  for (const g of s.goals) {
    if (g.progress >= g.target || !advance(g, e)) continue;
    g.progress++;
    if (g.progress >= g.target) {
      completed.push(g);
      reward += g.reward;
    }
  }
  let bonus = false;
  if (!s.bonusPaid && s.goals.length > 0 && s.goals.every((g) => g.progress >= g.target)) {
    s.bonusPaid = true;
    bonus = true;
    reward += DAILY_ALL_BONUS;
  }
  const streakUp = completed.length > 0 && countStreak(s, today);
  return { completed, reward, bonus, streakUp };
}

/**
 * Zählt den Tag für die Serie. Ein verpasster Tag (Schutztag) reißt sie nicht, erst zwei.
 * Gibt true zurück, wenn der Tag neu gezählt wurde.
 */
export function countStreak(s: DailyState, today: string): boolean {
  if (s.streakDay === today) return false;
  const gap = s.streakDay ? dayIndex(today) - dayIndex(s.streakDay) : Infinity;
  s.streak = gap === 1 || gap === 2 ? s.streak + 1 : 1;
  s.streakDay = today;
  return true;
}

export interface StreakInfo {
  /** Aktuelle Serie (0, wenn sie gerissen ist). */
  days: number;
  /** Heute schon gezählt? */
  today: boolean;
  /** Gestern verpasst: Der Schutztag ist verbraucht, heute muss ein Ziel her. */
  atRisk: boolean;
}

export function streakInfo(s: DailyState, today: string): StreakInfo {
  if (!s.streakDay) return { days: 0, today: false, atRisk: false };
  const gap = dayIndex(today) - dayIndex(s.streakDay);
  if (gap > 2) return { days: 0, today: false, atRisk: false };
  return { days: s.streak, today: gap === 0, atRisk: gap === 2 };
}

// --------------------------------------------------------------------- Speicherstand

export function sanitizeDaily(raw: unknown): DailyState {
  const s = defaultDaily();
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Record<string, unknown>;
  const isDay = (v: unknown): v is string => typeof v === 'string' && (v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v));
  const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 100_000;
  for (const k of ['day', 'streakDay', 'runDay', 'runRewardDay', 'runBestDay'] as const) if (isDay(r[k])) s[k] = r[k];
  for (const k of ['streak', 'runBest'] as const) if (isCount(r[k])) s[k] = r[k];
  if (typeof r.bonusPaid === 'boolean') s.bonusPaid = r.bonusPaid;
  if (Array.isArray(r.goals)) {
    for (const g of r.goals.slice(0, 3)) {
      if (!g || typeof g !== 'object') continue;
      const o = g as Record<string, unknown>;
      const t = TEMPLATES.find((x) => x.type === o.type);
      if (!t || !isCount(o.target) || !isCount(o.reward) || !isCount(o.progress)) continue;
      s.goals.push({ type: t.type, target: o.target, reward: o.reward, progress: Math.min(o.progress, o.target) });
    }
  }
  return s;
}
