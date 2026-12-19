/** What one tab shows (kit: TabPanel): its children, under the tab whose value is its `id`. */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const tabPanel = defineComponent('TabPanel', {
  id: z.string(),
  children: nested({ trailing: true }),
});
