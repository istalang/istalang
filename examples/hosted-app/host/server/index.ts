/**
 * The server: the authority on every view, holding the app's cases and every person's copy of a
 * view, as a `Transport` with no transport of its own (no HTTP, no compression, no counting), which
 * http/ serves and the scenario calls in-process.
 *
 * - One call at a time: what runs the program (a post, a call, a duty) waits for the one before it,
 *   since an activation's externs record into the state its end reads. `me` only reads it.
 * - Duties (duties.ts) run when asked (`runDue`), or as they fall due while `keepDuties` waits on
 *   the world's clock: a wait is called off and taken up again after each post, call or duty run,
 *   since any may have placed or closed what is due. Only a real clock is kept: a manual clock jumps
 *   to whatever it is waited until, so its owner sets it and asks for `runDue` instead.
 * - A person is resolved in the installation's directory on every call; an unknown one throws
 *   `UnknownPerson`. Pushes go only to a person who opened the view (wire.ts `Transport`); any other
 *   listen throws `NotOpened`.
 * - What the scenario inspects (the store, placed views, copies, rows) is exposed as it is, for
 *   reading.
 */

import { memoryStore } from 'istalang/store';
import type { CallState, Json, PersonId, Transport, ViewKey } from '../wire.ts';
import { deploy, type World } from '../world.ts';
import { deliverPushes } from './copies.ts';
import { type Core, type CoreState, copyOf, emptyState } from './core.ts';
import { call, post } from './door.ts';
import { nextDuty, runDue } from './duties.ts';
import { serverExterns } from './externs.ts';
import type { Directory, Installation } from './installation.ts';
import { me } from './me.ts';
import { rulesOf } from './rules.ts';

export interface Server extends Transport {
  readonly people: Directory;
  /** Starts `run` (an action's or a control's start key) over `arg` for `person`, in a new context. */
  readonly call: (person: PersonId, run: string, arg: Json) => Promise<CallState>;
  /** Runs every duty due by the world's clock: reminders, and schedules' runs. */
  readonly runDue: () => Promise<void>;
  /** Runs each duty as it falls due on the world's clock, until `stopped` aborts, if it ever does. */
  readonly keepDuties: (stopped?: AbortSignal) => Promise<void>;
  readonly store: Core['store'];
  readonly state: Pick<CoreState, 'placed' | 'copies' | 'rows'>;
}

/** A listen to a view the person hasn't opened. */
export class NotOpened extends Error {
  readonly person: PersonId;
  readonly view: ViewKey;

  constructor(person: PersonId, view: ViewKey) {
    super(`${person} hasn't opened ${view}.`);
    this.name = 'NotOpened';
    this.person = person;
    this.view = view;
  }
}

/** Runs each function it is given once the one before has settled. */
function serially(): <T>(f: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (f) => {
    const next = last.then(f, f);
    last = next.catch(() => undefined);
    return next;
  };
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

/** The server's state over a store of its own, its program deployed. */
export function createCore(world: World, installation: Installation): Core {
  const { people } = installation;
  const store = memoryStore();
  const state = emptyState();
  return {
    world,
    people,
    externs: serverExterns(world, state, installation),
    rules: rulesOf(world, installation),
    store,
    program: deploy(world, store),
    state,
    since: world.clock.now(),
  };
}

export function createServer(world: World, installation: Installation): Server {
  const core = createCore(world, installation);
  const { people } = installation;
  const serial = serially();
  const { state } = core;
  let rearm = new AbortController();
  /** Runs `f` in turn, then has a duty wait taken up again, as what `f` ran may change what is due. */
  const changing = <T>(f: () => Promise<T>): Promise<T> => serial(f).finally(() => rearm.abort());
  const runDueNow = () =>
    changing(async () => {
      await runDue(core);
      await deliverPushes(core);
    });
  return {
    people,
    store: core.store,
    state,
    post: (person, view, body) =>
      changing(async () => {
        const reply = await post(core, view, people.memberOf(person), body);
        await deliverPushes(core);
        return reply;
      }),
    listen: (person, view, onPush) => {
      people.memberOf(person);
      if (copyOf(core, view, person) === undefined) {
        throw new NotOpened(person, view);
      }
      const listeners = state.listeners.get(view) ?? new Set();
      listeners.add(onPush);
      state.listeners.set(view, listeners);
      return () => listeners.delete(onPush);
    },
    me: (person) => me(core, person),
    call: (person, run, arg) =>
      changing(async () => {
        const done = await call(core, people.memberOf(person), run, arg);
        await deliverPushes(core);
        return done.state;
      }),
    runDue: runDueNow,
    keepDuties: async (stopped = new AbortController().signal) => {
      while (!stopped.aborted) {
        rearm = new AbortController();
        const wake = AbortSignal.any([stopped, rearm.signal]);
        // biome-ignore lint/performance/noAwaitInLoops: each wait is for what the last run left next.
        const next = await serial(() => nextDuty(core));
        await (next === undefined ? abortOf(wake) : world.clock.until(next, wake));
        if (!stopped.aborted) {
          await runDueNow();
        }
      }
    },
  };
}
