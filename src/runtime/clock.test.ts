import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { realTime } from './clock.ts';

const DAY = 86_400_000;
/** Longer than the longest delay a timer takes (2 ** 31 - 1 milliseconds, about 24.8 days). */
const FAR = 40 * DAY;

/** Whether `promise` has settled, once pending callbacks have run. */
async function settled(promise: Promise<void>): Promise<boolean> {
  let done = false;
  promise.then(() => {
    done = true;
  });
  await vi.advanceTimersByTimeAsync(0);
  return done;
}

describe('realTime', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits a time further than a timer reaches, settling only once it comes', async () => {
    const waited = realTime.until(realTime.now() + BigInt(FAR));
    await vi.advanceTimersByTimeAsync(FAR - 1);
    expect(await settled(waited)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await settled(waited)).toBe(true);
  });

  it('settles at once for a time already passed, or when called off mid-wait', async () => {
    expect(await settled(realTime.until(realTime.now() - 1n))).toBe(true);
    const cancel = new AbortController();
    const waited = realTime.until(realTime.now() + BigInt(FAR), cancel.signal);
    await vi.advanceTimersByTimeAsync(DAY * 30);
    cancel.abort();
    expect(await settled(waited)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
