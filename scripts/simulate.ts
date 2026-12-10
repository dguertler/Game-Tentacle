/*
 * Balancing-Simulation: Ein Ersatzspieler (dieselbe KI in verschiedenen Stärken) spielt jedes
 * Level gegen die Level-KI (mit den Balancing-Werten aus game.config.json).
 * Ausgabe: Siege/Niederlagen/Unentschieden und mittlere Dauer.
 *   npm run simulate
 * Optionen (Umgebungsvariablen): ONLY=campaign|run, PROXIES=easy,medium, SEEDS=16,
 *   DDA=-0.2 (Stärke-Anpassung der Level-KI wie im Spiel), SLOW=0.12 (Schutz nach Niederlagen),
 *   IDS=1001,1002 (nur diese Level).
 *   Evolution: EVO=1 gibt Gegnern ihre Kampagnen-Stufe E(n) und dem Spieler E(n)+DELTA
 *   (gleichmäßig verteilt, DELTA=-2 = zwei Punkte unter Soll). STAT=regen:5 gibt dem Spieler
 *   nur diesen Wert (Eichung, Gegner ohne Evolution).
 */
import { AI_PRESETS } from '../src/games/tendril/ai';
import { balancedAi, balancedLevel } from '../src/games/tendril/balance';
import { tuneAi } from '../src/games/tendril/difficulty';
import { STAGE_PROFILES } from '../src/games/tendril/run-levels';
import { applyEvolution, emptyRanks, enemyModifiers, levelEvolution, type EvoStat } from '../src/games/tendril/evolution';
import { defaultModifiers } from '../src/games/tendril/engine';
import { ENEMY_FACTIONS, type ActiveFaction, type Modifiers } from '../src/games/tendril/types';
import { LEVELS } from '../src/games/tendril/levels';
import { playMatch, simulationKeys, type Proxy } from '../src/games/tendril/simulation';

const SEEDS = Number(process.env.SEEDS ?? 12);
const DDA = { strength: Number(process.env.DDA ?? 0), slowdown: Number(process.env.SLOW ?? 0), phase: 'normal' as const };
const IDS = process.env.IDS?.split(',');
const EVO = process.env.EVO === '1';
const DELTA = Number(process.env.DELTA ?? 0);
const STAT = process.env.STAT?.split(':') as [EvoStat, string] | undefined;

function matchMods(key: string): Partial<Record<ActiveFaction, Modifiers>> {
  if (STAT) {
    const ranks = emptyRanks();
    ranks[STAT[0]] = Number(STAT[1]);
    return { player: applyEvolution(defaultModifiers(), ranks) };
  }
  if (!EVO || key.startsWith('run-')) return {};
  const e = levelEvolution(Number(key));
  const out: Partial<Record<ActiveFaction, Modifiers>> = { player: enemyModifiers(Math.max(0, e + DELTA)) };
  for (const f of ENEMY_FACTIONS) out[f] = enemyModifiers(e);
  return out;
}

const proxies: Proxy[] = (process.env.PROXIES?.split(',') as Proxy[]) ?? ['passive', 'easy', 'medium', 'hard'];

for (const k of simulationKeys()) {
  const run = k.key.startsWith('run-');
  if ((process.env.ONLY === 'run' && !run) || (process.env.ONLY === 'campaign' && run)) continue;
  if (IDS && !IDS.includes(k.key)) continue;
  const sample = k.level(1);
  const title = run
    ? `Run-Stufe ${k.key.slice(4)} (${STAGE_PROFILES[Number(k.key.slice(4)) - 1]!.kind}, Gegner: ${sample.difficulty})`
    : `Level ${k.key} „${LEVELS.find((l) => String(l.id) === k.key)!.name}“ (Gegner: ${sample.difficulty})`;
  console.log(`\n${title}${EVO && !run ? ` · Evolution ${levelEvolution(Number(k.key))}` : ''}`);
  for (const proxy of proxies) {
    let won = 0, lost = 0, draw = 0, tWon = 0, tLost = 0;
    for (let s = 1; s <= SEEDS; s++) {
      const level = k.level(s);
      const enemy = tuneAi(balancedAi(AI_PRESETS[level.difficulty], k.key), DDA);
      const r = playMatch(balancedLevel(level, k.key), proxy, s, enemy, matchMods(k.key));
      if (r.status === 'won') { won++; tWon += r.time; }
      else if (r.status === 'lost') { lost++; tLost += r.time; }
      else draw++;
    }
    const avg = (t: number, n: number) => (n ? `${Math.round(t / n)}s` : '–');
    console.log(
      `  Spieler ${proxy.padEnd(7)}  Siege ${String(won).padStart(2)}  Niederlagen ${String(lost).padStart(2)}  offen ${String(draw).padStart(2)}   Ø Sieg ${avg(tWon, won).padStart(5)}  Ø Niederlage ${avg(tLost, lost).padStart(5)}`,
    );
  }
}
