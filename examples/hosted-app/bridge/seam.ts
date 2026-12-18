/**
 * What the bridge needs of the platform it runs an ista app in, server side: who a person is, which
 * views a person may open, whether a slot's `who` admits a person, and the externs the platform
 * answers. Its shape follows the app contract (contract/), not one platform's: the bridge records
 * where the app placed a view and tells the platform, never reading a `Place` itself. It is a
 * protocol, not shared state: what the platform is told is a value, which a platform in another
 * process could be sent.
 *
 * - A view the app placed opens for whom the platform says it `reaches`; any other key is the
 *   platform's to open (`opens`): a page, opened in a context of its own per person.
 * - The platform hears of each view the app placed, gave a new title or props, or released, once the
 *   activation that did so has ended (`viewChanged`): the view as it then stands, each view once, in
 *   the order the app first touched them. It may run the app's rules then; the bridge awaits it.
 * - A person the platform doesn't know is `UnknownPerson`, thrown wherever it is named: an error,
 *   never a reply (HTTP answers it 404).
 */

import type { Json, PersonId, Viewer, ViewKey, Who } from './contract.ts';
import type { HostExterns } from './program/world.ts';
import type { Refused } from './wire.ts';

/** A view the app placed, as its externs last said. */
export interface PlacedView {
  /** The context that placed it: where a person's instance begins, and its deliveries go. */
  readonly ctx: string;
  /** When it was placed, in milliseconds since the epoch. */
  readonly at: bigint;
  /** Where (contract/places.ista `Place`), which only the platform reads. */
  readonly place: Json;
  readonly title: string;
  /** Its latest props, which the bridge feeds every instance of it and never reads. */
  readonly props: Json;
  /** Whether the app released it: off every listing, delivering to nothing. */
  readonly released: boolean;
  /** Who started the call whose context placed it; none for a context no person started. */
  readonly starter?: PersonId;
}

/** A page the platform opens itself: `start`, given these props, shows its view in its context. */
interface Opening {
  readonly _type: 'Opening';
  readonly start: string;
  readonly props: Json;
}

export interface Platform {
  /** The person an entry runs for; `UnknownPerson` if the platform knows none. */
  readonly viewer: (person: PersonId) => Viewer;
  /**
   * Opens a page for `person`: how, with its props as they are now, or why not; none for a key that
   * names no page, a view the app placed.
   */
  readonly opens: (view: ViewKey, person: PersonId) => Promise<Opening | Refused | undefined>;
  /** Whether the view the app placed at `view` is `person`'s to open. */
  readonly reaches: (view: ViewKey, person: PersonId) => Promise<boolean>;
  /** Whether a slot's `who` admits `person`. */
  readonly admits: (who: Who, person: PersonId) => Promise<boolean>;
  readonly viewChanged: (view: ViewKey, placed: PlacedView) => Promise<void>;
  /** The externs the platform binds: its data and its stores, by key. */
  readonly externs: HostExterns;
}

/** A refusal, as a reply or a call's outcome carries it. */
export const refused = (why: string) => ({ _type: 'Refused', why }) as const satisfies Refused;

export class UnknownPerson extends Error {
  readonly person: PersonId;

  constructor(person: PersonId) {
    super(`No person ${person} is known.`);
    this.name = 'UnknownPerson';
    this.person = person;
  }
}
