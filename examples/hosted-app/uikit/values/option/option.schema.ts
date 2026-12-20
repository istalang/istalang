/** The one option shape every picker takes (kit-design.md §1), and a titled group of them. */

import { z } from 'zod';
import { int, structOf } from '../../kit/ista-types.ts';
import { icon } from '../icon/icon.schema.ts';
import { choiceValue } from './choice-value.ts';

export const option = structOf(
  'Option',
  {
    value: choiceValue(),
    label: z.string(),
    description: z.string().nullable(),
    icon: icon.nullable(),
    count: int().nullable(),
  },
  {
    about:
      'One choice a picker offers (`radioGroup`, `checkboxGroup`, `segmentedControl`, `singleSelect`, `multiSelect`, `tabs`, `steps`): the value it stands for and how it reads.',
    members: {
      value:
        "What picking it stores in the state: a value of the picker's own type, a `String` or an enum's variant. Equal values are one choice.",
      label:
        'What a person reads, always. A select filters on it, and shows a picked value by it alone, as its box text or tag.',
      description:
        "A line under the label in a smaller, muted type. Shown by a radio or checkbox group and a select's list; a segment, a tab and a step are one line and leave it out.",
      icon: "A small icon before the label, in a radio or checkbox group, a select's list, a segment, a tab or a step; not in a select's box or tag.",
      count:
        "How many things it holds, shown as a small badge after its label (a tab's unread items); like the icon, not in a select's box or tag.",
    },
  },
);

export const optionGroup = structOf(
  'OptionGroup',
  {
    group: z.string(),
    options: z.array(option),
  },
  {
    about:
      "A titled run of options in a select's list (`groups`), for a long list that reads better in parts.",
    members: {
      group: 'The title above the run, in small uppercase type.',
      options: 'The options under the title, in this order.',
    },
  },
);
