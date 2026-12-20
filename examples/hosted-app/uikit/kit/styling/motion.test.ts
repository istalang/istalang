/**
 * @vitest-environment happy-dom
 *
 * The kit's motion pace: a transition takes its duration and curve from the document's tokens
 * (so reduced motion's 1 ms stills `motion` as it stills CSS), and a page without them is instant.
 */

import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { usePace } from './motion.ts';

const root = document.documentElement;

afterEach(() => {
  root.removeAttribute('style');
});

describe('usePace', () => {
  it('reads the duration (in seconds) and the curve of the tokens it names', () => {
    root.style.setProperty('--dur-shell', '340ms');
    root.style.setProperty('--ease-shell', 'cubic-bezier(0.2, 0.8, 0.2, 1)');
    const { result } = renderHook(() => usePace('--dur-shell', '--ease-shell'));
    expect(result.current).toEqual({ duration: 0.34, ease: [0.2, 0.8, 0.2, 1] });
  });

  it('follows the 1 ms the tokens drop to under reduced motion', () => {
    root.style.setProperty('--dur-reveal', '1ms');
    root.style.setProperty('--ease-out', 'cubic-bezier(0.16, 1, 0.3, 1)');
    const { result } = renderHook(() => usePace('--dur-reveal', '--ease-out'));
    expect(result.current).toMatchObject({ duration: 0.001 });
  });

  it('is instant, with no curve, where the page lacks the tokens', () => {
    const { result } = renderHook(() => usePace('--dur-reveal', '--ease-out'));
    expect(result.current).toEqual({ duration: 0 });
  });
});
