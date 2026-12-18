/**
 * A person at a tab, as the scenario plays them: they find inputs and buttons by the labels they
 * see, and each thing they do comes back as the line the scenario logs. The tab underneath is the
 * one the page runs (bridge/client/tab.ts).
 */

import { createTab, type OpenedView } from '../bridge/client/tab.ts';
import { jsonText } from '../bridge/json.ts';
import type { World } from '../bridge/program/world.ts';
import { type ByType, byType } from '../bridge/variants.ts';
import type { Outcome, Reply, Transport, ViewKey } from '../bridge/wire.ts';
import { type InputNode, type Node, nodesOf, textOf } from '../platform/components/nodes.ts';
import type { Member } from '../platform/installation.ts';

/** How much of a value a line shows. */
const PREVIEW_CHARS = 200;

/** `value` as the scenario's lines show it. */
export const shown = (value: unknown): string => jsonText(value).slice(0, PREVIEW_CHARS);

/** A view open in a person's tab, and the patches pushes to it drew. */
export interface Visit {
  readonly opened: OpenedView;
  readonly pushed: () => number;
}

const outcomeLines: ByType<Outcome, string> = {
  Refused: ({ why }) => `refused: ${why}`,
  Responded: ({ value, taken }) => `responded ${shown(value)} → ${taken ? 'taken' : 'refused'}`,
  Called: ({ run, arg, state }) => `called ${run.split('(')[0]} ${shown(arg)} → ${state}`,
};

/** What a press's reply says. */
const pressLines: ByType<Reply, string | undefined> = {
  Refused: ({ why }) => why,
  Answered: ({ outcome }) => outcome && byType(outcomeLines, outcome),
  Opened: () => 'opened',
};

/** Whether `node` is an input, whose edits go to its state. */
const isInput = (node: Node): node is InputNode => 'key' in node;

/** The node at the path of the first `visit` draws that `match` takes. */
const drawnAt = (visit: Visit, match: (node: Node) => boolean) =>
  [...nodesOf(visit.opened.drawing)].find(([, node]) => match(node));

const inputOf = (visit: Visit, label: string): InputNode => {
  const [, input] = drawnAt(visit, (node) => isInput(node) && node.label === label) ?? [];
  if (input === undefined || !isInput(input)) {
    throw new Error(`No input ${label} is drawn.`);
  }
  return input;
};

export type Visitor = ReturnType<typeof visitorOf>;

/** `member` at a new tab over `transport`. */
export function visitorOf(world: World, transport: Transport, member: Member) {
  const tab = createTab(world, transport, member.person.id);
  const visits: Visit[] = [];
  return {
    open: async (view: ViewKey): Promise<Visit> => {
      let pushed = 0;
      const opened = await tab.open(view, (_push, patches) => {
        pushed += patches.length;
      });
      if (!('drawing' in opened)) {
        throw new Error(`${member.person.name} may not open ${view}: ${opened.why}`);
      }
      const visit = { opened, pushed: () => pushed };
      visits.push(visit);
      return visit;
    },
    /** Closes every view the tab opened: it listens for no more pushes. */
    close: () => {
      for (const { opened } of visits) {
        opened.close();
      }
    },
    text: (visit: Visit) => textOf(visit.opened.drawing),
    /** What a local edit cost: its patches, their bytes, and the answers it fetched. */
    edit: async (visit: Visit, label: string, value: string | bigint | boolean) => {
      const { patches, fetched } = await tab.edit(visit.opened, inputOf(visit, label), value);
      return {
        patches: patches.length,
        bytes: jsonText(patches).length,
        ...(fetched === undefined ? {} : { fetched }),
      };
    },
    settle: async (visit: Visit) => {
      const sent = await tab.settle(visit.opened);
      return sent.length === 0
        ? 'nothing to sync'
        : `synced ${sent.length} edit(s), ${jsonText(sent).length} bytes`;
    },
    press: async (visit: Visit, label: string) => {
      const [path] =
        drawnAt(visit, (node) => node._type === 'Button' && node.label === label) ?? [];
      return path === undefined
        ? 'no such button here'
        : byType(pressLines, await tab.press(visit.opened, path));
    },
  };
}
