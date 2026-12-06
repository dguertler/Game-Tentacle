import { describe, expect, it } from 'vitest';
import { memoryStore } from '../src/core-framework/storage/key-value';
import { levelLock, runFeatures } from '../src/games/tendril/campaign';
import { createGame, wallBetween } from '../src/games/tendril/engine';
import { pointSegmentDistance } from '../src/games/tendril/geometry';
import { CHAPTERS, LEVELS } from '../src/games/tendril/levels';
import { ProgressStore } from '../src/games/tendril/progress';
import { generateRunLevel, RUN_STAGES } from '../src/games/tendril/run-levels';
import type { LevelDef } from '../src/games/tendril/types';

const level = (id: number) => LEVELS.find((l) => l.id === id)!;

/** Alle Zellen über Verbindungen ohne Wand erreichbar? */
function connectedUnderWalls(def: LevelDef): boolean {
  const state = createGame(def);
  const ids = state.cells.map((c) => c.id);
  const seen = new Set([ids[0]!]);
  const queue = [ids[0]!];
  while (queue.length) {
    const a = queue.shift()!;
    for (const b of ids) if (!seen.has(b) && !wallBetween(state, a, b)) { seen.add(b); queue.push(b); }
  }
  return seen.size === ids.length;
}

describe('Kapitel 2: Zellwände & Mitochondrien', () => {
  const chapter = CHAPTERS.find((c) => c.id === 2)!;

  it('hat 8 Level (9–16) mit Boss am Ende', () => {
    expect(chapter.levels.map((l) => l.id)).toEqual([9, 10, 11, 12, 13, 14, 15, 16]);
    expect(chapter.levels.at(-1)!.boss).toBe(true);
  });

  it('Level 9 führt Wände ein, Level 10 Mitochondrien – gefahrlos', () => {
    expect(level(9).walls?.length).toBeGreaterThan(0);
    expect(level(9).cells.some((c) => c.kind === 'mito')).toBe(false);
    expect(level(10).cells.some((c) => c.kind === 'mito')).toBe(true);
    expect(level(9).difficulty).toBe('easy');
    expect(level(10).difficulty).toBe('easy');
  });

  it('Zellen halten Abstand zu Wänden, und jede Karte bleibt zusammenhängend', () => {
    for (const def of chapter.levels) {
      for (const w of def.walls ?? []) {
        for (const c of def.cells) {
          expect(pointSegmentDistance(c.x, c.y, w.x1, w.y1, w.x2, w.y2), `L${def.id}`).toBeGreaterThanOrEqual(100);
        }
      }
      expect(connectedUnderWalls(def), `L${def.id}`).toBe(true);
    }
  });

  it('wird erst nach dem Boss von Kapitel 1 frei', () => {
    const p = new ProgressStore(memoryStore());
    for (let id = 1; id <= 7; id++) p.recordWin(id, 999);
    const lock = levelLock(p, level(9));
    expect(lock.unlocked).toBe(false);
    expect(lock.reason).toBe('Besiege zuerst den Boss von Kapitel 1.');
    p.recordWin(8, 999);
    expect(levelLock(p, level(9)).unlocked).toBe(true);
    expect(levelLock(p, level(10)).reason).toBe('Schaffe zuerst das vorherige Level.');
  });
});

describe('Run-Karten mit Kapitel-2-Elementen', () => {
  it('runFeatures schaltet Wände nach Level 9 und Mitochondrien nach Level 10 frei', () => {
    const p = new ProgressStore(memoryStore());
    expect(runFeatures(p)).toEqual({ kinds: [], walls: false, acid: false, membranes: false, fog: false });
    p.recordWin(9, 100);
    expect(runFeatures(p)).toEqual({ kinds: [], walls: true, acid: false, membranes: false, fog: false });
    p.recordWin(10, 100);
    expect(runFeatures(p)).toEqual({ kinds: ['mito'], walls: true, acid: false, membranes: false, fog: false });
  });

  it('Wände kommen gespiegelt, berühren keine Zelle und trennen die Karte nicht', () => {
    let withWalls = 0;
    for (let seed = 1; seed <= 40; seed++) {
      for (let stage = 0; stage < RUN_STAGES; stage++) {
        const def = generateRunLevel(seed, stage, ['mito'], { walls: true });
        const walls = def.walls ?? [];
        if (walls.length === 0) continue;
        withWalls++;
        expect(walls).toHaveLength(2);
        const [a, b] = walls as [typeof walls[0], typeof walls[0]];
        expect(b).toEqual({ x1: 1000 - a.x1, y1: 1600 - a.y1, x2: 1000 - a.x2, y2: 1600 - a.y2 });
        for (const w of walls) for (const c of def.cells) {
          expect(pointSegmentDistance(c.x, c.y, w.x1, w.y1, w.x2, w.y2)).toBeGreaterThanOrEqual(110);
        }
        expect(connectedUnderWalls(def)).toBe(true);
      }
    }
    expect(withWalls).toBeGreaterThan(100);
  });

  it('ohne Freischaltung keine Wände', () => {
    expect(generateRunLevel(7, 0).walls).toBeUndefined();
  });
});
