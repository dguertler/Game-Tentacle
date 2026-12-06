/**
 * Run-Modus von Tendril: 4 Stufen hintereinander, nach jedem Sieg 1 aus 3 Fähigkeiten.
 * Verknüpft Framework-Bausteine (Run, Inventar, Drafting) mit Karten-Generator und Fähigkeiten.
 * Der Stand wird nach jeder Änderung gesichert; ein abgebrochenes Match startet die Stufe neu.
 */
import {
  createOffer,
  DEFAULT_DRAFT,
  Inventory,
  nextPity,
  type DraftConfig,
} from '../../core-framework/inventory/inventory';
import { createRunSnapshot, isFinalStage, type RunSnapshot } from '../../core-framework/run/run';
import { createRng, randomSeed } from '../../core-framework/util/random';
import { ABILITIES, resolveModifiers, startBonus, type AbilityTag, type TendrilAbility } from './abilities';
import { GAME_ID, type TendrilBus } from './events';
import type { ProgressStore } from './progress';
import { generateRunLevel, RUN_STAGES, STAGE_PROFILES } from './run-levels';
import type { ActiveFaction, LevelDef, Modifiers } from './types';

export interface RunStage {
  level: LevelDef;
  mods: Partial<Record<ActiveFaction, Modifiers>>;
  stage: number;
  totalStages: number;
}

export interface RunEnd {
  result: 'won' | 'lost' | 'aborted';
  /** Geschaffte Stufen. */
  cleared: number;
  /** Mehr Stufen geschafft als je zuvor? */
  newRecord: boolean;
}

export class RunMode {
  /** Ergebnis des zuletzt beendeten Runs (für den Endbildschirm). */
  lastEnd: RunEnd | null = null;

  constructor(
    private readonly progress: ProgressStore,
    private readonly bus: TendrilBus,
    private readonly draft: DraftConfig = DEFAULT_DRAFT,
  ) {}

  get snapshot(): RunSnapshot | null {
    return this.progress.data.run;
  }

  get active(): boolean {
    return this.snapshot !== null;
  }

  inventory(run = this.snapshot): Inventory<AbilityTag> {
    return new Inventory(ABILITIES, run?.inventory ?? []);
  }

  /** Startet einen neuen Run (ein laufender wird verworfen). */
  start(seed = randomSeed()): RunSnapshot {
    if (this.snapshot) this.end('aborted');
    const run = createRunSnapshot(seed, RUN_STAGES);
    this.progress.data.runStats.started++;
    this.save(run);
    this.bus.emit('run_started', { gameId: GAME_ID, totalStages: run.totalStages, resumed: false });
    return run;
  }

  resume(): RunSnapshot | null {
    const run = this.snapshot;
    if (run) this.bus.emit('run_started', { gameId: GAME_ID, totalStages: run.totalStages, resumed: true });
    return run;
  }

  /** Karte und Regel-Veränderungen der aktuellen Stufe. */
  currentStage(): RunStage | null {
    const run = this.snapshot;
    if (!run) return null;
    const inv = this.inventory(run);
    const level = generateRunLevel(run.seed, run.stage);
    const bonus = startBonus(inv);
    if (bonus > 0) {
      level.cells = level.cells.map((c) => (c.owner === 'player' ? { ...c, energy: Math.min(100, c.energy + bonus) } : c));
    }
    return { level, mods: { player: resolveModifiers(inv) }, stage: run.stage, totalStages: run.totalStages };
  }

  stageKind(): string {
    const run = this.snapshot;
    return run ? (STAGE_PROFILES[run.stage]?.kind ?? 'normal') : 'normal';
  }

  /**
   * Stufe gewonnen. Gibt `'finished'` zurück, wenn der Run damit geschafft ist, sonst
   * das Fähigkeiten-Angebot für die nächste Stufe.
   */
  stageWon(): 'finished' | TendrilAbility[] {
    const run = this.snapshot;
    if (!run) return 'finished';
    this.bus.emit('run_stage_cleared', { stage: run.stage + 1, totalStages: run.totalStages });
    if (isFinalStage(run)) {
      this.progress.data.runStats.won++;
      this.end('won');
      return 'finished';
    }
    run.stage++;
    run.awaitingPick = true;
    run.offer = [];
    return this.offer(run);
  }

  /** Das offene Angebot (wird beim ersten Aufruf erzeugt und gesichert). */
  offer(run = this.snapshot, reroll = false): TendrilAbility[] {
    if (!run) return [];
    if (run.offer.length > 0 && !reroll) return this.defs(run.offer);
    const rng = createRng((run.seed + run.stage * 7919 + run.picks.length * 104729 + (reroll ? 31337 : 0)) >>> 0);
    const offer = createOffer(ABILITIES, this.inventory(run), this.progress.data.pity, rng, this.draft);
    this.progress.data.pity = nextPity(this.progress.data.pity, offer);
    run.offer = offer.options.map((a) => a.id);
    this.save(run);
    this.bus.emit('draft_offered', {
      options: run.offer,
      rarities: offer.options.map((a) => a.rarity),
      pityTriggered: offer.pityTriggered,
      rerolled: reroll,
    });
    return offer.options;
  }

  /** Wählt eine Fähigkeit aus dem offenen Angebot. */
  pick(id: string): boolean {
    const run = this.snapshot;
    if (!run || !run.awaitingPick || !run.offer.includes(id)) return false;
    const inv = this.inventory(run);
    if (!inv.add(id)) return false;
    const def = inv.def(id)!;
    this.bus.emit('ability_picked', { id, rarity: def.rarity, options: run.offer, stage: run.stage });
    run.inventory = inv.toJSON();
    run.picks.push(id);
    run.awaitingPick = false;
    run.offer = [];
    this.save(run);
    return true;
  }

  /** Stufe verloren: Der Run ist vorbei. */
  stageLost(): void {
    this.end('lost');
  }

  private end(result: 'won' | 'lost' | 'aborted'): void {
    const run = this.snapshot;
    if (!run) return;
    const cleared = result === 'won' ? run.totalStages : run.stage;
    const stats = this.progress.data.runStats;
    const newRecord = cleared > stats.bestStage;
    stats.bestStage = Math.max(stats.bestStage, cleared);
    this.lastEnd = { result, cleared, newRecord };
    this.bus.emit('run_ended', {
      result,
      stage: result === 'won' ? run.totalStages : run.stage + 1,
      totalStages: run.totalStages,
      picks: run.picks,
    });
    this.save(null);
  }

  private defs(ids: readonly string[]): TendrilAbility[] {
    return ids.map((id) => ABILITIES.find((a) => a.id === id)).filter((a): a is TendrilAbility => !!a);
  }

  private save(run: RunSnapshot | null): void {
    this.progress.set('run', run);
  }
}
