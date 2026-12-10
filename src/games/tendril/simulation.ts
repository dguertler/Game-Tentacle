/**
 * Balancing-Simulation: Ein Ersatzspieler (die Tendril-KI in einer wählbaren Stärke) spielt
 * gegen die Level-KI – ohne Grafik, so schnell wie möglich. Genutzt vom Skript
 * `npm run simulate` und vom AutoBalancer im Debug-Dashboard (dort in kleinen Häppchen,
 * damit die Oberfläche flüssig bleibt).
 */
import type { Observation } from '../../core-framework/balancing/balancer';
import { AI_PRESETS, AiController, type AiConfig } from './ai';
import { balancedAi, balancedLevel } from './balance';
import { withPersonality } from './personalities';
import { clearEvents, createGame, step } from './engine';
import { LEVELS } from './levels';
import { generateRunLevel, RUN_STAGES } from './run-levels';
import { ENEMY_FACTIONS, type ActiveFaction, type LevelDef, type Modifiers } from './types';

const DT = 1 / 60;
const MAX_TIME = 360;

export type Proxy = keyof typeof AI_PRESETS | 'passive';

export interface SimResult {
  status: 'won' | 'lost' | 'playing';
  time: number;
}

/** Ein Match ohne Grafik. `enemy`: KI des Levels (Standard: Preset mit Balancing). */
export function playMatch(
  level: LevelDef,
  proxy: Proxy,
  seed: number,
  enemy?: AiConfig,
  mods: Partial<Record<ActiveFaction, Modifiers>> = {},
): SimResult {
  const state = createGame(level, mods);
  // Eine KI je Gegner-Fraktion auf der Karte.
  const enemies = ENEMY_FACTIONS.filter((f) => level.cells.some((c) => c.owner === f)).map(
    (f, i) => new AiController(f, withPersonality(enemy ?? AI_PRESETS[level.difficulty], level.ai?.[f]), seed + i * 104729),
  );
  const player = proxy === 'passive' ? null : new AiController('player', AI_PRESETS[proxy], seed * 7919);
  while (state.status === 'playing' && state.time < MAX_TIME) {
    for (const ai of enemies) ai.update(state, DT);
    player?.update(state, DT);
    step(state, DT);
    clearEvents(state);
  }
  return { status: state.status === 'won' || state.status === 'lost' ? state.status : 'playing', time: state.time };
}

/** Alle Balancing-Schlüssel mit ihrer Karte je Seed (Kampagne fest, Run-Stufen zufällig). */
export function simulationKeys(): { key: string; level(seed: number): LevelDef }[] {
  return [
    ...LEVELS.map((l) => ({ key: String(l.id), level: () => l })),
    ...Array.from({ length: RUN_STAGES }, (_, stage) => ({
      key: `run-${stage + 1}`,
      level: (seed: number) => generateRunLevel(seed * 1013, stage),
    })),
  ];
}

/** Ein Match mit den aktuellen Balancing-Werten des Schlüssels. */
export function playBalanced(key: string, level: LevelDef, proxy: Proxy, seed: number): SimResult {
  return playMatch(balancedLevel(level, key), proxy, seed, balancedAi(AI_PRESETS[level.difficulty], key));
}

export interface SimProgress {
  done: number;
  total: number;
}

/**
 * Simuliert `perKey` Matches je Schlüssel in Häppchen von höchstens `sliceMs` Rechenzeit.
 * Unentschiedene Matches (Zeitlimit) zählen nicht. Abbrechbar über `signal`.
 */
export async function simulateAll(
  perKey: number,
  proxy: Proxy,
  onProgress: (p: SimProgress) => void = () => {},
  signal?: { cancelled: boolean },
  sliceMs = 12,
): Promise<Observation[]> {
  const keys = simulationKeys();
  const total = keys.length * perKey;
  const out: Observation[] = [];
  let done = 0;
  let sliceStart = now();
  for (const k of keys) {
    const o: Observation = { key: k.key, wins: 0, n: 0 };
    for (let seed = 1; seed <= perKey; seed++) {
      if (signal?.cancelled) return out;
      const r = playBalanced(k.key, k.level(seed), proxy, seed);
      if (r.status !== 'playing') {
        o.n++;
        if (r.status === 'won') o.wins++;
      }
      done++;
      if (now() - sliceStart > sliceMs) {
        onProgress({ done, total });
        await new Promise((resolve) => setTimeout(resolve, 0));
        sliceStart = now();
      }
    }
    out.push(o);
  }
  onProgress({ done, total });
  return out;
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());
