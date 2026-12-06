import { describe, expect, it } from 'vitest';
import { AI_PRESETS, AiController } from '../src/games/tendril/ai';
import { connect, factionPower, step } from '../src/games/tendril/engine';
import { powerShares } from '../src/games/tendril/ui/power-bar';
import { LEVELS } from '../src/games/tendril/levels';
import { isEnemy } from '../src/games/tendril/types';
import { cell, game, run, runUntil } from './helpers';

describe('Mehrere Gegner-Fraktionen', () => {
  it('isEnemy erkennt alle Gegnerfarben', () => {
    expect(['enemy', 'enemy2', 'enemy3'].every((f) => isEnemy(f as never))).toBe(true);
    expect(isEnemy('player')).toBe(false);
    expect(isEnemy('neutral')).toBe(false);
  });

  it('Sieg erst, wenn alle Gegnerfraktionen besiegt sind', () => {
    const s = game([cell(100, 100, 'player', 90), cell(400, 100, 'enemy', 2), cell(900, 900, 'enemy2', 5)]);
    expect(connect(s, 0, 1).ok).toBe(true);
    runUntil(s, () => s.cells[1]!.owner === 'player', 30);
    expect(s.cells[1]!.owner).toBe('player');
    step(s, 1 / 60);
    expect(s.status).toBe('playing');
  });

  it('Gegner können sich gegenseitig erobern', () => {
    const s = game([cell(100, 100, 'enemy', 90), cell(400, 100, 'enemy2', 3), cell(900, 1400, 'player', 20)]);
    expect(connect(s, 0, 1).ok).toBe(true);
    runUntil(s, () => s.cells[1]!.owner !== 'enemy2', 30);
    expect(s.cells[1]!.owner).toBe('enemy');
  });

  it('jede Gegner-KI steuert nur ihre eigene Fraktion', () => {
    const s = game([
      cell(500, 1400, 'player', 30),
      cell(200, 300, 'enemy', 60),
      cell(800, 300, 'enemy2', 60),
      cell(200, 700, 'neutral', 5),
      cell(800, 700, 'neutral', 5),
    ]);
    const ais = [new AiController('enemy', AI_PRESETS.hard, 1), new AiController('enemy2', AI_PRESETS.hard, 2)];
    const owners = new Set<string>();
    for (let i = 0; i < 60 * 8; i++) {
      const known = new Set(s.tentacles.map((t) => t.id));
      for (const ai of ais) ai.update(s, 1 / 60);
      // Neue Tentakel starten immer an einer Zelle der eigenen Fraktion.
      for (const t of s.tentacles) {
        if (known.has(t.id)) continue;
        owners.add(t.owner);
        expect(s.cells[t.from]!.owner).toBe(t.owner);
      }
      step(s, 1 / 60);
    }
    expect(owners.has('enemy')).toBe(true);
    expect(owners.has('enemy2')).toBe(true);
  });

  it('Levels mit zwei Gegnern nutzen zwei Farben', () => {
    for (const id of [2, 5]) {
      const owners = new Set(LEVELS.find((l) => l.id === id)!.cells.map((c) => c.owner));
      expect(owners.has('enemy') && owners.has('enemy2')).toBe(true);
    }
  });
});

describe('Übermacht', () => {
  it('Punkte = Energie in Zellen und Tentakeln, Neutrale zählen nicht', () => {
    const s = game([cell(100, 100, 'player', 50), cell(400, 100, 'neutral', 30), cell(900, 900, 'enemy2', 20)]);
    const before = factionPower(s);
    expect(before.player).toBe(50);
    expect(before.enemy2).toBe(20);
    expect(before.enemy).toBe(0);
    connect(s, 0, 1);
    run(s, 0.5);
    const after = factionPower(s);
    // Ausfahren verschiebt Energie nur von der Zelle in den Tentakel (plus Regeneration).
    expect(after.player).toBeGreaterThanOrEqual(50);
    expect(after.player).toBeLessThan(55);
  });

  it('Anteile ergeben zusammen 100 %', () => {
    const sh = powerShares({ player: 30, enemy: 60, enemy2: 10 });
    expect(sh.player).toBeCloseTo(30);
    expect(sh.enemy).toBeCloseTo(60);
    expect(sh.enemy2).toBeCloseTo(10);
    expect(powerShares({ player: 0, enemy: 0 })).toEqual({ player: 50, enemy: 50 });
  });
});

describe('Zucken bei ankommenden Punkten', () => {
  it('volle eigene Zellen bleiben ruhig, sonst zuckt die Zelle', async () => {
    const { bumpsOnPacket } = await import('../src/games/tendril/render/renderer');
    expect(bumpsOnPacket({ owner: 'player', energy: 100 }, 'player')).toBe(false);
    expect(bumpsOnPacket({ owner: 'player', energy: 99 }, 'player')).toBe(true);
    expect(bumpsOnPacket({ owner: 'player', energy: 100 }, 'enemy')).toBe(true);
    expect(bumpsOnPacket({ owner: 'neutral', energy: 10 }, 'player')).toBe(true);
  });
});
