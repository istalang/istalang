/**
 * A mock of the platform's table store (appkit/_store.ista): rows kept in memory, one table in all.
 * `findRows` ignores its query and gives every row, which the leave app's one balances table makes
 * enough.
 */

import { isoAt } from '../bridge/json.ts';
import type { HostExterns, World } from '../bridge/program/world.ts';
import type { Json } from '../bridge/wire.ts';

/** A row of the store. */
interface Row {
  readonly id: string;
  readonly data: Record<string, Json>;
}

interface RowPatch {
  readonly id: string;
  readonly changes: readonly { readonly field: string; readonly value: Json }[];
}

/** The store's rows, and its externs by the key part each answers. */
export function tableStore(world: World) {
  const rows: Row[] = [];
  const externs: Readonly<Record<string, HostExterns[string]>> = {
    '_store.findRows': () => {
      const at = isoAt(world.clock.now());
      return Promise.resolve(rows.map(({ id, data }) => ({ id, created: at, updated: at, data })));
    },
    '_store.insertRow': (_op: string, _table: string, data: Record<string, Json>) => {
      const id = `row${rows.length + 1}`;
      rows.push({ id, data: { ...data } });
      return Promise.resolve(id);
    },
    '_store.updateRow': (_op: string, patch: RowPatch) => {
      const row = rows.find(({ id }) => id === patch.id);
      for (const { field, value } of patch.changes) {
        if (row !== undefined) {
          row.data[field] = value;
        }
      }
      return Promise.resolve(row !== undefined);
    },
  };
  return { rows, externs };
}
