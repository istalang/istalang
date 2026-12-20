/**
 * What floats over the page from a trigger (kit: menus, a select's list, an actions row's More):
 * react-aria's popover in the kit's look, white on the page's hairline with the floating shadow,
 * placed below its trigger and flipped up near the bottom. One frame, so every floating part floats
 * alike (kit-design.md §4).
 *
 * - **A list a field opens is its field's box's width** (`triggerRef`, the box that shows, which
 *   holds a multi-select's tags beside its button or search): react-aria measures that box as it
 *   resizes into `--trigger-width`. A combo box sets that width to its input's own, in a style
 *   react-aria merges under the overlay's, so the overlay clears it (`MEASURE_TRIGGER`), leaving
 *   react-aria to measure the box.
 * - **On a phone it is a sheet from the bottom** (the design's compact menu and select), full width
 *   with roomier rows. The window decides, as for a dialog, since a popover sits on the page, not in
 *   a box; react-aria places it with inline styles, so the sheet's own are marked important.
 */

import type { CSSProperties, ReactNode, RefObject } from 'react';
import { Popover, type PopoverProps } from 'react-aria-components';

/** The look of every floating box, for a frame (a dialog) that isn't a popover. */
export const floatingClass =
  'border border-hairline bg-surface-elevated text-ink-1 shadow-popover outline-none';

/** Clears a width a combo box sets, so react-aria measures `triggerRef` instead (the banner). */
const MEASURE_TRIGGER = { '--trigger-width': undefined } as CSSProperties;

/** Below `sm`, a sheet along the window's bottom edge. */
const SHEET =
  'max-sm:fixed! max-sm:inset-x-0! max-sm:top-auto! max-sm:bottom-0! max-sm:w-auto! max-sm:max-h-[70dvh]! max-sm:item-box-2 max-sm:rounded-b-none max-sm:pb-4 max-sm:[&_[role=menuitem]]:py-3 max-sm:[&_[role=option]]:py-3';

export function Overlay({
  placement = 'bottom end',
  triggerRef,
  children,
}: {
  readonly placement?: PopoverProps['placement'];
  /** The box it lines up with and is as wide as (a field's), when not the trigger itself. */
  readonly triggerRef?: RefObject<HTMLElement | null>;
  readonly children: ReactNode;
}) {
  return (
    <Popover
      className={`${floatingClass} ${triggerRef === undefined ? 'min-w-50' : 'w-(--trigger-width)'} item-box-1.5 overflow-auto data-entering:animate-[appFade_var(--dur)_var(--ease-out)] motion-reduce:animate-none ${SHEET}`}
      offset={6}
      placement={placement}
      {...(triggerRef === undefined ? {} : { triggerRef, style: MEASURE_TRIGGER })}
    >
      {children}
    </Popover>
  );
}
