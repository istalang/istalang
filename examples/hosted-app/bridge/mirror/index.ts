/**
 * A tab: one person's runtime in the browser, over a store of its own, running the views they open.
 * The page runs one, and the scenario one per visit.
 *
 * - **Opening** restores the instance from the server's document and feeds it the view's latest
 *   props. From then on every input is one door call, run here, with no round trip: the instance's
 *   new snapshot and the drawing the door returned are the new document, posted as a diff from the
 *   version it began at, with the calls the door returned.
 * - **Accepted**, the calls ran on the server, and each outcome is fed back as an input, a door call
 *   like any other. **Stale** (another tab of the person's moved the document first), the tab adopts
 *   the server's document and drops its input and calls.
 * - **Pushes** queue behind every input and post before them and are handled then: a patch on the
 *   tab's version moves it on, any other version resyncs, a patch of its own post is behind it;
 *   new props are an input like any other. A push handler never waits: a push may come of the tab's
 *   own post, which waits for the server to deliver it. So a push counts as delivered once queued,
 *   and whoever reads a view after a post that may have pushed to it awaits `settled()`.
 * - **It binds no extern**: an instance reaches the server only through its calls, so reaching one is
 *   a broken app, thrown.
 * - **Inputs take turns** (serially.ts), pushes among them, and each change announces itself
 *   (`subscribe`, `version`): whoever draws the view redraws on that alone.
 */

import { decodeJson } from 'istalang/json';
import { memoryStore } from 'istalang/store';
import type { Call, Input, Json, Output, PersonId, ViewKey } from '../contract.ts';
import { deploy, refusingExterns, type World } from '../program/world.ts';
import { serially } from '../serially.ts';
import { applied, canonical, diff, text, type Versioned } from '../sync/document.ts';
import type { Push, Refused, Transport, ViewDocument } from '../wire.ts';

/** A view open in the tab. */
export interface OpenedView {
  readonly view: ViewKey;
  readonly drawing: () => Json;
  /** How many times its document changed: a new version is a new drawing to show. */
  readonly version: () => number;
  /** Calls `listener` after each change, until the returned function is called. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Runs `input`: why the view refused it, if it did, or the post was stale. */
  readonly input: (input: Input) => Promise<string | null>;
  /** Settles once every input and post queued so far is done. */
  readonly settled: () => Promise<void>;
  /** Stops listening for pushes. */
  readonly close: () => void;
}

const STALE = 'The view changed elsewhere first';

export type Tab = ReturnType<typeof createTab>;

/** `onFailed` hears a queued post that failed, which no caller awaits. */
export function createTab(
  world: World,
  transport: Transport,
  person: PersonId,
  onFailed: (error: unknown) => void,
) {
  const store = memoryStore();
  const program = deploy(world, store);
  const externs = refusingExterns(world.build, 'A view');
  const serial = serially();

  /** `instance`'s door given `input`, in this tab's runtime. */
  async function door(instance: string, input: Input): Promise<Output> {
    const id = `t${world.nextId()}`;
    const { answers } = await program.activate(instance, {
      call: { id, start: world.build.app.views.door, arguments: [input] },
      externs,
      now: world.clock.now(),
    });
    const answer = answers.find((each) => each.call === id);
    if (answer?.kind !== 'returned') {
      throw new Error(`A view's door ended ${answer?.kind ?? 'running'}.`);
    }
    return answer.value as Output;
  }

  const open = async (view: ViewKey): Promise<OpenedView | Refused> => {
    const opened = await transport.open(person, view);
    if (opened._type === 'Refused') {
      return opened;
    }
    const { instance } = opened;
    let at: Versioned<ViewDocument> = opened;
    /** What the instance's store holds beyond `at`, with its calls, until posted. */
    let local: { readonly document: ViewDocument; readonly calls: readonly Call[] } | undefined;
    let changes = 0;
    const listeners = new Set<() => void>();
    const changed = () => {
      changes += 1;
      for (const listener of listeners) {
        listener();
      }
    };
    const adopt = (next: Versioned<ViewDocument>) => {
      at = next;
      local = undefined;
      store.writeSnapshots(new Map([[instance, text(next.document.snapshot)]]));
      changed();
    };
    const resync = async () => {
      const current = await transport.open(person, view);
      if (current._type === 'Opened') {
        adopt(current);
      }
    };
    /** `input` run locally: the new document kept, with its calls, until posted; why it was refused. */
    const feed = async (input: Input): Promise<string | null> => {
      const output = await door(instance, input);
      const snapshot = decodeJson(store.readSnapshot(instance) ?? 'null') as Json;
      const drawing = output.drawing ?? (local ?? at).document.drawing;
      local = {
        document: canonical({ snapshot, drawing }),
        calls: [...(local?.calls ?? []), ...output.calls],
      };
      changed();
      return output.refused;
    };
    /** Posts what is local: stale, the server's document adopted, the local inputs dropped. */
    const flush = async (): Promise<string | null> => {
      if (local === undefined) {
        return null;
      }
      const { document, calls } = local;
      local = undefined;
      const reply = await transport.post(person, view, {
        base: at.version,
        patch: diff(at.document, document),
        calls,
      });
      if (reply._type === 'Stale') {
        adopt(reply);
        return STALE;
      }
      at = { version: reply.version, document };
      for (const { id, outcome } of reply.results) {
        // biome-ignore lint/performance/noAwaitInLoops: each outcome is an input, in turn.
        await feed({ _type: 'Answer', id, outcome });
        await flush();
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
        return;
      }
      if (push.version <= at.version) {
        return;
      }
      const document = push.base === at.version ? applied(at.document, push.patch) : undefined;
      await (document === undefined ? resync() : adopt({ version: push.version, document }));
    };
    adopt(opened);
    const unlisten = transport.listen(person, view, (push) => {
      serial(() => onPush(push)).catch(onFailed);
    });
    await serial(() => step({ _type: 'Props', props: opened.props }));
    return {
      view,
      drawing: () => (local ?? at).document.drawing,
      version: () => changes,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      input: (input) => serial(() => step(input)),
      settled: () => serial(() => Promise.resolve()),
      close: unlisten,
    };
  };
  return { open };
}
