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
 *   local dropped, inputs, calls and the post's outcomes alike: an outcome belongs to the lineage
 *   that made the call (its id may name another call in the adopted one), and a query lost so is
 *   asked again at the next open.
 * - **A post that fails** (`unsent`) tells its callers, and the next post, at the next input or push,
 *   resyncs: its calls are never sent again.
 * - **Pushes**: new props are an input. A patch on `at`'s version moves it on while nothing is local
 *   or in flight; otherwise the highest version pushed is kept (`seen`), and once a reply leaves the
 *   tab behind it, it resyncs. Where the sync stands is one `Phase`. A patch past a gap resyncs at once. A resync is a post of nothing on
 *   `at`'s version, which the server answers stale with its document.
 * - **Every event is one turn** on the view's state (`link.turn`): an input, a post taken or answered,
 *   a push. Only the network waits outside a turn, so no event depends on another's timing; an adopt
 *   that drops what was local tells the callers of the inputs it dropped.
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
const UNSENT = "The change didn't reach the server";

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

/** A post taken out of the view: what it carries, and whom its reply tells. */
interface Sent {
  readonly at: Versioned<ViewDocument>;
  readonly document: ViewDocument;
  readonly calls: readonly Call[];
  readonly told: readonly ((said: string | null) => void)[];
}

/**
 * Where a view's sync stands: nothing owed but what is local (`Idle`), a post in flight (`Posting`),
 * a resync owed at once, a push having shown the tab behind (`Behind`), or owed at the next input or
 * push, the last post having failed (`Unsent`).
 */
type Phase = 'Idle' | 'Posting' | 'Behind' | 'Unsent';

/** A view's state in the tab, and the two things every event does to it: adopt, run an input. */
function viewState(link: Link, opened: Opened) {
  const { changed, version, subscribe } = announcer();
  const s = {
    at: opened as Versioned<ViewDocument>,
    latest: opened.document,
    calls: [] as Call[],
    /** The callers of inputs made since the last post was taken. */
    waiting: [] as ((said: string | null) => void)[],
    phase: 'Idle' as Phase,
    /** The highest version a push showed: past `at`, the tab is behind. */
    seen: opened.version,
    version,
    subscribe,
    pending: () =>
      s.latest !== s.at.document ||
      s.calls.length > 0 ||
      s.phase === 'Behind' ||
      s.phase === 'Unsent',
    /** Takes `next` as acknowledged and drawn: what was local is dropped, its callers told so. */
    adopt: (next: Versioned<ViewDocument>) => {
      s.at = next;
      s.latest = next.document;
      s.calls = [];
      s.phase = s.seen > next.version ? 'Behind' : 'Idle';
      for (const each of s.waiting.splice(0)) {
        each(STALE);
      }
      link.restore(next.document.snapshot);
      changed();
    },
    /** Runs `input` in the instance: why the door refused it, if it did. */
    run: async (input: Input): Promise<string | null> => {
      const output = await link.door(input);
      s.latest = canonical({ snapshot: link.snapshot(), drawing: output.drawing ?? {} });
      s.calls.push(...output.calls);
      changed();
      return output.refused;
    },
  };
  return s;
}

type ViewState = ReturnType<typeof viewState>;

/** What is local, taken out to post, if anything is and no post is in flight. */
function taken(s: ViewState): Sent | undefined {
  if (s.phase === 'Posting' || !s.pending()) {
    return;
  }
  s.phase = 'Posting';
  return { at: s.at, document: s.latest, calls: s.calls.splice(0), told: s.waiting.splice(0) };
}

/**
 * What `reply` to `sent` does: accepted, the outcomes to feed; stale, the server's document adopted,
 * what was local and the post's outcomes dropped: an outcome belongs to the lineage whose instance
 * made the call, never the adopted one, where its id may name another call.
 */
function received(s: ViewState, sent: Sent, reply: PostReply): readonly Input[] {
  if (reply._type === 'Stale') {
    for (const each of sent.told) {
      each(STALE);
    }
    s.adopt(reply);
    return [];
  }
  s.at = { version: reply.version, document: sent.document };
  s.phase = s.seen > s.at.version ? 'Behind' : 'Idle';
  return reply.results.map(({ id, outcome }) => ({ _type: 'Answer', id, outcome }));
}

/**
 * What a post of `sent` that failed (the network, the server) does: its callers are told, and a
 * resync is owed at the next input or push: the server may have run it, so its calls are never sent
 * again and the server's document, if it moved, is adopted.
 */
function unsent(s: ViewState, sent: Sent): void {
  s.phase = 'Unsent';
  for (const each of sent.told) {
    each(UNSENT);
  }
}

/** What a patch push does: whether a post is now owed. */
function patched(s: ViewState, push: Extract<Push, { _type: 'Patch' }>): boolean {
  s.seen = Math.max(s.seen, push.version);
  if (s.phase === 'Unsent') {
    return true;
  }
  if (push.version <= s.at.version || s.phase === 'Posting' || s.latest !== s.at.document) {
    return false;
  }
  const moved = push.base === s.at.version ? applied(s.at.document, push.patch) : undefined;
  if (moved === undefined) {
    s.phase = 'Behind';
    return true;
  }
  s.adopt({ version: push.version, document: moved });
  return false;
}

/** Posts what is local, one post at a time, until nothing is, telling each input's caller. */
function poster(link: Link, s: ViewState) {
  let posting: Promise<void> | undefined;
  const send = async () => {
    for (;;) {
      // biome-ignore lint/performance/noAwaitInLoops: one post in flight at a time.
      const sent = await link.turn(() => Promise.resolve(taken(s)));
      if (sent === undefined) {
        return;
      }
      const { at, document, calls } = sent;
      const reply = await link
        .post({ base: at.version, patch: diff(at.document, document), calls })
        .catch(async (error: unknown) => {
          await link.turn(() => Promise.resolve(unsent(s, sent)));
          throw error;
        });
      const outcomes = await link.turn(() => Promise.resolve(received(s, sent, reply)));
      const refusals = await Promise.all(outcomes.map((each) => link.turn(() => s.run(each))));
      if (reply._type === 'Accepted') {
        const refused = refusals.find((each) => each !== null) ?? null;
        for (const each of sent.told) {
          each(refused);
        }
      }
    }
  };
  const pump = (): Promise<void> => {
    posting ??= send()
      .catch(link.onFailed)
      .finally(() => {
        posting = undefined;
        // Something made as the loop ended is sent by a loop of its own; after a failed post, the
        // next input or push tries again, never a loop of its own while the server is down.
        if (s.pending() && s.phase !== 'Unsent') {
          pump();
        }
      });
    return posting;
  };
  return {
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
  const s = viewState(link, opened);
  const posts = poster(link, s);
  const input = async (given: Input) => {
    const { refused, said } = await link.turn(async () => {
      const ran = await s.run(given);
      const { promise, resolve } = Promise.withResolvers<string | null>();
      s.waiting.push(resolve);
      return { refused: ran, said: promise };
    });
    posts.pump();
    return refused ?? (await said);
  };
  const onPush = async (push: Push) => {
    if (push._type === 'Props') {
      await input({ _type: 'Props', props: push.props });
    } else if (await link.turn(() => Promise.resolve(patched(s, push)))) {
      await posts.pump();
    }
  };
  await link.turn(() => Promise.resolve(s.adopt(opened)));
  const close = link.listen((push) => {
    onPush(push).catch(link.onFailed);
  });
  await input({ _type: 'Props', props: opened.props });
  return {
    _type: 'Open',
    drawing: () => s.latest.drawing,
    version: s.version,
    subscribe: s.subscribe,
    input,
    settled: async () => {
      await link.turn(() => Promise.resolve());
      await posts.idle();
    },
    close,
  };
}
