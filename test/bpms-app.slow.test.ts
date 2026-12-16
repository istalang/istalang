/**
 * bpms-app's leave request as a host runs it (examples/bpms-app/WALKTHROUGH.md): the app built with
 * its interface (`ista build --interface --const app`), the host reading the wiring's start keys
 * from it, and the case driven through activations of its context against a stub host: the
 * server checks the start form, the case starts once however often it is submitted, files the
 * approver's item with the form's key, reminds while it waits, takes the first answer only, and
 * writes the balance, each effect keyed by its segment alike when the segment runs again.
 * Everything the host sees comes through its externs and the activations' answers, as a real
 * host's would.
 */

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ista } from '../src/cli/cli.test-kit.ts';
import { type InterfaceStart, interfaceFormat } from '../src/definition/formats/interface.ts';
import { builtProgram } from '../src/live/built-program.test-kit.ts';
import type { DeployedProgram } from '../src/runtime/host/entries/programs.ts';
import { testRuntime } from '../src/runtime/runtime.test-kit.ts';
import { type StubHost, stubHost } from './bpms-app.test-kit.ts';
import { longTestTimeout } from './timeouts.ts';

const leave = fileURLToPath(new URL('../examples/bpms-app/leave/', import.meta.url));

/** The constant naming the host's door into a case, which the build exports beside the wiring. */
const door = '/lib/bpms/inbox.door';

const hour = 3_600_000n;
const approveKey = /^\/pkg\/approve\.approve\(/u;
const runKey = /^\/pkg\/process\.run\(/u;

/** What the host reads of `/pkg/app.app`: each wired function as its start key. */
interface Wiring {
  readonly forms: { readonly approve: { readonly run: string } };
  readonly services: {
    readonly requestLeave: { readonly form: { readonly run: string }; readonly start: string };
  };
  readonly messages: { readonly cancel: { readonly run: string } };
  readonly actions: { readonly adjust: { readonly run: string } };
  readonly pages: { readonly myBalance: { readonly view: string } };
  readonly schedules: { readonly yearlyReset: { readonly run: string } };
}

interface Built {
  readonly program: DeployedProgram;
  readonly wiring: Wiring;
  /** The key of the library's door into a case, read from the interface. */
  readonly deliver: string;
  readonly starts: readonly InterfaceStart[];
  /** The keys of the host externs the interface lists, which the host binds. */
  readonly externs: readonly string[];
  readonly host: StubHost;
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
  const body = interfaceFormat.read(readFileSync(described, 'utf8'));
  const wiring = body.constants['/pkg/app.app']?.value as unknown as Wiring;
  const deliver = body.constants[door]?.value;
  if (typeof deliver !== 'string') {
    throw new Error(`The interface exports no ${door}.`);
  }
  const live = await builtProgram(text);
  built = () => {
    const host = stubHost();
    const program = testRuntime({ externs: host.externs }).runtime.deploy(live.compiled);
    return {
      program,
      wiring,
      deliver,
      host,
      starts: body.starts,
      externs: body.externs.map(({ key }) => key),
    };
  };
}, longTestTimeout);

afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

const viewer = { person: { id: 'p1', name: 'Sara' }, lang: 'en' };
const request = { from: '2026-12-20', days: 3n, reason: 'rest' };
const approval = {
  by: viewer.person,
  at: new Date(0).toISOString(),
  data: { decision: 'approve', comment: 'enjoy' },
};
/** An effect key of a segment of the case `case-1`: its name, then its sequence number. */
const caseEffect = /^case-1#\d+$/u;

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
    const { forms, services, messages, actions, pages, schedules } = wiring;
    const liveKeys = [forms.approve.run, services.requestLeave.form.run, pages.myBalance.view];
    const istaKeys = [
      services.requestLeave.start,
      messages.cancel.run,
      actions.adjust.run,
      schedules.yearlyReset.run,
    ];
    const marks = new Map(starts.map(({ key, mark }) => [key, mark]));
    expect([...liveKeys, ...istaKeys].map((key) => ({ key, mark: marks.get(key) }))).toEqual([
      ...liveKeys.map((key) => ({ key, mark: 'live' })),
      ...istaKeys.map((key) => ({ key, mark: 'ista' })),
    ]);
  });

  it('runs an action in a context of its own and a schedule once per occurrence', {
    timeout: longTestTimeout,
  }, async () => {
    const { program, wiring: w, host } = built();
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
    timeout: longTestTimeout,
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
    expect(host.stages).toEqual(['Waiting for the approver']);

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
    const delivered = await program.activate('case-1', {
      call: call('answer', deliver, [item?.key, approval]),
      now: 50n * hour,
    });
    expect(delivered.answers).toEqual(
      expect.arrayContaining([
        { call: 'answer', kind: 'returned', value: true },
        { call: 'start', kind: 'returned', value: 'approved' },
      ]),
    );
    expect(host.rows).toEqual([{ id: 'row1', data: { person: 'p1', left: 23n } }]);
    expect(host.stages).toEqual(['Waiting for the approver', 'Approved']);
    expect(host.closed).toEqual([item?.key]);

    const late = await program.activate('case-1', {
      call: call('late', deliver, [item?.key, approval]),
      now: 51n * hour,
    });
    expect(late.answers).toEqual([{ call: 'late', kind: 'returned', value: false }]);
  });

  it('sets the days left of a person who has a balance row, in the row, as an action and an approval both do', {
    timeout: longTestTimeout,
  }, async () => {
    const { program, wiring: w, deliver, host } = built();
    host.rows.push({ id: 'row0', data: { person: 'p1', left: 10n } });
    await program.activate('adjust-a', {
      call: call('a', w.actions.adjust.run, [viewer, { person: 'p1', left: 8n }], true),
    });
    expect(host.rows).toEqual([{ id: 'row0', data: { person: 'p1', left: 8n } }]);

    await program.activate('case-1', {
      call: call('start', w.services.requestLeave.start, [viewer, request], true),
      now: 0n,
    });
    await program.activate('case-1', {
      call: call('answer', deliver, [host.filed[0]?.key, approval]),
      now: hour,
    });
    expect(host.rows).toEqual([{ id: 'row0', data: { person: 'p1', left: 5n } }]);
  });

  it('keys every effect of a case by its segment, a segment run again keying it alike', {
    timeout: longTestTimeout,
  }, async () => {
    const approved = async (crashEveryAwait: boolean) => {
      const { program, wiring, deliver, host } = built();
      const start = call('start', wiring.services.requestLeave.start, [viewer, request], true);
      await program.activate('case-1', { call: { ...start, crashEveryAwait }, now: 0n });
      await program.activate('case-1', { now: 49n * hour });
      await program.activate('case-1', {
        call: call('answer', deliver, [host.filed[0]?.key, approval]),
        now: 50n * hour,
      });
      return host;
    };
    const plain = await approved(false);
    const rerun = await approved(true);
    expect(plain.effectKeys).toEqual([...new Set(plain.effectKeys)]);
    expect(plain.effectKeys).toEqual(plain.effectKeys.map(() => expect.stringMatching(caseEffect)));
    expect(rerun.effectKeys.length).toBeGreaterThan(plain.effectKeys.length);
    expect(new Set(rerun.effectKeys)).toEqual(new Set(plain.effectKeys));
    const stateOf = ({ externs, effectKeys, ...state }: StubHost) => state;
    expect(stateOf(rerun)).toEqual(stateOf(plain));
  });

  it('ends a case its requester cancels, withdrawing the item', {
    timeout: longTestTimeout,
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
