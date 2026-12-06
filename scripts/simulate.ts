/*
 * Balancing-Simulation: Ein Ersatzspieler (dieselbe KI in verschiedenen Stärken) spielt jedes
 * Level gegen die Level-KI. Ausgabe: Siege/Niederlagen/Unentschieden und mittlere Dauer.
 *   npm run simulate
 */
import { AI_PRESETS, AiController } from '../src/games/tendril/ai';
import { createGame, step, clearEvents } from '../src/games/tendril/engine';
import { LEVELS } from '../src/games/tendril/levels';

const DT = 1 / 60;
const MAX_TIME = 360;
const SEEDS = Number(process.env.SEEDS ?? 12);

type Proxy = keyof typeof AI_PRESETS | 'passive';

function play(levelIndex: number, proxy: Proxy, seed: number): { status: string; time: number } {
  const level = LEVELS[levelIndex]!;
  const state = createGame(level);
  const enemy = new AiController('enemy', AI_PRESETS[level.difficulty], seed);
  const player = proxy === 'passive' ? null : new AiController('player', AI_PRESETS[proxy], seed * 7919);
  while (state.status === 'playing' && state.time < MAX_TIME) {
    enemy.update(state, DT);
    player?.update(state, DT);
    step(state, DT);
    clearEvents(state);
  }
  return { status: state.status, time: state.time };
}

const proxies: Proxy[] = (process.env.PROXIES?.split(',') as Proxy[]) ?? ['passive', 'easy', 'medium', 'hard'];
for (let li = 0; li < LEVELS.length; li++) {
  const level = LEVELS[li]!;
  console.log(`\nLevel ${level.id} „${level.name}“ (Gegner: ${level.difficulty})`);
  for (const proxy of proxies) {
    let won = 0, lost = 0, draw = 0, tWon = 0, tLost = 0;
    for (let s = 1; s <= SEEDS; s++) {
      const r = play(li, proxy, s);
      if (r.status === 'won') { won++; tWon += r.time; }
      else if (r.status === 'lost') { lost++; tLost += r.time; }
      else draw++;
    }
    const avg = (t: number, k: number) => (k ? `${Math.round(t / k)}s` : '–');
    console.log(
      `  Spieler ${proxy.padEnd(7)}  Siege ${String(won).padStart(2)}  Niederlagen ${String(lost).padStart(2)}  offen ${String(draw).padStart(2)}   Ø Sieg ${avg(tWon, won).padStart(5)}  Ø Niederlage ${avg(tLost, lost).padStart(5)}`,
    );
  }
}
