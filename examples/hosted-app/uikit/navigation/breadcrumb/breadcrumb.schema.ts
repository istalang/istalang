/** One step of a path (kit: Breadcrumbs' item): its label, and where pressing it goes. */

import { z } from 'zod';
import { action } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const breadcrumb = defineComponent('Breadcrumb', {
  label: z.string(),
  press: action({ optional: true }),
});
