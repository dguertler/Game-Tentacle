import { describe, expect, it } from 'vitest';
import {
  countStreak,
  DAILY_ALL_BONUS,
  DAILY_MODIFIERS,
  dailyModifier,
  dayIndex,
  dayKey,
  daySeed,
  defaultDaily,
  goalsFor,
  record,
  rollOver,
  sanitizeDaily,
  streakInfo,
} from '../src/games/tendril/daily';
import { defaultModifiers } from '../src/games/tendril/engine';
import { ProgressStore } from '../src/games/tendril/progress';
import { RunMode } from '../src/games/tendril/run-mode';
import { EventBus } from '../src/core-framework/events/event-bus';
import type { TendrilEvents } from '../src/games/tendril/events';

describe('Tage', () => {
  it('Tagesschlüssel, Abstand und Seed', () => {
    expect(dayKey(new Date(2026, 11, 7))).toBe('2026-12-07');
    expect(dayIndex('2026-12-08') - dayIndex('2026-12-07')).toBe(1);
    expect(dayIndex('2027-01-01') - dayIndex('2026-12-31')).toBe(1);
    expect(daySeed('2026-12-07')).toBe(daySeed('2026-12-07'));
    expect(daySeed('2026-12-07')).not.toBe(daySeed('2026-12-08'));
  });

  it('jeder Modifikator ändert etwas, und über eine Woche kommen mehrere vor', () => {
    for (const m of DAILY_MODIFIERS) expect(m.apply(defaultModifiers())).not.toEqual(defaultModifiers());
    const week = new Set(Array.from({ length: 14 }, (_, i) => dailyModifier(dayKey(new Date(2026, 11, 1 + i))).id));
    expect(week.size).toBeGreaterThan(2);
  });
});

describe('Tagesziele', () => {
  it('drei verschiedene Ziele, fest je Tag; ohne Run kein Tages-Run-Ziel', () => {
    const a = goalsFor('2026-12-07', true);
    expect(a).toHaveLength(3);
    expect(new Set(a.map((g) => g.type)).size).toBe(3);
    expect(goalsFor('2026-12-07', true)).toEqual(a);
    for (let d = 1; d <= 28; d++) {
      expect(goalsFor(`2026-02-${String(d).padStart(2, '0')}`, false).some((g) => g.type === 'dailyStage')).toBe(false);
    }
  });

  it('zählt Ereignisse, zahlt jedes Ziel einmal und den Bonus, wenn alle drei geschafft sind', () => {
    const s = defaultDaily();
    rollOver(s, '2026-12-07', false);
    s.goals = [
      { type: 'capture', target: 2, reward: 20, progress: 0 },
      { type: 'win', target: 1, reward: 30, progress: 0 },
      { type: 'stars3', target: 1, reward: 30, progress: 0 },
    ];
    expect(record(s, '2026-12-07', { kind: 'capture' }, false).reward).toBe(0);
    const r = record(s, '2026-12-07', { kind: 'capture' }, false);
    expect(r.completed.map((g) => g.type)).toEqual(['capture']);
    expect(r.reward).toBe(20);
    expect(r.streakUp).toBe(true);
    expect(record(s, '2026-12-07', { kind: 'capture' }, false).reward).toBe(0);
    const w = record(s, '2026-12-07', { kind: 'win', stars: 3, seconds: 200 }, false);
    expect(w.completed).toHaveLength(2);
    expect(w.bonus).toBe(true);
    expect(w.reward).toBe(30 + 30 + DAILY_ALL_BONUS);
    expect(w.streakUp).toBe(false); // heute schon gezählt
    // Neuer Tag: neue Ziele, Bonus wieder offen.
    record(s, '2026-12-08', { kind: 'cut' }, false);
    expect(s.day).toBe('2026-12-08');
    expect(s.bonusPaid).toBe(false);
  });
});

describe('Serie', () => {
  it('ein verpasster Tag ist geschützt, zwei reißen die Serie', () => {
    const s = defaultDaily();
    countStreak(s, '2026-12-01');
    countStreak(s, '2026-12-02');
    expect(s.streak).toBe(2);
    expect(streakInfo(s, '2026-12-03')).toEqual({ days: 2, today: false, atRisk: false });
    expect(streakInfo(s, '2026-12-04')).toEqual({ days: 2, today: false, atRisk: true });
    countStreak(s, '2026-12-04'); // Schutztag am 3.
    expect(s.streak).toBe(3);
    expect(streakInfo(s, '2026-12-07').days).toBe(0);
    countStreak(s, '2026-12-07');
    expect(s.streak).toBe(1);
  });
});

describe('Speicherstand', () => {
  it('sanitize verwirft Unsinn und behält gültige Werte', () => {
    const s = sanitizeDaily({ day: '2026-12-07', streak: 4, streakDay: 'x', goals: [{ type: 'win', target: 2, reward: 20, progress: 9 }, { type: 'evil' }], bonusPaid: 'ja' });
    expect(s.day).toBe('2026-12-07');
    expect(s.streak).toBe(4);
    expect(s.streakDay).toBe('');
    expect(s.goals).toEqual([{ type: 'win', target: 2, reward: 20, progress: 2 }]);
    expect(s.bonusPaid).toBe(false);
  });
});

describe('Tages-Run', () => {
  it('nutzt den Seed des Tages, wendet den Modifikator auf alle an und merkt den besten Stand', () => {
    const progress = new ProgressStore(null);
    const run = new RunMode(progress, new EventBus<TendrilEvents>());
    run.startDaily('2026-12-07');
    expect(run.snapshot!.seed).toBe(daySeed('2026-12-07'));
    expect(run.dailyDay).toBe('2026-12-07');
    const stage = run.currentStage()!;
    const mod = dailyModifier('2026-12-07');
    expect(stage.mods.enemy).toEqual(mod.apply(defaultModifiers()));
    expect(run.dailyDay).toBe('2026-12-07');
    run.stageWon();
    run.pick(run.offer()[0]!.id);
    run.stageLost();
    expect(run.lastEnd?.dailyDay).toBe('2026-12-07');
    expect(progress.data.daily.runBest).toBe(1);
    expect(progress.data.daily.runDay).toBe('');
    // Ein normaler Run ist kein Tages-Run.
    run.start(123);
    expect(run.dailyDay).toBeNull();
  });
});
