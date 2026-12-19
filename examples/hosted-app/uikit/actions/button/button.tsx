/**
 * A button's view: its variant's colours (chysta's button roles, its Button's: the accent for the
 * one primary action, the primary ink for a secondary, a hairline for a ghost, `status-error` for
 * danger, the solid error colour chysta gives a destructive control rather than a tone's text), its
 * size, a leading icon (a spinner while `loading`, when presses are ignored).
 *
 * - It is react-aria's button, so a menu or a dialog it sits in as the trigger opens on its press
 *   (react-aria's press responder) whatever its own action, which a trigger leaves out.
 */

import { LoaderCircle } from 'lucide-react';
import { Button } from 'react-aria-components';
import type { z } from 'zod';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { Icon } from '../../values/icon/icon.tsx';
import type { size } from '../../values/size/size.schema.ts';
import { button, type buttonVariant } from './button.schema.ts';

type Variant = z.output<typeof buttonVariant>['_type'];

const variants: Readonly<Record<Variant, string>> = {
  Primary: 'bg-action text-accent-fg hover:bg-accent-hover',
  Secondary: 'bg-ink-2 text-canvas hover:bg-ink-1',
  Ghost: 'border border-hairline-strong text-ink-2 hover:bg-surface-container-low',
  Danger: 'border border-status-error text-status-error hover:bg-status-error/10',
};

const sizes: Readonly<Record<z.output<typeof size>['_type'], string>> = {
  Sm: 'h-8 px-3.5 text-sm',
  Md: 'h-10 px-4.5 text-base',
  Lg: 'h-12 px-5 text-lg',
};

/** The kit's focus ring on whatever a person presses, shown when focus came from the keyboard. */
export const focusRing = 'outline-none focus-visible:ring-3 focus-visible:ring-focus-ring';

/** The look every kit button shares (a row action's, a pager's too): its shape, focus and disabled. */
const buttonShape = `inline-flex items-center justify-center gap-2 rounded-(--radius) font-semibold transition-colors ${focusRing} disabled:cursor-not-allowed disabled:opacity-45`;

/** A button's classes, by its variant and size. */
export const buttonClass = (variant: Variant, sized: z.output<typeof size>['_type']) =>
  `${buttonShape} ${variants[variant]} ${sizes[sized]}`;

/** A square button holding only an icon (a stepper's − and +, a field's clear; IconButton's look). */
export const iconButtonClass = (variant: Variant, sized: z.output<typeof size>['_type']) =>
  `${buttonClass(variant, sized)} shrink-0 px-0 aspect-square`;

/** What leads the label: a spinner while loading, else the icon, if any. */
function Leading({ loading, icon }: Pick<Drawn<typeof button>, 'loading' | 'icon'>) {
  if (loading) {
    return (
      <LoaderCircle
        aria-hidden="true"
        className="size-[1.1em] animate-spin motion-reduce:animate-none"
      />
    );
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
