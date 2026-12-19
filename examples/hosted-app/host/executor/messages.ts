/**
 * What crosses between the server's executor and a browser's (messaging-design.md §1): messages,
 * opaque to the host, and the views the server moved to people's browsers.
 */

/** A message between instances: its body is JSON as `istalang/json` gives it, integers `bigint`. */
export interface Message {
  readonly to: string;
  readonly from: string;
  /** The person whose browser sent it, stamped by the server. */
  readonly by?: string;
  readonly body: unknown;
}

/** An instance moved to a person's browsers: its app, how it is listed, and the parent it talks to. */
export interface MovedView {
  readonly name: string;
  readonly app: string;
  readonly parent: string;
  readonly person: string;
  readonly listing: unknown;
}

/** The views this side moved to people's browsers, which only the server keeps. */
export interface MovedViews {
  readonly add: (view: MovedView) => void;
  readonly retire: (name: string) => void;
  /** Whether the instance was moved, so this side never runs it. */
  readonly has: (name: string) => boolean;
}

/** A moved view and its snapshot, as the server sends it to its person's browsers to run. */
export interface ViewSnapshot extends MovedView {
  readonly snapshot: string;
}
