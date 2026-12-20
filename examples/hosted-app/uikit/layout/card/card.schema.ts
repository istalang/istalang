/**
 * A box that groups related content (kit: Card): small things at its top end (`actions`), an
 * Actions row below a line (`footer`); pressable as one target, holding no button then.
 */

import { z } from 'zod';
import { enumOf } from '../../kit/ista-types.ts';
import { action, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const cardVariant = enumOf('CardVariant', ['Default', 'Muted']);

export const card = defineComponent('Card', {
  title: z.string().nullable(),
  description: z.string().nullable(),
  actions: nested(),
  footer: nested(),
  variant: cardVariant.default({ _type: 'Default' }),
  press: action({ optional: true }),
  loading: z.boolean().default(false),
  children: nested({ trailing: true }),
});
