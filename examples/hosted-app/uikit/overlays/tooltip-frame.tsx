/**
 * A hint shown over what it describes on hover or focus (kit: Tooltip), in the ink with the canvas's
 * text: react-aria's tooltip, so a long press shows it on touch and Escape hides it. The Tooltip
 * component and an IconButton's label draw it; what it describes must take focus, so a part that
 * doesn't (a Badge, a Text) is made focusable for it.
 */

import type { ReactElement } from 'react';
import { Focusable, Tooltip, TooltipTrigger } from 'react-aria-components';

export function TooltipFrame({
  content,
  focusable = false,
  children,
}: {
  readonly content: string;
  /** Whether `children` takes focus itself (a react-aria button does); else it is made to. */
  readonly focusable?: boolean;
  readonly children: ReactElement;
}) {
  return (
    <TooltipTrigger delay={500}>
      {focusable ? (
        children
      ) : (
        <Focusable>
          <span className="inline-flex rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-focus-ring">
            {children}
          </span>
        </Focusable>
      )}
      <Tooltip
        className="max-w-60 rounded-sm bg-ink-1 px-2 py-1.5 font-medium text-canvas text-xs shadow-popover data-entering:animate-[appFade_var(--dur)_var(--ease-out)] motion-reduce:animate-none"
        offset={6}
      >
        {content}
      </Tooltip>
    </TooltipTrigger>
  );
}
