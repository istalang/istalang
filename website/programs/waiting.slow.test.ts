/**
 * A program that waits days for a person waits in both kinds of host: a run that stays open, as
 * `ista run`'s does, and the shop's, which activates an instance and lets it go. In each its
 * deadline fires, days passing on fake timers, and in the shop's what a person says reaches it.
 *
 * An instance a host calls into stays for more calls once its function returned, so there it has ended
 * when nothing in it waits. How each ends is said by the open run and by the program's own tests.
 *
 * A wait that is a job passes the first and not the second: an activation doesn't end while a job
 * runs, so no timer of its instance fires (spec §17.3).
 */

import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { memoryStore } from 'ista/store';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { longTestTimeout } from '../../test/timeouts.ts';
import { build, built, type HostExterns, type HostModule, module } from './shop/shop.test-kit.ts';

const programs = import.meta.dirname;
const day = 86_400_000;

/** The functions a host calls, by key, with what it gives them. */
type Call = readonly [start: string, given: readonly unknown[]];

interface Waiting {
  /** The package, and the module of it that starts one. */
  readonly name: string;
  /** Its module, where it isn't `main.ista`. */
  readonly entry?: string;
  /** Its `main`, where the page shows none and it has a deadline to reach in an open run. */
  readonly main?: string;
  readonly begin: Call;
  /** What happens before the long wait. */
  readonly before?: readonly Call[];
  /** What a person says, which ends it. */
  readonly said: readonly Call[];
  /** How it ends when nobody says a thing, and after how many days. */
  readonly expires?: readonly [days: number, outcome: unknown];
  /** What `main` hears from its host before the long wait, by the key of the extern it asks. */
  readonly heard?: readonly [key: string, answers: readonly unknown[]];
  readonly externs: HostExterns;
}

const leave = { id: 'l1', employee: 'Sam', manager: 'Dana', days: 3 };
const typed = (key: string, value: string) => ['sam', { _type: 'Typed', key, value }];
const pressed = (person: string, label: string) => [person, { _type: 'Pressed', label }];
const filled = [typed('#0', 'Train'), typed('#1', '900'), pressed('sam', 'Send')];
const did = (given: readonly unknown[]): Call => [
  '/pkg/screen.did(String, /pkg/screen.Event)',
  given,
];
const ok = (value: unknown) => ({ _type: 'Ok', value });

const cases: readonly Waiting[] = [
  {
    name: 'approval',
    main: `from '/std/runtime' import * as runtime
from './leave' import *

ista async fn sams() -> Decision:
  await decide(LeaveRequest{id: "l1", employee: "Sam", manager: "Dana", days: 3})

live async fn main() -> Decision: await runtime.run("leave-l1") sams()
`,
    begin: ['/pkg/leave.decide(/pkg/leave.LeaveRequest)', [leave]],
    said: [['/pkg/leave.answer(/pkg/leave.Decision)', [{ _type: 'Approved', by: 'Dana' }]]],
    expires: [5, { _type: 'Expired' }],
    externs: {
      '/pkg/leave.showOnScreen(String, /pkg/leave.LeaveRequest)': () => null,
      '/pkg/leave.remind(String, String)': () => null,
    },
  },
  {
    name: 'landing',
    begin: [
      '/pkg/purchase.purchase(/pkg/purchase.Purchase)',
      [{ id: 'p1', item: 'laptop', amount: 900 }],
    ],
    said: [['/pkg/purchase.decide(/pkg/purchase.Verdict)', [{ role: 'cfo', ok: true }]]],
    expires: [5, 'expired'],
    heard: ['/pkg/main.nextVerdict()', []],
    externs: {
      '/pkg/purchase.askForReview(String, /pkg/purchase.Purchase)': () => null,
      '/pkg/purchase.chargeCard(String, Int)': () => ok('r1'),
    },
  },
  {
    name: 'expense',
    begin: ['/pkg/expense.claim(String, String)', ['sam', 'dana']],
    before: filled.map(did),
    said: [did(pressed('dana', 'Approve'))],
    expires: [2, 'too late'],
    heard: ['/pkg/main.nextAct()', filled],
    externs: {
      '/pkg/screen.draw(String, /std/prelude.Array</pkg/screen.Part>)': () => null,
      '/pkg/expense.pay(String, Int)': () => null,
    },
  },
  {
    name: 'agent',
    begin: ['/pkg/research.research(String)', ['Acme']],
    said: [
      ['/pkg/research.reviewed(/pkg/research.Review)', [{ approved: false, question: 'Q3?' }]],
      ['/pkg/research.reviewed(/pkg/research.Review)', [{ approved: true, question: '' }]],
    ],
    heard: ['/pkg/main.nextReview()', []],
    externs: {
      '/pkg/research.callModel(String, /pkg/research.Draft)': async (
        prompt: string,
        draft: { readonly text: string; readonly revision: bigint },
      ) => ({ text: `${draft.text}${prompt}`, revision: draft.revision + 1n }),
      '/pkg/research.searchFilings(String)': async () => '. 41%.',
      '/pkg/research.sendToAnalyst(/pkg/research.Draft)': () => null,
    },
  },
  {
    name: 'payment',
    entry: 'order.ista',
    begin: ['/pkg/order.fulfil(/pkg/order.Order)', [{ id: 'o1', items: ['lamp'], total: 129 }]],
    said: [['/pkg/order.packed(String)', ['box-1']]],
    externs: {
      '/pkg/order.reserveStock(String, /std/prelude.Array<String>)': () => ok(null),
      '/pkg/order.chargeCard(String, Int)': () => ok(null),
      '/pkg/order.bookCourier(String)': () => ok('label-1'),
      '/pkg/order.releaseStock(String)': () => null,
      '/pkg/order.refundCard(String)': () => null,
    },
  },
];

const never = new Promise(() => undefined);

/** What `main` hears of its host: each of `answers`, then nothing more. */
function hearing([key, answers]: NonNullable<Waiting['heard']>): HostExterns {
  const left = [...answers];
  return { [key]: async () => left.shift() ?? never };
}

const builtAs = (name: string) => `test/${name}`;

beforeAll(async () => {
  await Promise.all(
    cases.map(async ({ name, entry = 'main.ista', main }) => {
      const directory = mkdtempSync(join(tmpdir(), 'istalang-waiting-'));
      cpSync(join(programs, name), directory, { recursive: true });
      if (main !== undefined) {
        writeFileSync(join(directory, 'main.ista'), main);
      }
      await build(directory, entry, builtAs(name));
      rmSync(directory, { recursive: true });
    }),
  );
}, longTestTimeout);

const program = (name: string) => built(`builds/${builtAs(name)}.mjs`);

const externsOf = ({ externs, heard }: Waiting): HostExterns => ({
  ...externs,
  ...(heard === undefined ? {} : hearing(heard)),
});

/** One in the shop's host, asked in turn for what comes before its long wait. */
async function hosted(waiting: Waiting) {
  const { Host } = await module<HostModule>('host.mjs');
  const failed = vi.fn();
  const host = new Host({
    programs: [await program(waiting.name)],
    externs: externsOf(waiting),
    store: memoryStore(),
    report: { logs: () => undefined, frozen: failed, failed },
  });
  const call = (calls: readonly Call[]) =>
    Promise.all(calls.map((each) => host.call('one', ...each)));
  await host.begin('one', ...waiting.begin);
  await call(waiting.before ?? []);
  return { call, failed, waitingAt: () => host.where('one').waitingAt };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe.each(cases)('$name', (waiting) => {
  it('hears its person in a host that activates it', async () => {
    const { call, failed, waitingAt } = await hosted(waiting);
    await vi.advanceTimersByTimeAsync(day);
    expect(waitingAt()).not.toEqual([]);
    await call(waiting.said);
    expect(waitingAt()).toEqual([]);
    expect(failed).not.toHaveBeenCalled();
  });
});

const expiring = cases.flatMap(({ expires, ...waiting }) =>
  expires === undefined ? [] : [{ ...waiting, days: expires[0], outcome: expires[1] }],
);

describe.each(expiring)('$name, unanswered', ({ days, outcome, ...waiting }) => {
  it('expires in a host that activates it', async () => {
    const { failed, waitingAt } = await hosted(waiting);
    await vi.advanceTimersByTimeAsync(days * day - 1);
    expect(waitingAt()).not.toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(waitingAt()).toEqual([]);
    expect(failed).not.toHaveBeenCalled();
  });

  it('expires in a run that stays open', async () => {
    const run = (await program(waiting.name)).start({ externs: externsOf(waiting) });
    await vi.advanceTimersByTimeAsync(days * day);
    await expect(run).resolves.toMatchObject({
      kind: 'finished',
      encoded: { text: JSON.stringify(outcome) },
    });
  });
});
