/**
 * Running the server's program: its state, the activation of one call in a context, and the host
 * externs of contract/places.ista recording into the state. index.ts composes them; calls.ts runs
 * what a view asks for.
 *
 * - An extern runs inside an activation, so it records and returns at once; what follows from it
 *   (the platform hearing of a placed view, new props reaching tabs) waits for the activation to
 *   end. A view's context is the instance placing it, as the runtime's call names it.
 * - The server binds exactly the contract's externs and the platform's (its data and store); any
 *   other extern a build names is refused.
 * - The server runs no view: it spawns a person's instance (`Views.open`, a page's `open`) in the
 *   context that shows it, keeps its document from the spawn's snapshot, and from then on only
 *   stores what tabs post.
 */

import type { InstanceStore } from 'istalang/store';
import type { Json, Outcome, PersonId, ViewKey } from '../contract.ts';
import {
  type deploy,
  externsByPart,
  type HostExterns,
  refusingExterns,
  type World,
} from '../program/world.ts';
import type { PlacedView, Platform } from '../seam.ts';
import type { Versioned } from '../sync/document.ts';
import type { Push, ViewDocument } from '../wire.ts';

/** A person's instance of a view, and its document as tabs last posted it. */
export interface Doc extends Versioned<ViewDocument> {
  readonly instance: string;
}

type Listener = (push: Push) => void | Promise<void>;

export const emptyState = () => ({
  placed: new Map<ViewKey, PlacedView>(),
  docs: new Map<ViewKey, Map<PersonId, Doc>>(),
  listeners: new Map<ViewKey, Map<PersonId, Set<Listener>>>(),
  /** Who started each context a call made. */
  starters: new Map<string, PersonId>(),
  /** The views the activation running placed, updated or released, for once it ends. */
  changed: [] as ViewKey[],
  /** Pushes made while the server ran, delivered once it is done: to one person, or to all. */
  queued: [] as { readonly view: ViewKey; readonly person?: PersonId; readonly push: Push }[],
  seq: 0,
});

export type ServerState = ReturnType<typeof emptyState>;

export interface Core {
  readonly world: World;
  readonly platform: Platform;
  readonly externs: HostExterns;
  readonly store: InstanceStore;
  readonly program: ReturnType<typeof deploy>;
  readonly state: ServerState;
}

/** Queues `push` (its `seq` the next) to `person`'s document of `view`, or to every person's. */
export function queue(
  state: ServerState,
  view: ViewKey,
  person: PersonId | undefined,
  push: (seq: number) => Push,
): void {
  state.seq += 1;
  state.queued.push({ view, ...(person === undefined ? {} : { person }), push: push(state.seq) });
}

/** `view`'s record with `change` made, a new one: what the platform was told stays as it was. */
function changed(state: ServerState, view: ViewKey, change: Partial<PlacedView>): void {
  const placed = state.placed.get(view);
  if (placed !== undefined) {
    state.placed.set(view, { ...placed, ...change });
    state.changed.push(view);
  }
}

/** The call the runtime passes an extern last: the instance making it. */
interface Caller {
  readonly instance: string;
}

/** What the server binds the build's externs to: contract/places.ista's, and the platform's. */
export function serverExterns(world: World, state: ServerState, platform: Platform): HostExterns {
  return {
    ...refusingExterns(world.build, 'A context'),
    ...platform.externs,
    ...placeExterns(world, state),
  };
}

/** contract/places.ista's externs, recording into `state`. */
const placeExterns = (world: World, state: ServerState): HostExterns =>
  externsByPart(world.build, {
    // biome-ignore lint/complexity/useMaxParams: the extern's parameters, then the runtime's call.
    'places.place(': (key: ViewKey, place: Json, title: string, props: Json, by: Caller) => {
      const starter = state.starters.get(by.instance);
      const at = world.clock.now();
      state.placed.set(key, {
        ctx: by.instance,
        at,
        place,
        title,
        props,
        closed: false,
        ...(starter === undefined ? {} : { starter }),
      });
      state.changed.push(key);
      return { key };
    },
    'places.update(': (key: ViewKey, title: string, props: Json) => {
      changed(state, key, { title, props });
      queue(state, key, undefined, (seq) => ({ _type: 'Props', seq, props }));
      return null;
    },
    'places.dispose(': ({ key }: { readonly key: ViewKey }) => {
      changed(state, key, { closed: true });
      return null;
    },
  });

/** What the activation that just ended recorded, followed up: the platform hears of each view. */
async function ended({ state, platform }: Core): Promise<void> {
  for (const view of new Set(state.changed.splice(0))) {
    const placed = state.placed.get(view);
    if (placed !== undefined) {
      // biome-ignore lint/performance/noAwaitInLoops: the platform hears of each view in order.
      await platform.viewChanged(view, placed);
    }
  }
}

/** One call of `start` over `args` in the context `ctx` (made, if `create`): how far it got. */
export async function activate(
  core: Core,
  ctx: string,
  call: { readonly start: string; readonly args: readonly unknown[]; readonly create?: boolean },
): Promise<{ readonly outcome: Outcome; readonly spawned: readonly string[] }> {
  const id = `c${core.world.nextId()}`;
  const activation = await core.program.activate(ctx, {
    call: { id, start: call.start, arguments: call.args, create: call.create ?? false },
    externs: core.externs,
    now: core.world.clock.now(),
  });
  await ended(core);
  const answer = activation.answers.find((each) => each.call === id);
  return { outcome: outcomeOf(answer), spawned: activation.spawned };
}

/** How far a call got, from the runtime's answer to it; none is a call still running. */
function outcomeOf(
  answer: { readonly kind: string; readonly value?: unknown } | undefined,
): Outcome {
  if (answer === undefined) {
    return { _type: 'Running' };
  }
  return answer.kind === 'returned'
    ? { _type: 'Returned', value: answer.value as Json }
    : { _type: 'Panicked' };
}
