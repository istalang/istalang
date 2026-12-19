/**
 * Its children only while `shown`. Hand-written in ista (when.ista): hidden, it evaluates no child
 * and takes no event below it, which the kit's generic encoding can't gate.
 */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const when = defineComponent(
  'When',
  { shown: z.boolean(), children: nested({ trailing: true }) },
  { handWritten: true },
);
