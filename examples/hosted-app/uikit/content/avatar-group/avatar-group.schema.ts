/** People together (kit: AvatarGroup): its Avatars, the first `max` drawn and the rest as "+n". */

import { int } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

/** How many avatars a group draws before "+n" unless the view says otherwise (the kit's default). */
const SHOWN_AVATARS = 3n;

export const avatarGroup = defineComponent('AvatarGroup', {
  max: int().default(SHOWN_AVATARS),
  avatars: nested({ trailing: true }),
});
