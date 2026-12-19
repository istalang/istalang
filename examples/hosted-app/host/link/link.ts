/**
 * The link between a server's host and a person's browsers (messaging-design.md §5): what a host
 * asks of it, and the frames its two ends exchange. A view is moved down once, as its snapshot;
 * from then on only messages cross.
 *
 * - Frames down carry the views a browser runs (all of its person's on connecting, then each moved
 *   or retired) and messages. Only messages go up, as bare envelopes naming no person: the
 *   server's end takes it from the session they came in on.
 * - **Moving is the server's capability alone** (`Moving`): a host given none binds `runAt` and
 *   `retire` refused, as every extern its side doesn't serve.
 */

/** A message: its body is JSON as `istalang/json` gives it, integers as `bigint`. */
export interface Envelope {
  readonly to: string;
  readonly from: string;
  /** The person whose browser sent it, stamped by the server's end. */
  readonly by?: string;
  readonly body: unknown;
}

/** A moved instance: who it runs at, how it is listed, and the instance it may talk to. */
export interface ViewRecord {
  readonly name: string;
  readonly parent: string;
  readonly person: string;
  readonly listing: unknown;
}

/** What goes down to a browser. */
export type Frame =
  | { readonly kind: 'views'; readonly views: readonly Moved[] }
  | { readonly kind: 'moved'; readonly view: Moved }
  | { readonly kind: 'retired'; readonly name: string }
  | { readonly kind: 'message'; readonly envelope: Envelope };

/** A moved instance and its snapshot, as a browser adopts it. */
export interface Moved extends ViewRecord {
  readonly snapshot: string;
}

/** What a host asks of its link: carrying a message for an instance it doesn't run. */
export interface Link {
  readonly carry: (envelope: Envelope) => void;
  /** The server's: moving views to people's browsers. */
  readonly moving?: Moving;
}

/** Moving instances to people's browsers, which only the server's end does. */
export interface Moving {
  /** An instance of the host's moved, as of its last commit. */
  readonly moved: (record: ViewRecord) => void;
  /** A moved instance ended by its parent. */
  readonly retired: (name: string) => void;
  /** Whether the named instance was moved, so the host never runs it. */
  readonly runsElsewhere: (name: string) => boolean;
}
