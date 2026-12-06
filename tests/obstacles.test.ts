import { describe, expect, it } from 'vitest';
import { AI_PRESETS, AiController } from '../src/games/tendril/ai';
import { canConnect, connect, createGame, step, wallBetween } from '../src/games/tendril/engine';
import { curveNearSegment, pointSegmentDistance, segmentDistance } from '../src/games/tendril/geometry';
import type { CellDef, Wall } from '../src/games/tendril/types';
import { cell, run, runUntil } from './helpers';

const level = (cells: CellDef[], walls: Wall[] = []) =>
  createGame({ id: 0, name: 'test', hint: '', difficulty: 'easy', cells, walls });

describe('Geometrie für Wände', () => {
  it('Abstände zwischen Punkt, Strecken und Kurve', () => {
    expect(pointSegmentDistance(5, 5, 0, 0, 10, 0)).toBeCloseTo(5);
    expect(segmentDistance(0, 0, 10, 10, 0, 10, 10, 0)).toBe(0);
    expect(segmentDistance(0, 0, 10, 0, 0, 4, 10, 4)).toBeCloseTo(4);
    const c = { x0: 0, y0: 0, cx: 50, cy: 0, x1: 100, y1: 0 };
    expect(curveNearSegment(c, 50, -10, 50, 10, 1)).toBe(true);
    expect(curveNearSegment(c, 50, 30, 50, 60, 10)).toBe(false);
  });
});

describe('Zellwand', () => {
  const wall: Wall = { x1: 300, y1: 500, x2: 700, y2: 500 };

  it('blockiert Verbindungen quer durch die Wand, aber nicht daneben', () => {
    const s = level([cell(500, 800, 'player', 60), cell(500, 200, 'neutral', 5), cell(900, 800, 'neutral', 5)], [wall]);
    expect(wallBetween(s, 0, 1)).toBe(true);
    expect(canConnect(s, 0, 1)).toBe('blocked');
    expect(connect(s, 0, 1)).toEqual({ ok: false, reason: 'blocked' });
    expect(canConnect(s, 0, 2)).toBeNull();
  });

  it('auch Gegner kommen nicht hindurch', () => {
    const s = level([cell(500, 800, 'player', 60), cell(500, 200, 'enemy', 60)], [wall]);
    expect(canConnect(s, 1, 0)).toBe('blocked');
  });

  it('die KI zieht nie eine Verbindung durch eine Wand', () => {
    const s = level(
      [cell(500, 1300, 'player', 40), cell(500, 200, 'enemy', 80), cell(500, 700, 'neutral', 5), cell(150, 700, 'neutral', 8)],
      [{ x1: 400, y1: 450, x2: 1000, y2: 450 }],
    );
    const ai = new AiController('enemy', AI_PRESETS.hard, 3);
    let made = 0;
    for (let i = 0; i < 60 * 10; i++) {
      ai.update(s, 1 / 60);
      for (const t of s.tentacles) {
        made++;
        expect(wallBetween(s, t.from, t.to)).toBe(false);
      }
      step(s, 1 / 60);
    }
    expect(made).toBeGreaterThan(0);
    // Außen herum: Die KI erobert die Zelle hinter der Wand über die freie Seite.
    expect(s.cells[2]!.owner).toBe('enemy');
  });
});

describe('Mitochondrium', () => {
  it('regeneriert 2,5× so schnell wie eine normale Zelle', () => {
    const s = level([
      { x: 200, y: 200, owner: 'player', energy: 20 },
      { x: 800, y: 200, owner: 'player', energy: 20, kind: 'mito' },
      cell(500, 1400, 'enemy', 10),
    ]);
    run(s, 2);
    const normal = s.cells[0]!.energy - 20;
    const mito = s.cells[1]!.energy - 20;
    expect(mito / normal).toBeGreaterThan(2.2);
  });

  it('versorgt nur eigene Zellen und greift nie an', () => {
    const s = level([
      { x: 200, y: 600, owner: 'player', energy: 60, kind: 'mito' },
      cell(500, 600, 'player', 10),
      cell(200, 300, 'neutral', 5),
      cell(200, 900, 'enemy', 20),
    ]);
    expect(canConnect(s, 0, 2)).toBe('supply-only');
    expect(canConnect(s, 0, 3)).toBe('supply-only');
    expect(canConnect(s, 0, 1)).toBeNull();
  });

  it('zieht die Versorgung zurück, wenn das Ziel erobert wird', () => {
    const s = level([
      { x: 200, y: 600, owner: 'player', energy: 60, kind: 'mito' },
      cell(500, 600, 'player', 10),
      cell(900, 600, 'enemy', 30),
    ]);
    const r = connect(s, 0, 1);
    expect(r.ok).toBe(true);
    runUntil(s, () => s.tentacles[0]?.state === 'attached', 10);
    s.cells[1]!.owner = 'enemy';
    step(s, 1 / 60);
    expect(s.tentacles.every((t) => t.state === 'retracting' || t.from !== 0)).toBe(true);
  });
});
