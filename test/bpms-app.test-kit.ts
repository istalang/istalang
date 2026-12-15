/**
 * A stub host for bpms-app's leave request (bpms-app.slow.test.ts): every extern the app's interface
 * lists, bound over in-memory tables, applying each store op once per its op key and each segment
 * effect once per its extern and effect key, as a host keeping its writes does.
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

/** An extern as the host binds it, any arguments first, the `HostCall` last. */
type Extern = (...arguments_: never[]) => unknown;

/**
 * A host's state, kept by its externs: rows, filed items, closed items, stages and notices, and
 * the effect key of every call a segment makes, a segment run again calling with its keys again.
 */
export interface StubHost {
  readonly externs: HostExterns;
  readonly rows: Row[];
  readonly filed: Filed[];
  readonly closed: string[];
  readonly stages: string[];
  readonly notices: string[];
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
  /**
   * `extern` applied once per effect key, as a host keeping its effects does: a call made again
   * under its key gives what the first gave. HostCall's contract keys by the extern too.
   */
  const keyed =
    (extern: string, apply: Extern) =>
    (...call: readonly unknown[]) => {
      const { effect } = call.at(-1) as HostCall;
      if (effect === undefined) {
        throw new Error(`${extern} was called with no effect key`);
      }
      host.effectKeys.push(effect);
      return once(`${extern} ${effect}`, () => apply(...(call as never[])));
    };
  /** The externs a case's segments call for their effects. */
  const effects: Record<string, Extern> = {
    '/lib/bpms/cases.stage(String, /std/prelude.Map<String, String>)': (title: string) => {
      host.stages.push(title);
      return null;
    },
    '/lib/bpms/notify.send(/lib/bpms/inbox.Audience, String)': (
      ...[, text]: readonly [unknown, string]
    ) => {
      host.notices.push(text);
      return null;
    },
    '/lib/bpms/inbox._file(String, /lib/bpms/inbox.Audience, String, /std/json.Json, String, /std/prelude.Optional</std/time.Time>)':
      (...[key, , form, , title]: readonly [string, unknown, string, unknown, string]) => {
        host.filed.push({ key, form, title });
        return key;
      },
    '/lib/bpms/inbox.dispose(/lib/bpms/inbox._Item)': (item: string) => {
      host.closed.push(item);
      return null;
    },
  };
  const matches = (row: Row, conds: readonly { field: string; value: unknown }[]) =>
    conds.every(({ field, value }) => row.data[field] === value);
  const at = new Date(0).toISOString();
  const browserOnly = () => {
    throw new Error('A form is served in the browser only.');
  };
  Object.assign(
    host.externs,
    Object.fromEntries(
      Object.entries(effects).map(([extern, apply]) => [extern, keyed(extern, apply)]),
    ),
    {
      '/lib/forms/form-builder/forms/form.show(/lib/forms/form-builder/forms/tree.Node, /std/json.Json)':
        browserOnly,
      '/lib/forms/form-builder/forms/form.nextEvent()': browserOnly,
      '/pkg/balances.balances': () => ({ _key: 'balances' }),
      '/pkg/roles.approvers': () => ({ _key: 'approvers' }),
      '/pkg/settings.settings': () => ({ yearlyDays: 26n, remindAfter: 'PT48H' }),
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
    } satisfies HostExterns,
  );
  return host;
}
