import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseProbe } from '../../src/health/database-probe.js';

describe('database probe policy', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('reports up or down from the outcome of each check, without caching it', async () => {
    const check = vi
      .fn<() => Promise<void>>()
      .mockResolvedValueOnce()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce();
    const probe = new DatabaseProbe(check, 1500);
    expect(await probe.isUp()).toBe(true);
    expect(await probe.isUp()).toBe(false);
    expect(await probe.isUp()).toBe(true);
    expect(check).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('answers at the deadline and swallows a late rejection', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      let reject!: (error: Error) => void;
      const check = vi.fn(() => new Promise<void>((_resolve, fail) => (reject = fail)));
      const probe = new DatabaseProbe(check, 1500);
      const settled = vi.fn();
      const result = probe.isUp().then((value) => (settled(), value));
      await vi.advanceTimersByTimeAsync(1499);
      expect(settled).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(await result).toBe(false);
      reject(new Error('late'));
      vi.useRealTimers();
      await new Promise((resolve) => setImmediate(resolve));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('never runs more than one check at a time, even after callers have timed out', async () => {
    let finish!: () => void;
    const check = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const probe = new DatabaseProbe(check, 100);
    for (let round = 0; round < 5; round++) {
      const results = Promise.all(Array.from({ length: 20 }, () => probe.isUp()));
      await vi.advanceTimersByTimeAsync(100);
      expect(new Set(await results)).toEqual(new Set([false]));
    }
    expect(check).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    const next = probe.isUp();
    expect(check).toHaveBeenCalledTimes(2);
    finish();
    expect(await next).toBe(true);
  });
});
