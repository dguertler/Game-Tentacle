/**
 * Gegner-Persönlichkeiten: feste Gewichts-Sätze für die KI. Die Schwierigkeit (Tempo,
 * Grund-Aggression, Reserve) kommt weiter aus dem Preset; die Persönlichkeit verschiebt nur,
 * was die KI bevorzugt. Spieler sehen Name, Symbol und Kurzbeschreibung.
 */
import { NEUTRAL_WEIGHTS, type AiConfig, type AiWeights } from './ai';
import { ENEMY_FACTIONS, type LevelDef } from './types';

export type PersonalityId = 'balanced' | 'gatherer' | 'striker' | 'fortress' | 'slicer';

export interface Personality {
  id: PersonalityId;
  name: string;
  icon: string;
  /** Kurzbeschreibung für Menü und Matchstart. */
  text: string;
  weights: AiWeights;
}

export const PERSONALITIES: Record<PersonalityId, Personality> = {
  balanced: {
    id: 'balanced',
    name: 'Ausgewogen',
    icon: '⚖',
    text: 'spielt ohne besondere Vorlieben',
    weights: NEUTRAL_WEIGHTS,
  },
  gatherer: {
    id: 'gatherer',
    name: 'Sammler',
    icon: '🌱',
    text: 'erobert erst neutrale Zellen und greift spät an',
    weights: { expand: 0.9, attack: 0.3, defend: 0.5, focus: 0.4, cut: 0.3, risk: 0.4 },
  },
  striker: {
    id: 'striker',
    name: 'Stürmer',
    icon: '⚔',
    text: 'greift früh und oft an, verteidigt wenig',
    weights: { expand: 0.35, attack: 0.9, defend: 0.25, focus: 0.7, cut: 0.6, risk: 0.8 },
  },
  fortress: {
    id: 'fortress',
    name: 'Festung',
    icon: '🛡',
    text: 'verteidigt zäh und hält viel Energie zurück',
    weights: { expand: 0.45, attack: 0.35, defend: 0.95, focus: 0.5, cut: 0.3, risk: 0.15 },
  },
  slicer: {
    id: 'slicer',
    name: 'Schlitzer',
    icon: '✂',
    text: 'kappt Verbindungen für plötzliche Energiestöße',
    weights: { expand: 0.5, attack: 0.6, defend: 0.5, focus: 0.5, cut: 0.95, risk: 0.6 },
  },
};

export const PERSONALITY_IDS = Object.keys(PERSONALITIES) as PersonalityId[];

/** KI-Konfiguration mit der Persönlichkeit. */
export function withPersonality(config: AiConfig, id: PersonalityId = 'balanced'): AiConfig {
  return id === 'balanced' ? config : { ...config, weights: PERSONALITIES[id].weights };
}

/** „⚔ Stürmer – greift früh und oft an …“ */
export function personalityLine(id: PersonalityId): string {
  const p = PERSONALITIES[id];
  return `${p.icon} ${p.name} – ${p.text}`;
}

/** Persönlichkeiten der Gegner auf der Karte (ohne Doppelte), leer ohne Angabe im Level. */
export function levelPersonalities(def: LevelDef): PersonalityId[] {
  if (!def.ai) return [];
  const out: PersonalityId[] = [];
  for (const f of ENEMY_FACTIONS) {
    if (!def.cells.some((c) => c.owner === f)) continue;
    const id = def.ai[f] ?? 'balanced';
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** „Gegner: ⚔ Stürmer“ bzw. „Gegner: ✂ Schlitzer · 🌱 Sammler“; null ohne Angabe. */
export function enemyLabel(def: LevelDef): string | null {
  const ids = levelPersonalities(def);
  if (ids.length === 0) return null;
  return `Gegner: ${ids.map((id) => `${PERSONALITIES[id].icon} ${PERSONALITIES[id].name}`).join(' · ')}`;
}
