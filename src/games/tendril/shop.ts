/**
 * Shop und Belohnungen von Tendril (simuliert). Eine Spielwährung („Sporen“), die man durch
 * Spielen verdient und optional kaufen kann; damit gibt es nur Kosmetik. Der VIP-Pass bringt
 * Komfort (Belohnungen ohne Werbung), eine exklusive Farbe und einen Tagesbonus –
 * keinen Stärkevorteil.
 */
import type { Product } from '../../core-framework/monetization/monetization';

export const CURRENCY = 'Sporen';
export const CURRENCY_ICON = '✦';

/** Sporen pro Match: ein Viertel der XP (Sieg mit ein paar Übernahmen ≈ 15). */
export function sporesForXp(xp: number): number {
  return Math.max(1, Math.round(xp / 4));
}

/** VIP-Tagesbonus. */
export const VIP_DAILY = 50;
/** Belohnungs-Werbung: XP-Bonus. */
export const AD_XP_BONUS = 0.5;

export type CosmeticKind = 'skin' | 'trail';

export interface Cosmetic {
  id: string;
  kind: CosmeticKind;
  label: string;
  /** Preis in Sporen; `vip` = nur mit VIP-Pass. */
  price: number | 'vip';
  /** Farbe (Skin) bzw. Vorschaufarbe. */
  color?: string;
  description?: string;
}

/** Kosmetik im Shop. Farben ergänzen die Farben aus dem Konto-Level (unlocks.ts). */
export const COSMETICS: readonly Cosmetic[] = [
  { id: 'midnight', kind: 'skin', label: 'Mitternacht', price: 150, color: '#1e3a8a' },
  { id: 'plum', kind: 'skin', label: 'Pflaume', price: 150, color: '#86198f' },
  { id: 'forest', kind: 'skin', label: 'Wald', price: 150, color: '#166534' },
  { id: 'gold', kind: 'skin', label: 'Gold (VIP)', price: 'vip', color: '#a16207' },
  { id: 'glow', kind: 'trail', label: 'Leuchtranken', price: 250, description: 'Deine Verbindungen leuchten breit.' },
  { id: 'flow', kind: 'trail', label: 'Strömung', price: 300, description: 'Lichtwellen laufen über deine Verbindungen.' },
];

export type Trail = 'plain' | 'glow' | 'flow';

export const SPORE_PACKS: readonly (Product & { amount: number })[] = [
  { id: 'spores_small', title: `500 ${CURRENCY}`, price: '1,99 €', amount: 500 },
  { id: 'spores_large', title: `1.500 ${CURRENCY}`, price: '4,99 €', amount: 1500 },
];

export const VIP_PRODUCT: Product = { id: 'vip_month', title: 'VIP-Pass (1 Monat)', price: '4,99 €' };

export const VIP_BENEFITS = [
  'Alle Werbe-Belohnungen ohne Werbung',
  `Täglich ${VIP_DAILY} ${CURRENCY}`,
  'Exklusive Farbe Gold',
  'VIP-Abzeichen im Menü',
];

/** Belohnungs-Platzierungen (für Telemetrie und Anzeige). */
export type Placement = 'xp_bonus' | 'free_reroll' | 'second_chance';
