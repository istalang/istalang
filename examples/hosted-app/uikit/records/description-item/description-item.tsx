/**
 * A description list's pair: its label (quiet, small), then its value; the list lays the pair out
 * (description-list.tsx), the whole row when `span` is Full.
 */

import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../../layout/children.ts';
import { descriptionItem } from './description-item.schema.ts';

function DescriptionItemView({ label, value }: Drawn<typeof descriptionItem>) {
  return (
    <>
      <dt className="text-ink-3 text-sm">{label}</dt>
      <dd className="text-ink-1 text-row">{elementsOf(value)}</dd>
    </>
  );
}

export const descriptionItemUi = uiOf(descriptionItem, {
  view: (props) => <DescriptionItemView {...props} />,
  text: ({ label }) => `${label}:`,
});
