/**
 * The buttons at the end of something (kit: Actions), written in reading order, the primary last:
 * aligned by `justify`, the ones past `overflow` folding into More (never the primary), stacked
 * full width when compact (actions-row.tsx `ActionsRow`).
 */

import { int } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { justify } from '../../values/justify/justify.schema.ts';

/** How many buttons show before the rest fold into More (the kit's default; ActionsRow's too). */
export const OVERFLOW = 3n;

export const actions = defineComponent('Actions', {
  justify: justify.default({ _type: 'End' }),
  overflow: int().default(OVERFLOW),
  children: nested({ trailing: true }),
});
