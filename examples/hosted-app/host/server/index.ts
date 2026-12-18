/**
 * The server: the authority on every view, holding the app's cases and every person's copy of a
 * view, as a `Transport` with no transport of its own (no HTTP, no compression, no counting), which
 * http/ serves and the scenario calls in-process.
 *
 * - One call at a time: what runs the program (a post, a call) waits for the one before it, since
 *   an activation's externs record into the state its end reads. `me` only reads it.
 * - A person is resolved in the installation's directory on every call; an unknown one throws
 *   `UnknownPerson`.
 * - What the scenario inspects (the store, placed views, copies, rows) is exposed as it is, for
 *   reading.
 */

import { memoryStore } from 'istalang/store';
import type { Json, PersonId, Transport, ViewKey } from '../wire.ts';
import { deploy, type World } from '../world.ts';
import { deliverPushes } from './copies.ts';
import { type Core, type CoreState, emptyState } from './core.ts';
import { call, post } from './door.ts';
import { me } from './me.ts';
import type { Directory } from './people.ts';
import { rulesOf } from './rules.ts';

export interface Server extends Transport {
  readonly people: Directory;
  /** Starts `run` (an action's or a control's start key) over `arg` for `person`, in a new context. */
  readonly call: (person: PersonId, run: string, arg: Json) => Promise<string>;
  readonly store: Core['store'];
  readonly state: Pick<CoreState, 'placed' | 'copies' | 'rows'>;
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

/** The server's state over a store of its own, its program deployed. */
export function createCore(world: World, people: Directory): Core {
  const store = memoryStore();
  return {
    world,
    people,
    rules: rulesOf(world, people.members),
    store,
    program: deploy(world, store),
    state: emptyState(),
  };
}

export function createServer(world: World, people: Directory): Server {
  const core = createCore(world, people);
  const serial = serially();
  const { state } = core;
  return {
    people,
    store: core.store,
    state,
    post: (person, view, body) =>
      serial(async () => {
        const reply = await post(core, view, people.memberOf(person), body);
        await deliverPushes(core);
        return reply;
      }),
    listen: (person, view: ViewKey, onPush) => {
      people.memberOf(person);
      const listeners = state.listeners.get(view) ?? new Set();
      listeners.add(onPush);
      state.listeners.set(view, listeners);
      return () => listeners.delete(onPush);
    },
    me: (person) => me(core, person),
    call: (person, run, arg) =>
      serial(async () => {
        const done = await call(core, people.memberOf(person), run, arg);
        await deliverPushes(core);
        return done.state;
      }),
  };
}
