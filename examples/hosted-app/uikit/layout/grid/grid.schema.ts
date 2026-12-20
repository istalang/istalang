/** Grid's props and help. */

import { int } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM, WIDE_FROM } from '../../kit/styling/size-class.ts';
import { size } from '../../values/size/size.schema.ts';

/** The most columns a grid shows unless the view says otherwise (the kit's default). */
const GRID_COLUMNS = 2n;

export const grid = defineComponent(
  'Grid',
  {
    columns: int().default(GRID_COLUMNS),
    gap: size.default({ _type: 'Md' }),
    children: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        'Equal-width columns of children, wrapping onto new rows: the way to put larger blocks (cards, stats, sections) side by side.',
      behaves: `\`columns\` is the most it shows, in a wide box (from ${WIDE_FROM} px); a regular box (${REGULAR_FROM} to 839 px) shows at most 2 and a compact one 1. It measures the box it sits in, not the screen, so a 3-column grid in a half-width card may already show 1 or 2. A \`columns\` outside 1 to 4 draws as the nearest. A child takes the whole row when its \`span\` is \`Span.Full\`, and a \`section\` or \`separator\` always does. Each cell sets its own size class, so a child reads its cell's width, not the grid's.`,
      use: 'Cards, stats or sections side by side, such as `grid(columns: 3)` of cards each holding a `stat`. Small things (badges, buttons, an avatar and a name) go in a `row`; a form lays out its own fields. Columns are always equal: there are no uneven splits.',
      props: {
        columns: 'The most columns, in a wide box: 1 to 4.',
        gap: 'Space between cells, across and down (`Size.Sm` 8, `Md` 16, `Lg` 24 px).',
        children: 'The cells, as the trailing block, filled in order.',
      },
    },
  },
);
