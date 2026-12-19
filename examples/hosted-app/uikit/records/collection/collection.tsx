/**
 * What a collection draws below its records (collection.schema.ts): while it loads with no records
 * yet, pulsing placeholder lines; its `empty` content when it holds none and isn't loading; a pager
 * (pagination.tsx) when it is paged. One home, so every collection shows these states alike.
 */

import type { Child, Edited } from '../../kit/ui.ts';
import { elementsOf } from '../../layout/children.ts';
import { Pager } from '../../navigation/pagination/pagination.tsx';

/** How many lines stand in for records not loaded yet. */
const PLACEHOLDER_LINES = ['first', 'second', 'third'] as const;

function Placeholder() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-2 motion-safe:animate-pulse">
      {PLACEHOLDER_LINES.map((line) => (
        <span className="h-4 rounded-sm bg-surface-container" key={line} />
      ))}
    </div>
  );
}

export function CollectionFoot({
  records,
  loading,
  empty,
  page,
  pageSize,
  total,
}: {
  readonly records: number;
  readonly loading: boolean;
  readonly empty: readonly Child[];
  readonly page: Edited<bigint> | null;
  readonly pageSize: bigint;
  readonly total: bigint | null;
}) {
  return (
    <>
      {records === 0 && loading ? <Placeholder /> : null}
      {records === 0 && !loading ? elementsOf(empty) : null}
      {page === null ? null : <Pager page={page} pageSize={pageSize} total={total} />}
    </>
  );
}
