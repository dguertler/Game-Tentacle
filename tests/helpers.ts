import { FIXED_DT } from '../src/core-framework/loop/loop';
import { createGame, step } from '../src/games/tendril/engine';
import type { ActiveFaction, CellDef, GameState, Modifiers } from '../src/games/tendril/types';

export function game(cells: CellDef[], mods: Partial<Record<ActiveFaction, Modifiers>> = {}): GameState {
  return createGame({ id: 0, name: 'test', hint: '', difficulty: 'easy', cells }, mods);
}

/** Simuliert `seconds` Sekunden mit festem Takt. */
export function run(state: GameState, seconds: number): void {
  const steps = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < steps; i++) step(state, FIXED_DT);
}

/** Läuft, bis die Bedingung gilt (max. `limit` Sekunden). Gibt die benötigte Zeit zurück. */
export function runUntil(state: GameState, cond: () => boolean, limit = 120): number {
  let t = 0;
  while (!cond() && t < limit) {
    step(state, FIXED_DT);
    t += FIXED_DT;
  }
  return t;
}

export const cell = (x: number, y: number, owner: CellDef['owner'], energy: number): CellDef => ({ x, y, owner, energy });
