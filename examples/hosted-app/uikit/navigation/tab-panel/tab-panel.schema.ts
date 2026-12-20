/** What one tab shows (kit: TabPanel): its children, under the tab whose value is its `id`. */

import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { choiceValue } from '../../values/option/choice-value.ts';

export const tabPanel = defineComponent('TabPanel', {
  id: choiceValue(),
  children: nested({ trailing: true }),
});
