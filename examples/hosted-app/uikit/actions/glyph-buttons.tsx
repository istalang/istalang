/**
 * The kit's two glyph-only buttons, drawn one way wherever they show: Close (a dialog's, an alert's
 * dismiss, a field's clear, a file's or a tag's remove) and More (an actions row's fold, a table
 * row's menu). Each is react-aria's button, so a dialog's close slot, a tag's remove slot and a menu
 * or popover trigger take its press.
 *
 * - A close inside something small is `compact` (a tag, a toast): the text's height, not a
 *   control's, in the text's own ink, so it reads on a light tag and on a toast's dark ground.
 *   Every close of the kit and the page is one of the two looks.
 */

import { Button } from 'react-aria-components';
import { Icon } from '../values/icon/icon.tsx';
import type { SizeName } from '../values/size/size.ts';
import { focusRing, iconButtonClass } from './button/button.tsx';

/** A close sized and inked by the text around it. */
const compactClass = `rounded-sm p-0.5 opacity-70 hover:opacity-100 ${focusRing}`;

export function CloseButton({
  label,
  press,
  slot,
  compact = false,
}: {
  /** What a screen reader reads: "Close", "Dismiss", "Clear", "Remove report.pdf". */
  readonly label: string;
  readonly press?: () => void;
  /** react-aria's slot, when its container presses it (a dialog's `close`, a tag's `remove`). */
  readonly slot?: string;
  readonly compact?: boolean;
}) {
  return (
    <Button
      aria-label={label}
      className={compact ? compactClass : iconButtonClass('Ghost', 'Sm')}
      {...(press === undefined ? {} : { onPress: press })}
      {...(slot === undefined ? {} : { slot })}
    >
      {compact ? <Icon className="size-[1em]" name="X" /> : <Icon name="X" />}
    </Button>
  );
}

/** The trigger of what folds away: a popover or a menu opens on its press. */
export function MoreButton({
  label = 'More',
  size = 'Md',
  className = '',
}: {
  readonly label?: string;
  readonly size?: SizeName;
  /** Where it sits among its siblings (an actions row's). */
  readonly className?: string;
}) {
  return (
    <Button aria-label={label} className={`${iconButtonClass('Ghost', size)} ${className}`}>
      <Icon name="Ellipsis" />
    </Button>
  );
}
