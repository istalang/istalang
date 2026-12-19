/**
 * One event of a Timeline: what happened, a line on it, when (`time`, as the view formats it), who
 * did it (a person by id, named by the platform), and its dot's tone or icon.
 */

import { z } from 'zod';
import { personId } from '../../content/avatar/avatar.schema.ts';
import { defineComponent } from '../../kit/schema.ts';
import { icon } from '../../values/icon/icon.schema.ts';
import { tone } from '../../values/tone/tone.schema.ts';

export const timelineItem = defineComponent('TimelineItem', {
  title: z.string(),
  time: z.string(),
  description: z.string().nullable(),
  actor: personId.nullable(),
  tone: tone.default({ _type: 'Neutral' }),
  icon: icon.nullable(),
});
