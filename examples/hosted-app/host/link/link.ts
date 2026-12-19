/**
 * The link between a server's host and a person's browsers (messaging-design.md §5): what a host
 * asks of it, and the frames its two ends exchange. A view is moved down once, as its snapshot;
 * from then on only messages cross.
 *
 * - Frames down carry the views a browser runs: all of its person's on connecting, then each moved
 *   or retired; frames both ways carry messages. A frame up names no person: the server's end
 *   takes it from the session it came in on.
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

export type Frame =
  | { readonly kind: 'views'; readonly views: readonly Moved[] }
  | { readonly kind: 'moved'; readonly view: Moved }
  | { readonly kind: 'retired'; readonly name: string }
  | { readonly kind: 'message'; readonly envelope: Envelope };

/** A moved instance and its snapshot, as a browser adopts it. */
export interface Moved extends ViewRecord {
  readonly snapshot: string;
}

/** What a host asks of its link. */
export interface Link {
  /** Takes a message for an instance the host doesn't run. */
  readonly carry: (envelope: Envelope) => void;
  /** An instance of the host's moved, as of its last commit. */
  readonly moved: (record: ViewRecord) => void;
  /** A moved instance ended by its parent. */
  readonly retired: (name: string) => void;
  /** Whether the named instance runs on the other side, so the host never runs it. */
  readonly runsElsewhere: (name: string) => boolean;
}
