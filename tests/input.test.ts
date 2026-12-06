import { describe, expect, it } from 'vitest';
import { getTentacle } from '../src/games/tendril/engine';
import { curvePoint, tentacleCurve } from '../src/games/tendril/geometry';
import { RULES } from '../src/games/tendril/rules';
import { InputController } from '../src/games/tendril/input/controller';
import { cell, game, runUntil } from './helpers';

function setup() {
  const s = game([
    cell(100, 800, 'player', 60),
    cell(600, 800, 'neutral', 30),
    cell(600, 200, 'enemy', 60),
    cell(100, 300, 'player', 5),
  ]);
  const log: string[] = [];
  const input = new InputController(() => s, 'player', {
    onConnect: (a, b) => log.push(`connect ${a}->${b}`),
    onReject: (_a, r) => log.push(`reject ${r}`),
    onCut: (n) => log.push(`cut ${n}`),
  });
  input.setScale(0.4); // Handy: 0,4 CSS-Pixel pro Welteinheit
  return { s, input, log };
}

describe('InputController', () => {
  it('Ziehen von eigener Zelle zu einer Zielzelle verbindet', () => {
    const { s, input, log } = setup();
    input.down(1, 110, 790, 0);
    input.move(1, 350, 800, 0.1);
    expect(input.gestures.get(1)?.kind).toBe('connect');
    input.up(1, 600, 800, 0.2);
    expect(log).toEqual(['connect 0->1']);
    expect(s.tentacles).toHaveLength(1);
  });

  it('rastet magnetisch auf eine nahe Zelle ein', () => {
    const { input } = setup();
    input.down(1, 100, 800, 0);
    // knapp neben dem Rand der Zielzelle (Radius ≈ 50, Einrastradius ≈ 85)
    input.move(1, 600 - 50 - 60, 800, 0.1);
    const g = input.gestures.get(1);
    expect(g?.kind === 'connect' && g.target).toBe(1);
  });

  it('Loslassen ins Leere verbindet nicht', () => {
    const { s, input, log } = setup();
    input.down(1, 100, 800, 0);
    input.up(1, 350, 1400, 0.2);
    expect(log).toEqual([]);
    expect(s.tentacles).toHaveLength(0);
  });

  it('meldet abgelehnte Verbindungen (zu wenig Energie für eine Stufe)', () => {
    const { input, log } = setup();
    input.down(1, 100, 300, 0); // Zelle 3 hat nur 5 Energie
    input.up(1, 600, 200, 0.2);
    expect(log).toEqual(['reject no-capacity']);
  });

  it('zeigt in der Vorschau, wenn die Energie nicht reicht', () => {
    const { s, input } = setup();
    s.cells[0]!.energy = 12; // Weg zu Zelle 2 kostet ≈ 31
    input.down(1, 100, 800, 0);
    input.move(1, 600, 200, 0.1);
    const g = input.gestures.get(1);
    expect(g?.kind === 'connect' && g.reachable).toBe(false);
  });

  it('Wischen über einen eigenen Tentakel schneidet ihn', () => {
    const { s, input, log } = setup();
    input.down(1, 100, 800, 0);
    input.up(1, 600, 800, 0.1);
    const t = s.tentacles[0]!;
    runUntil(s, () => t.state === 'attached');
    const c = tentacleCurve(0, 100, 800, 1, 600, 800, RULES.tentacleBend);
    const mid = curvePoint(c, 0.5);
    input.down(2, mid.x, mid.y - 120, 1);
    expect(input.gestures.get(2)?.kind).toBe('cut');
    input.move(2, mid.x, mid.y + 120, 1.05);
    input.up(2, mid.x, mid.y + 130, 1.1);
    expect(log).toContain('cut 1');
    expect(getTentacle(s, t.id)?.state).toBe('retracting');
    expect(s.bursts).toHaveLength(1);
    expect(input.fadingTrails).toHaveLength(1);
    input.prune(5);
    expect(input.fadingTrails).toHaveLength(0);
  });

  it('ist deaktiviert (Pause) wirkungslos', () => {
    const { s, input } = setup();
    input.enabled = false;
    input.down(1, 100, 800, 0);
    input.up(1, 600, 800, 0.1);
    expect(s.tentacles).toHaveLength(0);
  });
});
