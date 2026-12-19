/** A person by id, drawn as the platform's profile of them: the app never sees a name. */

import { z } from 'zod';
import { istaType } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';

export const personName = defineComponent('PersonName', {
  id: istaType('PersonId', '/lib/contract/people', z.string()),
});
