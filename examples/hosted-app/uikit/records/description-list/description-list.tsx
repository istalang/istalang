/**
 * A description list's view: its pairs in up to `columns` columns (1–3), as many as the box allows:
 * at most 2 from regular, 3 only wide, 1 compact. With one column, each label sits beside its value
 * from regular (description-item.tsx reads that from here); otherwise, above it.
 */

import { createContext } from 'react';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../../layout/children.ts';
import { descriptionList } from './description-list.schema.ts';

/** Whether the list's labels sit beside their values (a one-column list). */
export const LabelsBeside = createContext(false);

type Columns = 1 | 2 | 3;

/** The most columns a description list takes (the kit's). */
const MOST_COLUMNS = 3;

const columnsBy: Readonly<Record<Columns, string>> = {
  1: '',
  2: '@regular:grid-cols-2',
  3: '@regular:grid-cols-2 @wide:grid-cols-3',
};

/** `columns` within the kit's 1–3. */
const columnsOf = (columns: bigint): Columns =>
  Math.min(MOST_COLUMNS, Math.max(1, Number(columns))) as Columns;

function DescriptionListView({ columns, items }: Drawn<typeof descriptionList>) {
  const shown = columnsOf(columns);
  return (
    <LabelsBeside.Provider value={shown === 1}>
      <dl className={`grid grid-cols-1 gap-x-6 gap-y-4 ${columnsBy[shown]}`}>
        {elementsOf(items)}
      </dl>
    </LabelsBeside.Provider>
  );
}

export const descriptionListUi = uiOf(descriptionList, {
  view: (props) => <DescriptionListView {...props} />,
  text: readsAsNothing,
});
