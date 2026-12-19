/**
 * A description list's pair: its label (quiet, small), its value; the whole row when `span` is
 * full; label beside value from regular in a one-column list (description-list.tsx), else above.
 */

import { useContext } from 'react';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../../layout/children.ts';
import { LabelsBeside } from '../description-list/description-list-context.ts';
import { descriptionItem } from './description-item.schema.ts';

function DescriptionItemView({ label, span, value }: Drawn<typeof descriptionItem>) {
  const beside = useContext(LabelsBeside);
  return (
    <div
      className={`flex flex-col gap-1 ${span._type === 'Full' ? 'col-span-full' : ''} ${beside ? '@regular:grid @regular:grid-cols-[minmax(8rem,1fr)_2fr] @regular:gap-4' : ''}`}
    >
      <dt className="text-ink-3 text-sm">{label}</dt>
      <dd className="text-ink-1 text-row">{elementsOf(value)}</dd>
    </div>
  );
}

export const descriptionItemUi = uiOf(descriptionItem, {
  view: (props) => <DescriptionItemView {...props} />,
  text: ({ label }) => `${label}:`,
});
