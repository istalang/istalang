/**
 * The errors a node shows: the tree already holds only those due (touched or submitted). Each one
 * slides in as it becomes due and out once it is fixed; the list itself is there only while it
 * holds one, so an error-free node takes no room.
 */

import { CircleAlert } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { reveal } from './presence.ts';

export function ErrorList({ errors }: { readonly errors: readonly string[] }): ReactNode {
  return (
    <AnimatePresence initial={false}>
      {errors.length === 0 ? null : (
        <motion.ul {...reveal} className="text-xs font-medium text-fb-danger" role="alert">
          <AnimatePresence initial={false}>
            {errors.map((error) => (
              <motion.li key={error} {...reveal}>
                <span className="flex items-start gap-1.5 pt-1.5">
                  <CircleAlert aria-hidden={true} className="mt-px size-3.5 shrink-0" />
                  {error}
                </span>
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      )}
    </AnimatePresence>
  );
}
