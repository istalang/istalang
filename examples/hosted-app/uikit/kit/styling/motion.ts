/**
 * The kit's `motion` timing, taken from chysta's tokens (styles/tokens.css) rather than numbers of
 * its own, so what `motion` animates keeps the pace of what CSS animates, and stills with it: the
 * tokens drop every duration to 1 ms where the person asks for reduced motion, which makes the
 * tokens the one home of that rule, for the kit's CSS and its `motion` alike.
 *
 * - Every `motion` animation states the pair of tokens it moves at (`usePace`): a `when`'s children
 *   at the reveal pace (`--dur-reveal`, `--ease-out`), the shell's page change at the shell's
 *   (`--dur-shell`, `--ease-shell`). There is no page-wide default to forget to wrap.
 * - Read once per mount from the document; a token the page lacks (no stylesheet, as under
 *   happy-dom) reads as instant.
 */

import type { Transition } from 'motion/react';
import { useState } from 'react';

const MS_PER_SECOND = 1000;

/** A cubic Bézier's control points: two, of two coordinates each. */
const BEZIER_NUMBERS = 4;

/** A `--dur-*` token's value (`300ms`) in seconds; 0 when the page lacks it. */
const secondsOf = (value: string) => {
  const ms = Number.parseFloat(value);
  return Number.isNaN(ms) ? 0 : ms / MS_PER_SECOND;
};

/** A `--ease-*` token's `cubic-bezier(a, b, c, d)` as its four numbers, or undefined. */
const curveOf = (value: string) => {
  const numbers = value.match(/-?[\d.]+/gu)?.map(Number);
  return numbers?.length === BEZIER_NUMBERS
    ? (numbers as [number, number, number, number])
    : undefined;
};

/** A transition at the pace of the `duration` and `ease` tokens, as the document sets them. */
export function usePace(duration: `--dur${string}`, ease: `--ease-${string}`): Transition {
  const [pace] = useState(() => {
    const style = getComputedStyle(document.documentElement);
    const curve = curveOf(style.getPropertyValue(ease));
    return {
      duration: secondsOf(style.getPropertyValue(duration)),
      ...(curve === undefined ? {} : { ease: curve }),
    };
  });
  return pace;
}
