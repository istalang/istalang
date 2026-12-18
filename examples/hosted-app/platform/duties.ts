/**
 * The mock platform's duties on the clock: reminding the audience of an Inbox view while it waits,
 * and starting a schedule's run at each of its occurrences.
 *
 * - What is kept is what happened: the reminders each view raised, when each schedule last ran.
 *   When the next of each falls due is derived from that by the app's rules (rules.ts) every time
 *   it is asked, never stored, so nothing has to be kept in step with a view placed or closed.
 * - Each duty runs at its own time, however late the clock reached it: a clock that jumped three
 *   days raises each reminder due in them, at its time. They run one at a time, earliest first, and
 *   what is due is asked again after each, since a run may place or close views.
 * - A schedule's occurrence runs in a context of its own, keyed by the occurrence, through the
 *   bridge's server: no person started it. It counts as run once started, so a run that breaks isn't
 *   started again and again.
 * - Kept duties wait on the world's clock, the wait taken up again whenever a view is placed or
 *   closed (`changed`), which changes what is due. Only a real clock is kept: a manual clock jumps
 *   to whatever it is waited until, so its owner sets it and asks for `runDue` instead.
 */

import { isoAt } from '../bridge/json.ts';
import type { World } from '../bridge/program/world.ts';
import type { Server } from '../bridge/server/index.ts';
import type { Rules } from './app/rules.ts';
import { appOf } from './app/slots.ts';
import type { Inbox } from './inbox.ts';

interface Duty {
  readonly at: bigint;
  readonly run: () => Promise<unknown>;
}

/** What the duties read, and what they keep: when each schedule last ran. */
interface Duties {
  readonly world: World;
  readonly rules: Rules;
  readonly inbox: Inbox;
  /** When the platform began: a schedule's first run is its first occurrence after it. */
  readonly since: bigint;
  readonly ranAt: Map<string, bigint>;
}

/** Settles once `signal` aborts. */
const abortOf = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    signal.addEventListener('abort', () => resolve(), { once: true });
  });

/** A reminder for each Inbox view waiting with a `remind`, at its next reminder's time, if any. */
const reminders = ({ rules, inbox }: Duties): Promise<Duty | undefined>[] =>
  [...inbox.shown.values()].map(async ({ place, placed, reminders: sent }) => {
    if (place._type !== 'Inbox' || place.remind === null || placed.closed) {
      return;
    }
    const at = await rules.remindAt(place.remind, placed.at, sent.length);
    return at === undefined ? undefined : { at, run: async () => sent.push(at) };
  });

/** Each schedule's run at its next occurrence, if it has one. */
const scheduleRuns = (duties: Duties, server: Server): Promise<Duty | undefined>[] =>
  Object.entries(appOf(duties.world.build).schedules).map(async ([name, { when, run }]) => {
    const at = await duties.rules.occursAfter(when, duties.ranAt.get(name) ?? duties.since);
    if (at === undefined) {
      return;
    }
    const time = isoAt(at);
    return {
      at,
      run: () => {
        duties.ranAt.set(name, at);
        return server.start(`schedule:${name}:${time}`, run, [time]);
      },
    };
  });

/** The duty falling due first, if any; of two due at once, the one asked of first. */
async function earliest(duties: Duties, server: Server): Promise<Duty | undefined> {
  const all = await Promise.all([...reminders(duties), ...scheduleRuns(duties, server)]);
  let first: Duty | undefined;
  for (const duty of all) {
    if (duty !== undefined && (first === undefined || duty.at < first.at)) {
      first = duty;
    }
  }
  return first;
}

/** Runs every duty due by the clock's time, earliest first, until none is. */
async function runDue(duties: Duties, server: Server): Promise<void> {
  for (;;) {
    // biome-ignore lint/performance/noAwaitInLoops: a duty run may change what is due next.
    const first = await earliest(duties, server);
    if (first === undefined || first.at > duties.world.clock.now()) {
      return;
    }
    await first.run();
  }
}

export function dutiesOf(world: World, rules: Rules, inbox: Inbox) {
  const duties: Duties = { world, rules, inbox, since: world.clock.now(), ranAt: new Map() };
  let rearm = new AbortController();
  return {
    runDue: (server: Server) => runDue(duties, server),
    /** Takes up a kept wait again: a view was placed or closed. */
    changed: () => rearm.abort(),
    /** Runs each duty as it falls due on the world's clock, until `stopped` aborts, if it ever does. */
    keep: async (server: Server, stopped = new AbortController().signal): Promise<void> => {
      while (!stopped.aborted) {
        rearm = new AbortController();
        const wake = AbortSignal.any([stopped, rearm.signal]);
        // biome-ignore lint/performance/noAwaitInLoops: each wait is for what the last run left next.
        const next = (await earliest(duties, server))?.at;
        await (next === undefined ? abortOf(wake) : world.clock.until(next, wake));
        if (!stopped.aborted) {
          await runDue(duties, server);
        }
      }
    },
  };
}
