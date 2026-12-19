/**
 * One screen (kit: Page), a view's root: its title, a link back to where it sits (`back`, a Link),
 * its status (`status`, a Badge) and its main actions (`actions`, Buttons, past 3 folding into
 * More), then its children stacked. `Narrow` caps its width for reading and forms.
 */

import { z } from 'zod';
import { enumOf } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const pageWidth = enumOf('PageWidth', ['Normal', 'Narrow']);

export const page = defineComponent('Page', {
  title: z.string(),
  description: z.string().nullable(),
  back: nested(),
  status: nested(),
  actions: nested(),
  width: pageWidth.default({ _type: 'Normal' }),
  children: nested({ trailing: true }),
});
