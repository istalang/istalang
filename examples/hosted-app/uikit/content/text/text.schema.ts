/** Markdown. */

import { z } from 'zod';
import { defineComponent } from '../../kit/schema.ts';

export const text = defineComponent('Text', { markdown: z.string() });
