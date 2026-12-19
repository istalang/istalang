/**
 * A message about the page or a section that stays until it is no longer true (kit: Alert): its
 * tone, which also gives its icon, a one-line title, a sentence or two below it (its children), one
 * small action. A `dismiss` action, given, adds a close button: the view decides what closing does
 * (the kit's `dismissible`, which can't say what a dismissal changes).
 */

import { z } from 'zod';
import { action, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { tone } from '../../values/tone/tone.schema.ts';

export const alert = defineComponent('Alert', {
  title: z.string(),
  tone: tone.default({ _type: 'Info' }),
  action: nested(),
  dismiss: action({ optional: true }),
  children: nested({ trailing: true }),
});
