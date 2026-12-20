/** SegmentedControl's props and help (kit: SegmentedControl). */

import { z } from 'zod';
import { editable } from '../../../kit/props.ts';
import { defineComponent } from '../../../kit/schema.ts';
import { REGULAR_FROM } from '../../../kit/styling/size-class.ts';
import { choiceValue } from '../../../values/option/choice-value.ts';
import { option } from '../../../values/option/option.schema.ts';

export const segmentedControl = defineComponent(
  'SegmentedControl',
  {
    label: z.string(),
    value: editable(choiceValue()),
    options: z.array(option),
    showLabel: z.boolean().default(false),
    disabled: z.boolean().default(false),
  },
  {
    doc: {
      shows:
        'A row of two to five short options on a muted track, the picked one raised, each segment its icon, label and count on one line, 32 px tall. It is not a field: it has no help, error or required mark.',
      behaves: `Pressing a segment stores its value in the bound state; pressing the picked one changes nothing, so one is always picked, and the arrow keys move between segments. \`label\` always names it for screen readers and shows above it only with \`showLabel\`. It is as wide as its segments from ${REGULAR_FROM} px up; in a compact box it stretches across the box, the segments sharing it equally, each icon and label centred. An option's description isn't shown: a segment is one line. \`disabled\` dims every segment and takes no press.`,
      use: 'Switching a view, a period or a mode, where the choice changes what is shown at once (Day, Week, Month); labels of one or two words. For a choice that is part of a form, `radioGroup` or `singleSelect`.',
      props: {
        label:
          'Names the control for screen readers; shown above it only with `showLabel`. Required.',
        value:
          "The state holding the picked option's value (`editable()` of a state); it is never `none`, since a segment is always picked.",
        options:
          'The segments (`Option`), in this order: each its icon, label and count, never its description.',
        showLabel: 'Shows `label` above the control.',
        disabled: 'Dims every segment and ignores presses.',
      },
    },
  },
);
