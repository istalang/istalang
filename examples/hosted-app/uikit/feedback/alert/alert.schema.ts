/**
 * Alert's props and help.
 *
 * - **`dismiss` is an action, not the kit's `dismissible` flag**: a flag can't say what a
 *   dismissal changes, which only the view knows.
 */

import { z } from 'zod';
import { action, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';
import { tone } from '../../values/tone/tone.schema.ts';

export const alert = defineComponent(
  'Alert',
  {
    title: z.string(),
    tone: tone.default({ _type: 'Info' }),
    action: nested(),
    dismiss: action({ optional: true }),
    children: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        'A message about the page or a section that stays until it is no longer true: a blocked step, a warning before submitting, a summary of errors. A box in the colours and icon of its tone, a one-line title, the text below it and, if given, one action.',
      behaves: `A \`Tone.Danger\` or \`Tone.Warning\` alert is announced to screen readers at once, any other politely. Its text is set at a size of its own (13.5 px) whatever size a \`text\` in it was given. Where the alert is ${REGULAR_FROM} px wide or more, its \`action\` sits at the end, beside the text; narrower, below the text. A \`dismiss\` adds a close button at the top end; pressing it only runs that action, so the view must hide the alert itself, for instance with a state read by \`when\`.`,
      use: 'In or above the content it is about, written in one or two sentences: `alert("Over budget", tone: Tone.Warning) { text("198 USD above the team limit.") }`. For something that just happened and needs no lasting place, use a toast instead.',
      props: {
        title: 'One line, in the colour of its tone. Required.',
        tone: 'What it means (`Tone`): its colours and its icon. `Tone.Neutral` takes the Info icon.',
        action:
          'One small button at its end, such as `button("Review", runs(review), size: Size.Sm)`; Secondary or Ghost.',
        dismiss: 'What a press on its close button does; with none, there is no close button.',
        children: 'The text below the title, as its trailing block: one or two `text`s.',
      },
    },
  },
);
