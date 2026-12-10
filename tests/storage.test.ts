import { describe, expect, it } from 'vitest';
import { ProgressStore, sanitize, type KeyValueStore } from '../src/games/tendril/progress';

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

describe('Speicherstand', () => {
  it('startet mit Standardwerten', () => {
    const p = new ProgressStore(memoryStore());
    expect(p.data.completed).toEqual([]);
    expect(p.data.tutorialDone).toBe(false);
    expect(p.data.sound).toBe(true);
  });

  it('schaltet Levels nacheinander frei', () => {
    const p = new ProgressStore(memoryStore());
    expect(p.isUnlocked(undefined)).toBe(true);
    expect(p.isUnlocked(1)).toBe(false);
    p.recordWin(1, 90);
    expect(p.isUnlocked(1)).toBe(true);
  });

  it('merkt sich Bestzeiten und überlebt einen Neustart', () => {
    const store = memoryStore();
    const a = new ProgressStore(store);
    expect(a.recordWin(1, 90)).toBe(true);
    expect(a.recordWin(1, 120)).toBe(false);
    expect(a.recordWin(1, 60)).toBe(true);
    a.set('sound', false);
    const b = new ProgressStore(store);
    expect(b.bestTime(1)).toBe(60);
    expect(b.isCompleted(1)).toBe(true);
    expect(b.data.sound).toBe(false);
  });

  it('übersteht kaputte oder manipulierte Daten', () => {
    expect(new ProgressStore(memoryStore({ 'tendril:save': '{kaputt', 'tendril:v1': '{kaputt' })).data.completed).toEqual([]);
    const p = sanitize({ completed: [1, 'x', -2, 3.5, 2], bestTimes: { 1: -5, 2: 40, 3: 'a' }, sound: 'ja' });
    expect(p.completed).toEqual([1, 2]);
    expect(p.bestTimes).toEqual({ 2: 40 });
    expect(p.sound).toBe(true);
  });

  it('funktioniert ohne Speicher (privater Modus)', () => {
    const throwing: KeyValueStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    const p = new ProgressStore(throwing);
    expect(() => p.recordWin(1, 10)).not.toThrow();
    expect(p.isCompleted(1)).toBe(true);
  });
});

describe('Speicherstand-Migration', () => {
  it('übernimmt den Stand der ersten Version (tendril:v1)', () => {
    const store = memoryStore({
      'tendril:v1': JSON.stringify({ completed: [1, 2], bestTimes: { 1: 80 }, tutorialDone: true, sound: false, haptics: true }),
    });
    const p = new ProgressStore(store);
    expect(p.isCompleted(2)).toBe(true);
    expect(p.bestTime(1)).toBe(80);
    expect(p.data.sound).toBe(false);
    expect(JSON.parse(store.data['tendril:save']!).schemaVersion).toBe(10);
    // Konto-XP rückwirkend: 2 geschaffte Level × 65.
    expect(p.data.accountXp).toBe(130);
    // Sterne rückwirkend: Level 1 mit Bestzeit 80 s (Ziel 90 s) → 2, Level 2 ohne Zeit → 1.
    expect(p.data.stars).toEqual({ '1': 2, '2': 1 });
  });

  it('rechnet bei v3-Ständen Konto-XP aus Leveln und geschafften Runs an', () => {
    const store = memoryStore({
      'tendril:save': JSON.stringify({
        schemaVersion: 3,
        savedAt: 1,
        data: { completed: [1, 2, 3], runStats: { started: 4, won: 2, bestStage: 4 }, skin: 'indigo' },
      }),
    });
    const p = new ProgressStore(store);
    expect(p.data.accountXp).toBe(3 * 65 + 2 * 100);
    expect(p.data.skin).toBe('indigo');
  });

  it('schreibt Konto-XP gut und meldet Aufstiege', () => {
    const p = new ProgressStore(memoryStore());
    const gain = p.addAccountXp(250);
    expect(gain.before.level).toBe(1);
    expect(gain.levelsGained).toEqual([2, 3]);
    expect(p.data.accountXp).toBe(250);
  });
});
