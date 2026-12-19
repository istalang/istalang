/**
 * What floats over the page from a trigger (kit: menus, a select's list, an actions row's More):
 * react-aria's popover in the kit's look, white on the page's hairline with the floating shadow,
 * placed below its trigger and flipped up near the bottom. One frame, so every floating part floats
 * alike (kit-design.md §4).
 *
 * - **A list a field opens is its field's width** (`matchTrigger`): react-aria gives the trigger's
 *   width as `--trigger-width`; when the field's box, not its button, is what shows (`triggerRef`:
 *   a multi-select's tags and its button share one box), it lines up with that box and takes its
 *   width, which a combo box's own `--trigger-width` (its input's) would not.
 * - **On a phone it is a sheet from the bottom** (the design's compact menu and select), full width
 *   with roomier rows. The window decides, as for a dialog, since a popover sits on the page, not in
 *   a box; react-aria places it with inline styles, so the sheet's own are marked important.
 */

import type { ReactNode, RefObject } from 'react';
import { Popover, type PopoverProps } from 'react-aria-components';

/** The look of every floating box, for a frame (a dialog) that isn't a popover. */
export const floatingClass =
  'rounded-lg border border-hairline bg-surface-elevated text-ink-1 shadow-popover outline-none';

/** Below `sm`, a sheet along the window's bottom edge. */
const SHEET =
  'max-sm:fixed! max-sm:inset-x-0! max-sm:top-auto! max-sm:bottom-0! max-sm:w-auto! max-sm:max-h-[70dvh]! max-sm:rounded-b-none max-sm:p-2 max-sm:pb-4 max-sm:[&_[role=menuitem]]:py-3 max-sm:[&_[role=option]]:py-3';

export function Overlay({
  placement = 'bottom end',
  matchTrigger = false,
  triggerRef,
  children,
}: {
  readonly placement?: PopoverProps['placement'];
  /** Whether it is as wide as what opened it (a field's list). */
  readonly matchTrigger?: boolean;
  /** What it lines up with, when not the trigger itself. */
  readonly triggerRef?: RefObject<HTMLElement | null>;
  readonly children: ReactNode;
}) {
  return (
    <Popover
      className={`${floatingClass} ${matchTrigger ? 'w-(--trigger-width)' : 'min-w-50'} overflow-auto p-1.5 data-entering:animate-[appFade_var(--dur)_var(--ease-out)] motion-reduce:animate-none ${SHEET}`}
      offset={6}
      placement={placement}
      {...(triggerRef === undefined
        ? {}
        : { triggerRef, style: { width: triggerRef.current?.offsetWidth } })}
    >
      {children}
    </Popover>
  );
}
