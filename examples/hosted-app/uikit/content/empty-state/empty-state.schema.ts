/** EmptyState's props and help. */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { icon } from '../../values/icon/icon.schema.ts';

export const emptyState = defineComponent(
  'EmptyState',
  {
    title: z.string(),
    description: z.string().nullable(),
    icon: icon.default({ _type: 'Inbox' }),
    action: nested(),
  },
  {
    doc: {
      shows:
        'What a screen, table or list shows when there is nothing to show yet, centred: an icon on a quiet tile, a title saying what is missing, a description saying how it gets filled, and the one action that changes that.',
      behaves:
        "It has no states of its own and doesn't change with the box. It sits in 40 px of space above and below and 16 px at the sides; the icon is on a 48 px tile, the title is semibold, the description smaller and in the secondary ink, and a long title or description wraps. A description of none is left out. In a `table`'s or `list`'s `empty` it shows only when there are no records and the collection isn't loading, in the collection's bordered box; while it loads, it doesn't show.",
      use: 'As the `empty` of a `table` or `list`, or a screen with nothing yet. Both kinds of empty fit: nothing has happened yet ("Nothing waiting for you", "Requests that need your approval show up here.") and nothing matches ("No results", "Check the spelling or clear the filters.", `Icon.Search`). The action is one `button` that changes it ("Clear filters", "New request"): Secondary, or Primary when it is the only action on the page.',
      props: {
        title: 'Says what is missing.',
        description: 'Says how it gets filled.',
        icon: 'The icon on its tile; `Icon.Search` for a search with no match.',
        action: 'A component drawn below the text, usually a `button`; none draws no action.',
      },
    },
  },
);
