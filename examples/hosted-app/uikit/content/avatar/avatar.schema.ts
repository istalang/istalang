/**
 * A person (kit: Avatar), by id: the platform draws their photo or initials and, with `showName`,
 * their name beside it. The app never holds a name (the platform's profiles do).
 */

import { z } from 'zod';
import { istaType } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';
import { size } from '../../values/size/size.schema.ts';

export const personId = istaType('PersonId', '/lib/contract/people', z.string());

export const avatar = defineComponent('Avatar', {
  person: personId,
  size: size.default({ _type: 'Md' }),
  showName: z.boolean().default(false),
});
