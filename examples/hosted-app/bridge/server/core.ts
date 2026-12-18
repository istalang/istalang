/**
 * The server's state, and the externs of contract/places.ista and appkit/views.ista that record into it: where the app placed
 * its views, each person's copy of a view, and what waits to be pushed. Its parts (copies.ts,
 * door.ts) share it; index.ts composes them.
 *
 * - An extern runs inside an activation, so it records and returns at once; what follows from it
 *   (the platform hearing of a placed view, a copy's first snapshot, pushes) waits for the activation
 *   to end (copies.ts). A view's context is the instance placing it, as the runtime's call names it.
 * - A copy is an instance of its own, begun in the showing code's context for one person; its first
 *   snapshot, taken before it mounts, is what tabs resume.
 * - The contexts calls start remember who started them, which the platform reads off each view
 *   placed there (seam.ts `PlacedView.starter`).
 */

import type { InstanceStore } from 'istalang/store';
import { type deploy, externKey, type HostExterns, type World } from '../program/world.ts';
import type { PlacedView, Platform } from '../seam.ts';
import type { Json, PersonId, Push, Report, ViewKey } from '../wire.ts';

export interface Copy {
  readonly instance: string;
  /** Its snapshot before it mounted. */
  first?: string;
  /** Whether it has reported, which it does once mounted. */
  mounted: boolean;
  /** What it reported in the batch of events it is fed. */
  reports: Report[];
}

/** Hands one push to whoever listens on a view. */
type Listener = (push: Push) => void | Promise<void>;

export interface Core {
  readonly world: World;
  readonly platform: Platform;
  /** What the server binds the build's externs to: the views' and the platform's. */
  readonly externs: HostExterns;
  readonly store: InstanceStore;
  readonly program: ReturnType<typeof deploy>;
  readonly state: ServerState;
}

export const emptyState = () => ({
  placed: new Map<ViewKey, PlacedView>(),
  /** Each view's copies, by person. */
  copies: new Map<ViewKey, Map<PersonId, Copy>>(),
  listeners: new Map<ViewKey, Set<Listener>>(),
  /** Who started each context a call made. */
  starters: new Map<string, PersonId>(),
  // What the activation running recorded, for once it ends: the views it placed, updated or released,
  // for the platform to hear of, the copies it began, whose first snapshot it commits, and what it
  // pushed.
  changedNow: [] as ViewKey[],
  begunNow: [] as Copy[],
  pushed: [] as { readonly view: ViewKey; readonly push: Push }[],
});

export type ServerState = ReturnType<typeof emptyState>;

/** The copy of `view` that `person` opened, if any. */
export const copyOf = (core: Core, view: ViewKey, person: PersonId): Copy | undefined =>
  core.state.copies.get(view)?.get(person);

/** `view`'s record with `change` made, a new one: what the platform was told stays as it was. */
function changed(state: ServerState, view: ViewKey, change: Partial<PlacedView>): void {
  const placed = state.placed.get(view);
  if (placed !== undefined) {
    state.placed.set(view, { ...placed, ...change });
    state.changedNow.push(view);
  }
}

/** The call the runtime passes an extern last: the instance making it. */
interface Caller {
  readonly instance: string;
}

/** The externs of contract/places.ista and appkit/views.ista, recording into `state`. */
export function viewExterns(world: World, state: ServerState): HostExterns {
  const ext = (part: string) => externKey(world.build, part);
  return {
    // biome-ignore lint/complexity/useMaxParams: the extern's parameters, then the runtime's call.
    [ext('places.place(')]: (
      key: ViewKey,
      place: Json,
      _once: boolean,
      title: string,
      { instance }: Caller,
    ) => {
      const starter = state.starters.get(instance);
      state.placed.set(key, {
        ctx: instance,
        at: world.clock.now(),
        place,
        title,
        closed: false,
        ...(starter === undefined ? {} : { starter }),
      });
      state.changedNow.push(key);
      return { key };
    },
    [ext('places.update(')]: (key: ViewKey, title: string, props: Json) => {
      changed(state, key, { title, props });
      state.pushed.push({ view: key, push: { _type: 'Props', props } });
      return null;
    },
    [ext('places.dispose(')]: ({ key }: { readonly key: ViewKey }) => {
      changed(state, key, { closed: true });
      state.pushed.push({ view: key, push: { _type: 'Close' } });
      return null;
    },
    [ext('views._began(')]: (view: ViewKey, person: PersonId, instance: string) => {
      const copy = { instance, mounted: false, reports: [] };
      const copies = state.copies.get(view) ?? new Map();
      copies.set(person, copy);
      state.copies.set(view, copies);
      state.begunNow.push(copy);
      return null;
    },
    [ext('views._report(')]: (view: ViewKey, person: PersonId, report: Report) => {
      const copy = state.copies.get(view)?.get(person);
      if (copy !== undefined) {
        copy.mounted = true;
        copy.reports.push(report);
      }
      return null;
    },
  };
}
