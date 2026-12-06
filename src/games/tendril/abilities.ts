/**
 * Fähigkeiten von Tendril für den Run-Modus. Katalog, Tags und Synergien sind Daten;
 * `resolveModifiers` übersetzt ein Inventar in Regel-Veränderungen für die Engine.
 */
import type { AbilityDef, Inventory } from '../../core-framework/inventory/inventory';
import { power } from './balance';
import { defaultModifiers } from './engine';
import type { Modifiers } from './types';

export type AbilityTag = 'speed' | 'cut' | 'defense' | 'energy';

export const TAG_LABEL: Record<AbilityTag, string> = {
  speed: 'Speed',
  cut: 'Cut',
  defense: 'Abwehr',
  energy: 'Energie',
};

export const TAGS: readonly AbilityTag[] = ['speed', 'cut', 'defense', 'energy'];

export type TendrilAbility = AbilityDef<AbilityTag>;

export const ABILITIES: readonly TendrilAbility[] = [
  { id: 'swift', name: 'Schnelle Ranken', rarity: 'common', tags: ['speed'], maxStacks: 2, description: 'Verbindungen wachsen 25 % schneller.' },
  { id: 'courier', name: 'Eilpost', rarity: 'rare', tags: ['speed'], description: 'Energiepunkte laufen 30 % schneller.' },
  { id: 'blade', name: 'Scharfe Klinge', rarity: 'common', tags: ['cut'], maxStacks: 2, description: 'Cut-Stoß +30 %.' },
  { id: 'splinter', name: 'Splitter', rarity: 'rare', tags: ['cut'], description: 'Ein Cut-Stoß trifft zusätzlich die nächste fremde Zelle mit 30 %.' },
  { id: 'sabotage', name: 'Sabotage', rarity: 'epic', tags: ['cut'], description: 'Du kannst auch gegnerische Verbindungen kappen.' },
  { id: 'shield', name: 'Start-Schild', rarity: 'common', tags: ['defense'], description: 'Deine Zellen sind die ersten 10 s unverwundbar.' },
  { id: 'membrane', name: 'Dicke Membran', rarity: 'rare', tags: ['defense'], description: 'Gegnerische Punkte ziehen 25 % weniger ab.' },
  { id: 'fortress', name: 'Festung', rarity: 'epic', tags: ['defense'], description: 'Zellen ab 80 Energie nehmen nur halben Schaden.' },
  { id: 'capital', name: 'Startkapital', rarity: 'common', tags: ['energy'], maxStacks: 2, description: 'Deine Zellen starten mit +10 Energie.' },
  { id: 'abundance', name: 'Überfluss', rarity: 'rare', tags: ['energy'], description: 'Fluss pro Verbindung +15 %.' },
  { id: 'thrift', name: 'Billige Ranken', rarity: 'rare', tags: ['energy', 'speed'], description: 'Verbindungen kosten 20 % weniger.' },
  { id: 'vampire', name: 'Energie-Vampir', rarity: 'epic', tags: ['energy', 'defense'], description: '25 % der Energie, die du dem Gegner abziehst, fließt zurück.' },
  { id: 'chain', name: 'Kettenblitz', rarity: 'legendary', tags: ['cut', 'speed'], description: 'Bei jeder Übernahme springt ein Blitz zur nächsten fremden Zelle (−10).' },
  { id: 'arm', name: 'Vierter Arm', rarity: 'legendary', tags: ['energy'], description: 'Zellen mit 100 Energie halten 4 Verbindungen.' },
];

/** Synergie-Boni je Tag: Stufe 1 ab 2 Fähigkeiten, Stufe 2 ab 3. */
export const SYNERGY_TEXT: Record<AbilityTag, [string, string]> = {
  speed: ['Wachstum und Punkte +10 %', 'Wachstum und Punkte +25 %'],
  cut: ['Cut-Stoß +15 %', 'Cut-Stoß +15 % und lähmt das Ziel 2 s'],
  defense: ['10 % weniger Schaden', '25 % weniger Schaden'],
  energy: ['Fluss +10 %', 'Fluss +25 %'],
};

/** Fähigkeiten mit einstellbarer Stärke (AutoBalancer); Sabotage und Vierter Arm sind Ja/Nein. */
export const TUNABLE_ABILITIES: readonly string[] = [
  'swift', 'courier', 'blade', 'splinter', 'shield', 'membrane',
  'fortress', 'capital', 'abundance', 'thrift', 'vampire', 'chain',
];

/** Faktor `f` (z. B. 1.25) mit der Stärke der Fähigkeit skaliert: Stärke 0.5 → 1.125. */
const boost = (id: string, f: number): number => 1 + (f - 1) * power(id);
/** Zusatzwert (z. B. 10 s) mit der Stärke skaliert. */
const amount = (id: string, v: number): number => v * power(id);

/** Zusätzliche Startenergie je eigener Zelle (Startkapital). */
export function startBonus(inv: Inventory<AbilityTag>): number {
  return Math.round(inv.stacks('capital') * amount('capital', 10));
}

/** Übersetzt die Fähigkeiten eines Inventars in Regel-Veränderungen. */
export function resolveModifiers(inv: Inventory<AbilityTag>): Modifiers {
  const m = defaultModifiers();
  m.growSpeed *= boost('swift', 1.25) ** inv.stacks('swift');
  if (inv.has('courier')) m.packetSpeed *= boost('courier', 1.3);
  m.burst *= boost('blade', 1.3) ** inv.stacks('blade');
  if (inv.has('splinter')) m.splinter = amount('splinter', 0.3);
  if (inv.has('sabotage')) m.sabotage = true;
  if (inv.has('shield')) m.shieldSeconds = amount('shield', 10);
  if (inv.has('membrane')) m.damageTaken *= boost('membrane', 0.75);
  if (inv.has('fortress')) m.fortress = boost('fortress', 0.5);
  if (inv.has('abundance')) m.flow *= boost('abundance', 1.15);
  if (inv.has('thrift')) m.cost *= boost('thrift', 0.8);
  if (inv.has('vampire')) m.vampire = amount('vampire', 0.25);
  if (inv.has('chain')) m.chainLightning = amount('chain', 10);
  if (inv.has('arm')) m.extraArm = true;

  const speed = inv.synergyLevel('speed');
  if (speed > 0) {
    const f = speed === 2 ? 1.25 : 1.1;
    m.growSpeed *= f;
    m.packetSpeed *= f;
  }
  const cut = inv.synergyLevel('cut');
  if (cut > 0) m.burst *= 1.15;
  if (cut === 2) m.cutStun = 2;
  const defense = inv.synergyLevel('defense');
  if (defense > 0) m.damageTaken *= defense === 2 ? 0.75 : 0.9;
  const energy = inv.synergyLevel('energy');
  if (energy > 0) m.flow *= energy === 2 ? 1.25 : 1.1;
  return m;
}
