/** Dialog's props and help. */

import { z } from 'zod';
import { bind, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM, SMALL_WINDOW } from '../../kit/styling/size-class.ts';
import { size } from '../../values/size/size.schema.ts';

export const dialog = defineComponent(
  'Dialog',
  {
    title: z.string(),
    open: bind(z.boolean()),
    description: z.string().nullable(),
    size: size.default({ _type: 'Md' }),
    actions: nested(),
    children: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        'A focused task on top of the page, which is dimmed behind it: a title, an optional description and a close button on top, the body, and its actions at the bottom.',
      behaves: `Open while \`open\` holds true; Escape, its close button and a press outside set it false, and nothing else closes it. In a window ${SMALL_WINDOW} px wide or more it floats centred, never taller than 85% of the window, the body scrolling while the header and the actions stay. Under ${SMALL_WINDOW} px it fills the screen as a sheet, its actions at the bottom. Once the body draws a field, the first input or text area that is neither hidden nor disabled takes focus (a checkbox, switch or radio included), unless focus has moved already. Its actions are the row of \`actions\`, read at the dialog's own width: from ${REGULAR_FROM} px aligned to the end, below it stacked full width with the primary on top, which a \`Size.Sm\` dialog always is. Closed, it shows nothing, but its children are still built.`,
      use: 'A confirmation, a short form or the edit of one record, opened by a `button` that sets the state `open` is bound to: `dialog("Reject request?", open.bind(), actions: [ … ]) {[ … ]}`. One Primary or Danger action, written last. Never a dialog on top of a dialog; a long multi-step task is a page of its own.',
      props: {
        title:
          'A question or a task: "Reject request?", "Add vendor". It names the dialog to screen readers.',
        open: 'Whether it shows; bind it to a `State<Bool>` with `.bind()`. Closing sets it false.',
        description: 'A line of secondary text under the title.',
        size: 'How wide it grows: 400, 560 or 800 px for Sm, Md and Lg.',
        actions: 'Its buttons, in reading order, the primary last: `actions: button(…)` or a list.',
        children: 'The body, as its trailing block; it scrolls when it is tall.',
      },
    },
  },
);
