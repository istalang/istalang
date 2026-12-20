/** DescriptionList's props and help. */

import { int } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM, WIDE_FROM } from '../../kit/styling/size-class.ts';

export const descriptionList = defineComponent(
  'DescriptionList',
  {
    columns: int().default(2n),
    items: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        "Label and value pairs showing one record: a request's summary, a detail page's facts. Each pair is a `descriptionItem`, its label small and quiet, its value in regular ink.",
      behaves: `Its pairs fill up to \`columns\` equal columns, across and then down, narrower boxes reducing them as a \`grid\`'s: 3 only from ${WIDE_FROM} px wide, at most 2 from ${REGULAR_FROM} px, 1 under that. The label sits above its value, except when \`columns\` is 1: from ${REGULAR_FROM} px wide it then sits beside it, at the start. A pair with \`Span.Full\` takes the whole row.`,
      use: 'Facts about one record, read rather than edited, usually inside a `card` or a `section`. For many records with the same fields use `table`; for fields to fill in, `form`.',
      props: {
        columns:
          'How many columns at most, 1 to 3; less than 1 counts as 1 and more than 3 as 3. A narrow box shows fewer.',
        items: 'Its pairs, as the trailing block of `descriptionItem`s.',
      },
    },
  },
);
