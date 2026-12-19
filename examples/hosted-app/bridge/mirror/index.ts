/**
 * A tab: one person's runtime in the browser, over a store of its own, running the views they open
 * (view.ts). The page runs one, and the scenario one per visit.
 *
 * - **Opening** restores the instance from the server's document and feeds it the view's latest
 *   props. From then on every input is one door call, run here with no round trip, and one post of
 *   the document it made.
 * - **It binds no extern**: an instance reaches the server only through its calls, so reaching one is
 *   a broken app, thrown.
 * - **One open view per view** (`shown`): the tab holds one instance of a view, so everyone who opens
 *   it (a page's pane mounted twice, say) shares one, which stops when the last of them closes it.
 *   Two over one instance would each post on the other's pushes and leave the other stale.
 * - **Every turn takes its turn** (serially.ts), the door calls and state changes of every view alike;
 *   a post waits for the server outside any turn, so a push of the tab's own post is never waiting
 *   on it. Whoever reads a view after a post that may have pushed to it awaits `settled()`.
 */

import { decodeJson, encodeJson } from 'istalang/json';
import { memoryStore } from 'istalang/store';
import type { Input, Json, Output, PersonId, ViewKey } from '../contract.ts';
import { callIn } from '../program/calls.ts';
import { deploy, refusingExterns, type World } from '../program/world.ts';
import { serially } from '../serially.ts';
import type { Refused, Transport } from '../wire.ts';
import { type OpenedView, openedView } from './view.ts';

/**
 * `opening` shared by view: one open view per key, however many open it, until the last of them
 * closes it; an opening refused or failed is tried afresh by the next.
 */
function sharedByView(opening: (view: ViewKey) => Promise<OpenedView | Refused>) {
  const shown = new Map<
    ViewKey,
    { readonly opened: Promise<OpenedView | Refused>; users: number }
  >();
  const open = async (view: ViewKey): Promise<OpenedView | Refused> => {
    const entry = shown.get(view) ?? { opened: opening(view), users: 0 };
    shown.set(view, entry);
    entry.users += 1;
    const opened = await entry.opened.catch((error: unknown) => {
      shown.delete(view);
      throw error;
    });
    if (opened._type === 'Refused') {
      shown.delete(view);
      return opened;
    }
    let closed = false;
    const close = () => {
      if (closed) {
        return;
      }
      closed = true;
      entry.users -= 1;
      if (entry.users === 0) {
        shown.delete(view);
        opened.close();
      }
    };
    return { ...opened, close };
  };
  return open;
}

export type Tab = ReturnType<typeof createTab>;

/** `onFailed` hears a queued turn that failed, which no caller awaits. */
export function createTab(
  world: World,
  transport: Transport,
  person: PersonId,
  onFailed: (error: unknown) => void,
) {
  const store = memoryStore();
  const program = deploy(world, store);
  const externs = refusingExterns(world.build, 'A view');
  const turn = serially();

  /** `instance`'s door given `input`, in this tab's runtime. */
  async function door(instance: string, input: Input): Promise<Output> {
    const call = { start: world.build.app.views.door, args: [input] };
    const { outcome } = await callIn({ world, program, externs }, instance, call);
    if (outcome._type !== 'Returned') {
      throw new Error(`A view's door ended ${outcome._type}.`);
    }
    return outcome.value as unknown as Output;
  }

  const opening = async (view: ViewKey): Promise<OpenedView | Refused> => {
    const opened = await transport.open(person, view);
    if (opened._type === 'Refused') {
      return opened;
    }
    const { instance } = opened;
    return openedView(
      {
        door: (input) => door(instance, input),
        snapshot: () => decodeJson(store.readSnapshot(instance) ?? 'null') as Json,
        restore: (snapshot) => store.writeSnapshots(new Map([[instance, encodeJson(snapshot)]])),
        post: (posted) => transport.post(person, view, posted),
        listen: (onPush) => transport.listen(person, view, onPush),
        turn,
        onFailed,
      },
      opened,
    );
  };

  return { open: sharedByView(opening) };
}
