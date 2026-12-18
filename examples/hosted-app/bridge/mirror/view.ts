/**
 * A view open in a tab (index.ts): its document as the server last acknowledged it (`at`), and as the
 * instance last drew it (`latest`), ahead of `at` while what it made is unposted or in flight.
 *
 * - **An input is a door call, run at once**: the instance draws it with no round trip, whatever is
 *   in flight. Door calls and store writes take turns (`link.turn`); posts don't hold them up.
 * - **One post in flight** (`send`): it carries the diff from `at` to `latest` and every call made
 *   since, so the inputs made while one is out go together in the next. Accepted, each call's outcome
 *   is fed back as an input, and each input's caller is told its post's first refusal. Stale (another
 *   tab of the person's moved the document first), the server's document is adopted and what was
 *   local dropped, inputs and calls alike; the outcomes of calls the server already ran are fed
 *   again on the adopted document, so none is lost.
 * - **Pushes**: new props are an input. A patch on `at`'s version moves it on while nothing is local;
 *   with something local, the next post comes back stale and adopts instead. A patch past a gap
 *   resyncs by a post of nothing on `at`'s version, which the server answers stale with its document.
 */

import type { Call, Input, Json, Output } from '../contract.ts';
import { applied, canonical, diff, type Versioned } from '../sync/document.ts';
import type { Opened, Posted, PostReply, Push, ViewDocument } from '../wire.ts';

/** A view open in the tab. */
export interface OpenedView {
  readonly _type: 'Open';
  readonly drawing: () => Json;
  /** How many times its drawing changed: a new version is a new drawing to show. */
  readonly version: () => number;
  /** Calls `listener` after each change, until the returned function is called. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Runs `input`, drawn at once: once posted, why it was refused, or that its post was stale. */
  readonly input: (input: Input) => Promise<string | null>;
  /** Settles once every input, post and push so far is done. */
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
  readonly listen: (onPush: (push: Push) => void) => () => void;
  /** Runs each turn on the instance (a door call, a store write) once the one before has settled. */
  readonly turn: <T>(run: () => Promise<T>) => Promise<T>;
  /** Hears work no caller awaits that failed: a post, a push. */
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

/** A view's state in the tab, and what changes it: adopting a document, feeding an input. */
function viewState(link: Link, opened: Opened) {
  const { changed, version, subscribe } = announcer();
  const state = {
    at: opened as Versioned<ViewDocument>,
    latest: opened.document,
    /** Calls made since `at`, unposted. */
    calls: [] as Call[],
    /** Outcomes fed since `at`, to feed again if a stale post drops them. */
    answers: [] as Input[],
    version,
    subscribe,
    /** Takes `next` as both acknowledged and drawn, the instance restored to it. */
    adopt: (next: Versioned<ViewDocument>) =>
      link.turn(() => {
        state.at = next;
        state.latest = next.document;
        state.calls = [];
        link.restore(next.document.snapshot);
        changed();
        return Promise.resolve();
      }),
    /** Runs `input` in the instance at once: why the door refused it, if it did. */
    feed: (input: Input) =>
      link.turn(async () => {
        const output = await link.door(input);
        const snapshot = link.snapshot();
        state.latest = canonical({ snapshot, drawing: output.drawing ?? {} });
        state.calls.push(...output.calls);
        if (input._type === 'Answer') {
          state.answers.push(input);
        }
        changed();
        return output.refused;
      }),
  };
  return state;
}

type ViewState = ReturnType<typeof viewState>;

/**
 * What the reply to a post of `document` does to the view: accepted, `document` is acknowledged and
 * each call's outcome fed; stale, the server's document is adopted and the outcomes the post or the
 * view dropped (`answered`, and any fed since) fed again on it.
 */
async function received(
  state: ViewState,
  reply: PostReply,
  document: ViewDocument,
  answered: readonly Input[],
): Promise<{ readonly stale: boolean; readonly refused: string | null }> {
  if (reply._type === 'Stale') {
    const dropped = [...answered, ...state.answers.splice(0)];
    await state.adopt(reply);
    await Promise.all(dropped.map(state.feed));
    return { stale: true, refused: null };
  }
  state.at = { version: reply.version, document };
  const refusals = await Promise.all(
    reply.results.map(({ id, outcome }) => state.feed({ _type: 'Answer', id, outcome })),
  );
  return { stale: false, refused: refusals.find((each) => each !== null) ?? null };
}

/** Posts what is local, one post at a time, until nothing is: what each input's caller is told. */
function poster(link: Link, state: ViewState) {
  let posting: Promise<void> | undefined;
  let resyncing = false;
  const waiting: ((said: string | null) => void)[] = [];
  const pending = () => state.latest !== state.at.document || state.calls.length > 0 || resyncing;
  const send = async () => {
    while (pending()) {
      const { at, latest: document } = state;
      const [calls, told, answered] = [
        state.calls.splice(0),
        waiting.splice(0),
        state.answers.splice(0),
      ];
      resyncing = false;
      // biome-ignore lint/performance/noAwaitInLoops: one post in flight at a time.
      const reply = await link.post({
        base: at.version,
        patch: diff(at.document, document),
        calls,
      });
      const { stale, refused } = await received(state, reply, document, answered);
      // Stale, the inputs made while the post was out were dropped with it too.
      for (const each of stale ? [...told, ...waiting.splice(0)] : told) {
        each(stale ? STALE : refused);
      }
    }
  };
  const pump = (): Promise<void> => {
    posting ??= send()
      .catch(link.onFailed)
      .finally(() => {
        posting = undefined;
        // Something made as the loop ended is sent by a loop of its own.
        if (pending()) {
          pump();
        }
      });
    return posting;
  };
  return {
    /** Settles once what is local is posted: what the caller of the input it carries is told. */
    posted: () => {
      const { promise, resolve } = Promise.withResolvers<string | null>();
      waiting.push(resolve);
      pump();
      return promise;
    },
    resync: () => {
      resyncing = true;
      return pump();
    },
    pump,
    idle: async () => {
      while (posting !== undefined) {
        // biome-ignore lint/performance/noAwaitInLoops: a post may start another.
        await posting;
      }
    },
  };
}

/** The view `opened` describes, its instance restored, open on `link`. */
export async function openedView(link: Link, opened: Opened): Promise<OpenedView> {
  const state = viewState(link, opened);
  const posts = poster(link, state);
  const input = async (given: Input) => {
    const refused = await state.feed(given);
    const said = await posts.posted();
    return refused ?? said;
  };
  const onPush = async (push: Push) => {
    if (push._type === 'Props') {
      await input({ _type: 'Props', props: push.props });
    } else if (push.version > state.at.version && state.latest === state.at.document) {
      const moved =
        push.base === state.at.version ? applied(state.at.document, push.patch) : undefined;
      await (moved === undefined
        ? posts.resync()
        : state.adopt({ version: push.version, document: moved }));
    }
  };
  await state.adopt(opened);
  const close = link.listen((push) => {
    onPush(push).catch(link.onFailed);
  });
  await input({ _type: 'Props', props: opened.props });
  return {
    _type: 'Open',
    drawing: () => state.latest.drawing,
    version: state.version,
    subscribe: state.subscribe,
    input,
    settled: async () => {
      await link.turn(() => Promise.resolve());
      await posts.idle();
    },
    close,
  };
}
