/**
 * The wire contract between a person's tab and the server, types only. Every implementation of
 * `Transport` speaks it: the server's core in-process (server/), HTTP's client (http/), and the
 * scenario's counting wrapper over either.
 *
 * - What a copy of a view takes and gives mirrors its ista types (appkit/views.ista,
 *   appkit/drawing.ista), JSON as ista encodes them: variants by `_type`. The host's own replies use
 *   the same discriminant, so the wire has one shape for every union.
 * - The person rides in every call: the server resolves it in its directory of people, and an
 *   unknown one is no reply but an error (`UnknownPerson`, server/installation.ts).
 * - A refusal the app decides (a press with an input in error, a view not someone's to open) is a
 *   reply, `Refused`; a press's outcome is typed, its wording the caller's.
 * - Who may do what: `post` opens a view only for whom it reaches and takes events only to the
 *   person's own copy; `listen` only for a person who opened the view; `me` lists only what reaches
 *   the person.
 */

import type { Patch } from '../appkit/renderer/nodes.ts';

/**
 * JSON as a host holds it (docs/arch/boundary.md, host natives): what `JSON.parse` gives, but with
 * every integer a runtime hands out a `bigint`, so none loses digits. What a host gives back may
 * hold plain numbers, as what crossed HTTP does.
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

/** A person of the installation (appkit/people.ista `Person`). */
export interface Person {
  readonly id: PersonId;
  readonly name: string;
}

/** A view's key: a placed view's, or a page's for one person (`page:<page>:<person>`). */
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

/** A refusal the app or the server decided, as a reply. */
export type Refused = Extract<Reply, { readonly _type: 'Refused' }>;

/** What reaches every copy of a view after it was opened: new props, or its closing. */
export type Push = Extract<Event, { readonly _type: 'Props' | 'Close' }>;

/** A placed view as a person's Inbox lists it: to act on (To do) or to follow (Following). */
export interface InboxEntry {
  readonly view: ViewKey;
  readonly title: string;
  readonly following: boolean;
  /** When it is due, as ISO 8601. */
  readonly due?: string;
}

interface Notice {
  readonly view: ViewKey;
  readonly title: string;
  /** When it was raised, as ISO 8601. */
  readonly at: string;
  readonly kind: 'reminder';
}

/** What a person sees around views: their pages, Inbox, chat views and notices. */
export interface Me {
  readonly person: Person;
  /** The app's pages their roles admit. */
  readonly pages: readonly {
    readonly name: string;
    readonly title: string;
    readonly view: ViewKey;
  }[];
  readonly inbox: readonly InboxEntry[];
  /** The views placed in the chat by calls they started. */
  readonly chat: readonly { readonly view: ViewKey; readonly title: string }[];
  readonly notices: readonly Notice[];
}

export interface Transport {
  readonly post: (person: PersonId, view: ViewKey, body: PostBody) => Promise<Reply>;
  /**
   * Hands `onPush` each push to `view` until the returned function is called, for a person who
   * opened it: any other listen throws (`NotOpened`, server/index.ts). A push is handled before the
   * post that caused it settles where the transport can wait for it (in-process).
   */
  readonly listen: (
    person: PersonId,
    view: ViewKey,
    onPush: (push: Push) => void | Promise<void>,
  ) => () => void;
  readonly me: (person: PersonId) => Promise<Me>;
}
