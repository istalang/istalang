/**
 * Breadcrumbs' props and help.  A crumb is a component of its own, since what pressing it does
 * is an action, which no value in a list can hold.
 */

import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';

export const breadcrumbs = defineComponent(
  'Breadcrumbs',
  { children: nested({ trailing: true }) },
  {
    doc: {
      shows:
        'The path to the current page: its crumbs in a row, a chevron between each, the last one the current page.',
      behaves: `From a regular box width (${REGULAR_FROM} px) every crumb shows, wrapping if there is no room. In a compact box only the parent (the crumb before the last) shows, as a back link with an arrow; a lone crumb shows nothing. Screen readers hear the last crumb as the current page.`,
      use: "For deep records (Requests, then PR-2041). Often a single `link` as a `page`'s `back` is enough; give a `page` this as its `back` when the path is longer. Not for switching views of one thing: that is `tabs`.",
      props: {
        children:
          'The crumbs, as the trailing block, from the top of the path down to the current page: `breadcrumb`s.',
      },
    },
  },
);
