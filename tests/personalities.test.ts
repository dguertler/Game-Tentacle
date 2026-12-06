import { describe, expect, it } from 'vitest';
import { AI_PRESETS, AiController, NEUTRAL_WEIGHTS, weightFactor } from '../src/games/tendril/ai';
import { createGame, step } from '../src/games/tendril/engine';
import { CHAPTERS, LEVELS } from '../src/games/tendril/levels';
import {
  enemyLabel,
  levelPersonalities,
  PERSONALITIES,
  PERSONALITY_IDS,
  personalityLine,
  withPersonality,
  type PersonalityId,
} from '../src/games/tendril/personalities';
import { generateRunLevel, RUN_STAGES } from '../src/games/tendril/run-levels';
import type { CellDef, LevelDef } from '../src/games/tendril/types';
import { cell } from './helpers';

const def = (cells: CellDef[]): LevelDef => ({ id: 0, name: 'test', hint: '', difficulty: 'medium', cells });

/** Ziel der ersten Verbindung, die die Gegner-KI baut. */
function firstTarget(id: PersonalityId, cells: CellDef[]): number {
  const s = createGame(def(cells));
  const ai = new AiController('enemy', withPersonality(AI_PRESETS.medium, id), 4);
  for (let i = 0; i < 60 * 8; i++) {
    ai.update(s, 1 / 60);
    const t = s.tentacles.find((x) => x.owner === 'enemy');
    if (t) return t.to;
    step(s, 1 / 60);
  }
  return -1;
}

describe('KI-Gewichte', () => {
  it('Faktor: 0 → 0,25, 0,5 → 1, 1 → 1,75 (begrenzt)', () => {
    expect(weightFactor(0)).toBeCloseTo(0.25);
    expect(weightFactor(0.5)).toBeCloseTo(1);
    expect(weightFactor(1)).toBeCloseTo(1.75);
    expect(weightFactor(3)).toBeCloseTo(1.75);
  });

  it('neutrale Gewichte verhalten sich exakt wie das Preset allein', () => {
    const level = LEVELS.find((l) => l.id === 2)!;
    const run = (weights: boolean) => {
      const s = createGame(level);
      const cfg = weights ? { ...AI_PRESETS.hard, weights: NEUTRAL_WEIGHTS } : AI_PRESETS.hard;
      const ais = [new AiController('enemy', cfg, 1), new AiController('enemy2', cfg, 2), new AiController('player', AI_PRESETS.medium, 3)];
      for (let i = 0; i < 60 * 40; i++) {
        for (const a of ais) a.update(s, 1 / 60);
        step(s, 1 / 60);
      }
      return s.cells.map((c) => `${c.owner}:${c.energy.toFixed(3)}`).join('|');
    };
    expect(run(true)).toBe(run(false));
  });

  it('Sammler nimmt zuerst die neutrale Zelle, Stürmer greift zuerst den Spieler an', () => {
    const cells = [cell(500, 300, 'enemy', 70), cell(300, 700, 'neutral', 20), cell(700, 700, 'player', 10)];
    expect(firstTarget('gatherer', cells)).toBe(1);
    expect(firstTarget('striker', cells)).toBe(2);
    expect(firstTarget('balanced', cells)).toBe(1);
  });
});

describe('Persönlichkeiten', () => {
  it('fünf feste Typen mit Name, Symbol, Text und gültigen Gewichten', () => {
    expect(PERSONALITY_IDS).toEqual(['balanced', 'gatherer', 'striker', 'fortress', 'slicer']);
    for (const p of Object.values(PERSONALITIES)) {
      expect(p.name.length).toBeGreaterThan(2);
      expect(p.icon.length).toBeGreaterThan(0);
      for (const w of Object.values(p.weights)) {
        expect(w).toBeGreaterThanOrEqual(0);
        expect(w).toBeLessThanOrEqual(1);
      }
    }
    expect(withPersonality(AI_PRESETS.easy, 'balanced')).toBe(AI_PRESETS.easy);
    expect(withPersonality(AI_PRESETS.easy, 'fortress').weights).toBe(PERSONALITIES.fortress.weights);
    expect(personalityLine('striker')).toBe('⚔ Stürmer – greift früh und oft an, verteidigt wenig');
  });

  it('Level nennen nur Gegner, die es auf der Karte gibt; Einführungslevel bleiben ausgewogen', () => {
    for (const l of LEVELS) {
      for (const [f, id] of Object.entries(l.ai ?? {})) {
        expect(PERSONALITY_IDS, `L${l.id}`).toContain(id);
        expect(l.cells.some((c) => c.owner === f), `L${l.id} ${f}`).toBe(true);
      }
    }
    // Level 1 und die zwei Einführungslevel jedes weiteren Kapitels.
    const intro = [LEVELS[0]!, ...CHAPTERS.slice(1).flatMap((ch) => ch.levels.slice(0, 2))];
    for (const l of intro) expect(l.ai, `L${l.id}`).toBeUndefined();
    expect(LEVELS.filter((l) => l.ai).length).toBeGreaterThanOrEqual(20);
  });

  it('Anzeige im Menü: „Gegner: …“, zwei Gegner zusammengefasst', () => {
    const zange = LEVELS.find((l) => l.id === 2)!;
    expect(levelPersonalities(zange)).toEqual(['slicer', 'gatherer']);
    expect(enemyLabel(zange)).toBe('Gegner: Rot ✂ Schlitzer · Orange 🌱 Sammler');
    expect(enemyLabel(LEVELS.find((l) => l.id === 3)!)).toBe('Gegner: 🌱 Sammler');
    expect(enemyLabel(LEVELS[0]!)).toBeNull();
  });

  it('Runs: Stufe 1 ausgewogen, danach gemischt; in Stufe 3 weder Stürmer noch Schlitzer', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      expect(generateRunLevel(seed, 0).ai).toBeUndefined();
      for (let stage = 1; stage < RUN_STAGES; stage++) {
        const p = generateRunLevel(seed, stage).ai?.enemy ?? 'balanced';
        seen.add(p);
        if (stage === 2) expect(['striker', 'slicer']).not.toContain(p);
      }
    }
    expect(seen.size).toBe(5);
    expect(generateRunLevel(9, 3).ai).toEqual(generateRunLevel(9, 3).ai);
  });
});
