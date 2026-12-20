/**
 * Section's props and help; its help is what the LSP shows (doc-comments.ts), not repeated here.
 */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const section = defineComponent(
  'Section',
  {
    title: z.string().nullable(),
    description: z.string().nullable(),
    actions: nested(),
    collapsible: z.boolean().default(false),
    defaultOpen: z.boolean().default(true),
    children: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        "A titled part of a page, sitting right on the page's background with no box: a heading, an optional description and `actions` at the end of the title row, then its children stacked 16 px apart.",
      behaves:
        "The title is a level-2 heading (21 px, 19 px in a compact box). The `actions` stay at the end of the title row at every width, drawn as they are, never folded. A `collapsible` section turns its title into a toggle with a chevron before it, and doesn't draw its children while closed (they are still evaluated, unlike under `when`); `defaultOpen` only sets whether it starts open, then the person decides. Its children read the section's own width. In a `grid` or `form` it takes the whole row. A section inside a section titles itself at the group heading size (15.5 px).",
      use: "To part a page into named areas (Vendor, Items, History); it holds a `form`, `grid`, `card`, `table` or `stack`, and titles a group of fields inside a `form`. Use a `card` instead only for what must stand apart. Don't nest sections. Keep `actions` to `ButtonVariant.Ghost` or Secondary at `Size.Sm`, never a primary.",
      notes:
        'A `collapsible` section needs a `title`: the toggle is the title, so without one a closed section can never be opened.',
      props: {
        title: 'Its heading, and its toggle when `collapsible`.',
        description: 'A line under the title.',
        actions: 'Small buttons at the end of the title row.',
        collapsible: 'Turns the title into a toggle that shows and hides the children.',
        defaultOpen: 'Whether a `collapsible` section starts open; no effect otherwise.',
        children: 'What the section holds, as the trailing block: each child 16 px under the last.',
      },
    },
  },
);
