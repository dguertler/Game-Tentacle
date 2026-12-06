import { describe, expect, it } from 'vitest';
import { AI_PRESETS, AiController } from '../src/games/tendril/ai';
import { createGame, step } from '../src/games/tendril/engine';
import { LEVELS } from '../src/games/tendril/levels';

describe('KI mit Mitochondrien', () => {
  it('bleibt nach dem Erobern eines Mitochondriums nicht stecken (Level 10, passiver Spieler)', () => {
    const s = createGame(LEVELS.find((l) => l.id === 10)!);
    const ai = new AiController('enemy', AI_PRESETS.medium, 3);
    const mito = s.cells.find((c) => c.kind === 'mito' && c.owner !== 'player')!;
    for (let i = 0; i < 60 * 70; i++) {
      ai.update(s, 1 / 60);
      step(s, 1 / 60);
    }
    expect(mito.owner).toBe('enemy');
    // Früher: Eine Zelle speiste das volle Mitochondrium endlos, sonst passierte nichts.
    expect(s.cells.filter((c) => c.owner === 'enemy').length).toBeGreaterThan(3);
    // Mitochondrien geben ihre Energie an eigene Zellen weiter.
    expect(s.tentacles.some((t) => t.owner === 'enemy' && s.cells[t.from]!.kind === 'mito')).toBe(true);
  });
});
