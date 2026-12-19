/**
 * Buttons at the end of something (kit: Actions; a form's, a card's footer, a dialog's): in reading
 * order, aligned to the end unless told; past `overflow`, the rest fold into a More popover, the
 * primary never among them; More comes first, so the primary stays at the end. In a compact box they stack full width in reverse, so the primary, last
 * in reading order, is on top (the kit's compact actions). The Actions component (P3a), Card's
 * footer and the dialog frame draw their buttons here.
 */

import { Ellipsis } from 'lucide-react';
import { Button, Dialog, DialogTrigger } from 'react-aria-components';
import type { Child } from '../kit/ui.ts';
import { elementsOf } from '../layout/children.ts';
import { Overlay } from '../overlays/overlay.tsx';
import { buttonClass } from './button/button.tsx';

/** How many buttons show before the rest fold into More (the kit's default). */
const OVERFLOW = 3;

export type ActionsAlign = 'Start' | 'End' | 'Between';

const aligns: Readonly<Record<ActionsAlign, string>> = {
  Start: '@regular:justify-start',
  End: '@regular:justify-end',
  Between: '@regular:justify-between @regular:[&>:first-child]:me-auto',
};

/** Whether `child` is a primary button: it never folds into More. */
const isPrimary = ({ node }: Child) => node._type === 'Button' && node.variant._type === 'Primary';

/** `buttons` split into those shown and those folded into More: the first `overflow` of the
 * non-primary ones show, and every primary. */
export function foldedOf(buttons: readonly Child[], overflow: number) {
  let kept = 0;
  const shown: Child[] = [];
  const folded: Child[] = [];
  for (const child of buttons) {
    if (isPrimary(child) || kept < overflow) {
      kept += isPrimary(child) ? 0 : 1;
      shown.push(child);
    } else {
      folded.push(child);
    }
  }
  return { shown, folded };
}

function More({ folded }: { readonly folded: readonly Child[] }) {
  return (
    <DialogTrigger>
      <Button aria-label="More" className={buttonClass('Ghost', 'Md')}>
        <Ellipsis aria-hidden="true" className="size-[1.1em]" />
      </Button>
      <Overlay>
        <Dialog className="flex flex-col gap-1 outline-none [&>*]:w-full [&>*]:justify-start">
          {elementsOf(folded)}
        </Dialog>
      </Overlay>
    </DialogTrigger>
  );
}

export function ActionsRow({
  buttons,
  align = 'End',
  overflow = OVERFLOW,
}: {
  readonly buttons: readonly Child[];
  readonly align?: ActionsAlign;
  readonly overflow?: number;
}) {
  if (buttons.length === 0) {
    return null;
  }
  const { shown, folded } = foldedOf(buttons, overflow);
  return (
    <div
      className={`flex flex-col-reverse gap-2.5 [&>*]:w-full @regular:flex-row @regular:flex-wrap @regular:items-center @regular:[&>*]:w-auto ${aligns[align]}`}
    >
      {folded.length === 0 ? null : <More folded={folded} />}
      {elementsOf(shown)}
    </div>
  );
}
