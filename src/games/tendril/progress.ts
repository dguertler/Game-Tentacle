/*
 * Fortschritt und Einstellungen von Tendril. Gespeichert über den versionierten SaveStore des
 * Frameworks; Stände aus der ersten Version (Schlüssel `tendril:v1`) werden übernommen.
 */
import { browserStore, type KeyValueStore } from '../../core-framework/storage/key-value';
import { SaveStore, type SaveSchema } from '../../core-framework/storage/save-store';
import { sanitizeRun, type RunSnapshot } from '../../core-framework/run/run';
import { gainXp, type XpGain } from '../../core-framework/progression/progression';
import { ACCOUNT_CURVE } from './unlocks';
import { levelInfo } from '../../core-framework/progression/progression';
import { EVO_STATS, EVOLUTION, emptyRanks, pointsForLevel, spentPoints, type EvoRanks, type EvoStat } from './evolution';
import { LEVELS } from './levels';
import { defaultDaily, sanitizeDaily, type DailyState } from './daily';
import { defaultDda, sanitizeDda, type DdaState } from '../../core-framework/difficulty/difficulty';
import { defaultWallet, sanitizeWallet, type WalletState } from '../../core-framework/monetization/monetization';

export type { KeyValueStore };

export interface Progress {
  /** IDs geschaffter Levels. */
  completed: number[];
  /** Bestzeit pro Level-ID in Sekunden. */
  bestTimes: Record<string, number>;
  tutorialDone: boolean;
  sound: boolean;
  haptics: boolean;
  /** Laufender Run (wird nach jeder Stufe gesichert), sonst null. */
  run: RunSnapshot | null;
  /** Auswahlen seit dem letzten epischen/legendären Angebot (Pity-Timer, über Runs hinweg). */
  pity: number;
  runStats: RunStats;
  /** Konto-XP über alle Modi (bestimmt das Konto-Level). */
  accountXp: number;
  /** Gewählte Farbe der eigenen Zellen. */
  skin: string;
  /** Geschätzte Spielstärke für die anpassende Schwierigkeit. */
  dda: DdaState;
  /** Spielwährung, gekaufte Kosmetik, VIP (alles simuliert). */
  wallet: WalletState;
  /** Gewähltes Muster der eigenen Verbindungen. */
  trail: string;
  /** Bereits gezeigte Tipps (jeder erscheint nur einmal). */
  tipsSeen: string[];
  /** Beste Sterne (1–3) je Kampagnen-Level-ID. */
  stars: Record<string, number>;
  /** Tagesziele, Serie und Tages-Run. */
  daily: DailyState;
  /** Verteilte Evolutionsstufen je Wert. */
  evolution: EvoRanks;
  /** Doppelte XP: so viele beendete Matches noch. */
  xpBoost: number;
}

export interface RunStats {
  started: number;
  won: number;
  /** Höchste Zahl geschaffter Stufen in einem Run. */
  bestStage: number;
}


export function defaultProgress(): Progress {
  return {
    completed: [],
    bestTimes: {},
    tutorialDone: false,
    sound: true,
    haptics: true,
    run: null,
    pity: 0,
    runStats: { started: 0, won: 0, bestStage: 0 },
    accountXp: 0,
    skin: 'teal',
    dda: defaultDda(),
    wallet: defaultWallet(),
    trail: 'plain',
    tipsSeen: [],
    stars: {},
    daily: defaultDaily(),
    evolution: emptyRanks(),
    xpBoost: 0,
  };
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
  p.run = sanitizeRun(r.run);
  if (Number.isInteger(r.pity) && (r.pity as number) >= 0) p.pity = r.pity as number;
  if (r.runStats && typeof r.runStats === 'object') {
    const st = r.runStats as Record<string, unknown>;
    for (const k of ['started', 'won', 'bestStage'] as const) {
      const v = st[k];
      if (Number.isInteger(v) && (v as number) >= 0) p.runStats[k] = v as number;
    }
  }
  if (Number.isInteger(r.accountXp) && (r.accountXp as number) >= 0) p.accountXp = r.accountXp as number;
  if (typeof r.skin === 'string' && /^[a-z]{1,20}$/.test(r.skin)) p.skin = r.skin;
  p.dda = sanitizeDda(r.dda);
  p.wallet = sanitizeWallet(r.wallet);
  if (r.trail === 'glow' || r.trail === 'flow') p.trail = r.trail;
  if (r.stars && typeof r.stars === 'object') {
    for (const [k, v] of Object.entries(r.stars as Record<string, unknown>)) {
      if (/^\d+$/.test(k) && Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 3) p.stars[k] = v as number;
    }
  }
  p.daily = sanitizeDaily(r.daily);
  if (Array.isArray(r.tipsSeen)) p.tipsSeen = [...new Set(r.tipsSeen.filter((x): x is string => typeof x === 'string'))];
  if (r.evolution && typeof r.evolution === 'object') {
    const e = r.evolution as Record<string, unknown>;
    for (const k of EVO_STATS) {
      const v = e[k];
      if (Number.isInteger(v) && (v as number) >= 0) p.evolution[k] = Math.min(v as number, EVOLUTION.maxRank);
    }
    // Mehr verteilt, als das Konto-Level hergibt (manipuliert oder alte Kurve): neu verteilen lassen.
    if (spentPoints(p.evolution) > pointsForLevel(levelInfo(ACCOUNT_CURVE, p.accountXp).level)) p.evolution = emptyRanks();
  }
  if (Number.isInteger(r.xpBoost) && (r.xpBoost as number) >= 0) p.xpBoost = Math.min(r.xpBoost as number, 999);
  return p;
}

/**
 * v3 → v4: Konto-XP eingeführt. Bisheriger Fortschritt wird grob angerechnet, damit niemand
 * bei null anfängt: je geschafftem Level 65 XP, je geschafftem Run 100 XP.
 */
function addAccountXp(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data;
  const d = data as Record<string, unknown>;
  const completed = Array.isArray(d.completed) ? d.completed.length : 0;
  const stats = d.runStats as Record<string, unknown> | undefined;
  const runsWon = Number.isInteger(stats?.won) ? (stats!.won as number) : 0;
  return { ...d, accountXp: completed * 65 + runsWon * 100 };
}

/**
 * v7 → v8: Sterne eingeführt. Jedes geschaffte Level bekommt 1 Stern, mit Bestzeit unter der
 * Zielzeit 2. Den dritten (wenige Verluste) kann ein alter Stand nicht belegen.
 */
function addStars(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data;
  const d = data as Record<string, unknown>;
  const completed = Array.isArray(d.completed) ? d.completed.filter((x): x is number => Number.isInteger(x)) : [];
  const times = (d.bestTimes && typeof d.bestTimes === 'object' ? d.bestTimes : {}) as Record<string, unknown>;
  const stars: Record<string, number> = {};
  for (const id of completed) {
    const rule = LEVELS.find((l) => l.id === id)?.stars;
    const best = times[String(id)];
    stars[String(id)] = rule?.time !== undefined && typeof best === 'number' && best <= rule.time ? 2 : 1;
  }
  return { ...d, stars };
}

export const PROGRESS_SCHEMA: SaveSchema<Progress> = {
  key: 'tendril:save',
  version: 10,
  defaults: defaultProgress,
  sanitize,
  // Version 1 hatte dasselbe Datenformat, nur ohne Umschlag.
  // v4 → v5: DDA-Schätzung, v5 → v6: Geldbörse und Muster, v6 → v7: gezeigte Tipps (ergänzt sanitize),
  // v7 → v8: Sterne (geschaffte Level bekommen rückwirkend Sterne nach Bestzeit), v8 → v9: Tagesziele (ergänzt sanitize),
  // v9 → v10: Evolution und Doppel-XP (ergänzt sanitize; bisherige Aufstiege stehen als freie Punkte bereit).
  // v2 → v3: Run-Modus (fehlende Felder ergänzt sanitize mit Standardwerten).
  migrations: { 1: (data) => data, 2: (data) => data, 3: addAccountXp, 4: (data) => data, 5: (data) => data, 6: (data) => data, 7: addStars, 8: (data) => data, 9: (data) => data },
  legacy: [{ key: 'tendril:v1', version: 1 }],
};

export class ProgressStore {
  private readonly save: SaveStore<Progress>;

  constructor(store: KeyValueStore | null = browserStore()) {
    this.save = new SaveStore(PROGRESS_SCHEMA, store);
  }

  get data(): Progress {
    return this.save.data;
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
    this.save.save();
    return isBest;
  }

  set<K extends 'tutorialDone' | 'sound' | 'haptics' | 'run' | 'pity' | 'skin' | 'dda' | 'trail'>(key: K, value: Progress[K]): void {
    this.data[key] = value;
    this.save.save();
  }

  starsOf(levelId: number): number {
    return this.data.stars[String(levelId)] ?? 0;
  }

  /** Trägt Sterne ein, wenn es mehr als bisher sind. Gibt die Zahl neuer Sterne zurück. */
  recordStars(levelId: number, count: number): number {
    const before = this.starsOf(levelId);
    if (count <= before) return 0;
    this.data.stars[String(levelId)] = count;
    this.save.save();
    return count - before;
  }

  /** Merkt einen Tipp als gezeigt. Gibt true zurück, wenn er neu war. */
  markTip(id: string): boolean {
    if (this.data.tipsSeen.includes(id)) return false;
    this.data.tipsSeen.push(id);
    this.save.save();
    return true;
  }

  /** Schreibt Konto-XP gut und gibt den Verlauf (Level vorher/nachher) zurück. */
  addAccountXp(amount: number): XpGain {
    const gain = gainXp(ACCOUNT_CURVE, this.data.accountXp, amount);
    this.data.accountXp += gain.amount;
    this.save.save();
    return gain;
  }

  /** Evolutionspunkte: gesamt (aus dem Konto-Level), verteilt und frei. */
  evoPoints(): { total: number; spent: number; free: number } {
    const total = pointsForLevel(levelInfo(ACCOUNT_CURVE, this.data.accountXp).level);
    const spent = spentPoints(this.data.evolution);
    return { total, spent, free: Math.max(0, total - spent) };
  }

  /** Hebt einen Wert um eine Stufe, wenn ein Punkt frei ist. */
  raiseStat(stat: EvoStat): boolean {
    if (this.evoPoints().free <= 0 || this.data.evolution[stat] >= EVOLUTION.maxRank) return false;
    this.data.evolution[stat]++;
    this.save.save();
    return true;
  }

  /** Alle Punkte zurück (neu verteilen). */
  resetEvolution(): void {
    this.data.evolution = emptyRanks();
    this.save.save();
  }

  /** Doppelte XP für weitere `matches` Matches. */
  addXpBoost(matches: number): void {
    this.data.xpBoost += Math.max(0, Math.floor(matches));
    this.save.save();
  }

  /** Verbraucht ein Match Doppel-XP. Gibt true zurück, wenn eines aktiv war. */
  useXpBoost(): boolean {
    if (this.data.xpBoost <= 0) return false;
    this.data.xpBoost--;
    this.save.save();
    return true;
  }

  /** Speichert nach direkten Änderungen (z. B. an runStats). */
  commit(): void {
    this.save.save();
  }
}
