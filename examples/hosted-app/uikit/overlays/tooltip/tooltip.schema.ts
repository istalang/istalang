/**
 * A short hint on hover or focus, never an action (kit: Tooltip), over the one component it holds
 * (an IconButton, a Badge or a Text). An IconButton draws its own from its label.
 */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const tooltip = defineComponent('Tooltip', {
  content: z.string(),
  children: nested({ trailing: true }),
});
