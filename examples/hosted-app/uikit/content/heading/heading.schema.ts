/**
 * A title inside a Stack (kit: Heading): level 2 for a part, 3 for a group; level 1 is the Page's
 * own. Page, Section and Card draw their titles themselves, at the same levels (heading.tsx).
 */

import { z } from 'zod';
import { int } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';

/** A heading's level unless the view says otherwise (the kit's default). */
const HEADING_LEVEL = 2n;

export const heading = defineComponent('Heading', {
  text: z.string(),
  level: int().default(HEADING_LEVEL),
});
