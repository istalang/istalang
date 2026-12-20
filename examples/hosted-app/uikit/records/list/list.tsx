/**
 * A list's view: its items one under another between hairlines, then what every collection draws
 * below (collection.tsx): `empty`, a pager. While loading, its items pulse.
 */

import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../../layout/children.ts';
import { CollectionFoot } from '../collection/collection.tsx';
import { list } from './list.schema.ts';

function ListView({ page, pageSize, total, loading, empty, items }: Drawn<typeof list>) {
  return (
    <div className="flex flex-col gap-3">
      {items.length === 0 ? null : (
        <ul
          aria-busy={loading}
          className={`divide-y divide-hairline overflow-hidden rounded-lg border border-hairline bg-surface-elevated ${loading ? 'animate-pulse motion-reduce:animate-none' : ''}`}
        >
          {elementsOf(items)}
        </ul>
      )}
      <CollectionFoot
        empty={empty}
        loading={loading}
        page={page}
        pageSize={pageSize}
        records={items.length}
        total={total}
      />
    </div>
  );
}

export const listUi = uiOf(list, {
  view: (props) => <ListView {...props} />,
  text: readsAsNothing,
});
