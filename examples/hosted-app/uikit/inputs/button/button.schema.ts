/**
 * A button: what it does is read when it is pressed (`respond` or `call`, kit/action.ista). One that
 * `checks` can't be pressed while an input of its pane shows an error.
 */

import { z } from 'zod';
import { tone } from '../../content/tone/tone.schema.ts';
import { action } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const button = defineComponent('Button', {
  label: z.string(),
  press: action(),
  tone: tone.default({ _type: 'Neutral' }),
  checks: z.boolean().default(true),
});
