/**
 * Typisierte Konfiguration von Tendril (Basis: game.config.json).
 */
import type { FrameworkConfig } from '../../core-framework/config/config-store';
import raw from './game.config.json';
import type { Rules } from './rules';

export interface TendrilGameConfig {
  rules: Rules;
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
  return c;
}
