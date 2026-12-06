/**
 * Gegner-Persönlichkeiten: feste Gewichts-Sätze für die KI. Die Schwierigkeit (Tempo,
 * Grund-Aggression, Reserve) kommt weiter aus dem Preset; die Persönlichkeit verschiebt nur,
 * was die KI bevorzugt. Spieler sehen Name, Symbol und Kurzbeschreibung.
 */
import { NEUTRAL_WEIGHTS, type AiConfig, type AiWeights } from './ai';
import { ENEMY_FACTIONS, type EnemyFaction, type LevelDef } from './types';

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

/** Farbnamen der Gegner-Fraktionen (wie im Spiel). */
const COLOR_NAME: Record<EnemyFaction, string> = { enemy: 'Rot', enemy2: 'Orange', enemy3: 'Violett' };

/** Gegner auf der Karte mit ihrer Persönlichkeit; leer ohne Angabe im Level. */
export function levelEnemies(def: LevelDef): { faction: EnemyFaction; id: PersonalityId }[] {
  if (!def.ai) return [];
  return ENEMY_FACTIONS.filter((f) => def.cells.some((c) => c.owner === f)).map((f) => ({ faction: f, id: def.ai?.[f] ?? 'balanced' }));
}

/** Persönlichkeiten der Gegner auf der Karte (ohne Doppelte). */
export function levelPersonalities(def: LevelDef): PersonalityId[] {
  return [...new Set(levelEnemies(def).map((e) => e.id))];
}

/** „Gegner: ⚔ Stürmer“; bei mehreren Gegnern mit Farbe: „Gegner: Rot ✂ Schlitzer · Orange 🌱 Sammler“. */
export function enemyLabel(def: LevelDef): string | null {
  const list = levelEnemies(def);
  if (list.length === 0) return null;
  const many = list.length > 1;
  return `Gegner: ${list.map((e) => `${many ? `${COLOR_NAME[e.faction]} ` : ''}${PERSONALITIES[e.id].icon} ${PERSONALITIES[e.id].name}`).join(' · ')}`;
}

/** Ansage beim Matchstart: je Gegner eine Zeile mit Beschreibung (bei mehreren mit Farbe). */
export function enemyAnnouncement(def: LevelDef): string | null {
  const list = levelEnemies(def);
  if (list.length === 0) return null;
  const many = list.length > 1;
  return list.map((e) => `${many ? `${COLOR_NAME[e.faction]}: ` : ''}${personalityLine(e.id)}`).join(' · ');
}
