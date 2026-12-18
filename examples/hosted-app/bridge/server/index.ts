/**
 * The server: the app's contexts and every person's document of a view, as a `Transport` with no
 * transport of its own, which http/ serves and the scenario calls in-process. Who a person is and
 * what reaches them is the platform's (seam.ts), which it is given whole.
 *
 * - **One call at a time**: what runs the program (an open, a post's calls, a call, a start) waits
 *   for the one before it, since an activation's externs record into the state its end reads.
 * - **Opening** a view a person has no instance of spawns one, in the context that placed it or a
 *   page's own context, and keeps its document; every open gives the view's latest props with it.
 * - **A post** is applied only on the version it was made from (sync/document.ts); its calls then run
 *   for the person (calls.ts). Pushes it made reach their listeners once it is done, before it
 *   settles, outside the turn: a listener (a tab fed new props) may post in turn.
 * - Every call names a person the platform knows, or throws its `UnknownPerson`; a post or a listen
 *   to a document the person never opened throws `NotOpened`.
 */

import { memoryStore } from 'istalang/store';
import type { Json, Outcome, PersonId, ViewKey } from '../contract.ts';
import { deploy, type World } from '../program/world.ts';
import { type Platform, refused } from '../seam.ts';
import { serially } from '../serially.ts';
import { accepted, read } from '../sync/document.ts';
import type { Opened, Posted, PostReply, Refused, Transport } from '../wire.ts';
import { runCall, startAction } from './calls.ts';
import { activate, type Core, type Doc, emptyState, queue, serverExterns } from './running.ts';

export interface Server extends Transport {
  /** Starts the action `run` over `arg` for `person`, in a new context. */
  readonly call: (person: PersonId, run: string, arg: Json) => Promise<Outcome>;
  /** Starts `run` over `args` in the new context `ctx`, which no person started. */
  readonly start: (ctx: string, run: string, args: readonly Json[]) => Promise<Outcome>;
  readonly store: Core['store'];
  readonly state: Pick<Core['state'], 'placed' | 'docs'>;
}

/** A post or a listen to a document the person never opened. */
export class NotOpened extends Error {
  constructor(person: PersonId, view: ViewKey) {
    super(`${person} hasn't opened ${view}.`);
    this.name = 'NotOpened';
  }
}

const docOf = (core: Core, view: ViewKey, person: PersonId): Doc => {
  const doc = core.state.docs.get(view)?.get(person);
  if (doc === undefined) {
    throw new NotOpened(person, view);
  }
  return doc;
};

/** The person's instance of `view`, spawned by `start` unless they have one. */
async function instanceOf(
  core: Core,
  view: ViewKey,
  person: PersonId,
  spawn: () => Promise<readonly string[]>,
): Promise<Doc | undefined> {
  const kept = core.state.docs.get(view)?.get(person);
  if (kept !== undefined) {
    return kept;
  }
  const [instance] = await spawn();
  const snapshot = instance === undefined ? undefined : core.store.readSnapshot(instance);
  if (instance === undefined || snapshot === undefined) {
    return undefined;
  }
  const doc = { instance, version: 1, document: { snapshot: read(snapshot) as Json, drawing: {} } };
  const docs = core.state.docs.get(view) ?? new Map<PersonId, Doc>();
  core.state.docs.set(view, docs.set(person, doc));
  return doc;
}

async function open(core: Core, view: ViewKey, person: PersonId): Promise<Opened | Refused> {
  const { platform, world } = core;
  const viewer = platform.viewer(person);
  const placed = core.state.placed.get(view);
  let opening: { readonly props: Json; readonly spawn: () => Promise<readonly string[]> };
  if (placed === undefined) {
    const opens = await platform.opens(view, person);
    if ('why' in opens) {
      return opens;
    }
    const args = [viewer, opens.props];
    const spawn = async () =>
      (await activate(core, view, { start: opens.start, args, create: true })).spawned;
    opening = { props: opens.props, spawn };
  } else {
    if (!(await platform.reaches(view, person))) {
      return refused('not yours to open');
    }
    const args = [view, viewer];
    const spawn = async () =>
      (await activate(core, placed.ctx, { start: world.build.app.views.open, args })).spawned;
    opening = { props: placed.props, spawn };
  }
  const doc = await instanceOf(core, view, person, opening.spawn);
  return doc === undefined
    ? refused('the view is closed')
    : { _type: 'Opened', ...doc, props: opening.props };
}

/** A post by `person` to their document of `view`: applied on its base, then its calls run. */
async function post(
  core: Core,
  view: ViewKey,
  person: PersonId,
  posted: Posted,
): Promise<PostReply> {
  core.platform.viewer(person);
  const { base, patch, calls } = posted;
  const doc = docOf(core, view, person);
  const moved = accepted(doc, base, patch);
  if (moved === undefined) {
    return { _type: 'Stale', version: doc.version, document: doc.document };
  }
  core.state.docs.get(view)?.set(person, { ...doc, ...moved });
  const { version } = moved;
  queue(core.state, view, person, (seq) => ({ _type: 'Patch', seq, base, version, patch }));
  const results: { readonly id: string; readonly outcome: Outcome }[] = [];
  for (const call of calls) {
    // biome-ignore lint/performance/noAwaitInLoops: a view's calls run in the order it made them.
    results.push({ id: call.id, outcome: await runCall(core, person, call) });
  }
  return { _type: 'Accepted', version, seq: core.state.seq, results };
}

export function createServer(world: World, platform: Platform): Server {
  const store = memoryStore();
  const state = emptyState();
  const core: Core = {
    world,
    platform,
    externs: serverExterns(world, state, platform),
    store,
    program: deploy(world, store),
    state,
  };
  const serial = serially();
  /** Runs `f` in turn, then delivers what it pushed, before it settles. */
  const running = async <T>(f: () => Promise<T>): Promise<T> => {
    const done = await serial(f);
    for (const { view, person: to, push } of state.queued.splice(0)) {
      const listening = state.listeners.get(view) ?? new Map();
      const listeners = to === undefined ? [...listening.values()] : [listening.get(to) ?? []];
      for (const listener of listeners.flatMap((each) => [...each])) {
        // biome-ignore lint/performance/noAwaitInLoops: pushes reach listeners in the order made.
        await listener(push);
      }
    }
    return done;
  };
  return {
    store,
    state,
    open: (person, view) => running(() => open(core, view, person)),
    post: (person, view, posted) => running(() => post(core, view, person, posted)),
    listen: (person, view, onPush) => {
      platform.viewer(person);
      docOf(core, view, person);
      const listening = state.listeners.get(view) ?? new Map();
      const listeners = listening.get(person) ?? new Set();
      state.listeners.set(view, listening.set(person, listeners.add(onPush)));
      return () => listeners.delete(onPush);
    },
    call: (person, action, arg) => running(() => startAction(core, person, action, arg)),
    start: async (ctx, start, args) =>
      (await running(() => activate(core, ctx, { start, args, create: true }))).outcome,
  };
}
