/**
 * A timeline's view: its events on a line, newest first unless `order` says oldest; the view gives
 * them oldest first, as they happened.
 */

import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../../layout/children.ts';
import { timeline } from './timeline.schema.ts';

function TimelineView({ order, items }: Drawn<typeof timeline>) {
  const ordered = order._type === 'Newest' ? items.toReversed() : items;
  return <ol className="flex flex-col">{elementsOf(ordered)}</ol>;
}

export const timelineUi = uiOf(timeline, {
  view: (props) => <TimelineView {...props} />,
  text: readsAsNothing,
});
