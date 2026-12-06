import { describe, expect, it } from 'vitest';
import { memoryStore } from '../src/core-framework/storage/key-value';
import { AI_PRESETS, AiController } from '../src/games/tendril/ai';
import { levelLock, runFeatures } from '../src/games/tendril/campaign';
import { canConnect, connect, createGame, LYSIS_DAMAGE, LYSIS_RANGE, membraneBetween, step } from '../src/games/tendril/engine';
import { pointSegmentDistance } from '../src/games/tendril/geometry';
import { CHAPTERS, LEVELS } from '../src/games/tendril/levels';
import { ProgressStore } from '../src/games/tendril/progress';
import { generateRunLevel, RUN_STAGES } from '../src/games/tendril/run-levels';
import type { CellDef, Membrane } from '../src/games/tendril/types';
import { cell } from './helpers';

const level = (cells: CellDef[], membranes: Membrane[] = []) =>
  createGame({ id: 0, name: 'test', hint: '', difficulty: 'easy', cells, membranes });
const lyso = (x: number, y: number, owner: CellDef['owner'], energy: number): CellDef => ({ x, y, owner, energy, kind: 'lysosome' });
/** Horizontale Membran bei y = 500, durchlässig nach oben. */
const up: Membrane = { x1: 300, y1: 500, x2: 700, y2: 500, nx: 0, ny: -1 };

describe('Membran', () => {
  it('lässt Verbindungen nur in Pfeilrichtung durch – für jede Partei', () => {
    const s = level([cell(500, 800, 'player', 60), cell(500, 200, 'enemy', 60), cell(900, 200, 'neutral', 5)], [up]);
    expect(canConnect(s, 0, 1)).toBeNull();
    expect(membraneBetween(s, 1, 0)).toBe(true);
    expect(canConnect(s, 1, 0)).toBe('membrane');
    expect(connect(s, 1, 0)).toEqual({ ok: false, reason: 'membrane' });
    // Neben der Membran vorbei ist alles frei.
    expect(canConnect(s, 1, 2)).toBeNull();
  });

  it('die KI zieht nie eine Verbindung gegen die Pfeilrichtung', () => {
    const s = level(
      [cell(500, 1300, 'player', 40), cell(500, 200, 'enemy', 80), cell(500, 750, 'neutral', 5), cell(130, 750, 'neutral', 8)],
      [{ x1: 400, y1: 450, x2: 1000, y2: 450, nx: 0, ny: -1 }],
    );
    const ai = new AiController('enemy', AI_PRESETS.hard, 5);
    let made = 0;
    for (let i = 0; i < 60 * 10; i++) {
      ai.update(s, 1 / 60);
      for (const t of s.tentacles) {
        made++;
        expect(membraneBetween(s, t.from, t.to)).toBe(false);
      }
      step(s, 1 / 60);
    }
    expect(made).toBeGreaterThan(0);
  });
});

describe('Lysosom', () => {
  it('platzt bei der Übernahme: alle Zellen im Umkreis verlieren Energie, auch eigene', () => {
    const s = level([
      cell(500, 900, 'player', 60),
      lyso(500, 600, 'neutral', 3),
      cell(500, 400, 'enemy', 40), // 200 entfernt: getroffen
      cell(700, 600, 'neutral', 30), // 200 entfernt: getroffen
      cell(500, 600 - LYSIS_RANGE - 40, 'enemy', 40), // außer Reichweite
      cell(350, 700, 'neutral', 4), // getroffen, behält mindestens 1
    ]);
    connect(s, 0, 1);
    // Energien direkt vor dem Schritt mit dem Platzen festhalten.
    let before: number[] = [];
    let hit: number[] | null = null;
    for (let i = 0; i < 60 * 20 && !hit; i++) {
      before = s.cells.map((c) => c.energy);
      s.events.length = 0;
      step(s, 1 / 60);
      const e = s.events.find((x) => x.type === 'lysis');
      if (e?.type === 'lysis') hit = e.hit;
    }
    expect(hit).not.toBeNull();
    expect(s.cells[1]!.owner).toBe('player');
    expect(s.cells[1]!.kind).toBe('normal');
    expect(hit!.sort()).toEqual([2, 3, 5]);
    expect(before[2]! - s.cells[2]!.energy).toBeCloseTo(LYSIS_DAMAGE, 0);
    expect(before[3]! - s.cells[3]!.energy).toBeCloseTo(LYSIS_DAMAGE, 0);
    expect(s.cells[4]!.energy).toBeGreaterThanOrEqual(before[4]!);
    expect(s.cells[5]!.energy).toBe(1);
  });

  it('platzt nur einmal – danach ist es eine gewöhnliche Zelle', () => {
    const s = level([cell(500, 900, 'player', 60), lyso(500, 600, 'neutral', 3), cell(500, 300, 'enemy', 90)]);
    connect(s, 0, 1);
    let bursts = 0;
    for (let i = 0; i < 60 * 40; i++) {
      step(s, 1 / 60);
      bursts += s.events.filter((e) => e.type === 'lysis').length;
      s.events.length = 0;
      if (i === 60 * 10) connect(s, 2, 1); // Gegner erobert zurück
    }
    expect(bursts).toBe(1);
  });

  it('die KI meidet ein Lysosom neben eigenen Zellen und nimmt lieber ein gleichwertiges Ziel', () => {
    const s = level([
      cell(500, 300, 'enemy', 50),
      cell(350, 200, 'enemy', 30),
      cell(650, 200, 'enemy', 30),
      lyso(380, 520, 'neutral', 10),
      cell(620, 520, 'neutral', 10),
      cell(500, 1450, 'player', 10),
    ]);
    const ai = new AiController('enemy', AI_PRESETS.hard, 2);
    let first = -1;
    for (let i = 0; i < 60 * 5 && first < 0; i++) {
      ai.update(s, 1 / 60);
      const t = s.tentacles.find((x) => x.owner === 'enemy');
      if (t) first = t.to;
      step(s, 1 / 60);
    }
    expect(first).toBe(4);
  });
});

describe('Kapitel 4: Membran & Lysosom', () => {
  const chapter = CHAPTERS.find((c) => c.id === 4)!;
  const byId = (id: number) => LEVELS.find((l) => l.id === id)!;

  it('hat 8 Level (25–32) mit Boss; 25 führt Membranen, 26 Lysosomen gefahrlos ein', () => {
    expect(chapter.levels.map((l) => l.id)).toEqual([25, 26, 27, 28, 29, 30, 31, 32]);
    expect(chapter.levels.at(-1)!.boss).toBe(true);
    expect(byId(25).membranes?.length).toBeGreaterThan(0);
    expect(byId(26).cells.some((c) => c.kind === 'lysosome')).toBe(true);
    expect(byId(25).difficulty).toBe('easy');
    expect(byId(26).difficulty).toBe('easy');
  });

  it('Zellen halten Abstand zu Membranen', () => {
    for (const def of chapter.levels) {
      for (const m of def.membranes ?? []) {
        expect(Math.hypot(m.nx, m.ny), `L${def.id}`).toBeCloseTo(1);
        for (const c of def.cells) {
          expect(pointSegmentDistance(c.x, c.y, m.x1, m.y1, m.x2, m.y2), `L${def.id}`).toBeGreaterThanOrEqual(100);
        }
      }
    }
  });

  it('wird erst nach dem Boss von Kapitel 3 frei', () => {
    const p = new ProgressStore(memoryStore());
    for (let id = 1; id <= 23; id++) p.recordWin(id, 999);
    expect(levelLock(p, byId(25)).reason).toBe('Besiege zuerst den Boss von Kapitel 3.');
    p.recordWin(24, 999);
    expect(levelLock(p, byId(25)).unlocked).toBe(true);
  });
});

describe('Run-Karten mit Kapitel-4-Elementen', () => {
  it('runFeatures schaltet Membranen nach Level 25 und Lysosomen nach Level 26 frei', () => {
    const p = new ProgressStore(memoryStore());
    p.recordWin(25, 100);
    expect(runFeatures(p)).toEqual({ kinds: [], walls: false, acid: false, membranes: true, fog: false });
    p.recordWin(26, 100);
    expect(runFeatures(p).kinds).toEqual(['lysosome']);
  });

  it('Membranen kommen gespiegelt: die untere lässt nach oben durch, die obere nach unten', () => {
    let count = 0;
    for (let seed = 1; seed <= 40; seed++) {
      for (let stage = 0; stage < RUN_STAGES; stage++) {
        const def = generateRunLevel(seed, stage, ['lysosome'], { walls: true, acid: true, membranes: true, fog: false });
        const ms = def.membranes ?? [];
        if (ms.length === 0) continue;
        count++;
        const [a, b] = ms as [Membrane, Membrane];
        expect(a.ny).toBeLessThan(0);
        expect(b).toEqual({ x1: 1000 - a.x1, y1: 1600 - a.y1, x2: 1000 - a.x2, y2: 1600 - a.y2, nx: -a.nx, ny: -a.ny });
        for (const m of ms) for (const c of def.cells) {
          expect(pointSegmentDistance(c.x, c.y, m.x1, m.y1, m.x2, m.y2)).toBeGreaterThanOrEqual(110);
        }
      }
    }
    expect(count).toBeGreaterThan(80);
  });
});
