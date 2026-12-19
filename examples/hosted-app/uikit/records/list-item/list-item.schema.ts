/**
 * A list's item (kit: List's item): its title and a line under it; at its start an icon, or an
 * Avatar in `leading`, which outranks the icon; at its end what `trailing` holds (a Badge, Text,
 * IconButton or Menu); pressable as a whole.
 *
 * - `icon` beside `leading` is two ways to fill one place while the kit has no Icon component to
 *   nest there: an icon is a value, an Avatar a component. Once an icon can be nested, `leading`
 *   alone holds either.
 */

import { z } from 'zod';
import { action, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { icon } from '../../values/icon/icon.schema.ts';

export const listItem = defineComponent('ListItem', {
  title: z.string(),
  description: z.string().nullable(),
  icon: icon.nullable(),
  press: action({ optional: true }),
  leading: nested(),
  trailing: nested(),
});
