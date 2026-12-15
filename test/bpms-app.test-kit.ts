/**
 * A stub host for bpms-app's leave request (bpms-app.test.ts): every extern the app's interface
 * lists, bound over in-memory tables, applying each store op and each segment effect once per key,
 * as a host keeping its writes does.
 */

import type { HostCall, HostExterns } from '../src/runtime/host/boundary/host-natives.ts';

interface Row {
  readonly id: string;
  readonly data: Record<string, unknown>;
}

interface Filed {
  readonly key: string;
  readonly form: string;
  readonly title: string;
}

/** A stage or notice, applied once per effect key. */
interface Effect {
  readonly text: string;
  readonly effect: string;
}

/**
 * A host's state, kept by its externs: rows, filed items, stages, notices and closed items, and
 * the effect key of every stage and notice call, a segment run again calling with its key again.
 */
export interface StubHost {
  readonly externs: HostExterns;
  readonly rows: Row[];
  readonly filed: Filed[];
  readonly closed: string[];
  readonly stages: Effect[];
  readonly notices: Effect[];
  readonly effectKeys: string[];
}

/** A host binding every extern the interface lists, its table held in memory. */
export function stubHost(): StubHost {
  const host: StubHost = {
    rows: [],
    filed: [],
    closed: [],
    stages: [],
    notices: [],
    effectKeys: [],
    externs: {},
  };
  /** What each op or effect key applied, so a call made again under its key applies nothing. */
  const applied = new Map<string, unknown>();
  const once = <T>(key: string, apply: () => T): T => {
    if (!applied.has(key)) {
      applied.set(key, apply());
    }
    return applied.get(key) as T;
  };
  /** Applies a segment's effect once per its key, as a host keeping its effects does. */
  const effectOnce = (into: Effect[], text: string, { effect }: HostCall) => {
    if (effect === undefined) {
      throw new Error(`"${text}" came with no effect key`);
    }
    host.effectKeys.push(effect);
    once(effect, () => into.push({ text, effect }));
    return null;
  };
  const matches = (row: Row, conds: readonly { field: string; value: unknown }[]) =>
    conds.every(({ field, value }) => row.data[field] === value);
  const at = new Date(0).toISOString();
  const browserOnly = () => {
    throw new Error('A form is served in the browser only.');
  };
  Object.assign(host.externs, {
    '/lib/forms/form-builder/forms/form.show(/lib/forms/form-builder/forms/tree.Node, /std/json.Json)':
      browserOnly,
    '/lib/forms/form-builder/forms/form.nextEvent()': browserOnly,
    '/pkg/balances.balances': () => ({ _key: 'balances' }),
    '/pkg/roles.approvers': () => ({ _key: 'approvers' }),
    '/pkg/settings.settings': () => ({ yearlyDays: 26n, remindAfter: 'PT48H' }),
    '/lib/bpms/cases._stage(String, /std/prelude.Map<String, String>)': (
      title: string,
      ...[, made]: readonly [unknown, HostCall]
    ) => effectOnce(host.stages, title, made),
    '/lib/bpms/notify._send(/lib/bpms/inbox.Audience, String)': (
      ...[, text, made]: readonly [unknown, string, HostCall]
    ) => effectOnce(host.notices, text, made),
    '/lib/bpms/inbox._file(String, /lib/bpms/inbox.Audience, String, /std/json.Json, String, /std/prelude.Optional</std/time.Time>)':
      (...[key, , form, , title]: readonly [string, unknown, string, unknown, string]) => {
        host.filed.push({ key, form, title });
        return key;
      },
    '/lib/bpms/inbox.dispose(/lib/bpms/inbox._Item)': (item: string) => {
      host.closed.push(item);
      return null;
    },
    '/lib/bpms/_store.findRows(/lib/bpms/data.Query<R>, Int)': (query: {
      conds: { field: string; value: unknown }[];
    }) =>
      Promise.resolve(
        host.rows
          .filter((row) => matches(row, query.conds))
          .map((row) => ({ id: row.id, created: at, updated: at, data: row.data })),
      ),
    '/lib/bpms/_store.insertRow(String, String, R)': (
      ...[op, , data]: readonly [string, string, Record<string, unknown>]
    ) =>
      Promise.resolve(
        once(op, () => {
          const id = `row${host.rows.length + 1}`;
          host.rows.push({ id, data: { ...data } });
          return id;
        }),
      ),
    '/lib/bpms/_store.updateRow(String, /lib/bpms/data.Patch<R>)': (
      op: string,
      patch: { id: string; changes: { field: string; value: unknown }[] },
    ) =>
      Promise.resolve(
        once(op, () => {
          const row = host.rows.find(({ id }) => id === patch.id);
          for (const { field, value } of patch.changes) {
            if (row !== undefined) {
              row.data[field] = value;
            }
          }
          return row !== undefined;
        }),
      ),
  } satisfies HostExterns);
  return host;
}
