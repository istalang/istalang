/**
 * A `when`'s view: its children, which its ista sends only while it is shown, each growing in as it
 * shows and shrinking out as it hides. Each child moves in a box of its own, so it stays one item of
 * the container around the `when`, spaced by that container's gap.
 *
 * - The kit's two kinds of motion: chysta's keyframes (styles/motion.css) for what only enters (an
 *   overlay, a toast), since CSS animates an element only while it is in the page; `motion`'s
 *   presence for what also leaves, a `when`'s children here, which must stay drawn until they've
 *   gone. Inside `AnimatePresence` with `initial={false}`, what is there when a view first draws
 *   doesn't grow in. It moves at the reveal pace (kit/styling/motion.ts).
 * - A child is clipped only while it moves, so a field's focus ring isn't cut off once it is in.
 */

import { AnimatePresence, motion } from 'motion/react';
import { usePace } from '../../kit/styling/motion.ts';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { readsAsNothing } from '../children.ts';
import { when } from './when.schema.ts';

const hidden = { opacity: 0, height: 0, overflow: 'hidden' } as const;

/** Growing in as it shows, shrinking out as it hides. */
const reveal = {
  initial: hidden,
  animate: { opacity: 1, height: 'auto', transitionEnd: { overflow: 'visible' } },
  exit: hidden,
} as const;

function WhenView({ children }: Drawn<typeof when>) {
  const pace = usePace('--dur-reveal', '--ease-out');
  return (
    <AnimatePresence initial={false}>
      {children.map(({ path, element }) => (
        <motion.div className="min-w-0" key={path} transition={pace} {...reveal}>
          {element}
        </motion.div>
      ))}
    </AnimatePresence>
  );
}

export const whenUi = uiOf(when, {
  view: (props) => <WhenView {...props} />,
  text: readsAsNothing,
});
