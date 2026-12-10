/**
 * Typisierte Konfiguration von Tendril (Basis: game.config.json).
 */
import type { FrameworkConfig } from '../../core-framework/config/config-store';
import raw from './game.config.json';
import type { BalanceConfig } from './balance';
import type { EvolutionConfig } from './evolution';
import type { Rules } from './rules';

export interface TendrilGameConfig {
  rules: Rules;
  /** Stellschrauben des AutoBalancers. */
  balance: BalanceConfig;
  /** Evolution: Wirkung je Stufe und Härte der Kampagne. */
  evolution: EvolutionConfig;
}

export type TendrilConfig = FrameworkConfig<TendrilGameConfig>;

/** Feature-Flags von Tendril. */
export type TendrilFeature = 'screenPulse' | 'comboPitch' | 'dda' | 'monetization';

export const CONFIG_DEFAULTS: TendrilConfig = validate(raw);

/** Prüft die mitgelieferte JSON beim Start, damit Tippfehler sofort auffallen. */
function validate(json: unknown): TendrilConfig {
  const c = json as TendrilConfig;
  const t = c.game?.rules?.tierThresholds;
  if (typeof c.configVersion !== 'string' || !Array.isArray(t) || t.length !== 3) {
    throw new Error('game.config.json ist ungültig');
  }
  for (const [k, v] of Object.entries(c.game.rules)) {
    if (k !== 'tierThresholds' && (typeof v !== 'number' || !Number.isFinite(v))) {
      throw new Error(`game.config.json: rules.${k} ist keine Zahl`);
    }
  }
  const b = c.game.balance;
  if (!b || typeof b.levels !== 'object' || typeof b.abilities !== 'object') {
    throw new Error('game.config.json: balance fehlt');
  }
  for (const [k, l] of Object.entries(b.levels)) {
    if (!(l.enemyEnergy > 0) || !(l.aiSpeed > 0)) throw new Error(`game.config.json: balance.levels.${k} ist ungültig`);
  }
  for (const [k, v] of Object.entries(b.abilities)) {
    if (typeof v !== 'number' || !(v >= 0)) throw new Error(`game.config.json: balance.abilities.${k} ist ungültig`);
  }
  const e = c.game.evolution;
  if (!e || !(e.maxRank > 0) || !(e.hardness >= 1) || typeof e.perRank !== 'object') {
    throw new Error('game.config.json: evolution fehlt oder ist ungültig');
  }
  return c;
}
