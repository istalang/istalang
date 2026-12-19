/**
 * Buttons at the end of something (kit: Actions; a card's footer, a dialog's, a form's, a page's):
 * in reading order, aligned to the end unless told (`justify`; Between spreads them, the first at
 * the start); past `overflow`, the rest fold into a More popover, the primary never among them nor
 * counted. More comes last. In a compact box they stack full width in reverse, so the primary, last
 * of the buttons in reading order, is on top, and More at the bottom (the kit's compact actions).
 * Card's footer, the dialog frame and the Actions component draw their buttons here and nowhere
 * else.
 */

import { Dialog, DialogTrigger } from 'react-aria-components';
import { isNode } from '../components.ts';
import type { Child } from '../kit/ui.ts';
import { elementsOf } from '../layout/children.ts';
import { Overlay } from '../overlays/overlay.tsx';
import { type Justify, justifiesFromRegular } from '../values/justify/justify.ts';
import { OVERFLOW } from './actions/actions.schema.ts';
import { MoreButton } from './glyph-buttons.tsx';

/** Whether `child` is a primary button, which never folds into More: its tag names its component. */
const isPrimary = ({ node }: Child) => isNode(node, 'Button') && node.variant._type === 'Primary';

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
      <MoreButton className="@max-regular:order-first" />
      <Overlay>
        <Dialog className="flex flex-col gap-1 outline-none [&>*]:w-full [&>*]:justify-start [&>*]:rounded-item">
          {elementsOf(folded)}
        </Dialog>
      </Overlay>
    </DialogTrigger>
  );
}

export function ActionsRow({
  buttons,
  justify: justified = 'End',
  overflow = Number(OVERFLOW),
}: {
  readonly buttons: readonly Child[];
  readonly justify?: Justify;
  readonly overflow?: number;
}) {
  if (buttons.length === 0) {
    return null;
  }
  const { shown, folded } = foldedOf(buttons, overflow);
  const more = folded.length === 0 ? null : <More folded={folded} key="more" />;
  return (
    <div
      data-actions={true}
      className={`flex flex-col-reverse gap-2.5 @max-regular:[&>*]:w-full @regular:flex-row @regular:flex-wrap @regular:items-center ${justifiesFromRegular[justified]}`}
    >
      {[...elementsOf(shown), more]}
    </div>
  );
}
