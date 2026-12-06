/*
 * Balancing-Simulation: Ein Ersatzspieler (dieselbe KI in verschiedenen Stärken) spielt jedes
 * Level gegen die Level-KI. Ausgabe: Siege/Niederlagen/Unentschieden und mittlere Dauer.
 *   npm run simulate
 * Optionen (Umgebungsvariablen): ONLY=campaign|run, PROXIES=easy,medium, SEEDS=16,
 *   DDA=-0.2 (Stärke-Anpassung der Level-KI wie im Spiel), SLOW=0.12 (Schutz nach Niederlagen).
 */
import { AI_PRESETS, AiController } from '../src/games/tendril/ai';
import { createGame, step, clearEvents } from '../src/games/tendril/engine';
import { LEVELS } from '../src/games/tendril/levels';
import { generateRunLevel, RUN_STAGES, STAGE_PROFILES } from '../src/games/tendril/run-levels';
import type { LevelDef } from '../src/games/tendril/types';
import { tuneAi } from '../src/games/tendril/difficulty';

const DT = 1 / 60;
const MAX_TIME = 360;
const SEEDS = Number(process.env.SEEDS ?? 12);
const DDA = { strength: Number(process.env.DDA ?? 0), slowdown: Number(process.env.SLOW ?? 0), phase: 'normal' as const };

type Proxy = keyof typeof AI_PRESETS | 'passive';

function play(level: LevelDef, proxy: Proxy, seed: number): { status: string; time: number } {
  const state = createGame(level);
  const enemy = new AiController('enemy', tuneAi(AI_PRESETS[level.difficulty], DDA), seed);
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

function report(title: string, levelFor: (seed: number) => LevelDef): void {
  console.log(`\n${title}`);
  for (const proxy of proxies) {
    let won = 0, lost = 0, draw = 0, tWon = 0, tLost = 0;
    for (let s = 1; s <= SEEDS; s++) {
      const r = play(levelFor(s), proxy, s);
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

if (process.env.ONLY !== 'run') {
  for (const level of LEVELS) report(`Level ${level.id} „${level.name}“ (Gegner: ${level.difficulty})`, () => level);
}
// Run-Stufen ohne Fähigkeiten, jeder Seed eine andere Karte.
if (process.env.ONLY !== 'campaign') {
  for (let stage = 0; stage < RUN_STAGES; stage++) {
    const p = STAGE_PROFILES[stage]!;
    report(`Run-Stufe ${stage + 1} (${p.kind}, Gegner: ${p.difficulty})`, (seed) => generateRunLevel(seed * 1013, stage));
  }
}
