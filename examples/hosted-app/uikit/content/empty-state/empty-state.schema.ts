/**
 * What a screen, table or list shows when there is nothing to show yet (kit: EmptyState): what is
 * missing, how it gets filled, and the one action that changes that. A Table or List holds one in
 * its `empty` slot.
 */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { icon } from '../../values/icon/icon.schema.ts';

export const emptyState = defineComponent('EmptyState', {
  title: z.string(),
  description: z.string().nullable(),
  icon: icon.default({ _type: 'Inbox' }),
  action: nested(),
});
