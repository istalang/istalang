/**
 * Actions' props and help. Its row is actions-row.tsx's, which Card's footer, Form, Page and Dialog
 * draw too.
 */

import { int } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';
import { justify } from '../../values/justify/justify.schema.ts';

/** How many buttons show before the rest fold into More (the kit's default; ActionsRow's too). */
export const OVERFLOW = 3n;

export const actions = defineComponent(
  'Actions',
  {
    justify: justify.default({ _type: 'End' }),
    overflow: int().default(OVERFLOW),
    children: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        'The row of buttons at the end of something: a form, a card, a dialog, a page. It orders and aligns them and handles narrow widths, so the app need not.',
      behaves: `From ${REGULAR_FROM} px wide it is a row, aligned by \`justify\` and wrapping if the buttons do not fit, 10 px apart; below that, in a compact box, the buttons stack full width in reverse, so the primary, written last, is on top. Past \`overflow\` buttons, the rest fold into a More button (an ellipsis, after the buttons shown; stacked, at the bottom) that opens them in a popover, each full width. A \`ButtonVariant.Primary\` button never folds and is not counted. With no buttons it draws nothing.`,
      use: 'Written in reading order, the primary last: `actions {[ button("Cancel"), button("Save", variant: ButtonVariant.Primary) ]}`. The `footer` of a `card`, the `actions` of a `form`, of a `page` and of a `dialog` draw their buttons in this same row, so use `actions` only where none of those fits.',
      notes:
        'The width it reads is its nearest Page body, Section, Card, Dialog or Grid cell, never the window. Only a `button` can be a primary that stays; an `iconButton` counts toward `overflow` and folds like any other.',
      props: {
        justify: `Where the row sits from ${REGULAR_FROM} px up: \`Justify.End\`, \`Start\`, or \`Between\`, which keeps the first button at the start and the rest at the end (a Delete apart from Cancel and Save). Stacked, every button is full width and this has no effect.`,
        overflow: 'How many buttons, the primary not counted, show before the rest fold into More.',
        children: 'The buttons, as its trailing block, in reading order, the primary last.',
      },
    },
  },
);
