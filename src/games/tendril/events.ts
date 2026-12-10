/**
 * Events, die Tendril über den Framework-Bus meldet. Die Engine bleibt davon unberührt:
 * `publishEngineEvents` übersetzt ihre internen Ereignisse nach jedem Simulationsschritt.
 */
import type { CoreEvents } from '../../core-framework/events/core-events';
import type { EventBus } from '../../core-framework/events/event-bus';
import type { Faction, GameEvent, GameState } from './types';

export const GAME_ID = 'tendril';

export interface TendrilEvents extends CoreEvents {
  /** Eine Zelle wechselt den Besitzer. */
  node_captured: { cellId: number; from: Faction; to: Faction };
  /** Eine Verbindung wurde gekappt; `burst` = Energie, die ins Ziel schießt. */
  tentacle_cut: { owner: Faction; burst: number };
  /** Eine Verbindung hat ihr Ziel erreicht. */
  tentacle_attached: { owner: Faction };
  /** Ein Stoß nach einem Cut hat sein Ziel getroffen. */
  burst_hit: { owner: Faction; cellId: number; amount: number };
  /** Sterne eines gewonnenen Kampagnen-Levels; `newStars` = mehr als bisher. */
  stars_earned: { levelId: string; stars: number; newStars: number };
  /** Ein Evolutionspunkt wurde verteilt. */
  evolution_raised: { stat: string; rank: number };
  /** Alle Evolutionspunkte wurden zurückgesetzt (per Werbung). */
  evolution_reset: { points: number };
}

export type TendrilBus = EventBus<TendrilEvents>;

/** Übersetzt Engine-Ereignisse in Bus-Events. */
export function publishEngineEvents(bus: TendrilBus, state: GameState, events: readonly GameEvent[]): void {
  for (const e of events) {
    switch (e.type) {
      case 'capture':
        bus.emit('node_captured', { cellId: e.cellId, from: e.from, to: e.to });
        break;
      case 'cut': {
        const t = state.tentacles.find((x) => x.id === e.tentacleId);
        if (t) bus.emit('tentacle_cut', { owner: t.owner, burst: e.burst });
        break;
      }
      case 'attach': {
        const t = state.tentacles.find((x) => x.id === e.tentacleId);
        if (t) bus.emit('tentacle_attached', { owner: t.owner });
        break;
      }
      case 'burst-hit':
        bus.emit('burst_hit', { owner: e.owner, cellId: e.cellId, amount: e.amount });
        break;
      default:
        break;
    }
  }
}
