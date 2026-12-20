/**
 * List's props and help. Paging, loading and `empty` are every collection's (collection.schema.ts),
 * whose help lines it spreads.
 */

import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';
import { collection, collectionDoc } from '../collection/collection.schema.ts';

export const list = defineComponent(
  'List',
  {
    ...collection,
    items: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        'Records stacked in one bordered box, divided by hairlines, each a `listItem`: a title, a line under it, something at either end. For records with a title and a line or two rather than many columns: notifications, files, people, tasks.',
      behaves: `Items run full width, one under another. A pager draws under them when \`page\` is bound. While \`loading\` with no items, three pulsing lines stand in; with items, they pulse in place. With no items and not loading, \`empty\` shows. In a compact box (under ${REGULAR_FROM} px wide) each item's trailing part wraps under its title. A list neither sorts nor selects: the view gives its items already in order.`,
      use: "Records that read as a title and a line or two. For several fields to compare across records, use `table`; for one record's facts, `descriptionList`. A long list is paged: give only the page's items.",
      props: {
        ...collectionDoc,
        items: 'Its records, as the trailing block of `listItem`s.',
      },
    },
  },
);
