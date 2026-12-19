/**
 * A short hint on hover or focus, never an action (kit: Tooltip), over the one component it holds:
 * a Badge or a Text, made focusable for it. An IconButton never sits in one: its label is its hint.
 */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const tooltip = defineComponent('Tooltip', {
  content: z.string(),
  children: nested({ trailing: true }),
});
