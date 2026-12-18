/**
 * A person at a tab, as the scenario plays them: they find inputs and buttons by the labels they
 * see, and each thing they do comes back as the line the scenario logs. The tab underneath is the
 * one the page runs (bridge/mirror/index.ts).
 */

import { encodeJson } from 'istalang/json';
import type { Json, ViewKey } from '../bridge/contract.ts';
import { createTab } from '../bridge/mirror/index.ts';
import type { OpenedView } from '../bridge/mirror/view.ts';
import type { World } from '../bridge/program/world.ts';
import type { Transport } from '../bridge/wire.ts';
import { type Node, nodesOf, textOf } from '../platform/components/nodes.ts';
import type { Member } from '../platform/installation.ts';

/** How much of a value a line shows. */
const PREVIEW_CHARS = 200;

/** How long a step waits for a push it expects. */
const PUSH_WAIT_MS = 5000;

/** `value` as the scenario's lines show it. */
export const shown = (value: unknown): string => encodeJson(value).slice(0, PREVIEW_CHARS);

/** The path of the first node `opened` draws that `match` takes. */
const pathOf = (opened: OpenedView, match: (node: Node) => boolean): string | undefined =>
  [...nodesOf(opened.drawing())].find(([, node]) => match(node))?.[0];

const labelled = (label: string) => (node: Node) => 'label' in node && node.label === label;

export type Visitor = ReturnType<typeof visitorOf>;

/** `member` at a new tab over `transport`. */
export function visitorOf(world: World, transport: Transport, member: Member) {
  const tab = createTab(world, transport, member.person.id, (error) => {
    throw error;
  });
  const visits: OpenedView[] = [];
  /** What `value` at the node labelled `label` did: nothing to say, or why it was refused. */
  const act = async (opened: OpenedView, label: string, value: Json): Promise<string> => {
    const node = pathOf(opened, labelled(label));
    if (node === undefined) {
      return `no ${label} here`;
    }
    const refused = await opened.input({ _type: 'Event', node, value });
    await opened.settled();
    return refused ?? 'ok';
  };
  return {
    open: async (view: ViewKey): Promise<OpenedView> => {
      const opened = await tab.open(view);
      if (opened._type === 'Refused') {
        throw new Error(`${member.person.name} may not open ${view}: ${opened.why}`);
      }
      visits.push(opened);
      return opened;
    },
    /** Closes every view the tab opened: it listens for no more pushes. */
    close: () => {
      for (const opened of visits) {
        opened.close();
      }
    },
    text: (opened: OpenedView) => textOf(opened.drawing()),
    /**
     * Waits until `opened` draws what `drawn` takes: a push comes in its own time (over HTTP, after
     * the post that caused it settles), so a step reading what someone's action pushed waits for it.
     */
    until: (opened: OpenedView, drawn: (text: string) => boolean): Promise<void> => {
      const { promise, resolve, reject } = Promise.withResolvers<void>();
      const timer = setTimeout(
        () => reject(new Error(`${textOf(opened.drawing())} never came`)),
        PUSH_WAIT_MS,
      );
      const check = () => {
        if (drawn(textOf(opened.drawing()))) {
          clearTimeout(timer);
          unsubscribe();
          resolve();
        }
      };
      const unsubscribe = opened.subscribe(check);
      check();
      return promise;
    },
    edit: (opened: OpenedView, label: string, value: string | number | boolean) =>
      act(opened, label, value),
    press: (opened: OpenedView, label: string) => act(opened, label, null),
  };
}
