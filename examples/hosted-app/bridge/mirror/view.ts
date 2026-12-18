/**
 * A view open in a tab (index.ts): its document as last posted (`at`), what the instance holds beyond
 * it until posted (`local`), and the turns its inputs, posts and pushes take.
 *
 * - An input is a door call; what it made is posted, with its calls, as a diff from `at`. Accepted,
 *   each call's outcome is fed back as an input and posted in turn; stale, the server's document is
 *   adopted and what was local dropped.
 * - A push queues behind every turn before it: a patch on `at`'s version moves it on, any other
 *   version resyncs, a patch of the tab's own post is already behind it; new props are an input.
 */

import type { Call, Input, Json, Output } from '../contract.ts';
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
  let local: { readonly document: ViewDocument; readonly calls: readonly Call[] } | undefined;
  const { changed, version, subscribe } = announcer();
  const adopt = (next: Versioned<ViewDocument>) => {
    at = next;
    local = undefined;
    link.restore(next.document.snapshot);
    changed();
  };
  const feed = async (input: Input): Promise<string | null> => {
    const made = await fed(link, input, (local ?? at).document);
    local = { document: made.document, calls: [...(local?.calls ?? []), ...made.calls] };
    changed();
    return made.refused;
  };
  const flush = async (): Promise<string | null> => {
    if (local === undefined) {
      return null;
    }
    const { document, calls } = local;
    local = undefined;
    const reply = await link.post({ base: at.version, patch: diff(at.document, document), calls });
    if (reply._type === 'Stale') {
      adopt(reply);
      return STALE;
    }
    at = { version: reply.version, document };
    for (const { id, outcome } of reply.results) {
      // biome-ignore lint/performance/noAwaitInLoops: each outcome is an input, in turn.
      await step({ _type: 'Answer', id, outcome });
    }
    return null;
  };
  const step = async (input: Input): Promise<string | null> => {
    const refused = await feed(input);
    const stale = await flush();
    return refused ?? stale;
  };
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
    drawing: () => (local ?? at).document.drawing,
    version,
    subscribe,
    input: (input) => link.turn(() => step(input)),
    settled: () => link.turn(() => Promise.resolve()),
    close,
  };
}
