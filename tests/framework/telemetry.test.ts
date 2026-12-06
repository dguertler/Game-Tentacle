import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core-framework/events/event-bus';
import { memoryStore } from '../../src/core-framework/storage/key-value';
import { computeMetrics } from '../../src/core-framework/telemetry/metrics';
import { TelemetryLogger, type TelemetryRecord } from '../../src/core-framework/telemetry/telemetry';

type Events = { ping: { n: number } };

function logger(store = memoryStore(), extra: { capacity?: number; flushEvery?: number; now?: () => number } = {}) {
  let version = 'v1';
  const log = new TelemetryLogger({ key: 'tel', configVersion: () => version, store, ...extra });
  return { log, store, setVersion: (v: string) => (version = v) };
}

describe('TelemetryLogger', () => {
  it('protokolliert Bus-Events mit Sitzung und configVersion', () => {
    const { log, setVersion } = logger();
    const bus = new EventBus<Events>();
    log.attach(bus);
    bus.emit('ping', { n: 1 });
    setVersion('v2');
    bus.emit('ping', { n: 2 });
    expect(log.all.map((r) => [r.type, r.v, (r.p as { n: number }).n])).toEqual([
      ['ping', 'v1', 1],
      ['ping', 'v2', 2],
    ]);
    expect(log.all[0]!.s).toBe(log.sessionId);
  });

  it('behält höchstens `capacity` Events (die neuesten)', () => {
    const { log } = logger(memoryStore(), { capacity: 3 });
    for (let i = 0; i < 5; i++) log.log('e', { i });
    expect(log.all.map((r) => (r.p as { i: number }).i)).toEqual([2, 3, 4]);
  });

  it('speichert gebündelt und lädt nach einem Neustart mit gleicher Geräte-ID', () => {
    const store = memoryStore();
    const a = logger(store, { flushEvery: 2 }).log;
    a.log('x');
    expect(store.data['tel:events']).toBeUndefined();
    a.log('y');
    expect(JSON.parse(store.data['tel:events']!)).toHaveLength(2);
    a.log('z');
    a.flush();
    const b = logger(store).log;
    expect(b.all.map((r) => r.type)).toEqual(['x', 'y', 'z']);
    expect(b.deviceId).toBe(a.deviceId);
    expect(b.sessionId).not.toBe(a.sessionId);
  });

  it('übersteht kaputte Daten und lässt sich leeren', () => {
    const store = memoryStore({ 'tel:events': JSON.stringify([{ t: 1, s: 'a', v: 'v', type: 'ok', p: {} }, { kaputt: true }, 5]) });
    const { log } = logger(store);
    expect(log.all).toHaveLength(1);
    log.clear();
    expect(logger(store).log.all).toHaveLength(0);
  });
});

describe('Kennzahlen', () => {
  const rec = (t: number, type: string, p: object = {}, s = 's1', v = 'v1'): TelemetryRecord => ({ t, s, v, type, p });
  const started = (t: number, levelId = '1', s = 's1') => rec(t, 'match_started', { levelId }, s);
  const ended = (t: number, result: string, durationMs: number, levelId = '1', s = 's1', v = 'v1') =>
    rec(t, 'match_ended', { levelId, result, durationMs }, s, v);

  it('berechnet Siegquote, Abbruchrate, Sofort-nochmal-Rate und APM', () => {
    const m = computeMetrics([
      started(0),
      rec(10_000, 'player_action', { kind: 'connect' }),
      rec(20_000, 'player_action', { kind: 'cut' }),
      ended(60_000, 'lost', 60_000),
      started(65_000), // sofort nochmal
      ended(125_000, 'won', 60_000),
      started(400_000), // nicht sofort
      ended(410_000, 'aborted', 10_000),
    ]);
    expect(m.matches).toEqual({ started: 3, won: 1, lost: 1, aborted: 1 });
    expect(m.winRate).toEqual({ value: 0.5, n: 2 });
    expect(m.abortRate.value).toBeCloseTo(1 / 3);
    expect(m.immediateReplayRate).toEqual({ value: 0.5, n: 2 });
    expect(m.apm).toBeCloseTo(2 / (130_000 / 60_000));
    expect(m.sessions).toBe(1);
    expect(m.byLevel[0]).toMatchObject({ levelId: '1', played: 3, avgWinSeconds: 60 });
  });

  it('trennt nach Config-Version und schätzt die Rückkehr über Tage', () => {
    const day = 86_400_000;
    const m = computeMetrics([
      ended(0, 'won', 1000, '1', 'a', 'v1'),
      ended(day, 'lost', 1000, '1', 'b', 'v2'),
      ended(3 * day, 'won', 1000, '1', 'c', 'v2'),
    ]);
    expect(m.byConfigVersion).toEqual([
      { version: 'v1', winRate: { value: 1, n: 1 } },
      { version: 'v2', winRate: { value: 0.5, n: 2 } },
    ]);
    expect(m.activeDays).toBe(3);
    expect(m.spanDays).toBe(3);
    expect(m.returnRate.value).toBeCloseTo(2 / 3);
  });

  it('liefert ohne Daten leere Werte statt Fehlern', () => {
    const m = computeMetrics([]);
    expect(m.winRate.value).toBeNull();
    expect(m.apm).toBeNull();
    expect(m.byLevel).toEqual([]);
  });
});
