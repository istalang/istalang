/** Stack's props and help; its help is what the LSP shows (doc-comments.ts), not repeated here. */

import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { align } from '../../values/align/align.schema.ts';
import { size } from '../../values/size/size.schema.ts';

export const stack = defineComponent(
  'Stack',
  {
    gap: size.default({ _type: 'Md' }),
    align: align.default({ _type: 'Stretch' }),
    children: nested({ trailing: true }),
  },
  {
    doc: {
      shows: 'Its children in a column, one under the next, spaced by `gap`.',
      behaves:
        'It never changes with the box width. By default each child is as wide as the stack; any other `align` makes each as wide as its own content, lined up as asked.',
      use: 'The default container for anything vertical that is not a `page`, `section` or `card`, which already stack their own children (24, 16 and 16 px apart): use a `stack` to group some of them closer together. For things side by side use a `row`, for columns a `grid`.',
      props: {
        gap: 'Space between children (`Size.Sm` 8, `Md` 16, `Lg` 24 px).',
        align: 'How children line up across the column: `Stretch` fills its width.',
        children: 'What sits in the column, as the trailing block.',
      },
    },
  },
);
