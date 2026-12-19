/** A titled card around its children. */

import { z } from 'zod';
import { children } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const card = defineComponent('Card', { title: z.string(), children: children() });
