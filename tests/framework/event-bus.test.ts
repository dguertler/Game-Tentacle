import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../../src/core-framework/events/event-bus';

type Events = { ping: { n: number }; pong: { text: string } };

describe('EventBus', () => {
  it('liefert Events an passende Zuhörer und an onAny', () => {
    const bus = new EventBus<Events>();
    const ping = vi.fn();
    const any = vi.fn();
    bus.on('ping', ping);
    bus.onAny(any);
    bus.emit('ping', { n: 1 });
    bus.emit('pong', { text: 'x' });
    expect(ping).toHaveBeenCalledTimes(1);
    expect(ping).toHaveBeenCalledWith({ n: 1 });
    expect(any).toHaveBeenCalledWith('pong', { text: 'x' });
  });

  it('meldet Zuhörer wieder ab', () => {
    const bus = new EventBus<Events>();
    const fn = vi.fn();
    const off = bus.on('ping', fn);
    off();
    bus.emit('ping', { n: 2 });
    expect(fn).not.toHaveBeenCalled();
  });

  it('ein fehlerhafter Zuhörer hält die anderen nicht auf', () => {
    const bus = new EventBus<Events>();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ok = vi.fn();
    bus.on('ping', () => {
      throw new Error('kaputt');
    });
    bus.on('ping', ok);
    expect(() => bus.emit('ping', { n: 3 })).not.toThrow();
    expect(ok).toHaveBeenCalled();
    spy.mockRestore();
  });
});
