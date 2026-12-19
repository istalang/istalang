/**
 * What floats over the page from a trigger (kit: menus, a select's list, a tooltip, an actions row's
 * More): react-aria's popover in the kit's look, white on the page's hairline with the floating
 * shadow, placed below its trigger and flipped up near the bottom. One frame, so every floating part
 * floats alike (kit-design.md §4).
 */

import type { ReactNode } from 'react';
import { Popover, type PopoverProps } from 'react-aria-components';

/** The look of every floating box, for a frame (a dialog) that isn't a popover. */
export const floatingClass =
  'rounded-lg border border-hairline bg-surface-elevated text-ink-1 shadow-popover outline-none';

export function Overlay({
  placement = 'bottom end',
  children,
}: {
  readonly placement?: PopoverProps['placement'];
  readonly children: ReactNode;
}) {
  return (
    <Popover
      className={`${floatingClass} min-w-50 overflow-auto p-1.5 data-entering:animate-[appFade_var(--dur)_var(--ease-out)] motion-reduce:animate-none`}
      offset={6}
      placement={placement}
    >
      {children}
    </Popover>
  );
}
