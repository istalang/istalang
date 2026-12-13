/**
 * The renderer's motion defaults (the `motion` library): one default transition for every
 * animation.
 *
 * - This is the one place reduced motion is honored: under it, every animation that states no
 *   transition of its own takes the default, which is instant when the user asks for reduced
 *   motion. So no animation states its own transition. The consumer may wrap its whole page in it,
 *   so its own animations agree.
 */

import { MotionConfig, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';

/** The default transition: a quick spring, which settles without overshoot. */
const spring = { type: 'spring', bounce: 0, visualDuration: 0.28 } as const;
const instant = { duration: 0 } as const;

export function MotionDefaults({ children }: { readonly children: ReactNode }): ReactNode {
  const reduced = useReducedMotion() === true;
  return (
    <MotionConfig reducedMotion="user" transition={reduced ? instant : spring}>
      {children}
    </MotionConfig>
  );
}
