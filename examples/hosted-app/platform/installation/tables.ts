/**
 * A mock of the platform's table store (contract/tables.ista): rows in memory, a query matching the
 * rows whose fields have its conditions' JSON. A write's `op` names the row it inserts, so a job run
 * twice inserts once.
 */

import type { Clock } from 'istalang/clock';
import { encodeJson } from 'istalang/json';
import type { HostExterns } from '../../host/executor/externs.ts';

interface Row {
  readonly id: string;
  readonly table: string;
  readonly created: string;
  updated: string;
  readonly data: Record<string, unknown>;
}

interface Query {
  readonly table: string;
  readonly conds: readonly { readonly field: string; readonly value: unknown }[];
}

interface Patch {
  readonly table: string;
  readonly id: string;
  readonly changes: readonly { readonly field: string; readonly value: unknown }[];
}

export function tableStore(clock: Clock) {
  const rows: Row[] = [];
  const now = () => new Date(Number(clock.now())).toISOString();
  const matches = (row: Row, { table, conds }: Query) =>
    row.table === table &&
    conds.every(({ field, value }) => encodeJson(row.data[field]) === encodeJson(value));
  const externs: HostExterns = {
    '/lib/contract/tables.findRows(/lib/contract/tables.Query<R>, Int)': (
      query: Query,
      limit: bigint,
    ) =>
      Promise.resolve(
        rows
          .filter((row) => matches(row, query))
          .slice(0, Number(limit))
          .map(({ table, ...row }) => row),
      ),
    '/lib/contract/tables.insertRow(String, String, R)': (
      op: string,
      table: string,
      data: Record<string, unknown>,
    ) => {
      if (!rows.some((row) => row.id === op)) {
        rows.push({ id: op, table, created: now(), updated: now(), data: { ...data } });
      }
      return Promise.resolve(op);
    },
    '/lib/contract/tables.updateRow(String, /lib/contract/tables.Patch<R>)': (
      _op: string,
      patch: Patch,
    ) => {
      const row = rows.find(({ id, table }) => id === patch.id && table === patch.table);
      if (row !== undefined) {
        for (const { field, value } of patch.changes) {
          row.data[field] = value;
        }
        row.updated = now();
      }
      return Promise.resolve(row !== undefined);
    },
  };
  return { rows, externs };
}
