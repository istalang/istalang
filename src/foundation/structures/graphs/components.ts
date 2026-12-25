/**
 * The strongly connected component of each node of a directed graph known only by asking a node
 * for the nodes it leads to: the members of a recursive group of functions, or of a cycle of
 * declarations closed together (closed-sets.ts). One entry per node, so an edit moving no edge
 * under a node keeps its component.
 *
 * - **A node's component is found among the nodes no component is known of yet.** The components of
 *   what a node leads to are produced before its own (`askedFirst`, memo/entries/), so its walk
 *   meets them at once and goes no further: a chain of nodes is walked once in all, where a walk
 *   of everything each node reaches walked a chain's rest again for each of its nodes.
 * - **A known component holding the node is the node's,** which a walk stopping at known nodes
 *   could not otherwise tell from one it only leads to.
 */

import { sameItems } from '../equality.ts';
import type { Entries, EntryTable } from '../memo/entries/index.ts';
import { nodesReachedFrom } from './reachable.ts';
import { stronglyConnected } from './strongly-connected.ts';

/** What the components of one graph are made of, for one table. */
export interface ComponentOptions<Node extends object> {
  /** Unique among the revision's tables. */
  readonly name: string;
  /** The nodes `node`'s edges lead to. */
  readonly targetsOf: (node: Node) => readonly Node[];
  /** Orders a component's members, alike in every revision, so each member names it alike. */
  readonly before: (first: Node, second: Node) => number;
}

/** Each node's component (the banner): its members in order, itself alone where on no cycle. */
export function componentsIn<Note, Node extends object>(
  entries: Entries<Note>,
  { name, targetsOf, before }: ComponentOptions<Node>,
): (node: Node) => readonly Node[] {
  const components: EntryTable<Note, Node, readonly Node[]> = entries.table<Node, readonly Node[]>({
    name,
    compute: (node: Node) => {
      let holding: readonly Node[] | undefined;
      const walked = nodesReachedFrom([node], (from) =>
        targetsOf(from).filter((target) => {
          // One computing now is a node no component is known of: a later revision taking it over
          // asks again for what it read, which leads back to it.
          const unknown = target === node || components.running(target);
          const known = unknown ? undefined : components.computed(target);
          holding ??= known?.includes(node) === true ? known : undefined;
          return known === undefined;
        }),
      );
      if (holding !== undefined) {
        return holding;
      }
      const componentOf = stronglyConnected(
        [...walked].flatMap((from) =>
          targetsOf(from).flatMap((to) => (walked.has(to) ? [{ from, to }] : [])),
        ),
      );
      const own = componentOf(node);
      return own === undefined
        ? [node]
        : [...walked].filter((each) => componentOf(each) === own).sort(before);
    },
    equal: sameItems(),
    askedFirst: (node) => targetsOf(node).map((target) => ({ key: target, context: undefined })),
  });
  return (node) => components.get(node);
}
