/** What one tab shows (kit: TabPanel): its children, under the tab whose value is its `id`. */

import { choiceValue } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const tabPanel = defineComponent('TabPanel', {
  id: choiceValue(),
  children: nested({ trailing: true }),
});
