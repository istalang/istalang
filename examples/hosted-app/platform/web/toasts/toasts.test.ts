/**
 * The page's toasts (toasts.ts) as a view's `toast` call reaches them: a toast shows at once,
 * a neutral one is gone after its duration (a long one later than a short one), a danger one stays
 * until dismissed, and several show newest last.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toastsOf } from './toasts.ts';

const SHORT = 4000;
const LONG = 8000;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** The page's toasts, and the browser's extern as a view's `toast` calls it. */
function page() {
  const toasts = toastsOf();
  const [show] = Object.values(toasts.externs);
  const toast = (message: string, tone: string, duration: string) =>
    show?.(message, { _type: tone } as never, { _type: duration } as never);
  return { toasts, toast, told: () => toasts.shown().map(({ message }) => message) };
}

describe("a page's toasts", () => {
  it('shows a toast at once, newest last, and answers the call with unit', () => {
    const { toast, told } = page();
    expect(toast('first', 'Info', 'Short')).toBeNull();
    toast('second', 'Success', 'Short');
    expect(told()).toEqual(['first', 'second']);
  });

  it('drops a neutral toast after its duration, a long one later than a short one', () => {
    const { toast, told } = page();
    toast('short', 'Neutral', 'Short');
    toast('long', 'Warning', 'Long');
    vi.advanceTimersByTime(SHORT);
    expect(told()).toEqual(['long']);
    vi.advanceTimersByTime(LONG - SHORT);
    expect(told()).toEqual([]);
  });

  it('keeps a danger toast past any duration until it is dismissed', () => {
    const { toasts, toast, told } = page();
    toast('refused', 'Danger', 'Short');
    vi.advanceTimersByTime(LONG * 2);
    expect(told()).toEqual(['refused']);
    toasts.dismiss(toasts.shown()[0]?.id ?? -1);
    expect(told()).toEqual([]);
  });

  it('tells a subscriber of each change, and none once it unsubscribes', () => {
    const { toasts, toast } = page();
    const listener = vi.fn();
    const stop = toasts.subscribe(listener);
    toast('a', 'Danger', 'Short');
    stop();
    toast('b', 'Danger', 'Short');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
