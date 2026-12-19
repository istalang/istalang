/**
 * A description list's view: its pairs in up to 3 equal columns (layout/grid/columns.tsx), each
 * pair a cell holding its `dt` and `dd`. With one column, each label sits beside its value from
 * regular; otherwise, above it.
 */

import { type Drawn, uiOf } from '../../kit/ui.ts';
import { readsAsNothing } from '../../layout/children.ts';
import { Columns } from '../../layout/grid/columns.tsx';
import { descriptionList } from './description-list.schema.ts';

const beside = '@regular:grid @regular:grid-cols-[minmax(8rem,1fr)_2fr] @regular:gap-4';

function DescriptionListView({ columns, items }: Drawn<typeof descriptionList>) {
  return (
    <Columns
      cell={columns <= 1n ? `flex flex-col gap-1 ${beside}` : 'flex flex-col gap-1'}
      columns={columns}
      gap="gap-x-6 gap-y-4"
      list={true}
      most={3}
    >
      {items}
    </Columns>
  );
}

export const descriptionListUi = uiOf(descriptionList, {
  view: (props) => <DescriptionListView {...props} />,
  text: readsAsNothing,
});
