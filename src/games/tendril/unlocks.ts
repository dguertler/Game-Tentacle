/**
 * Doppelte Progression von Tendril: Konto-Level (dauerhaft) und Run-Level (nur im Run).
 * Kurven, Skins und die Freischalt-Tabelle sind Daten; gerechnet wird im Framework.
 */
import {
  isUnlocked,
  levelInfo,
  type LevelInfo,
  type Unlock,
  type XpCurve,
} from '../../core-framework/progression/progression';
import { ABILITIES, type TendrilAbility } from './abilities';
import type { CellKind } from './types';
import { COSMETICS } from './shop';

/** Level 2 nach etwa 2 Matches, Level 10 nach etwa 30–40. */
export const ACCOUNT_CURVE: XpCurve = { base: 100, step: 30 };
/** Run-Level: etwa 2 Aufstiege in einem ganzen Run. */
export const RUN_CURVE: XpCurve = { base: 80, step: 30 };

export type UnlockKind = 'ability' | 'skin' | 'cell';

export const UNLOCK_KIND_LABEL: Record<UnlockKind, string> = {
  ability: 'Fähigkeit',
  skin: 'Farbe',
  cell: 'Zelltyp',
};

export interface Skin {
  id: string;
  label: string;
  /** Farbe deiner Zellen und Verbindungen (gut unterscheidbar von Gegner-Rot und Neutral-Grau). */
  color: string;
}

export const SKINS: readonly Skin[] = [
  { id: 'teal', label: 'Methylenblau', color: '#2563a8' },
  { id: 'indigo', label: 'Petrol', color: '#0f8a80' },
  { id: 'moss', label: 'Türkis', color: '#0891b2' },
  { id: 'amber', label: 'Eisblau', color: '#0284c7' },
];

export const DEFAULT_SKIN = 'teal';

export const CELL_KIND_TEXT: Record<Exclude<CellKind, 'normal'>, string> = {
  nursery: 'erzeugt doppelt so viel Energie. Erscheint ab jetzt auf Run-Karten.',
  bulwark: 'nimmt nur halben Schaden. Erscheint ab jetzt auf Run-Karten.',
  mito: 'regeneriert sehr schnell, versorgt aber nur eigene Zellen. Erscheint ab jetzt auf Run-Karten.',
  lysosome: 'platzt bei der Übernahme und schadet allen Zellen in der Nähe. Erscheint ab jetzt auf Run-Karten.',
  nucleus: 'ist das Herz einer Partei – wer ihn verliert, verliert das Match.',
  synapse: 'leitet Energie sofort weiter, ihre Tentakel transportieren doppelt so schnell. Erscheint ab jetzt auf Run-Karten.',
};

/**
 * Was das Konto-Level freischaltet. Fähigkeiten, Skins und Zelltypen, die hier nicht stehen,
 * sind von Anfang an frei. Neue Dinge eröffnen Möglichkeiten, statt nur stärker zu machen.
 */
export const UNLOCKS: readonly Unlock<UnlockKind>[] = [
  { level: 2, kind: 'skin', id: 'indigo', label: 'Farbe Petrol' },
  { level: 3, kind: 'ability', id: 'sabotage', label: 'Sabotage' },
  { level: 4, kind: 'cell', id: 'nursery', label: 'Brutzelle' },
  { level: 5, kind: 'ability', id: 'vampire', label: 'Energie-Vampir' },
  { level: 6, kind: 'skin', id: 'moss', label: 'Farbe Türkis' },
  { level: 7, kind: 'ability', id: 'chain', label: 'Kettenblitz' },
  { level: 8, kind: 'cell', id: 'bulwark', label: 'Bollwerk' },
  { level: 9, kind: 'skin', id: 'amber', label: 'Farbe Eisblau' },
  { level: 10, kind: 'ability', id: 'arm', label: 'Vierter Arm' },
];

export function accountInfo(xp: number): LevelInfo {
  return levelInfo(ACCOUNT_CURVE, xp);
}

/** Fähigkeiten, die beim Drafting angeboten werden dürfen. */
export function abilityPool(accountLevel: number): TendrilAbility[] {
  return ABILITIES.filter((a) => isUnlocked(UNLOCKS, 'ability', a.id, accountLevel));
}

export function skinUnlocked(id: string, accountLevel: number): boolean {
  return SKINS.some((s) => s.id === id) && isUnlocked(UNLOCKS, 'skin', id, accountLevel);
}

/** Darf die Farbe genutzt werden? Level-Farben ab ihrem Level, Shop-Farben gekauft, VIP-Farben mit VIP. */
export function skinAvailable(id: string, accountLevel: number, wallet: { owned: readonly string[]; vip: boolean }): boolean {
  if (skinUnlocked(id, accountLevel)) return true;
  const item = COSMETICS.find((c) => c.kind === 'skin' && c.id === id);
  if (!item) return false;
  return item.price === 'vip' ? wallet.vip : wallet.owned.includes(id);
}

export function skinColor(id: string): string {
  return SKINS.find((s) => s.id === id)?.color ?? COSMETICS.find((c) => c.id === id)?.color ?? SKINS[0]!.color;
}

/** Besondere Zelltypen, die auf Run-Karten vorkommen dürfen. */
export function cellKinds(accountLevel: number): Exclude<CellKind, 'normal'>[] {
  return (['nursery', 'bulwark'] as const).filter((k) => isUnlocked(UNLOCKS, 'cell', k, accountLevel));
}

/** Beschreibung einer Freischaltung für Bildschirme. */
export function unlockText(u: Unlock<UnlockKind>): string {
  if (u.kind === 'cell') return CELL_KIND_TEXT[u.id as Exclude<CellKind, 'normal'>];
  if (u.kind === 'ability') {
    const a = ABILITIES.find((x) => x.id === u.id);
    return a ? `Neue Fähigkeit im Run: ${a.description}` : u.label;
  }
  return 'Neue Farbe für deine Zellen.';
}
