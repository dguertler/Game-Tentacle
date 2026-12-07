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
import { gainXp, levelInfo, type XpGain } from '../../core-framework/progression/progression';
import { abilityPool, accountInfo, cellKinds, RUN_CURVE } from './unlocks';
import { runFeatures } from './campaign';
import { ABILITIES, resolveModifiers, startBonus, type AbilityTag, type TendrilAbility } from './abilities';
import { GAME_ID, type TendrilBus } from './events';
import type { ProgressStore } from './progress';
import { generateRunLevel, RUN_STAGES, STAGE_PROFILES } from './run-levels';
import { ACTIVE_FACTIONS, type ActiveFaction, type LevelDef, type Modifiers } from './types';
import { dailyModifier, daySeed } from './daily';
import { defaultModifiers } from './engine';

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
  /** Erreichtes Run-Level. */
  runLevel: number;
  /** War es der Tages-Run (Tag als `JJJJ-MM-TT`)? */
  dailyDay?: string | undefined;
}

/** XP-Gutschrift im Run. */
export interface RunXpResult {
  gain: XpGain;
  /** Neu erhaltene Reroll-Marken (eine je Run-Level-Aufstieg). */
  tokens: number;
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

  /** Startet den Tages-Run (gleiche Karten und Modifikator für den ganzen Tag). */
  startDaily(day: string): RunSnapshot {
    const run = this.start(daySeed(day));
    this.progress.data.daily.runDay = day;
    this.progress.commit();
    return run;
  }

  /** Tag des laufenden Tages-Runs, sonst null. */
  get dailyDay(): string | null {
    const run = this.snapshot;
    const day = this.progress.data.daily.runDay;
    return run && day && run.seed === daySeed(day) ? day : null;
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
    const campaign = runFeatures(this.progress);
    const level = generateRunLevel(run.seed, run.stage, [...cellKinds(this.accountLevel), ...campaign.kinds], { walls: campaign.walls, acid: campaign.acid, membranes: campaign.membranes, fog: campaign.fog });
    const bonus = startBonus(inv);
    if (bonus > 0) {
      level.cells = level.cells.map((c) => (c.owner === 'player' ? { ...c, energy: Math.min(100, c.energy + bonus) } : c));
    }
    const player = resolveModifiers(inv);
    const day = this.dailyDay;
    if (!day) return { level, mods: { player }, stage: run.stage, totalStages: run.totalStages };
    // Tages-Run: Der Modifikator des Tages gilt für alle Parteien.
    const mod = dailyModifier(day);
    const mods = Object.fromEntries(ACTIVE_FACTIONS.map((f) => [f, mod.apply(f === 'player' ? player : defaultModifiers())])) as Record<ActiveFaction, Modifiers>;
    return { level, mods, stage: run.stage, totalStages: run.totalStages };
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
    const rng = createRng((run.seed + run.stage * 7919 + run.picks.length * 104729 + run.rerollsUsed * 31337) >>> 0);
    const offer = createOffer(abilityPool(this.accountLevel), this.inventory(run), this.progress.data.pity, rng, this.draft);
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

  /** Ist in dieser Auswahl noch ein Bonus-Reroll (Werbung/VIP) frei? Einmal pro Auswahl. */
  get bonusRerollAvailable(): boolean {
    const run = this.snapshot;
    return !!run && run.awaitingPick && run.bonusRerollStage !== run.stage;
  }

  /** Würfelt das offene Angebot neu: mit einer Reroll-Marke oder (`bonus`) einmal pro Auswahl gratis. */
  reroll(bonus = false): TendrilAbility[] | null {
    const run = this.snapshot;
    if (!run || !run.awaitingPick) return null;
    if (bonus) {
      if (!this.bonusRerollAvailable) return null;
      run.bonusRerollStage = run.stage;
    } else {
      if (run.rerolls <= 0) return null;
      run.rerolls--;
    }
    run.rerollsUsed++;
    this.bus.emit('reroll_used', { stage: run.stage, left: run.rerolls });
    return this.offer(run, true);
  }

  /** Schreibt Run-XP gut; jeder Run-Level-Aufstieg bringt eine Reroll-Marke. */
  addXp(amount: number): RunXpResult | null {
    const run = this.snapshot;
    if (!run) return null;
    const gain = gainXp(RUN_CURVE, run.xp, amount);
    run.xp += gain.amount;
    const tokens = gain.levelsGained.length;
    run.rerolls += tokens;
    this.save(run);
    this.bus.emit('xp_gained', { track: 'run', amount: gain.amount, level: gain.after.level, source: 'match' });
    for (const level of gain.levelsGained) this.bus.emit('level_up', { track: 'run', level });
    return { gain, tokens };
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

  /** Kann die verlorene Stufe einmal pro Run wiederholt werden? */
  get secondChanceAvailable(): boolean {
    return !!this.snapshot && !this.snapshot.secondChanceUsed;
  }

  /** Zweite Chance: Der Run läuft weiter, die verlorene Stufe startet neu. */
  useSecondChance(): boolean {
    const run = this.snapshot;
    if (!run || run.secondChanceUsed) return false;
    run.secondChanceUsed = true;
    this.save(run);
    this.bus.emit('second_chance_used', { stage: run.stage + 1 });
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
    const dailyDay = this.dailyDay ?? undefined;
    if (dailyDay) {
      const d = this.progress.data.daily;
      if (d.runBestDay !== dailyDay) {
        d.runBestDay = dailyDay;
        d.runBest = 0;
      }
      d.runBest = Math.max(d.runBest, cleared);
    }
    this.progress.data.daily.runDay = '';
    this.lastEnd = { result, cleared, newRecord, runLevel: levelInfo(RUN_CURVE, run.xp).level, dailyDay };
    this.bus.emit('run_ended', {
      result,
      stage: result === 'won' ? run.totalStages : run.stage + 1,
      totalStages: run.totalStages,
      picks: run.picks,
    });
    this.save(null);
  }

  private get accountLevel(): number {
    return accountInfo(this.progress.data.accountXp).level;
  }

  private defs(ids: readonly string[]): TendrilAbility[] {
    return ids.map((id) => ABILITIES.find((a) => a.id === id)).filter((a): a is TendrilAbility => !!a);
  }

  private save(run: RunSnapshot | null): void {
    this.progress.set('run', run);
  }
}
