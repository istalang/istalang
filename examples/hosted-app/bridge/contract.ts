/**
 * The app contract (contract/*.ista) as the host's TypeScript reads it: the only shapes of an app
 * the host knows, and none of any library an app builds on. Variants are tagged `_type`, as ista
 * encodes an enum's values. The component format (contract/components.ista) is the platform's to
 * read (platform/components/nodes.ts); the bridge carries a drawing without reading it.
 */

/**
 * JSON as a host holds it: integers as `bigint`s where a runtime hands them out (docs/arch/boundary.md,
 * host natives), as numbers where JSON text was read (`istalang/json`'s plain form).
 */
export type Json =
  | null
  | boolean
  | number
  | bigint
  | string
  | readonly Json[]
  | { readonly [key: string]: Json };

export type PersonId = string;

/** A time in milliseconds since the epoch as a `Time` (std/time) crosses as JSON: ISO 8601 text. */
export const isoAt = (at: bigint): string => new Date(Number(at)).toISOString();

/** contract/people.ista `Person`. */
export interface Person {
  readonly id: PersonId;
  readonly name: string;
}

/** contract/people.ista `Viewer`: the person an entry runs for. */
export interface Viewer {
  readonly person: Person;
  readonly lang: string;
}

/** The key the app gave a placed view (contract/places.ista), or the platform a page's view. */
export type ViewKey = string;

/** contract/views.ista `Outcome`: how far a call got when its first activation ended. */
export type Outcome =
  | { readonly _type: 'Returned'; readonly value: Json }
  | { readonly _type: 'Running' }
  | { readonly _type: 'Refused'; readonly why: string }
  | { readonly _type: 'Panicked' };

/** contract/views.ista `Input`: what the host hands an instance's door. */
export type Input =
  | { readonly _type: 'Event'; readonly node: string; readonly value: Json }
  | { readonly _type: 'Props'; readonly props: Json }
  | { readonly _type: 'Answer'; readonly id: string; readonly outcome: Outcome }
  | {
      readonly _type: 'Delivered';
      readonly view: ViewKey;
      readonly by: Person;
      readonly value: Json;
    };

/** contract/views.ista `Call`: what an instance asks of the server. */
export type Call =
  | { readonly _type: 'Start'; readonly id: string; readonly run: string; readonly arg: Json }
  | {
      readonly _type: 'Deliver';
      readonly id: string;
      readonly view: ViewKey;
      readonly value: Json;
    };

/** contract/views.ista `Output`: what a door call gives back. */
export interface Output {
  /** A view's whole drawing; none (null) from an instance that draws nothing. */
  readonly drawing: Json | null;
  readonly calls: readonly Call[];
  readonly refused: string | null;
}

/** A start key: a top-level function a host starts or activates by it. */
type StartKey = string;

/** contract/app.ista `Who<R>`, its roles as the app's role enum encodes them. */
export type Who =
  | { readonly _type: 'Everyone' }
  | { readonly _type: 'Roles'; readonly roles: Json };

/** A slot a person may start, if its `who` admits them. */
interface Gated {
  readonly who: Who;
  readonly run: StartKey;
}

/** contract/app.ista `App`, as the build's interface writes the `app` constant. */
export interface AppSlots {
  readonly pages: Readonly<
    Record<
      string,
      {
        readonly title: string;
        readonly who: Who;
        readonly open: StartKey;
        readonly load: StartKey;
      }
    >
  >;
  readonly actions: Readonly<Record<string, Gated>>;
  readonly queries: Readonly<Record<string, Gated>>;
  readonly schedules: Readonly<Record<string, { readonly when: Json; readonly run: StartKey }>>;
  readonly rules: {
    readonly admits: StartKey;
    readonly settle: StartKey;
    readonly reaches: StartKey;
    readonly occursAfter: StartKey;
    readonly remindAt: StartKey;
  };
  readonly views: { readonly open: StartKey; readonly door: StartKey };
}
