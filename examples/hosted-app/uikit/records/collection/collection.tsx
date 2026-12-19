/**
 * What a collection draws below its records (collection.schema.ts): while it loads with no records
 * yet, pulsing placeholder lines (unless it draws its own, as a table does in its cells); its
 * `empty` content when it holds none and isn't loading; a pager (pagination.tsx) when it is paged.
 * One home, so every collection shows these states alike.
 */

import { LoadingLines } from '../../feedback/loading-lines.tsx';
import type { Child, Edited } from '../../kit/ui.ts';
import { elementsOf } from '../../layout/children.ts';
import { Pager } from '../../navigation/pagination/pagination.tsx';

/** A collection with no records: its `empty` content in the collection's bordered box. */
function EmptyBox({ empty }: { readonly empty: readonly Child[] }) {
  return empty.length === 0 ? null : (
    <div className="rounded-lg border border-hairline bg-surface-elevated">{elementsOf(empty)}</div>
  );
}

export function CollectionFoot({
  records,
  loading,
  empty,
  page,
  pageSize,
  total,
  placeholder = true,
}: {
  readonly records: number;
  readonly loading: boolean;
  /** Whether it draws lines while loading with no records; a table draws its own. */
  readonly placeholder?: boolean;
  readonly empty: readonly Child[];
  readonly page: Edited<bigint> | null;
  readonly pageSize: bigint;
  readonly total: bigint | null;
}) {
  return (
    <>
      {records === 0 && loading && placeholder ? <LoadingLines /> : null}
      {records === 0 && !loading ? <EmptyBox empty={empty} /> : null}
      {page === null ? null : <Pager page={page} pageSize={pageSize} total={total} />}
    </>
  );
}
