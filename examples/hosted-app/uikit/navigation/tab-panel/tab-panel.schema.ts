/** TabPanel's props and help. */

import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { choiceValue } from '../../values/option/choice-value.ts';

export const tabPanel = defineComponent(
  'TabPanel',
  {
    id: choiceValue(),
    children: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        'What one tab shows: its children, stacked 16 px apart, under the tab whose `value` is its `id`.',
      behaves: 'It is drawn only while its tab is selected.',
      use: 'Only as a child of `tabs`, one per tab.',
      props: {
        id: 'The `value` of the tab it belongs to.',
        children: 'What the tab shows, as the trailing block.',
      },
    },
  },
);
