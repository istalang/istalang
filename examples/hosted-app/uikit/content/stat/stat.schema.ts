/** A figure under its label. */

import { z } from 'zod';
import { defineComponent } from '../../kit/schema.ts';

export const stat = defineComponent('Stat', { label: z.string(), value: z.string() });
