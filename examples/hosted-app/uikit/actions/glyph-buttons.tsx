/**
 * The kit's two glyph-only buttons, drawn one way wherever they show: Close (a dialog's, an alert's
 * dismiss, a field's clear, a file's or a tag's remove) and More (an actions row's fold, a table
 * row's menu). Each is react-aria's button, so a dialog's close slot, a tag's remove slot and a menu
 * or popover trigger take its press.
 *
 * - A close inside a tag is `compact`: the tag's own height, not a control's.
 */

import { Button } from 'react-aria-components';
import { Icon } from '../values/icon/icon.tsx';
import type { SizeName } from '../values/size/size.ts';
import { focusRing, iconButtonClass } from './button/button.tsx';

/** A tag's remove: its text's height. */
const compactClass = `rounded-sm text-ink-2 hover:text-ink-1 ${focusRing}`;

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
      {compact ? <Icon className="size-3" name="X" /> : <Icon name="X" />}
    </Button>
  );
}

/** The trigger of what folds away: a popover or a menu opens on its press. */
export function MoreButton({
  label = 'More',
  size = 'Md',
}: {
  readonly label?: string;
  readonly size?: SizeName;
}) {
  return (
    <Button aria-label={label} className={iconButtonClass('Ghost', size)}>
      <Icon name="Ellipsis" />
    </Button>
  );
}
