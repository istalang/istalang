/** Page's props and help. The title a page lacks comes from listed-title.ts. */

import { z } from 'zod';
import { enumOf } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM, WIDE_FROM } from '../../kit/styling/size-class.ts';

export const pageWidth = enumOf('PageWidth', ['Normal', 'Narrow'], {
  about:
    'How wide a page may grow: it is centred and capped, so lines stay readable on a big screen.',
  members: {
    Normal: 'Up to 1200 px: a page of sections, grids and tables.',
    Narrow: 'Up to 720 px: a single form, settings or text to read.',
  },
});

export const page = defineComponent(
  'Page',
  {
    title: z.string().nullable(),
    description: z.string().nullable(),
    back: nested(),
    status: nested(),
    actions: nested(),
    width: pageWidth.default({ _type: 'Normal' }),
    children: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        "One screen, a view's root: its title (the page's one level-1 heading), a description line, a link back to where it sits, a status beside the title and its main actions at the header's end, then its children stacked 24 px apart.",
      behaves: `Centred and capped at 1200 px wide (720 with \`PageWidth.Narrow\`). Its padding follows the box it sits in: 16 px when compact (under ${REGULAR_FROM} px), 24 regular, 32 wide (from ${WIDE_FROM} px); the title steps down from 32 to 26 px in a compact box. The \`actions\` sit at the header's end; in a compact box they move below the title, stacked full width with the primary on top, and past three they fold into a More menu, never the primary. The children sit in a box that sets its own size class, so they read the page's width, not the screen's.`,
      use: 'Every view is one `page`, holding `section`s, or a `grid`, `card` or `form` directly on a simple screen. At most one `ButtonVariant.Primary` among its `actions`. For where it sits, `back` takes a `link` to the parent, or `breadcrumbs` for a deep record.',
      notes:
        'Left without a `title`, it shows the title the app lists the view under, so a page is titled once, where it is registered.',
      props: {
        title: 'Its heading. None: the title the view is listed under.',
        description: 'One line under the title.',
        back: 'Where it sits: a `link` or `breadcrumbs`, drawn small above the title after a back arrow.',
        status: 'A `badge` beside the title, wrapping under it when there is no room.',
        actions: "Its main buttons, at the header's end, written primary last.",
        width: '`PageWidth.Narrow` for a single form or settings.',
        children: 'What the page holds, as the trailing block: each child 24 px under the last.',
      },
    },
  },
);
