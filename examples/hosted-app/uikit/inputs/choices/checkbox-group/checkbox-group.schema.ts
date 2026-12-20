/** CheckboxGroup's props and help (kit: CheckboxGroup). */

import { z } from 'zod';
import { int } from '../../../kit/ista-types.ts';
import { defineComponent } from '../../../kit/schema.ts';
import { REGULAR_FROM } from '../../../kit/styling/size-class.ts';
import { choiceValue } from '../../../values/option/choice-value.ts';
import { fieldGroup, fieldGroupDoc } from '../field-group.schema.ts';

export const checkboxGroup = defineComponent(
  'CheckboxGroup',
  {
    ...fieldGroup(z.array(choiceValue())),
    columns: int().default(1n),
  },
  {
    doc: {
      shows:
        "Several independent picks from a visible list: a square mark before each option's icon, label, count and, under the label, description, in one column or two, with the group's label above and its help or error below.",
      behaves: `Checking an option adds its value to the end of the bound list and unchecking removes it, so the list keeps the order the picks were made in, not the options'. Nothing is checked until the state says so. With \`columns: 2\` the options fill two equal columns row by row once the box is ${REGULAR_FROM} px wide or more; a compact box keeps one. \`disabled\` and \`readOnly\` take no pick and dim the marks. An \`error\` shows its message under the group, which draws no error border of its own.`,
      use: "Picks that don't exclude each other, such as the topics to be notified about, from a list short enough to read whole; give a long one two columns. One choice only is a `radioGroup`; one yes or no that is saved with the form is a `checkbox`; a long list or open-ended picks, a `multiSelect`. The field props sit on the group, not on each option.",
      props: {
        ...fieldGroupDoc,
        value:
          'The state holding the values checked, as `state.bind()`, in the order they were checked.',
        columns: `1 or 2 (more counts as 2): 2 for long lists, and only from a ${REGULAR_FROM} px box up.`,
      },
    },
  },
);
