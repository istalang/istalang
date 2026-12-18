/**
 * The wire between a person's tab and the server, types only: what a copy of a view takes and
 * gives (appkit/views.ista), and the `Transport` every end speaks (the server in-process, HTTP's
 * client, the scenario's counting wrapper). It carries views only: what a person sees around them
 * (pages, an Inbox, notices) is the platform's.
 *
 * - Variants are tagged `_type`, as ista encodes an enum's values; the server's own replies use the
 *   same tag, so the wire has one shape for every union.
 * - A refusal the app or the platform decides (a press with an input in error, a view not someone's
 *   to open) is a reply, `Refused`; an unknown person is an error (seam.ts `UnknownPerson`).
 * - Who may do what: `post` opens a view only for whom it reaches and takes events only to the
 *   person's own copy; `listen` only for a person who opened the view.
 */

import type { Patch } from './client/drawing.ts';

/**
 * JSON as a host holds it (docs/arch/boundary.md, host natives): every integer a runtime hands out a
 * `bigint`, so none loses digits. What a host gives back may hold plain numbers, as HTTP's does.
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

/** A person, as the app's code reads one (contract/people.ista `Person`). */
export interface Person {
  readonly id: PersonId;
  readonly name: string;
}

/** The person an entry runs for (contract/people.ista `Viewer`). */
export interface Viewer {
  readonly person: Person;
  readonly lang: string;
}

export type ViewKey = string;

/** What the host hands a copy of a view, in order (appkit/views.ista `Event`). */
export type Event =
  | { readonly _type: 'Props'; readonly props: Json }
  | { readonly _type: 'Mount' }
  | { readonly _type: 'Edit'; readonly key: string; readonly path: string; readonly value: Json }
  | { readonly _type: 'Answer'; readonly cached: string; readonly value: Json }
  | { readonly _type: 'Fetch' }
  | { readonly _type: 'Press'; readonly path: string }
  | { readonly _type: 'Redraw' }
  | { readonly _type: 'Close' };

/** What a press did, as the server's copy decided it (appkit/views.ista `Pressed`). */
export type Pressed =
  | { readonly _type: 'Respond'; readonly value: Json }
  | { readonly _type: 'Call'; readonly run: string; readonly arg: Json }
  | { readonly _type: 'Refused'; readonly why: string };

/** What a copy reports after each event (appkit/views.ista `Report`). */
export interface Report {
  readonly patches: readonly Patch[];
  /** The queries its drawing lacks, by cache key. */
  readonly needs: readonly string[];
  readonly answers: Readonly<Record<string, Json>>;
  /** The synced states' values, on `Redraw`: the person's draft. */
  readonly draft: Readonly<Record<string, Json>>;
  readonly pressed: Pressed | null;
}

/** A post to a view: open it, or hand the server's copy events. */
export type PostBody = { readonly open: true } | { readonly events: readonly Event[] };

/** How far a call into a context got: answered as the runtime's answer says, or still running. */
export type CallState = 'returned' | 'panicked' | 'unanswered' | 'running';

/** What a press did on the server. */
export type Outcome =
  | { readonly _type: 'Refused'; readonly why: string }
  /** The showing code got the response, unless a view taking one only had taken it. */
  | { readonly _type: 'Responded'; readonly value: Json; readonly taken: boolean }
  /** `run` started with `arg` in a new context, which `state` says how far it got. */
  | {
      readonly _type: 'Called';
      readonly run: string;
      readonly arg: Json;
      readonly state: CallState;
    };

export type Reply =
  /** The copy's first snapshot, to resume it from, and the events bringing it to now. */
  | {
      readonly _type: 'Opened';
      readonly snapshot: string;
      readonly instance: string;
      readonly events: readonly Event[];
    }
  /** The answers to the queries it fetched, and what a press did. */
  | {
      readonly _type: 'Answered';
      readonly answers: Readonly<Record<string, Json>>;
      readonly outcome?: Outcome;
    }
  | { readonly _type: 'Refused'; readonly why: string };

export type Refused = Extract<Reply, { readonly _type: 'Refused' }>;

/** What reaches every copy of a view after it was opened: new props, or its closing. */
export type Push = Extract<Event, { readonly _type: 'Props' | 'Close' }>;

export interface Transport {
  readonly post: (person: PersonId, view: ViewKey, body: PostBody) => Promise<Reply>;
  /**
   * Hands `onPush` each push to `view` until the returned function is called, for a person who
   * opened it: any other listen throws (server/index.ts `NotOpened`). A push to a view this
   * transport listens to is handled before the post that caused it settles.
   */
  readonly listen: (
    person: PersonId,
    view: ViewKey,
    onPush: (push: Push) => void | Promise<void>,
  ) => () => void;
}
