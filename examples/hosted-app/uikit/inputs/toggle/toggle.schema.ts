/** A yes or no a person switches. */

import { z } from 'zod';
import { bind } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const toggle = defineComponent('Toggle', { label: z.string(), value: bind(z.boolean()) });
