/**
 * Where the shell shows a page: a soft backdrop behind one card holding the page, which rises in as
 * the person opens another, the page before sinking away first.
 *
 * - **The card is the size-class container** the page reads (as the design's AppShell's main area
 *   is), so a page sits wholly inside it. Its margin is 8 below `lg` so a tablet's card keeps what
 *   a page needs to read regular, and grows to 24 on a desktop; its width stops at the page's own
 *   cap (1200), centered.
 * - **The backdrop is the page's only colour wash**, on the theme's panel so the card stands off it: two brand glows and a fading dot grid, faint
 *   enough in either theme to sit behind the card, their strength per theme in app.css.
 */

import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { SIZE_CLASS } from '../../../uikit/kit/styling/size-class.ts';

/** Rising in as it opens, sinking away as another replaces it. */
const rise = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
} as const;

function Backdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="absolute -top-48 left-1/2 h-120 w-200 -translate-x-1/2 rounded-full bg-(--stage-glow-accent) blur-3xl" />
      <div className="absolute top-80 -right-48 h-110 w-110 rounded-full bg-(--stage-glow-primary) blur-3xl" />
      <div className="absolute inset-0 bg-[radial-gradient(var(--hairline)_1px,transparent_1px)] bg-size-[22px_22px] mask-[linear-gradient(to_bottom,black,transparent_70%)]" />
    </div>
  );
}

/** `children`, the page opened under `opened`, in the card. */
export function Stage({
  opened,
  children,
}: {
  readonly opened: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="relative isolate min-h-full bg-panel p-2 lg:p-6">
      <Backdrop />
      <AnimatePresence initial={false} mode="wait">
        <motion.div
          className={`mx-auto min-h-[calc(100dvh-4.25rem)] max-w-300 rounded-2xl border border-hairline bg-canvas shadow-popover md:min-h-[calc(100dvh-1rem)] lg:min-h-[calc(100dvh-3rem)] ${SIZE_CLASS}`}
          key={opened}
          {...rise}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
