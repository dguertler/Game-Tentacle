import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core-framework/events/event-bus';
import { publishEngineEvents, type TendrilEvents } from '../src/games/tendril/events';
import { connect } from '../src/games/tendril/engine';
import { cell, game, runUntil } from './helpers';

describe('Event-Brücke', () => {
  it('meldet Verbindung und Übernahme als Bus-Events', () => {
    const s = game([cell(0, 0, 'player', 60), cell(300, 0, 'neutral', 3), cell(900, 900, 'enemy', 10)]);
    const bus = new EventBus<TendrilEvents>();
    const seen: string[] = [];
    bus.onAny((type) => seen.push(type));
    connect(s, 0, 1);
    runUntil(s, () => {
      publishEngineEvents(bus, s, s.events);
      s.events.length = 0;
      return s.cells[1]!.owner === 'player';
    }, 30);
    expect(seen).toContain('tentacle_attached');
    expect(seen).toContain('node_captured');
  });
});
