/** AvatarGroup's props and help. */

import { int } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

/** How many avatars a group draws before "+n" unless the view says otherwise (the kit's default). */
const SHOWN_AVATARS = 3n;

export const avatarGroup = defineComponent(
  'AvatarGroup',
  {
    max: int().default(SHOWN_AVATARS),
    avatars: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        'Several people as overlapping avatars: the first `max` drawn, then a "+n" chip for the rest.',
      behaves:
        'The avatars overlap by 8 px, each ringed in the page background so the one over it is cut cleanly. The chip counts the avatars not drawn; it is a 32 px circle, the size of a `Size.Md` avatar, and is left out when all fit. A `max` of 0 or less draws only the chip. It takes no press and does not expand to the rest.',
      use: 'Who is on a record, a team or a thread, in a table cell or a card. Give it `Size.Md` avatars so the chip matches them, and no `showName`: the overlap is made for bare circles. One person is a plain `avatar`.',
      props: {
        max: 'How many avatars are drawn before the "+n" chip.',
        avatars: 'The `avatar`s, as its trailing block.',
      },
    },
  },
);
