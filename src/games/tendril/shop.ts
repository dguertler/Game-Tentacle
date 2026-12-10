/**
 * Shop und Belohnungen von Tendril (simuliert). Eine Spielwährung („Sporen“), die man durch
 * Spielen verdient und optional kaufen kann; damit gibt es nur Kosmetik. Der VIP-Pass bringt
 * Komfort (Belohnungen ohne Werbung), eine exklusive Farbe und einen Tagesbonus –
 * keinen Stärkevorteil.
 */
import type { Product } from '../../core-framework/monetization/monetization';

export const CURRENCY = 'Sporen';
export const CURRENCY_ICON = '✦';

const NUMBER = new Intl.NumberFormat('de-DE');
/** Mengen mit Tausenderpunkt (1.500). */
export function formatAmount(n: number): string {
  return NUMBER.format(n);
}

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
  { id: 'plum', kind: 'skin', label: 'Lagune', price: 150, color: '#0e7c9a' },
  { id: 'forest', kind: 'skin', label: 'Tiefsee', price: 150, color: '#1a6f99' },
  { id: 'gold', kind: 'skin', label: 'Saphir (VIP)', price: 'vip', color: '#1d4ed8' },
  { id: 'glow', kind: 'trail', label: 'Leuchtranken', price: 250, description: 'Deine Verbindungen leuchten breit.' },
  { id: 'flow', kind: 'trail', label: 'Strömung', price: 300, description: 'Lichtwellen laufen über deine Verbindungen.' },
];

export type Trail = 'plain' | 'glow' | 'flow';

export const SPORE_PACKS: readonly (Product & { amount: number })[] = [
  { id: 'spores_small', title: `500 ${CURRENCY}`, price: '1,99 €', amount: 500 },
  { id: 'spores_large', title: `${formatAmount(1500)} ${CURRENCY}`, price: '4,99 €', amount: 1500 },
];

export const VIP_PRODUCT: Product = { id: 'vip_month', title: 'VIP-Pass (1 Monat)', price: '4,99 €' };

export const VIP_BENEFITS = [
  'Alle Werbe-Belohnungen ohne Werbung',
  `Täglich ${VIP_DAILY} ${CURRENCY}`,
  'Exklusive Farbe Gold',
  'VIP-Abzeichen im Menü',
];

/** Belohnungs-Platzierungen (für Telemetrie und Anzeige). */
export type Placement = 'xp_bonus' | 'free_reroll' | 'second_chance' | 'evo_reset';

/** XP gegen Sporen (Tab Evolution): sofortige XP oder doppelte XP für die nächsten Matches. */
export interface XpOffer {
  id: 'xp_pack' | 'xp_boost';
  label: string;
  text: string;
  price: number;
  xp?: number;
  matches?: number;
}

export const XP_OFFERS: readonly XpOffer[] = [
  { id: 'xp_pack', label: '+100 XP', text: 'Sofort gutgeschrieben.', price: 60, xp: 100 },
  { id: 'xp_boost', label: 'Doppelte XP', text: 'Für deine nächsten 5 Matches, auch bei Niederlagen.', price: 100, matches: 5 },
];

/** Preis aus einem Text wie „4,99 €“ (Euro als Zahl), NaN wenn unlesbar. */
export function priceValue(price: string): number {
  return Number(price.replace(/[^\d,.]/g, '').replace(',', '.'));
}

/**
 * Preis-Anker für die Sporen-Pakete: Mehr-Prozent je Paket gegenüber dem kleinsten Paket
 * (Sporen pro Euro) und das Paket mit dem besten Wert (nur wenn es wirklich besser ist).
 */
export function packValues(packs: readonly { id: string; price: string; amount: number }[]): {
  bonus: Record<string, number>;
  best: string | null;
} {
  const rate = (p: { price: string; amount: number }) => p.amount / priceValue(p.price);
  const valid = packs.filter((p) => Number.isFinite(rate(p)) && rate(p) > 0);
  const bonus: Record<string, number> = {};
  if (valid.length === 0) return { bonus, best: null };
  const base = valid.reduce((a, b) => (priceValue(a.price) <= priceValue(b.price) ? a : b));
  let best = base;
  for (const p of valid) {
    bonus[p.id] = Math.round((rate(p) / rate(base) - 1) * 100);
    if (rate(p) > rate(best)) best = p;
  }
  return { bonus, best: best === base ? null : best.id };
}
