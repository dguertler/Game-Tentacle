/**
 * Fähigkeiten, Seltenheiten, Drafting (1 aus n) mit Pity-Timer und Tag-Synergien.
 * Spielneutral: Das Spiel liefert die Fähigkeiten-Liste und setzt deren Wirkung selbst um.
 */
import { pick, weighted, type Rng } from '../util/random';

export const RARITIES = ['common', 'rare', 'epic', 'legendary'] as const;
export type Rarity = (typeof RARITIES)[number];

export const RARITY_LABEL: Record<Rarity, string> = {
  common: 'Gewöhnlich',
  rare: 'Selten',
  epic: 'Episch',
  legendary: 'Legendär',
};

export interface AbilityDef<T extends string = string> {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly rarity: Rarity;
  readonly tags: readonly T[];
  /** Wie oft die Fähigkeit gestapelt werden darf (Standard 1). */
  readonly maxStacks?: number;
}

export interface DraftConfig {
  /** Anzahl Angebote pro Auswahl. */
  choices: number;
  /** Relative Wahrscheinlichkeit je Seltenheit. */
  weights: Record<Rarity, number>;
  /** Nach so vielen Auswahlen ohne Episch/Legendär ist eines garantiert. */
  pityThreshold: number;
}

export const DEFAULT_DRAFT: DraftConfig = {
  choices: 3,
  weights: { common: 60, rare: 27, epic: 10, legendary: 3 },
  pityThreshold: 7,
};

export interface InventoryEntry {
  id: string;
  stacks: number;
}

/** Gesammelte Fähigkeiten eines Runs. */
export class Inventory<T extends string = string> {
  private readonly entries = new Map<string, number>();

  constructor(
    private readonly catalog: readonly AbilityDef<T>[],
    saved: readonly InventoryEntry[] = [],
  ) {
    for (const e of saved) {
      const def = this.def(e.id);
      if (def && Number.isInteger(e.stacks) && e.stacks > 0) {
        this.entries.set(e.id, Math.min(e.stacks, def.maxStacks ?? 1));
      }
    }
  }

  def(id: string): AbilityDef<T> | undefined {
    return this.catalog.find((a) => a.id === id);
  }

  stacks(id: string): number {
    return this.entries.get(id) ?? 0;
  }

  has(id: string): boolean {
    return this.stacks(id) > 0;
  }

  /** Kann die Fähigkeit noch (weiter) genommen werden? */
  canTake(def: AbilityDef<T>): boolean {
    return this.stacks(def.id) < (def.maxStacks ?? 1);
  }

  add(id: string): boolean {
    const def = this.def(id);
    if (!def || !this.canTake(def)) return false;
    this.entries.set(id, this.stacks(id) + 1);
    return true;
  }

  get list(): { def: AbilityDef<T>; stacks: number }[] {
    const out: { def: AbilityDef<T>; stacks: number }[] = [];
    for (const [id, stacks] of this.entries) {
      const def = this.def(id);
      if (def) out.push({ def, stacks });
    }
    return out;
  }

  /** Wie viele Fähigkeiten (inkl. Stapel) einen Tag tragen. */
  tagCount(tag: T): number {
    let n = 0;
    for (const { def, stacks } of this.list) if (def.tags.includes(tag)) n += stacks;
    return n;
  }

  /** Synergie-Stufe eines Tags: 0 (keine), 1 (ab 2 gleichen), 2 (ab 3 gleichen). */
  synergyLevel(tag: T, thresholds: readonly [number, number] = [2, 3]): 0 | 1 | 2 {
    const n = this.tagCount(tag);
    return n >= thresholds[1] ? 2 : n >= thresholds[0] ? 1 : 0;
  }

  toJSON(): InventoryEntry[] {
    return [...this.entries].map(([id, stacks]) => ({ id, stacks }));
  }
}

export interface DraftOffer<T extends string = string> {
  options: AbilityDef<T>[];
  /** Wurde dieses Angebot vom Pity-Timer aufgewertet? */
  pityTriggered: boolean;
}

function isHigh(r: Rarity): boolean {
  return r === 'epic' || r === 'legendary';
}

/**
 * Stellt ein Angebot zusammen: je Platz eine Seltenheit nach Gewicht, dann eine noch nicht
 * angebotene Fähigkeit dieser Seltenheit. `pity` = Auswahlen seit dem letzten Episch/Legendär.
 */
export function createOffer<T extends string>(
  catalog: readonly AbilityDef<T>[],
  inventory: Inventory<T>,
  pity: number,
  rng: Rng,
  config: DraftConfig = DEFAULT_DRAFT,
): DraftOffer<T> {
  const available = catalog.filter((a) => inventory.canTake(a));
  const options: AbilityDef<T>[] = [];
  const pityTriggered = pity + 1 >= config.pityThreshold && available.some((a) => isHigh(a.rarity));

  for (let slot = 0; slot < config.choices; slot++) {
    const left = available.filter((a) => !options.includes(a));
    if (left.length === 0) break;
    const weights = { ...config.weights };
    if (pityTriggered && slot === 0) {
      // Garantierter Platz: nur Episch/Legendär (mit Mindestgewicht, falls die Config sie ausschließt).
      weights.common = 0;
      weights.rare = 0;
      weights.epic = Math.max(weights.epic, 1);
      weights.legendary = Math.max(weights.legendary, 1);
    }
    // Seltenheiten ohne verfügbare Fähigkeit fallen aus der Verlosung.
    for (const r of RARITIES) if (!left.some((a) => a.rarity === r)) weights[r] = 0;
    const rarity = weighted(rng, weights);
    const choice = pick(rng, rarity ? left.filter((a) => a.rarity === rarity) : left);
    if (choice) options.push(choice);
  }
  return { options, pityTriggered };
}

/** Neuer Pity-Zähler nach einem Angebot: zurück auf 0, sobald Episch/Legendär dabei war. */
export function nextPity(pity: number, offer: DraftOffer): number {
  return offer.options.some((a) => isHigh(a.rarity)) ? 0 : pity + 1;
}
