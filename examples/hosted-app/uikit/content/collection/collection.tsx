/**
 * What a collection draws below its records (collection.schema.ts): its `empty` content when it
 * holds none and isn't loading, and a pager (pagination.tsx) when it is paged.
 */

import type { Child, Edited } from '../../kit/ui.ts';
import { elementsOf } from '../../layout/children.ts';
import { Pager } from '../../navigation/pagination/pagination.tsx';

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
      {records === 0 && !loading ? elementsOf(empty) : null}
      {page === null ? null : <Pager page={page} pageSize={pageSize} total={total} />}
    </>
  );
}
