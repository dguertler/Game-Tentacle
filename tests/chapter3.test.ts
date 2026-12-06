import { describe, expect, it } from 'vitest';
import { memoryStore } from '../src/core-framework/storage/key-value';
import { AI_PRESETS, AiController } from '../src/games/tendril/ai';
import { levelLock, runFeatures } from '../src/games/tendril/campaign';
import { ACID_MAX, acidBetween, connect, createGame, step } from '../src/games/tendril/engine';
import { CHAPTERS, LEVELS } from '../src/games/tendril/levels';
import { ProgressStore } from '../src/games/tendril/progress';
import { generateRunLevel, RUN_STAGES } from '../src/games/tendril/run-levels';
import type { AcidZone, CellDef, GameState } from '../src/games/tendril/types';
import { cell, run } from './helpers';

/** Mit einer passiven Gegnerzelle in der Ecke, damit das Match nicht sofort gewonnen ist. */
const level = (cells: CellDef[], acid: AcidZone[] = []) =>
  createGame({ id: 0, name: 'test', hint: '', difficulty: 'easy', cells: [...cells, cell(950, 60, 'enemy', 5)], acid });
const synapse = (x: number, y: number, owner: CellDef['owner'], energy: number): CellDef => ({ x, y, owner, energy, kind: 'synapse' });

/** Punkte, die in `seconds` Sekunden an Zelle `target` ankommen. */
function hits(s: GameState, seconds: number, target = 1): number {
  let n = 0;
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    step(s, 1 / 60);
    for (const e of s.events) if (e.type === 'packet-hit' && e.cellId === target) n++;
    s.events.length = 0;
  }
  return n;
}

describe('Säurezone', () => {
  it('Verlust wächst mit der Strecke in der Säure und ist gedeckelt', () => {
    const cells = [cell(500, 1300, 'player', 60), cell(500, 300, 'player', 10)];
    expect(acidBetween(level(cells), 0, 1).loss).toBe(0);
    const small = acidBetween(level(cells, [{ x: 500, y: 800, r: 60 }]), 0, 1);
    const big = acidBetween(level(cells, [{ x: 500, y: 800, r: 150 }]), 0, 1);
    expect(small.loss).toBeGreaterThan(0.15);
    expect(big.loss).toBeGreaterThan(small.loss);
    expect(big.at).toBeCloseTo(500, -1);
    // Nur gestreift: kaum Verlust; weit daneben: keiner.
    expect(acidBetween(level(cells, [{ x: 640, y: 800, r: 150 }]), 0, 1).loss).toBeLessThan(big.loss);
    expect(acidBetween(level(cells, [{ x: 900, y: 800, r: 150 }]), 0, 1).loss).toBe(0);
    const huge = acidBetween(level(cells, [{ x: 500, y: 800, r: 2000 }]), 0, 1);
    expect(huge.loss).toBe(ACID_MAX);
  });

  it('zersetzt unterwegs den passenden Anteil der Punkte', () => {
    const cells = [cell(500, 1300, 'player', 100), cell(500, 500, 'player', 10)];
    const clean = level(cells);
    const acid = level(cells, [{ x: 500, y: 900, r: 120 }]);
    for (const s of [clean, acid]) connect(s, 0, 1);
    run(clean, 8);
    run(acid, 8);
    const a = hits(clean, 30);
    const b = hits(acid, 30);
    const loss = acid.tentacles[0]!.acidLoss;
    expect(loss).toBeGreaterThan(0.3);
    expect(b / a).toBeCloseTo(1 - loss, 1);
  });

  it('meldet zersetzte Punkte als Ereignis (für die Darstellung)', () => {
    const s = level([cell(500, 1300, 'player', 100), cell(500, 500, 'player', 10)], [{ x: 500, y: 900, r: 150 }]);
    connect(s, 0, 1);
    let dissolved = 0;
    for (let i = 0; i < 60 * 20; i++) {
      step(s, 1 / 60);
      dissolved += s.events.filter((e) => e.type === 'dissolve').length;
      s.events.length = 0;
    }
    expect(dissolved).toBeGreaterThan(3);
  });

  it('die KI meidet Wege durch Säure, wenn es einen sauberen gibt', () => {
    // Zwei gleich weite neutrale Ziele, eins hinter Säure.
    const s = level(
      [cell(500, 300, 'enemy', 40), cell(200, 900, 'neutral', 10), cell(800, 900, 'neutral', 10), cell(500, 1400, 'player', 10)],
      [{ x: 350, y: 600, r: 140 }],
    );
    const ai = new AiController('enemy', AI_PRESETS.hard, 1);
    let first = -1;
    for (let i = 0; i < 60 * 5 && first < 0; i++) {
      ai.update(s, 1 / 60);
      const t = s.tentacles.find((x) => x.owner === 'enemy');
      if (t) first = t.to;
      step(s, 1 / 60);
    }
    expect(first).toBe(2);
  });
});

describe('Synapse', () => {
  it('regeneriert nur halb so schnell wie eine normale Zelle', () => {
    const s = level([synapse(200, 200, 'player', 20), cell(800, 200, 'player', 20)]);
    run(s, 5);
    const syn = s.cells[0]!.energy - 20;
    const normal = s.cells[1]!.energy - 20;
    expect(syn / normal).toBeCloseTo(0.5, 1);
  });

  it('ihre Punkte laufen doppelt so schnell', () => {
    const speed = (kind: 'synapse' | 'normal') => {
      const s = level([{ ...cell(500, 1300, 'player', 60), kind }, cell(500, 300, 'player', 10)]);
      connect(s, 0, 1);
      const t = s.tentacles[0]!;
      while (t.packets.length === 0 && s.time < 30) step(s, 1 / 60);
      const before = t.packets[0]!;
      step(s, 1 / 60);
      return (t.packets[0]! - before) * 60;
    };
    expect(speed('synapse') / speed('normal')).toBeCloseTo(2, 5);
  });

  it('leitet ankommende eigene Punkte sofort weiter (Relais), statt sie zu speichern', () => {
    const s = level([cell(500, 1400, 'player', 80), synapse(500, 1000, 'player', 30), cell(500, 700, 'player', 10)]);
    connect(s, 0, 1);
    connect(s, 1, 2);
    run(s, 25);
    // Die Synapse behält kaum etwas, das Ziel bekommt den Nachschub.
    expect(s.cells[1]!.energy).toBeLessThan(30);
    expect(s.cells[2]!.energy).toBeGreaterThan(40);
  });

  it('ohne Ausgang speichert sie Punkte wie jede Zelle', () => {
    const s = level([cell(500, 1400, 'player', 80), synapse(500, 900, 'player', 10)]);
    connect(s, 0, 1);
    run(s, 20);
    expect(s.cells[1]!.energy).toBeGreaterThan(20);
  });
});

describe('Kapitel 3: Säure & Synapsen', () => {
  const chapter = CHAPTERS.find((c) => c.id === 3)!;
  const byId = (id: number) => LEVELS.find((l) => l.id === id)!;

  it('hat 8 Level (17–24) mit Boss; 17 führt Säure, 18 Synapsen gefahrlos ein', () => {
    expect(chapter.levels.map((l) => l.id)).toEqual([17, 18, 19, 20, 21, 22, 23, 24]);
    expect(chapter.levels.at(-1)!.boss).toBe(true);
    expect(byId(17).acid?.length).toBeGreaterThan(0);
    expect(byId(17).cells.some((c) => c.kind === 'synapse')).toBe(false);
    expect(byId(18).cells.some((c) => c.kind === 'synapse')).toBe(true);
    expect(byId(17).difficulty).toBe('easy');
    expect(byId(18).difficulty).toBe('easy');
  });

  it('keine Zelle liegt in oder direkt an einer Säurezone', () => {
    for (const def of chapter.levels) {
      for (const z of def.acid ?? []) {
        for (const c of def.cells) {
          expect(Math.hypot(c.x - z.x, c.y - z.y) - z.r, `L${def.id}`).toBeGreaterThanOrEqual(50);
        }
      }
    }
  });

  it('wird erst nach dem Boss von Kapitel 2 frei', () => {
    const p = new ProgressStore(memoryStore());
    for (let id = 1; id <= 15; id++) p.recordWin(id, 999);
    expect(levelLock(p, byId(17)).reason).toBe('Besiege zuerst den Boss von Kapitel 2.');
    p.recordWin(16, 999);
    expect(levelLock(p, byId(17)).unlocked).toBe(true);
  });
});

describe('Run-Karten mit Kapitel-3-Elementen', () => {
  it('runFeatures schaltet Säure nach Level 17 und Synapsen nach Level 18 frei', () => {
    const p = new ProgressStore(memoryStore());
    for (const id of [9, 10, 17]) p.recordWin(id, 100);
    expect(runFeatures(p)).toEqual({ kinds: ['mito'], walls: true, acid: true, membranes: false, fog: false });
    p.recordWin(18, 100);
    expect(runFeatures(p).kinds).toEqual(['mito', 'synapse']);
  });

  it('Säure kommt gespiegelt und hält Abstand zu Zellen', () => {
    let withAcid = 0;
    for (let seed = 1; seed <= 40; seed++) {
      for (let stage = 0; stage < RUN_STAGES; stage++) {
        const def = generateRunLevel(seed, stage, ['synapse'], { walls: true, acid: true });
        const zones = def.acid ?? [];
        if (zones.length === 0) continue;
        withAcid++;
        const [a, b] = zones as [AcidZone, AcidZone];
        expect(b).toEqual({ x: 1000 - a.x, y: 1600 - a.y, r: a.r });
        for (const z of zones) for (const c of def.cells) expect(Math.hypot(c.x - z.x, c.y - z.y) - z.r).toBeGreaterThanOrEqual(70);
      }
    }
    expect(withAcid).toBeGreaterThan(80);
  });
});
