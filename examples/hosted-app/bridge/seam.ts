/**
 * What the bridge needs of the platform it runs an ista app in, server side: who a person is,
 * which views a person may open, and the externs the platform answers. Its shape follows the app's
 * seams (appkit/views.ista, people.ista), not one platform's: the bridge records where the app placed
 * a view and tells the platform, never reading a `Place` itself. It is a protocol, not shared state:
 * what the platform is told is a value, which a platform in another process could be sent.
 *
 * - A view the app placed (`_place`) opens for whom the platform says it `reaches`; any other key is
 *   the platform's to open (`opens`): a page, run in a context of its own per person.
 * - The platform hears of each view the app placed, gave a new title or props, or released, once the
 *   activation that did so has ended (`viewChanged`): the view as it then stands, each view once, in
 *   the order the app first touched them. It may run the app's rules then; the bridge awaits it.
 * - A person the platform doesn't know is `UnknownPerson`, thrown wherever it is named: an error,
 *   never a reply (HTTP answers it 404).
 */

import type { HostExterns } from './program/world.ts';
import type { Json, PersonId, Refused, Viewer, ViewKey } from './wire.ts';

/** A view the app placed, as its externs last said. */
export interface PlacedView {
  /** The context that placed it, whose door takes its responses. */
  readonly ctx: string;
  /** When it was placed, in milliseconds since the epoch. */
  readonly at: bigint;
  /** Where (contract/places.ista `Place`), which only the platform reads. */
  readonly place: Json;
  readonly title: string;
  /** Its props once the code gave it new ones. */
  readonly props?: Json;
  /** Whether the app released it (`dispose`): it takes no more events. */
  readonly closed: boolean;
  /** Who started the call whose context placed it; none for a context no person started. */
  readonly starter?: PersonId;
}

/** A view the platform opens itself: `start` begins the person's copy, given these props. */
interface Opening {
  readonly start: string;
  readonly props: Json;
}

export interface Platform {
  /** The person an entry runs for; `UnknownPerson` if the platform knows none. */
  readonly viewer: (person: PersonId) => Viewer;
  /** Opens a view no code placed, for `person`: how, or why not. */
  readonly opens: (view: ViewKey, person: PersonId) => Promise<Opening | Refused>;
  /** Whether the view the app placed at `view` is `person`'s to open. */
  readonly reaches: (view: ViewKey, person: PersonId) => Promise<boolean>;
  readonly viewChanged: (view: ViewKey, placed: PlacedView) => Promise<void>;
  /** The externs the platform binds: its data and its stores, by key. */
  readonly externs: HostExterns;
}

/** A refusal, as a reply carries it. */
export const refused = (why: string): Refused => ({ _type: 'Refused', why });

export class UnknownPerson extends Error {
  readonly person: PersonId;

  constructor(person: PersonId) {
    super(`No person ${person} is known.`);
    this.name = 'UnknownPerson';
    this.person = person;
  }
}
