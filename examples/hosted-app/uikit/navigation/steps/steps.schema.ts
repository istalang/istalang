/**
 * Steps' props and help.
 *
 * - **The steps are options and the current one is named by its value**, as a picker's choice is, so
 *   an app binds its own stage (an enum's variant), never a place in the list.
 * - `current` is only shown; `revisit`, when given, is the state a finished step pressed sets, so an
 *   app that never moves back passes a value it doesn't own (a request's stage).
 */

import { z } from 'zod';
import { editable } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';
import { choiceValue } from '../../values/option/choice-value.ts';
import { option } from '../../values/option/option.schema.ts';

export const steps = defineComponent(
  'Steps',
  {
    steps: z.array(option),
    current: choiceValue(),
    failed: z.boolean().default(false),
    revisit: editable(choiceValue(), { optional: true }),
  },
  {
    doc: {
      shows:
        'Where a person is in a multi-step process, such as a wizard or the stages of a request: each step numbered and named, those before the current one checked, the current one outlined, the rest quiet.',
      behaves: `From a regular box width (${REGULAR_FROM} px) every step shows in a row, joined by lines (solid after a done step, light after the others), with its \`icon\` and \`count\` beside the label; its \`description\` is not drawn. In a compact box it shows the current step's name and “Step 3 of 4” over a progress bar. \`failed\` turns the current step red (its outline, or the name and the bar). It never advances itself: \`current\` is the app's to change. A done step is pressable only with \`revisit\`, and only in the row of a regular box. If \`current\` matches none of the steps, every step reads as upcoming.`,
      use: "A wizard or the stages of a request, 2 to 7 steps, usually at the top of a `page`. Keep `current` in a state of your own, an enum's variant, and move it with your own buttons. Not for switching views of one thing: that is `tabs`.",
      props: {
        steps: 'The steps in order, as `Option`s: each `label` names a step.',
        current:
          "The current step's `value` (an enum's variant), not a place in the list: usually a state of your own.",
        failed: 'Marks the current step red, for a stage that went wrong.',
        revisit:
          'The state a press on a done step sets, usually the one given as `current`: `steps(stages, stage, revisit: stage)`. Left out, done steps are not pressable.',
      },
    },
  },
);
