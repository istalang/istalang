/** Avatar's props and help. The app never holds a name: the platform's profiles do. */

import { z } from 'zod';
import { defineComponent } from '../../kit/schema.ts';
import { personId } from '../../values/person/person.schema.ts';
import { size } from '../../values/size/size.schema.ts';

export const avatar = defineComponent(
  'Avatar',
  {
    person: personId,
    size: size.default({ _type: 'Md' }),
    showName: z.boolean().default(false),
  },
  {
    doc: {
      shows:
        'A person, by their id: a round chip of their initials on a neutral fill, with their name beside it when `showName` is set. The app holds only the id; the platform supplies the name.',
      behaves:
        'The initials are the first letters of the first two words of the name. Hovering it shows the full name, `showName` or not. With `showName` the name is text beside the chip. An id the platform has no name for shows the id itself as the name. It never shows a photo, and keeps its size in any box.',
      use: "Next to what a person did or owns: `Size.Sm` in tables, lists and dense rows, `showName` where the person is the content (a requester in a `descriptionList`), `Size.Lg` on a person's own card. Several people together are an `avatarGroup`.",
      props: {
        person: 'Who, by id.',
        size: '`Sm` is 24 px, `Md` 32 px, `Lg` 44 px.',
        showName: 'Writes their name beside the chip.',
      },
    },
  },
);
