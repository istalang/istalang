/** RadioGroup's props and help (kit: RadioGroup). */

import { z } from 'zod';
import { enumOf } from '../../../kit/ista-types.ts';
import { defineComponent } from '../../../kit/schema.ts';
import { choiceValue } from '../../../values/option/choice-value.ts';
import { option } from '../../../values/option/option.schema.ts';
import { field, fieldDoc } from '../../field/field.schema.ts';

export const choiceLayout = enumOf('ChoiceLayout', ['Auto', 'Stacked'], {
  about: 'How a radio group sets its options out.',
  members: {
    Auto: 'Side by side while they all fit in one row, else stacked. Always stacked when an option has a description, which only reads under its label.',
    Stacked: 'One under another, always.',
  },
});

export const radioGroup = defineComponent(
  'RadioGroup',
  {
    ...field(choiceValue().nullable()),
    options: z.array(option),
    layout: choiceLayout.default({ _type: 'Auto' }),
  },
  {
    doc: {
      shows:
        "One choice from a few options, all visible at once: a round mark before each option's icon, label, count and, under the label, description, with the group's label above and its help or error below.",
      behaves:
        "Picking an option stores its value in the bound state. None is picked until then, and a person can't unpick one (the state can go back to `none`). `ChoiceLayout.Auto` sets the options side by side while they all fit in one row and stacks them once they don't, measured again as the box resizes; it stacks them too when any option has a description. `disabled` and `readOnly` take no pick and dim the marks. An `error` shows its message under the group, which draws no error border of its own.",
      use: "Two to six options a person should see without opening anything, best when they need a short description. For a longer list use `singleSelect`; for one yes or no, `checkbox`; for a switch between views of what is shown, `segmentedControl`. An option's `value` is any value of the bound state's type, such as an enum's variant.",
      props: {
        ...fieldDoc,
        label: 'What the group is called, above it. A screen reader reads it too. Required.',
        value:
          "The state holding the picked option's value, as `state.bind()`; `none` while nothing is picked.",
        disabled: 'Takes no pick; the marks dim.',
        readOnly: 'Takes no pick and dims the marks as `disabled` does, for a review step.',
        options: 'What to choose among (`Option`), in this order. Required.',
        layout: 'How the options are set out.',
      },
    },
  },
);
