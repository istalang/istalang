/** Card's props and help. */

import { z } from 'zod';
import { enumOf } from '../../kit/ista-types.ts';
import { action, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';

export const cardVariant = enumOf('CardVariant', ['Default', 'Muted'], {
  about: "A card's surface: how much it stands out from the page behind it.",
  members: {
    Default: 'The elevated surface, for a card that stands on its own.',
    Muted: 'A tinted fill: side notes and secondary information.',
  },
});

export const card = defineComponent(
  'Card',
  {
    title: z.string().nullable(),
    description: z.string().nullable(),
    actions: nested(),
    footer: nested(),
    variant: cardVariant.default({ _type: 'Default' }),
    press: action({ optional: true }),
    loading: z.boolean().default(false),
    children: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        'A bordered box that groups related content so it stands apart: a summary, a record in a grid, a group of settings. A `title` and `description` head it, small things (`actions`) at the end of that header, then its content, then a `footer` of buttons below a line.',
      behaves: `It fills its box across and down, so cards side by side in a \`grid\` end level. Padding is 24 px, or 16 px when the box it sits in is compact (under ${REGULAR_FROM} px); its content reads the card's own width, not the screen's. \`loading\` swaps the content for three pulsing lines and marks the card busy; the header and footer stay. The \`footer\` is an actions row: aligned to the end, written primary last, folding buttons past three into a More menu, never the primary, and stacked full width with the primary on top when the card is compact. With a \`press\`, the whole card is one target: it takes a hover border, a focus ring and the keyboard like any button.`,
      use: 'Group what must stand apart; a titled part of a page is a `section`, not a card. Never a card inside a card: use a `separator` or `section` inside it. A pressable card holds no buttons of its own. At most one `ButtonVariant.Primary`, in the `footer`. Several side by side go in a `grid`, as a dashboard holds a `stat` in each.',
      props: {
        title: 'Its heading, a level-3 title (15.5 px, semibold).',
        description: 'A quieter line under the title.',
        actions:
          'Small things at the end of the header: a `badge`, an `iconButton` or a `menu`. Drawn as they are, never folded, so keep them few.',
        footer: 'Buttons below a line, in an actions row; written primary last.',
        variant: '`CardVariant.Muted` for side notes and secondary information.',
        press:
          'Makes the whole card one pressable target (`responds`, `calls` or `runs`); none: a plain box.',
        loading: 'Pulsing lines in place of the content, the card marked busy.',
        children: 'Its content, as the trailing block: each child 16 px under the last.',
      },
    },
  },
);
