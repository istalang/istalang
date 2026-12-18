/**
 * The wire between a person's tab and the server, types only: a view's synced document and the
 * `Transport` every end speaks (the server in-process, HTTP's client, the scenario's counting
 * wrapper). It carries views only: what a person sees around them (pages, an Inbox) is the
 * platform's.
 *
 * - **A view's document** is one per (view, person): its instance's snapshot exactly as the runtime
 *   persists it, and the drawing its door last returned (contract/views.ista). No TS reads inside
 *   either.
 * - **A post** moves the document from `base` by `patch` (sync/document.ts) and carries the calls the
 *   door returned: accepted, the calls run and their outcomes come back; stale, the current document
 *   comes back and the calls never ran.
 * - **Pushes** reach every listener of a document: each patch accepted, and the view's latest props.
 *   Every push carries the host-wide `seq`; an accepted reply carries the `seq` its effects reached,
 *   which is how a client knows its streams have caught up with what its post did.
 * - Who may do what: `open` only for a person the view reaches; `post` and `listen` only to a
 *   document the person opened (server/index.ts `NotOpened`).
 */

import type { Call, Json, Outcome, PersonId, ViewKey } from './contract.ts';
import type { Patch } from './sync/document.ts';

export interface ViewDocument {
  readonly snapshot: Json;
  readonly drawing: Json;
}

export interface Opened {
  readonly _type: 'Opened';
  readonly version: number;
  /** The instance the snapshot is of, which a tab restores and calls by that name. */
  readonly instance: string;
  readonly document: ViewDocument;
  /** The view's latest props, which a tab feeds on opening. */
  readonly props: Json;
}

export interface Refused {
  readonly _type: 'Refused';
  readonly why: string;
}

export interface Posted {
  readonly base: number;
  readonly patch: Patch;
  readonly calls: readonly Call[];
}

export type PostReply =
  | {
      readonly _type: 'Accepted';
      readonly version: number;
      readonly seq: number;
      readonly results: readonly { readonly id: string; readonly outcome: Outcome }[];
    }
  | { readonly _type: 'Stale'; readonly version: number; readonly document: ViewDocument };

export type Push =
  | {
      readonly _type: 'Patch';
      readonly seq: number;
      readonly base: number;
      readonly version: number;
      readonly patch: Patch;
    }
  | { readonly _type: 'Props'; readonly seq: number; readonly props: Json };

export interface Transport {
  readonly open: (person: PersonId, view: ViewKey) => Promise<Opened | Refused>;
  readonly post: (person: PersonId, view: ViewKey, posted: Posted) => Promise<PostReply>;
  /**
   * Hands `onPush` each push to the person's document of `view` until the returned function is
   * called. A push its post caused is handled before the post settles.
   */
  readonly listen: (
    person: PersonId,
    view: ViewKey,
    onPush: (push: Push) => void | Promise<void>,
  ) => () => void;
}
