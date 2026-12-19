/**
 * What happened to a record (kit: Timeline), the usual audit trail of a process: its events are its
 * children (`timelineItem`), as the view gives them oldest first, drawn newest or oldest first.
 */

import { enumOf } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const timelineOrder = enumOf('TimelineOrder', ['Newest', 'Oldest']);

export const timeline = defineComponent('Timeline', {
  order: timelineOrder.default({ _type: 'Newest' }),
  items: nested({ trailing: true }),
});
