/**
 * A button's view: its variant's look (the design kit's: the accent fill for the one primary action,
 * a white box on the control hairline for a secondary, bare ink for a ghost, the danger fill with
 * the canvas's text for danger), its size, a leading icon (a spinner while `loading`, when presses
 * are ignored).
 *
 * - **Heights grow on a touch screen** (44, 40 small), as the design's touch heights do (it ties them
 *   to a compact box, but a field in a half-width cell is no less pressable by a mouse); an icon
 *   button is square at the same heights.
 * - **It is as wide as its label** (`w-fit`), even where a column would stretch it; a row of actions
 *   that stacks full width says so itself (actions-row.tsx).
 * - It is react-aria's button, so a menu or a dialog it sits in as the trigger opens on its press
 *   (react-aria's press responder) whatever its own action, which a trigger leaves out.
 */

import { Button } from 'react-aria-components';
import type { z } from 'zod';
import { SpinnerRing } from '../../feedback/spinner/spinner.tsx';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { Icon } from '../../values/icon/icon.tsx';
import type { SizeName } from '../../values/size/size.ts';
import { toneColours } from '../../values/tone/tone.ts';
import { button, type buttonVariant } from './button.schema.ts';

type Variant = z.output<typeof buttonVariant>['_type'];

const variants: Readonly<Record<Variant, string>> = {
  Primary: 'border-transparent bg-action font-semibold text-accent-fg hover:bg-accent-hover',
  Secondary: 'border-hairline-control bg-surface-elevated font-medium text-ink-1 hover:bg-panel',
  Ghost:
    'border-transparent font-medium text-ink-2 hover:bg-surface-container-low hover:text-ink-1',
  Danger: `border-transparent ${toneColours.Danger.fill} font-semibold text-canvas hover:bg-(--danger-text)`,
};

const sizes: Readonly<Record<SizeName, string>> = {
  Sm: 'h-8 px-3 text-sm touch:h-10',
  Md: 'h-10 px-4 text-base touch:h-11',
  Lg: 'h-12 px-5 text-lg',
};

/** An icon button's side, at the heights a labelled one has. */
const squares: Readonly<Record<SizeName, string>> = {
  Sm: 'size-8 touch:size-10',
  Md: 'size-10 touch:size-11',
  Lg: 'size-12',
};

/** The kit's focus ring on whatever a person presses, shown when focus came from the keyboard. */
export const focusRing = 'outline-none focus-visible:ring-3 focus-visible:ring-focus-ring';

/** The look every kit button shares (a row action's, a pager's too): its shape, focus and disabled. */
const buttonShape = `inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-(--radius) border transition-colors ${focusRing} disabled:cursor-not-allowed disabled:opacity-45`;

/** A button's classes, by its variant and size. */
export const buttonClass = (variant: Variant, sized: SizeName) =>
  `${buttonShape} w-fit ${variants[variant]} ${sizes[sized]}`;

/** A square button holding only an icon (a stepper's − and +, a field's clear; IconButton's look). */
export const iconButtonClass = (variant: Variant, sized: SizeName) =>
  `${buttonShape} ${variants[variant]} ${squares[sized]} shrink-0`;

/** What leads the label: a spinner while loading, else the icon, if any. */
function Leading({ loading, icon }: Pick<Drawn<typeof button>, 'loading' | 'icon'>) {
  if (loading) {
    return <SpinnerRing />;
  }
  return icon === null ? null : <Icon name={icon._type} />;
}

export const buttonUi = uiOf(button, {
  view: ({ label, press, variant, size: sized, icon, loading, disabled }) => (
    <Button
      aria-busy={loading}
      className={buttonClass(variant._type, sized._type)}
      isDisabled={disabled}
      {...(loading || press === null ? {} : { onPress: press })}
    >
      <Leading icon={icon} loading={loading} />
      {label}
    </Button>
  ),
  text: ({ label }) => `<${label}>`,
});
