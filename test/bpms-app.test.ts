/**
 * bpms-app's leave request as a host runs it (examples/bpms-app/WALKTHROUGH.md): the app built with
 * its interface (`ista build --interface --const app`), the host reading the wiring's start keys
 * from it, and the case driven through activations of its context against a stub host: the
 * server checks the start form, the case starts once however often it is submitted, files the
 * approver's item with the form's key, reminds while it waits, takes the first answer only, and
 * writes the balance. Everything the host sees comes through its externs and the activations'
 * answers, as a real host's would.
 */

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ista } from '../src/cli/cli.test-kit.ts';
import { builtProgram } from '../src/live/built-program.test-kit.ts';
import type { HostCall, HostExterns } from '../src/runtime/host/boundary/host-natives.ts';
import type { DeployedProgram } from '../src/runtime/host/entries/programs.ts';
import { testRuntime } from '../src/runtime/runtime.test-kit.ts';
import { slowTestTimeout } from './timeouts.ts';

const leave = fileURLToPath(new URL('../examples/bpms-app/leave/', import.meta.url));

/** The constant naming the host's door into a case, which the build exports beside the wiring. */
const door = '/lib/bpms/inbox.door';

const hour = 3_600_000n;
const approveKey = /^\/pkg\/approve\.approve\(/u;
const runKey = /^\/pkg\/process\.run\(/u;

interface Wiring {
  readonly forms: { readonly approve: { readonly run: string } };
  readonly services: {
    readonly requestLeave: { readonly form: { readonly run: string }; readonly start: string };
  };
  readonly messages: { readonly cancel: { readonly run: string } };
}

/** One start the interface lists: its key, where it runs and whether it is ista or live. */
interface ListedStart {
  readonly key: string;
  readonly mark: string;
  readonly runs?: string;
}

interface Built {
  readonly program: DeployedProgram;
  readonly wiring: Wiring;
  /** The key of the library's door into a case, read from the interface. */
  readonly deliver: string;
  readonly starts: readonly ListedStart[];
  /** The keys of the host externs the interface lists, which the host binds. */
  readonly externs: readonly string[];
  readonly host: StubHost;
}

interface Row {
  readonly id: string;
  readonly data: Record<string, unknown>;
}

interface Filed {
  readonly key: string;
  readonly form: string;
  readonly title: string;
}

/** A host's state, kept by its externs: rows, filed items, stages, notices and closed items. */
interface StubHost {
  readonly externs: HostExterns;
  readonly rows: Row[];
  readonly filed: Filed[];
  readonly closed: string[];
  readonly stages: { readonly title: string; readonly effect: string | undefined }[];
  readonly notices: string[];
}

/** A host binding every extern the interface lists, its table held in memory. */
function stubHost(): StubHost {
  const host: StubHost = { rows: [], filed: [], closed: [], stages: [], notices: [], externs: {} };
  const appliedOps = new Map<string, unknown>();
  const once = <T>(op: string, apply: () => T): T => {
    if (!appliedOps.has(op)) {
      appliedOps.set(op, apply());
    }
    return appliedOps.get(op) as T;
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
    ) => {
      host.stages.push({ title, effect: made.effect });
      return null;
    },
    '/lib/bpms/notify._send(/lib/bpms/inbox.Audience, String)': (_to: unknown, text: string) => {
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

let built: () => Built;
const folder = mkdtempSync(join(tmpdir(), 'bpms-app-'));

beforeAll(async () => {
  const module = join(folder, 'leave.mjs');
  const described = join(folder, 'leave.json');
  const run = await ista(
    leave,
    'build',
    'app.ista',
    '--out',
    module,
    '--interface',
    described,
    '--const',
    'app',
    '--const',
    door,
  );
  if (run.code !== 0) {
    throw new Error(`ista build failed: ${run.err}`);
  }
  const text = readFileSync(module, 'utf8');
  const { body } = JSON.parse(readFileSync(described, 'utf8')) as {
    body: {
      constants: { '/pkg/app.app': { value: Wiring }; [door]: { value: string } };
      starts: ListedStart[];
      externs: { key: string }[];
    };
  };
  const wiring = body.constants['/pkg/app.app'].value;
  const live = await builtProgram(text);
  built = () => {
    const host = stubHost();
    const program = testRuntime({ externs: host.externs }).runtime.deploy(live.compiled);
    return {
      program,
      wiring,
      deliver: body.constants[door].value,
      host,
      starts: body.starts,
      externs: body.externs.map(({ key }) => key),
    };
  };
}, slowTestTimeout);

afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

const viewer = { person: { id: 'p1', name: 'Sara' }, lang: 'en' };
const request = { from: '2026-12-20', days: 3n, reason: 'rest' };

/** The host's call of `start` into a case with `given`, made if new when `create` says. */
const call = (id: string, start: string, given: readonly unknown[], create = false) => ({
  id,
  start,
  arguments: given,
  create,
});

describe('a host running bpms-app', () => {
  it('binds exactly the host externs the interface lists', () => {
    const { host, externs } = built();
    expect(new Set(Object.keys(host.externs))).toEqual(new Set(externs));
  });

  it('reads every wired function as a start key the build kept', () => {
    const { wiring } = built();
    expect(wiring.forms.approve.run).toMatch(approveKey);
    expect(wiring.services.requestLeave.start).toMatch(runKey);
    expect(wiring.messages.cancel.run).toBe('/pkg/process.cancel(/lib/bpms/people.Viewer, String)');
  });

  it('lists every function the wiring holds as a start of its kind', () => {
    const { wiring, starts } = built();
    const keysOf = (value: unknown): string[] => {
      if (typeof value === 'string') {
        return value.startsWith('/') ? [value] : [];
      }
      return typeof value === 'object' && value !== null
        ? Object.values(value).flatMap(keysOf)
        : [];
    };
    const { cron: _cron, who: _who, ...rest } = wiring as unknown as Record<string, unknown>;
    const wired = keysOf(rest);
    expect(wired).toHaveLength(7);
    const listed = new Map(starts.map((start) => [start.key, start]));
    expect(wired.filter((key) => !listed.has(key))).toEqual([]);
    const marks = (names: readonly string[]) =>
      names.map((name) => ({ key: name, mark: listed.get(name)?.mark }));
    const w = wiring as unknown as {
      forms: { approve: { run: string } };
      services: { requestLeave: { form: { run: string }; start: string } };
      pages: { myBalance: { view: string } };
      actions: { adjust: { run: string } };
      schedules: { yearlyReset: { run: string } };
    };
    expect(
      marks([w.forms.approve.run, w.services.requestLeave.form.run, w.pages.myBalance.view]),
    ).toEqual(
      [w.forms.approve.run, w.services.requestLeave.form.run, w.pages.myBalance.view].map(
        (key) => ({ key, mark: 'live' }),
      ),
    );
    expect(
      marks([w.services.requestLeave.start, w.actions.adjust.run, w.schedules.yearlyReset.run]),
    ).toEqual(
      [w.services.requestLeave.start, w.actions.adjust.run, w.schedules.yearlyReset.run].map(
        (key) => ({ key, mark: 'ista' }),
      ),
    );
  });

  it('runs an action in a context of its own and a schedule once per occurrence', {
    timeout: slowTestTimeout,
  }, async () => {
    const { program, wiring, host } = built();
    const w = wiring as unknown as {
      actions: { adjust: { run: string } };
      schedules: { yearlyReset: { run: string } };
    };
    const set = (id: string, left: bigint) =>
      program.activate(`adjust-${id}`, {
        call: call(id, w.actions.adjust.run, [viewer, { person: 'p1', left }], true),
      });
    expect((await set('a', 5n)).answers).toEqual([
      { call: 'a', kind: 'returned', value: { _type: 'Ok', value: 5n } },
    ]);
    expect((await set('b', -1n)).answers).toEqual([
      {
        call: 'b',
        kind: 'returned',
        value: { _type: 'Err', error: "Days left can't be negative" },
      },
    ]);
    expect(host.rows).toEqual([{ id: 'row1', data: { person: 'p1', left: 5n } }]);

    const reset = (id: string) =>
      program.activate('occurrence-1', {
        call: call(id, w.schedules.yearlyReset.run, [new Date(0).toISOString()], true),
      });
    const first = await reset('r1');
    const again = await reset('r2');
    expect(first.answers).toEqual([{ call: 'r1', kind: 'returned', value: 1n }]);
    expect(again.answers).toEqual([{ call: 'r2', kind: 'returned', value: 0n }]);
    expect(host.rows[0]?.data.left).toBe(26n);
  });

  it('starts a case once, files the approver item, reminds, takes the first answer and writes the balance', {
    timeout: slowTestTimeout,
  }, async () => {
    const { program, wiring, deliver, host } = built();
    const { start } = wiring.services.requestLeave;
    const started = await program.activate('case-1', {
      call: call('start', start, [viewer, request], true),
      now: 0n,
    });
    expect(started.answers).toEqual([]);
    expect(started.waitingAt).toContainEqual(expect.objectContaining({ waypoint: 'approval' }));
    expect(host.filed).toEqual([
      { key: expect.any(String), form: wiring.forms.approve.run, title: 'Leave for Sara, 3 days' },
    ]);
    expect(host.stages).toEqual([
      { title: 'Waiting for the approver', effect: expect.stringContaining('case-1') },
    ]);

    const again = await program.activate('case-1', {
      call: call('start-again', start, [viewer, request], true),
      now: 0n,
    });
    expect(again.answers).toEqual([
      { call: 'start-again', kind: 'returned', value: 'started already' },
    ]);
    expect(host.filed).toHaveLength(1);

    await program.activate('case-1', { now: 49n * hour });
    expect(host.notices).toEqual(["Sara's leave is waiting for your decision"]);

    const [item] = host.filed;
    const answer = {
      by: viewer.person,
      at: new Date(0).toISOString(),
      data: { decision: 'approve', comment: 'enjoy' },
    };
    const delivered = await program.activate('case-1', {
      call: call('answer', deliver, [item?.key, answer]),
      now: 50n * hour,
    });
    expect(delivered.answers).toEqual(
      expect.arrayContaining([
        { call: 'answer', kind: 'returned', value: true },
        { call: 'start', kind: 'returned', value: 'approved' },
      ]),
    );
    expect(host.rows).toEqual([{ id: 'row1', data: { person: 'p1', left: 23n } }]);
    expect(host.stages.map(({ title }) => title)).toEqual(['Waiting for the approver', 'Approved']);
    expect(host.closed).toEqual([item?.key]);

    const late = await program.activate('case-1', {
      call: call('late', deliver, [item?.key, answer]),
      now: 51n * hour,
    });
    expect(late.answers).toEqual([{ call: 'late', kind: 'returned', value: false }]);
  });

  it('ends a case its requester cancels, withdrawing the item', {
    timeout: slowTestTimeout,
  }, async () => {
    const { program, wiring, host } = built();
    await program.activate('case-2', {
      call: call('start', wiring.services.requestLeave.start, [viewer, request], true),
      now: 0n,
    });
    const cancelled = await program.activate('case-2', {
      call: call('cancel', wiring.messages.cancel.run, [viewer, 'plans changed']),
      now: hour,
    });
    expect(cancelled.answers).toEqual(
      expect.arrayContaining([
        { call: 'cancel', kind: 'returned', value: null },
        { call: 'start', kind: 'returned', value: 'cancelled' },
      ]),
    );
    expect(host.closed).toEqual([host.filed[0]?.key]);
    expect(host.rows).toEqual([]);
  });
});
