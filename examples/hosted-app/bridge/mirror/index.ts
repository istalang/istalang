/**
 * A tab: one person's runtime in the browser, over a store of its own, running the views they open
 * (view.ts). The page runs one, and the scenario one per visit.
 *
 * - **Opening** restores the instance from the server's document and feeds it the view's latest
 *   props. From then on every input is one door call, run here with no round trip, and one post of
 *   the document it made.
 * - **It binds no extern**: an instance reaches the server only through its calls, so reaching one is
 *   a broken app, thrown.
 * - **Every turn takes its turn** (serially.ts), inputs, posts and pushes of every view alike. A push
 *   handler never waits for its turn: a push may come of the tab's own post, which waits for the
 *   server to deliver it. So a push counts as delivered once queued, and whoever reads a view after
 *   a post that may have pushed to it awaits `settled()`.
 */

import { decodeJson } from 'istalang/json';
import { memoryStore } from 'istalang/store';
import type { Input, Json, Output, PersonId, ViewKey } from '../contract.ts';
import { deploy, refusingExterns, type World } from '../program/world.ts';
import { serially } from '../serially.ts';
import { text } from '../sync/document.ts';
import type { Refused, Transport } from '../wire.ts';
import { type OpenedView, openedView } from './view.ts';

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
    return openedView(
      {
        door: (input) => door(instance, input),
        snapshot: () => decodeJson(store.readSnapshot(instance) ?? 'null') as Json,
        restore: (snapshot) => store.writeSnapshots(new Map([[instance, text(snapshot)]])),
        post: (posted) => transport.post(person, view, posted),
        current: async () => {
          const current = await transport.open(person, view);
          return current._type === 'Opened' ? current : undefined;
        },
        listen: (onPush) => transport.listen(person, view, onPush),
        turn,
        onFailed,
      },
      opened,
    );
  };
  return { open };
}
