import { describe, expect, it } from 'vitest';
import { AI_PRESETS, AiController, createRng } from '../src/games/tendril/ai';
import { clearEvents, connect, createGame, getTentacle, step } from '../src/games/tendril/engine';
import { LEVELS } from '../src/games/tendril/levels';
import { cell, game, run, runUntil } from './helpers';

const DT = 1 / 60;

function simulate(levelIndex: number, proxy: keyof typeof AI_PRESETS | null, seed: number, limit = 300) {
  const level = LEVELS[levelIndex]!;
  const s = createGame(level);
  const enemy = new AiController('enemy', AI_PRESETS[level.difficulty], seed);
  const player = proxy ? new AiController('player', AI_PRESETS[proxy], seed * 7919) : null;
  while (s.status === 'playing' && s.time < limit) {
    enemy.update(s, DT);
    player?.update(s, DT);
    step(s, DT);
    clearEvents(s);
  }
  return s;
}

describe('KI', () => {
  it('Zufallsgenerator ist deterministisch', () => {
    const a = createRng(42);
    const b = createRng(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('erobert schwache neutrale Zellen in der Nähe', () => {
    const s = game([cell(500, 300, 'enemy', 40), cell(500, 650, 'neutral', 8), cell(500, 1400, 'player', 10)]);
    const ai = new AiController('enemy', AI_PRESETS.medium);
    runUntil(
      s,
      () => {
        ai.update(s, DT);
        return s.cells[1]!.owner === 'enemy';
      },
      30,
    );
    expect(s.cells[1]!.owner).toBe('enemy');
  });

  it('blockiert einen Angriff mit einem Gegen-Tentakel', () => {
    const s = game([cell(500, 300, 'enemy', 60), cell(500, 700, 'player', 60), cell(100, 1400, 'player', 10)]);
    const r = connect(s, 1, 0);
    if (!r.ok) throw new Error(r.reason);
    const attack = getTentacle(s, r.tentacleId)!;
    runUntil(s, () => attack.state === 'attached');
    const ai = new AiController('enemy', AI_PRESETS.medium);
    ai.think(s);
    run(s, 2);
    expect(attack.state).toBe('clashing');
  });

  it('schneidet (schwer), wenn der Burst das Ziel sofort erobert', () => {
    const s = game([cell(500, 300, 'enemy', 80), cell(500, 800, 'player', 15), cell(900, 1400, 'player', 10)]);
    const r = connect(s, 0, 1);
    if (!r.ok) throw new Error(r.reason);
    const t = getTentacle(s, r.tentacleId)!;
    runUntil(s, () => t.state === 'attached');
    s.cells[1]!.energy = 5;
    new AiController('enemy', AI_PRESETS.hard).think(s);
    expect(t.state).toBe('retracting');
    expect(s.bursts).toHaveLength(1);
    run(s, 0.5);
    expect(s.cells[1]!.owner).toBe('enemy');
  });

  it('eine leichte KI schneidet nie', () => {
    const s = game([cell(500, 300, 'enemy', 80), cell(500, 800, 'player', 15), cell(900, 1400, 'player', 10)]);
    const r = connect(s, 0, 1);
    if (!r.ok) throw new Error(r.reason);
    const t = getTentacle(s, r.tentacleId)!;
    runUntil(s, () => t.state === 'attached');
    s.cells[1]!.energy = 5;
    new AiController('enemy', AI_PRESETS.easy).think(s);
    expect(s.bursts).toHaveLength(0);
  });
});

describe('Level-Balance (Simulation)', () => {
  it.each([0, 1, 2])('Level %i: ein passiver Spieler verliert', (li) => {
    expect(simulate(li, null, 3).status).toBe('lost');
  });

  it('Level 1: ein starker Spieler gewinnt', () => {
    expect(simulate(0, 'hard', 5).status).toBe('won');
  });

  it('alle Levels sind gültig (Zellen in der Welt, nicht überlappend)', () => {
    for (const level of LEVELS) {
      expect(level.cells.some((c) => c.owner === 'player')).toBe(true);
      expect(level.cells.some((c) => c.owner === 'enemy')).toBe(true);
      for (const a of level.cells) {
        expect(a.x).toBeGreaterThanOrEqual(80);
        expect(a.x).toBeLessThanOrEqual(920);
        expect(a.y).toBeGreaterThanOrEqual(80);
        expect(a.y).toBeLessThanOrEqual(1520);
        for (const b of level.cells) {
          if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(180);
        }
      }
    }
  });

  it('Karten werden im Kapitel 1 von Block zu Block größer', () => {
    const avg = (from: number) => {
      const block = LEVELS.slice(from, from + 6);
      return block.reduce((n, l) => n + l.cells.length, 0) / block.length;
    };
    expect(avg(0)).toBeLessThan(avg(6));
    expect(avg(0)).toBeLessThan(avg(18));
    expect(LEVELS[0]!.cells.length).toBeLessThanOrEqual(Math.min(...LEVELS.slice(0, 24).map((l) => l.cells.length)));
  });
});
