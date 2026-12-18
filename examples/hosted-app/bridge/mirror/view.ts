/**
 * A view open in a tab (index.ts): its document as the server last acknowledged it (`at`), and as the
 * instance last drew it (`latest`), ahead of `at` only while a post is in flight; and the turns its
 * inputs, posts and pushes take.
 *
 * - An input is a door call; what it made is posted, with its calls, as a diff from `at`. Accepted,
 *   each call's outcome is fed back as an input and posted in turn, the first refusal among them
 *   told to the caller; stale, the server's document is adopted and the input dropped.
 * - A push queues behind every turn before it: a patch on `at`'s version moves it on, any other
 *   version resyncs, a patch of the tab's own post is already behind it; new props are an input.
 */

import type { Input, Json, Output } from '../contract.ts';
import { applied, canonical, diff, type Versioned } from '../sync/document.ts';
import type { Opened, Posted, PostReply, Push, ViewDocument } from '../wire.ts';

/** A view open in the tab. */
export interface OpenedView {
  readonly drawing: () => Json;
  /** How many times its document changed: a new version is a new drawing to show. */
  readonly version: () => number;
  /** Calls `listener` after each change, until the returned function is called. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Runs `input`: why the view refused it, if it did, or the post was stale. */
  readonly input: (input: Input) => Promise<string | null>;
  /** Settles once every input, post and push queued so far is done. */
  readonly settled: () => Promise<void>;
  /** Stops listening for pushes. */
  readonly close: () => void;
}

/** What a view open in a tab runs on: its instance in the tab's runtime, and the server. */
export interface Link {
  readonly door: (input: Input) => Promise<Output>;
  /** The instance's snapshot as the tab's store holds it now. */
  readonly snapshot: () => Json;
  readonly restore: (snapshot: Json) => void;
  readonly post: (posted: Posted) => Promise<PostReply>;
  /** The server's document as it is now, if the view still opens. */
  readonly current: () => Promise<Versioned<ViewDocument> | undefined>;
  readonly listen: (onPush: (push: Push) => void) => () => void;
  /** Runs each turn once the one before it has settled. */
  readonly turn: <T>(run: () => Promise<T>) => Promise<T>;
  /** Hears a queued turn that failed, which no caller awaits. */
  readonly onFailed: (error: unknown) => void;
}

const STALE = 'The view changed elsewhere first';

/** What an input's caller is told: why it was refused, or that its post was stale. */
const told = (ran: { readonly stale: boolean; readonly refused: string | null }): string | null =>
  ran.refused ?? (ran.stale ? STALE : null);

/** Counts changes and tells each listener of every one. */
function announcer() {
  let changes = 0;
  const listeners = new Set<() => void>();
  return {
    changed: () => {
      changes += 1;
      for (const listener of listeners) {
        listener();
      }
    },
    version: () => changes,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** What `input` made of the instance: its document, the drawing kept from `last` if none came. */
async function fed(link: Link, input: Input, last: ViewDocument) {
  const output = await link.door(input);
  const drawing = output.drawing ?? last.drawing;
  const document = canonical({ snapshot: link.snapshot(), drawing });
  return { document, calls: output.calls, refused: output.refused };
}

/** The view `opened` describes, its instance restored, open on `link`. */
export async function openedView(link: Link, opened: Opened): Promise<OpenedView> {
  let at: Versioned<ViewDocument> = opened;
  let latest = opened.document;
  const { changed, version, subscribe } = announcer();
  const adopt = (next: Versioned<ViewDocument>) => {
    at = next;
    latest = next.document;
    link.restore(next.document.snapshot);
    changed();
  };
  /**
   * Runs `input` and posts what it made: why the door refused it or, failing that, the first refusal
   * its calls' outcomes gave; and whether the post was stale.
   */
  const run = async (
    input: Input,
  ): Promise<{ readonly stale: boolean; readonly refused: string | null }> => {
    const made = await fed(link, input, latest);
    latest = made.document;
    changed();
    const patch = diff(at.document, made.document);
    const reply = await link.post({ base: at.version, patch, calls: made.calls });
    if (reply._type === 'Stale') {
      adopt(reply);
      return { stale: true, refused: made.refused };
    }
    at = { version: reply.version, document: made.document };
    let { refused } = made;
    for (const { id, outcome } of reply.results) {
      // biome-ignore lint/performance/noAwaitInLoops: each outcome is an input, in turn.
      const answered = await run({ _type: 'Answer', id, outcome });
      refused ??= answered.refused;
      if (answered.stale) {
        break; // The server's document is adopted: the rest of these outcomes are dropped with it.
      }
    }
    return { stale: false, refused };
  };
  const step = async (input: Input) => told(await run(input));
  const onPush = async (push: Push): Promise<void> => {
    if (push._type === 'Props') {
      await step({ _type: 'Props', props: push.props });
    } else if (push.version > at.version) {
      const moved = push.base === at.version ? applied(at.document, push.patch) : undefined;
      const next =
        moved === undefined ? await link.current() : { version: push.version, document: moved };
      if (next !== undefined) {
        adopt(next);
      }
    }
  };
  adopt(opened);
  const close = link.listen((push) => {
    link.turn(() => onPush(push)).catch(link.onFailed);
  });
  await link.turn(() => step({ _type: 'Props', props: opened.props }));
  return {
    drawing: () => latest.drawing,
    version,
    subscribe,
    input: (input) => link.turn(() => step(input)),
    settled: () => link.turn(() => Promise.resolve()),
    close,
  };
}
