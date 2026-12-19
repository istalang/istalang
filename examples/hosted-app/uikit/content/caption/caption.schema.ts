/** An eyebrow over a title or group (kit: Caption): written in normal case, drawn in capitals. */

import { z } from 'zod';
import { defineComponent } from '../../kit/schema.ts';

export const caption = defineComponent('Caption', {
  text: z.string(),
});
