/**
 * The server's state, which its parts share (index.ts composes them): the views the app's code
 * placed, each person's copy of a view, what waits to be pushed, and the installation's rows.
 *
 * - A placed view belongs to the context that placed it, whose door takes its responses; a view
 *   placed for an Inbox keeps its audience as the rules settled it when placed (rules.ts).
 * - A copy is an instance of its own, begun in the showing code's context for one person; its first
 *   snapshot, taken before it mounts, is what tabs resume.
 * - The contexts calls start remember who started them: their chat is that person's.
 */

import type { InstanceStore } from 'istalang/store';
import type { Json, PersonId, Push, Report, ViewKey } from '../wire.ts';
import type { deploy, HostExterns, World } from '../world.ts';
import type { Directory } from './installation.ts';
import type { Rules } from './rules.ts';

/** Where the code placed a view (appkit/views.ista `Place`). */
export type Place =
  | { readonly _type: 'Here' }
  | {
      readonly _type: 'Inbox';
      readonly to: Json;
      readonly following: boolean;
      readonly due: string | null;
      readonly remind: Json;
    };

export interface Placed {
  /** The context that placed it. */
  readonly ctx: string;
  /** When it was placed, in milliseconds since the epoch. */
  readonly at: bigint;
  readonly place: Place;
  /** Whether it takes one response only. */
  readonly once: boolean;
  title: string;
  /** Its props once the code gave it new ones. */
  props?: Json;
  /** An Inbox view's audience, settled when placed. */
  settled?: Json;
  /** How many reminders of it were raised. */
  reminded: number;
}

/** A reminder raised for a placed view, at the time it fell due. */
interface Raised {
  readonly view: ViewKey;
  readonly at: bigint;
}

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

/** A row of the installation's one table store (leave/data). */
interface Row {
  readonly id: string;
  readonly data: Record<string, Json>;
}

export interface CoreState {
  readonly placed: Map<ViewKey, Placed>;
  /** The views placed by the activation running, to settle once it ends. */
  readonly placedNow: ViewKey[];
  /** The copies begun by the activation running, whose first snapshot it commits. */
  readonly begunNow: Copy[];
  /** Each view's copies, by person. */
  readonly copies: Map<ViewKey, Map<PersonId, Copy>>;
  /** Pushes waiting for the activation that made them to end. */
  readonly pushed: { readonly view: ViewKey; readonly push: Push }[];
  readonly closed: Set<ViewKey>;
  readonly listeners: Map<ViewKey, Set<Listener>>;
  /** Who started each context a call made. */
  readonly starters: Map<string, PersonId>;
  /** How many views each audience was given before, by its JSON text. */
  readonly turns: Map<string, number>;
  readonly rows: Row[];
  readonly reminders: Raised[];
  /** The time of each schedule's last run, by name: the next occurs after it. */
  readonly ranAt: Map<string, bigint>;
}

export interface Core {
  readonly world: World;
  readonly people: Directory;
  /** What the server binds the build's externs to (externs.ts), made once. */
  readonly externs: HostExterns;
  readonly rules: Rules;
  readonly store: InstanceStore;
  readonly program: ReturnType<typeof deploy>;
  readonly state: CoreState;
  /** When the server started: a schedule's first run is its first occurrence after it. */
  readonly since: bigint;
}

export const emptyState = (): CoreState => ({
  placed: new Map(),
  placedNow: [],
  begunNow: [],
  copies: new Map(),
  pushed: [],
  closed: new Set(),
  listeners: new Map(),
  starters: new Map(),
  turns: new Map(),
  rows: [],
  reminders: [],
  ranAt: new Map(),
});

/** The copy of `view` that `person` opened, if any. */
export const copyOf = (core: Core, view: ViewKey, person: PersonId): Copy | undefined =>
  core.state.copies.get(view)?.get(person);

/** The key of a page's view for one person: a context of its own. */
export const pageView = (page: string, person: PersonId): ViewKey => `page:${page}:${person}`;

/** The page `view` is the key of for `person`, if it is one. */
export function pageOf(view: ViewKey, person: PersonId): string | undefined {
  const [kind, page, whose] = view.split(':');
  return kind === 'page' && whose === person ? page : undefined;
}

/** A time in milliseconds since the epoch as ISO 8601, which a `Time` decodes. */
export const isoAt = (at: bigint): string => new Date(Number(at)).toISOString();
