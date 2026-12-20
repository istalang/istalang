/**
 * The one transition every `motion` animation in the shell takes, so no animation states its own: a
 * quick spring that settles without overshoot, instant where the person asks for reduced motion.
 * The shell wraps everything it draws in it, the kit's views (a `when`) and its own stage alike.
 */

import { MotionConfig, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';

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
