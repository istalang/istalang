/**
 * The server: the app's contexts and every person's document of a view, as a `Transport` with no
 * transport of its own, which http/ serves and the scenario calls in-process. Who a person is and
 * what reaches them is the platform's (seam.ts), which it is given whole.
 *
 * - **One call at a time**: what runs the program (an open, a post's calls, a call, a start) waits
 *   for the one before it, since an activation's externs record into the state its end reads.
 * - **Opening** is one path for every view: a page is run first in its own context, which places its
 *   view; then the person's instance of the placed view is spawned in the placing context unless they
 *   have one, and its document kept. Every open gives the view's latest props with it.
 * - **A post** is applied only on the version it was made from (sync/document.ts); its calls then run
 *   for the person (calls.ts). Pushes it made reach their listeners once it is done, before it
 *   settles, outside the turn: a listener (a tab fed new props) may post in turn.
 * - **`call`** starts a slot as a view's `Call.Start` does, its `who` checked: one way in.
 * - Every call names a person the platform knows, or throws its `UnknownPerson`; a post or a listen
 *   to a document the person never opened throws `NotOpened`; a post of no `Posted` shape throws
 *   `Malformed` before anything of it is applied: what a tab sends is checked, never trusted.
 */

import { decodeJson } from 'istalang/json';
import { memoryStore } from 'istalang/store';
import type { Json, Outcome, PersonId, ViewKey } from '../contract.ts';
import { deploy, type World } from '../program/world.ts';
import { type Platform, refused } from '../seam.ts';
import { serially } from '../serially.ts';
import { accepted } from '../sync/document.ts';
import type { Opened, Posted, PostReply, Refused, Transport } from '../wire.ts';
import { runCall } from './calls.ts';
import { postedOf } from './posted.ts';
import { activate, type Core, type Doc, emptyState, serverExterns } from './running.ts';

export interface Server extends Transport {
  /** Starts the slot `run` over `arg` for `person`, as a view's `Call.Start` does (calls.ts). */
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

/**
 * Opens `view` for `person`: a page the platform opens is run first (its context placing its view
 * the first time, giving it this visit's props after); then, as for any view placed, the person's
 * instance is spawned in the placing context unless they have one.
 */
async function open(core: Core, view: ViewKey, person: PersonId): Promise<Opened | Refused> {
  const { platform, state } = core;
  const viewer = platform.viewer(person);
  const opens = await platform.opens(view, person);
  if (opens?._type === 'Refused') {
    return opens;
  }
  if (opens?._type === 'Opening') {
    const args = [viewer, opens.props];
    const create = core.store.readSnapshot(view) === undefined;
    await activate(core, view, { start: opens.start, args, create });
  } else if (!(await platform.reaches(view, person))) {
    return refused('Not yours to open');
  }
  const placed = state.placed.get(view);
  const kept = state.docs.get(view)?.get(person);
  if (placed === undefined || (kept === undefined && placed.released)) {
    return refused('The view is closed');
  }
  const doc = kept ?? (await spawned(core, view, person, placed.ctx));
  return { _type: 'Opened', ...doc, props: placed.props };
}

/** The person's instance of `view`, spawned in the context `ctx` that placed it, and its document. */
async function spawned(core: Core, view: ViewKey, person: PersonId, ctx: string): Promise<Doc> {
  const args = [view, core.platform.viewer(person)];
  const {
    spawned: [instance],
  } = await activate(core, ctx, { start: core.world.build.app.views.open, args });
  const snapshot = instance === undefined ? undefined : core.store.readSnapshot(instance);
  if (instance === undefined || snapshot === undefined) {
    throw new Error(`Opening ${view} spawned no instance.`);
  }
  const doc = {
    instance,
    version: 1,
    document: { snapshot: decodeJson(snapshot) as Json, drawing: {} },
  };
  const docs = core.state.docs.get(view) ?? new Map<PersonId, Doc>();
  core.state.docs.set(view, docs.set(person, doc));
  return doc;
}

/** A post by `person` to their document of `view`: applied on its base, then its calls run. */
async function post(
  core: Core,
  view: ViewKey,
  person: PersonId,
  posted: Posted,
): Promise<PostReply> {
  core.platform.viewer(person);
  const { base, patch, calls } = postedOf(posted);
  const doc = docOf(core, view, person);
  const moved = accepted(doc, base, patch);
  if (moved === undefined) {
    return { _type: 'Stale', version: doc.version, document: doc.document };
  }
  core.state.docs.get(view)?.set(person, { ...doc, ...moved });
  const { version } = moved;
  core.state.queued.push({ view, person, push: { _type: 'Patch', base, version, patch } });
  const results: { readonly id: string; readonly outcome: Outcome }[] = [];
  for (const call of calls) {
    // biome-ignore lint/performance/noAwaitInLoops: a view's calls run in the order it made them.
    results.push({ id: call.id, outcome: await runCall(core, person, call) });
  }
  return { _type: 'Accepted', version, results };
}

/** The server of `world`'s app in `platform`; `failed` hears each host failure it absorbs. */
export function createServer(
  world: World,
  platform: Platform,
  failed: (error: Error) => void,
): Server {
  const store = memoryStore();
  const state = emptyState();
  const core: Core = {
    world,
    platform,
    externs: serverExterns(world, state, platform),
    store,
    program: deploy(world, store),
    state,
    failed,
  };
  const serial = serially();
  /** Runs `f` in turn, then delivers what it pushed, before it settles. */
  const running = async <T>(f: () => Promise<T>): Promise<T> => {
    try {
      return await serial(f);
    } finally {
      // What the turn pushed reaches its listeners even if it then threw: what it committed stands.
      for (const { view, person: to, push } of state.queued.splice(0)) {
        const listening = state.listeners.get(view) ?? new Map();
        const listeners = to === undefined ? [...listening.values()] : [listening.get(to) ?? []];
        for (const listener of listeners.flatMap((each) => [...each])) {
          // biome-ignore lint/performance/noAwaitInLoops: pushes reach listeners in the order made.
          await listener(push);
        }
      }
    }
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
    call: (person, run, arg) =>
      running(() => runCall(core, person, { _type: 'Start', id: 'call', run, arg })),
    start: async (ctx, start, args) =>
      (await running(() => activate(core, ctx, { start, args, create: true }))).outcome,
  };
}
