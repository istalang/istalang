/**
 * The server: the authority on every view, holding the app's contexts and every person's copy of a
 * view, as a `Transport` with no transport of its own (no HTTP, no compression, no counting), which
 * http/ serves and the scenario calls in-process. Who a person is and what reaches them is the
 * platform's (seam.ts), which it is given whole.
 *
 * - One call at a time: what runs the program (a post, a call, a start) waits for the one before it,
 *   since an activation's externs record into the state its end reads.
 * - Every call names a person the platform knows, or throws its `UnknownPerson`. Pushes go only to
 *   a person who opened the view (wire.ts `Transport`); any other listen throws `NotOpened`.
 * - What a test or the scenario inspects (the store, placed views, copies) is exposed as it is, for
 *   reading.
 */

import { memoryStore } from 'istalang/store';
import { deploy, type World } from '../program/world.ts';
import type { Platform } from '../seam.ts';
import { serially } from '../serially.ts';
import type { CallState, Json, PersonId, Transport, ViewKey } from '../wire.ts';
import { activate, deliverPushes } from './copies.ts';
import { type Core, copyOf, emptyState, type ServerState, viewExterns } from './core.ts';
import { call, post } from './door.ts';

export interface Server extends Transport {
  /** Starts `run` (an action's or a control's start key) over `arg` for `person`, in a new context. */
  readonly call: (person: PersonId, run: string, arg: Json) => Promise<CallState>;
  /** Starts `run` over `args` in the new context `ctx`, which no person started. */
  readonly start: (ctx: string, run: string, args: readonly Json[]) => Promise<CallState>;
  readonly store: Core['store'];
  readonly state: Pick<ServerState, 'placed' | 'copies'>;
}

/** A listen to a view the person hasn't opened. */
export class NotOpened extends Error {
  constructor(person: PersonId, view: ViewKey) {
    super(`${person} hasn't opened ${view}.`);
    this.name = 'NotOpened';
  }
}

/** Throws the platform's `UnknownPerson` for a person it doesn't know. */
const knownTo = (platform: Platform, person: PersonId): void => {
  platform.viewer(person);
};

export function createServer(world: World, platform: Platform): Server {
  const store = memoryStore();
  const state = emptyState();
  const core: Core = {
    world,
    platform,
    externs: { ...viewExterns(world, state), ...platform.externs },
    store,
    program: deploy(world, store),
    state,
  };
  const serial = serially();
  /** Runs `f` in turn, then delivers what it pushed. */
  const running = <T>(f: () => Promise<T>): Promise<T> =>
    serial(async () => {
      const done = await f();
      await deliverPushes(core);
      return done;
    });
  return {
    store,
    state,
    post: (person, view, body) =>
      running(() => {
        knownTo(platform, person);
        return post(core, view, person, body);
      }),
    listen: (person, view, onPush) => {
      knownTo(platform, person);
      if (copyOf(core, view, person) === undefined) {
        throw new NotOpened(person, view);
      }
      const listeners = state.listeners.get(view) ?? new Set();
      listeners.add(onPush);
      state.listeners.set(view, listeners);
      return () => listeners.delete(onPush);
    },
    call: (person, run, arg) => running(async () => (await call(core, person, run, arg)).state),
    start: (ctx, run, args) =>
      running(async () => (await activate(core, ctx, { start: run, args, create: true })).state),
  };
}
