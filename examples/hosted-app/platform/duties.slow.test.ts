/**
 * The mock platform's duties on the leave app's build, its clock set by the test: a waiting approval
 * reminds the approvers after its wait and every day after, until it is answered; the yearly reset
 * runs once on Nowruz, as Tehran's wall clock reads it; and the duty loop waits on the clock for the
 * next of them. When each falls due is appkit's rule, which its own suite holds to every `When`
 * (appkit/duties.test.ista).
 */

import { type Clock, ManualClock } from 'istalang/clock';
import { beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { leaveBuild } from '../bridge/program/node.test-kit.ts';
import type { Build } from '../bridge/program/world.ts';
import { ali, hana, requestLeave, sara } from '../scenario/leave.test-kit.ts';
import { inProcess, type Setting, scenarioWorld } from '../scenario/scenario.ts';
import { visitorOf } from '../scenario/visitor.ts';

let build: Build;

beforeAll(async () => {
  build = await leaveBuild();
}, longTestTimeout);

const HOUR = 3_600_000n;
const DAY = 24n * HOUR;
/** When Sara asks for leave. */
const ASKED = BigInt(Date.parse('2026-12-18T10:00:00Z'));
/** Nowruz 2027 at midnight in Tehran (+03:30). */
const NOWRUZ = BigInt(Date.parse('2027-03-20T20:30:00Z'));

/** The leave app in the mock platform, in a world on `clock`. */
const settingOn = (clock: Clock): Setting => inProcess({ ...scenarioWorld(build), clock });

/** The leave app where Sara asked for leave at `ASKED`, on a clock the test sets. */
async function asked() {
  const clock = new ManualClock(ASKED);
  const setting = settingOn(clock);
  await requestLeave(setting);
  /** Sets the clock to `at` and runs every duty due. */
  const at = async (time: bigint) => {
    clock.set(time);
    await setting.platform.duties.runDue(setting.server);
  };
  return { ...setting, at };
}

const reminderTimes = async ({ platform }: Setting, person: string) =>
  (await platform.me(person)).notices.map(({ at, kind, title }) => `${kind} ${at} ${title}`);

describe('reminders of a waiting approval', () => {
  it('come to its audience after the wait, then every day, none early', {
    timeout: longTestTimeout,
  }, async () => {
    const setting = await asked();
    const { at } = setting;
    await at(ASKED + 2n * DAY - 1n);
    expect(await reminderTimes(setting, ali)).toEqual([]);
    await at(ASKED + 2n * DAY);
    expect(await reminderTimes(setting, ali)).toEqual([
      'reminder 2026-12-20T10:00:00.000Z Leave for Sara, 2 days',
    ]);
    // A clock that jumped raises each reminder due meanwhile, at its own time.
    await at(ASKED + 4n * DAY + HOUR);
    expect(await reminderTimes(setting, ali)).toEqual([
      'reminder 2026-12-20T10:00:00.000Z Leave for Sara, 2 days',
      'reminder 2026-12-21T10:00:00.000Z Leave for Sara, 2 days',
      'reminder 2026-12-22T10:00:00.000Z Leave for Sara, 2 days',
    ]);
    expect(await reminderTimes(setting, sara)).toEqual([]);
    expect(await reminderTimes(setting, hana)).toEqual([]);
  });

  it('stop once it is answered, and leave with it', { timeout: longTestTimeout }, async () => {
    const setting = await asked();
    const { world, server, platform, at } = setting;
    await at(ASKED + 2n * DAY);
    const [approval] = (await platform.me(ali)).inbox;
    const tab = visitorOf(world, server, platform.people.memberOf(ali));
    await tab.press(await tab.open(approval?.view ?? ''), 'Approve');
    tab.close();
    await at(ASKED + 9n * DAY);
    expect(await reminderTimes(setting, ali)).toEqual([]);
  });
});

describe('the yearly reset', () => {
  it('runs once when the clock passes Nowruz in Tehran, not before', {
    timeout: longTestTimeout,
  }, async () => {
    const clock = new ManualClock(ASKED);
    const { server, platform } = settingOn(clock);
    platform.rows.push({ id: 'row1', data: { person: sara, left: 3n } });
    const leftAt = async (time: bigint) => {
      clock.set(time);
      await platform.duties.runDue(server);
      return platform.rows[0]?.data.left;
    };
    expect(await leftAt(NOWRUZ - 1n)).toBe(3n);
    expect(await leftAt(NOWRUZ)).toBe(26n);
    const [row] = platform.rows;
    if (row !== undefined) {
      row.data.left = 5n;
    }
    expect(await leftAt(NOWRUZ + DAY)).toBe(5n);
  });
});

/** A clock the test moves, telling it what each wait on it waits for. */
function heldClock(start: bigint) {
  let now = start;
  const waits = new Set<{ readonly at: bigint; readonly resolve: () => void }>();
  let onWait: ((at: bigint) => void) | undefined;
  const clock: Clock = {
    now: () => now,
    until: (at, cancelled) => {
      const { promise, resolve } = Promise.withResolvers<void>();
      if (cancelled?.aborted === true) {
        resolve();
        return promise;
      }
      const wait = { at, resolve };
      waits.add(wait);
      cancelled?.addEventListener('abort', () => waits.delete(wait) && resolve(), { once: true });
      onWait?.(at);
      return promise;
    },
  };
  return {
    clock,
    /** The time the next wait on the clock waits for. */
    nextWait: () => {
      const { promise, resolve } = Promise.withResolvers<bigint>();
      onWait = resolve;
      return promise;
    },
    /** Gives `at` once a wait for it is made, from now on. */
    waitFor: (at: bigint) => {
      const { promise, resolve } = Promise.withResolvers<bigint>();
      onWait = (made) => made === at && resolve(made);
      return promise;
    },
    /** Moves the clock to `at`, settling every wait it reaches. */
    move: (at: bigint) => {
      now = at;
      for (const wait of waits) {
        if (wait.at <= at) {
          waits.delete(wait);
          wait.resolve();
        }
      }
    },
  };
}

describe('the duty loop', () => {
  it('waits for the earliest duty, runs it once the clock reaches it, then waits for the next', {
    timeout: longTestTimeout,
  }, async () => {
    const held = heldClock(ASKED);
    const setting = settingOn(held.clock);
    const { server, platform } = setting;
    await requestLeave(setting);
    const stop = new AbortController();
    const waited = held.nextWait();
    const kept = platform.duties.keep(server, stop.signal);
    expect(await waited).toBe(ASKED + 2n * DAY);
    const next = held.nextWait();
    held.move(ASKED + 2n * DAY);
    expect(await next).toBe(ASKED + 3n * DAY);
    expect((await platform.me(ali)).notices).toHaveLength(1);
    stop.abort();
    await kept;
  });

  it('takes up its wait again when a call places a duty or an answer closes one', {
    timeout: longTestTimeout,
  }, async () => {
    const held = heldClock(ASKED);
    const setting = settingOn(held.clock);
    const { world, server, platform } = setting;
    const stop = new AbortController();
    const idle = held.waitFor(NOWRUZ);
    const kept = platform.duties.keep(server, stop.signal);
    expect(await idle).toBe(NOWRUZ);
    // Only the yearly reset is due so far; Sara's request places a reminder due sooner.
    const reminding = held.waitFor(ASKED + 2n * DAY);
    await requestLeave(setting);
    expect(await reminding).toBe(ASKED + 2n * DAY);
    // Answering closes the view, and with it the reminders: the reset is the next due again.
    const [approval] = (await platform.me(ali)).inbox;
    const tab = visitorOf(world, server, platform.people.memberOf(ali));
    const reset = held.waitFor(NOWRUZ);
    await tab.press(await tab.open(approval?.view ?? ''), 'Approve');
    tab.close();
    expect(await reset).toBe(NOWRUZ);
    stop.abort();
    await kept;
  });
});
