import { describe, expect, it } from 'vitest';
import { memoryStore } from '../src/core-framework/storage/key-value';
import { levelLock, runFeatures } from '../src/games/tendril/campaign';
import { capacityOf, connect, createGame, FOG_REVEAL, isHidden, NUCLEUS_ARMS, step } from '../src/games/tendril/engine';
import { CHAPTERS, LEVELS } from '../src/games/tendril/levels';
import { goalIcon, goalStatus, goalText } from '../src/games/tendril/objectives';
import { ProgressStore } from '../src/games/tendril/progress';
import { generateRunLevel } from '../src/games/tendril/run-levels';
import { tipsAtStart } from '../src/games/tendril/tips';
import type { CellDef, FogZone, LevelGoal } from '../src/games/tendril/types';
import { cell, runUntil } from './helpers';

const level = (cells: CellDef[], fog: FogZone[] = [], goal: LevelGoal = { type: 'conquer' }) =>
  createGame({ id: 0, name: 'test', hint: '', difficulty: 'easy', cells, fog, goal });
const nucleus = (x: number, y: number, owner: CellDef['owner'], energy: number): CellDef => ({ x, y, owner, energy, kind: 'nucleus' });

describe('Nebel', () => {
  const zone: FogZone = { x: 500, y: 300, r: 250 };

  it('verbirgt fremde Zellen im Nebel, bis eine eigene Zelle nah genug ist', () => {
    const s = level([cell(500, 1300, 'player', 50), cell(500, 300, 'enemy', 30), cell(500, 900, 'neutral', 10)], [zone]);
    expect(isHidden(s, s.cells[1]!)).toBe(true);
    expect(isHidden(s, s.cells[2]!)).toBe(false); // außerhalb des Nebels
    expect(isHidden(s, s.cells[0]!)).toBe(false); // eigene nie
    // Der Gegner sieht nicht durch den Nebel des Spielers – seine eigene Zelle ist für ihn sichtbar.
    expect(isHidden(s, s.cells[1]!, 'enemy')).toBe(false);
    // Eine eigene Zelle in Reichweite deckt auf.
    s.cells[2]!.owner = 'player';
    (s.cells[2] as { y: number }).y = 300 + FOG_REVEAL - 10;
    expect(isHidden(s, s.cells[1]!)).toBe(false);
  });

  it('Halten-Zellen bleiben im Nebel sichtbar', () => {
    const s = level([cell(500, 1300, 'player', 50), cell(500, 300, 'neutral', 10), cell(500, 100, 'enemy', 10)], [zone], {
      type: 'hold',
      cells: [1],
      seconds: 10,
    });
    expect(isHidden(s, s.cells[1]!)).toBe(false);
    expect(isHidden(s, s.cells[2]!)).toBe(true);
  });

  it('löst beim Start den Nebel-Tipp aus', () => {
    expect(tipsAtStart(level([cell(500, 1300, 'player', 50), cell(500, 300, 'enemy', 30)], [zone]))).toContain('fog');
  });
});

describe('Zellkern', () => {
  it('fällt der eigene Zellkern, ist das Match sofort verloren – auch mit weiteren Zellen', () => {
    const s = level(
      [nucleus(500, 1000, 'player', 5), cell(150, 1400, 'player', 60), cell(500, 600, 'enemy', 100)],
      [],
      { type: 'protect' },
    );
    connect(s, 2, 0);
    runUntil(s, () => s.status !== 'playing', 30);
    expect(s.status).toBe('lost');
    expect(s.cells[1]!.owner).toBe('player');
  });

  it('erobert der Spieler den gegnerischen Zellkern, ist das Match sofort gewonnen', () => {
    const s = level(
      [cell(500, 1000, 'player', 100), nucleus(500, 600, 'enemy', 5), cell(900, 100, 'enemy', 60)],
      [],
      { type: 'destroy' },
    );
    connect(s, 0, 1);
    runUntil(s, () => s.status !== 'playing', 30);
    expect(s.status).toBe('won');
    expect(s.cells[2]!.owner).toBe('enemy');
  });

  it('nimmt weniger Schaden und hält höchstens 2 Verbindungen', () => {
    const s = level([nucleus(500, 1000, 'player', 100), cell(500, 100, 'enemy', 10)]);
    expect(capacityOf(s, s.cells[0]!)).toBe(NUCLEUS_ARMS);
    const take = (kind: 'nucleus' | 'normal') => {
      const g = level([{ ...cell(500, 900, 'neutral', 80), kind }, cell(500, 500, 'enemy', 100), cell(900, 1500, 'player', 5)]);
      connect(g, 1, 0);
      for (let i = 0; i < 60 * 12; i++) step(g, 1 / 60);
      return 80 - g.cells[0]!.energy;
    };
    expect(take('nucleus') / take('normal')).toBeCloseTo(0.7, 1);
  });

  it('Ziele „schützen“ und „zerstören“ haben Text, Symbol und HUD-Anzeige', () => {
    expect(goalText({ type: 'protect' })).toContain('Zellkern');
    expect(goalText({ type: 'destroy' })).toContain('Zellkern');
    expect(goalIcon({ type: 'protect' })).toBe('🛡');
    const s = level([nucleus(500, 1000, 'player', 42), cell(500, 100, 'enemy', 10)], [], { type: 'protect' });
    expect(goalStatus(s)?.text).toBe('🛡 Zellkern: 42 Energie');
    // Gegnerischer Zellkern im Nebel: Das HUD verrät seine Energie nicht.
    const d = level([cell(500, 1300, 'player', 50), nucleus(500, 200, 'enemy', 33)], [{ x: 500, y: 200, r: 200 }], { type: 'destroy' });
    expect(goalStatus(d)?.text).toBe('◉ Gegnerischer Zellkern: ?');
  });
});

describe('Kapitel 5: Nebel & Zellkern', () => {
  const chapter = CHAPTERS.find((c) => c.id === 5)!;
  const byId = (id: number) => LEVELS.find((l) => l.id === id)!;

  it('hat 8 Level (33–40) mit Boss als Finale; 33 führt Nebel, 34 den Zellkern ein', () => {
    expect(chapter.levels.map((l) => l.id)).toEqual([33, 34, 35, 36, 37, 38, 39, 40]);
    expect(chapter.levels.at(-1)!.boss).toBe(true);
    expect(byId(33).fog?.length).toBeGreaterThan(0);
    expect(byId(34).goal).toEqual({ type: 'protect' });
    expect(byId(33).difficulty).toBe('easy');
    expect(byId(34).difficulty).toBe('easy');
  });

  it('jedes Zellkern-Ziel hat den passenden Zellkern', () => {
    for (const def of chapter.levels) {
      if (def.goal?.type === 'protect') expect(def.cells.some((c) => c.kind === 'nucleus' && c.owner === 'player'), `L${def.id}`).toBe(true);
      if (def.goal?.type === 'destroy') expect(def.cells.some((c) => c.kind === 'nucleus' && c.owner === 'enemy'), `L${def.id}`).toBe(true);
    }
  });

  it('wird erst nach dem Boss von Kapitel 4 frei', () => {
    const p = new ProgressStore(memoryStore());
    for (let id = 1; id <= 31; id++) p.recordWin(id, 999);
    expect(levelLock(p, byId(33)).reason).toBe('Besiege zuerst den Boss von Kapitel 4.');
    p.recordWin(32, 999);
    expect(levelLock(p, byId(33)).unlocked).toBe(true);
  });
});

describe('Run-Karten mit Nebel', () => {
  it('runFeatures schaltet Nebel nach Level 33 frei', () => {
    const p = new ProgressStore(memoryStore());
    expect(runFeatures(p).fog).toBe(false);
    p.recordWin(33, 100);
    expect(runFeatures(p).fog).toBe(true);
  });

  it('Nebel kommt als gespiegeltes Paar', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const def = generateRunLevel(seed, 1, [], { fog: true });
      const [a, b] = def.fog as [FogZone, FogZone];
      expect(b).toEqual({ x: 1000 - a.x, y: 1600 - a.y, r: a.r });
      expect(a.y).toBeLessThan(800);
    }
    expect(generateRunLevel(3, 1).fog).toBeUndefined();
  });
});
