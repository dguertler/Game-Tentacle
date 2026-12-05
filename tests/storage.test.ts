import { describe, expect, it } from 'vitest';
import { ProgressStore, sanitize, type KeyValueStore } from '../src/platform/storage';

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
    expect(new ProgressStore(memoryStore({ 'tendril:v1': '{kaputt' })).data.completed).toEqual([]);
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
