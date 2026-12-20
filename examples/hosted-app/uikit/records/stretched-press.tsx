/**
 * How a record (a list item, a table row) is pressed anywhere on it: its title is a button whose
 * hit area stretches over the nearest positioned box, the record's own. The record keeps its role
 * (a list item, a row in the table's semantics), and the controls it holds (a selection box, a
 * menu, trailing buttons) stay controls of their own, lifted above the stretched area by
 * `aboveStretchedPress`, never inside a button or a link.
 */

import type { ReactNode } from 'react';
import { Button } from 'react-aria-components';
import { focusRing } from '../actions/button/button.tsx';

/** Lifts a control a record holds above its stretched press, so pressing it presses only it. */
export const aboveStretchedPress = 'relative z-1';

/** A record's title as the button pressing the whole record. */
export function StretchedPress({
  press,
  className = '',
  children,
}: {
  readonly press: () => void;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <Button
      className={`text-start after:absolute after:inset-0 ${focusRing} ${className}`}
      onPress={press}
    >
      {children}
    </Button>
  );
}
