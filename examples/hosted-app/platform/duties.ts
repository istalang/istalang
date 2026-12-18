/**
 * The server's duties on the clock: reminding the audience of an Inbox view while it waits, and
 * starting a schedule's run at each of its occurrences.
 *
 * - What is kept is what happened: the reminders each view raised, when each schedule last ran.
 *   When the next of each falls due is derived from that by the app's rules (rules.ts) every time
 *   it is asked, never stored, so nothing has to be kept in step with a view placed or closed.
 * - Each duty runs at its own time, however late the clock reached it: a clock that jumped three
 *   days raises each reminder due in them, at its time. They run one at a time, earliest first, and
 *   what is due is asked again after each, since a run may place or close views.
 * - A schedule's occurrence runs in a context of its own, keyed by the occurrence, with no person:
 *   what it places `Here` reaches nobody. It counts as run once started, so a run that breaks isn't
 *   started again and again.
 */

import { activate } from './copies.ts';
import { type Core, isoAt } from './core.ts';

interface Duty {
  readonly at: bigint;
  readonly run: () => Promise<void>;
}

/** A reminder for each Inbox view waiting with a `remind`, at its next reminder's time, if any. */
function reminders(core: Core): Promise<Duty | undefined>[] {
  const { state, rules } = core;
  return [...state.placed].flatMap(([view, placed]) => {
    const { place } = placed;
    if (place._type !== 'Inbox' || place.remind === null || state.closed.has(view)) {
      return [];
    }
    return [
      rules.remindAt(place.remind, placed.at, placed.reminders.length).then((at) =>
        at === undefined
          ? undefined
          : {
              at,
              run: () => {
                placed.reminders.push(at);
                return Promise.resolve();
              },
            },
      ),
    ];
  });
}

/** Each schedule's run at its next occurrence, if it has one. */
function scheduleRuns(core: Core): Promise<Duty | undefined>[] {
  const { state, rules, world } = core;
  return Object.entries(world.build.app.schedules).map(async ([name, { when, run }]) => {
    const at = await rules.occursAfter(when, state.ranAt.get(name) ?? core.since);
    if (at === undefined) {
      return;
    }
    return {
      at,
      run: async () => {
        state.ranAt.set(name, at);
        const time = isoAt(at);
        await activate(core, `schedule:${name}:${time}`, {
          start: run,
          args: [time],
          create: true,
        });
      },
    };
  });
}

/** Every duty the server has, each at the time it next falls due; one never falling is none. */
const duties = async (core: Core): Promise<Duty[]> =>
  (await Promise.all([...reminders(core), ...scheduleRuns(core)])).filter(
    (duty) => duty !== undefined,
  );

/** The duty of `all` falling due first, if any. */
const earliest = (all: readonly Duty[]): Duty | undefined =>
  all.reduce<Duty | undefined>(
    (first, duty) => (first === undefined || duty.at < first.at ? duty : first),
    undefined,
  );

/** When the earliest duty falls due, if any does. */
export const nextDuty = async (core: Core): Promise<bigint | undefined> =>
  earliest(await duties(core))?.at;

/** Runs every duty due by the clock's time, earliest first, until none is. */
export async function runDue(core: Core): Promise<void> {
  for (;;) {
    const now = core.world.clock.now();
    // biome-ignore lint/performance/noAwaitInLoops: a duty run may change what is due next.
    const first = earliest((await duties(core)).filter(({ at }) => at <= now));
    if (first === undefined) {
      return;
    }
    await first.run();
  }
}
