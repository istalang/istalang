/**
 * A set per node of a directed graph, closed over its edges: each node's own items, and those of
 * every node an edge leads to, each read through the edge. The checker closes, for one, what each
 * generic function leaves its instantiation over the functions it calls (§8.1), and what a
 * declaration's instantiation must reduce over its callees and the generic types it names.
 *
 * - **A cycle of edges is closed together:** the nodes of a strongly connected component each read
 *   the others' items through the edges inside it, round after round, until every member's own
 *   items have reached every other. One entry, keyed by its members, closes a component, each member
 *   reading its own set off it, so an answer never depends on which member was asked first, and no
 *   entry reads its own while it computes: what a member reads of a node outside its component is
 *   that component's entry. An entry reading itself instead would answer its table's stand-in for
 *   good (memo/entries/), losing every item of the cycle.
 * - **The rounds stop at the component's size,** or once one adds nothing: every item reaches every
 *   member along a path no longer than that. An edge inside the component that grows what it reads
 *   through would make items without end; the rule judging such growth reports that edge itself, so
 *   the items its further rounds would make are never needed.
 * - **A node's edge to itself is none:** it leaves only the node's own items again, read through
 *   the edge, whose growth the same rule judges by that edge.
 */

import { distinctItems, type Equality, sameEntries, sameItems } from '../equality.ts';
import type { TableOptions } from '../memo/entries/entry.ts';
import type { Entries, EntryTable } from '../memo/entries/index.ts';
import { nodesReachedFrom } from './reachable.ts';
import { stronglyConnected } from './strongly-connected.ts';

/** What a set closed over edges is made of, for one table. */
export interface ClosedSetOptions<Node extends object, Edge, Item> {
  /** Unique among the revision's tables; the tables of edges and components are named after it. */
  readonly name: string;
  /** A number of `node`'s own, the same in every revision: it orders a component's members. */
  readonly identityOf: (node: Node) => number;
  /** The items `node` holds itself. */
  readonly own: (node: Node) => readonly Item[];
  /** The edges of `node` through which it holds what their targets hold. */
  readonly edgesOf: (node: Node) => readonly Edge[];
  readonly targetOf: (edge: Edge) => Node;
  /** `items`, `edge`'s target's, read through `edge` as `node` holds them. */
  readonly through: (node: Node, edge: Edge, items: readonly Item[]) => readonly Item[];
  /** Equal for items alike, which a member keeps once. */
  readonly keyOf: (item: Item) => string;
  /** Whether two items are one, for an answer computed again (early cutoff); identity unless given. */
  readonly equal?: Equality<Item>;
  /**
   * How a node's edges answer where computing them reaches them again (memo/entries/): where
   * `edgesOf` reads what may read a node's set back, a cycle through the table's own entries.
   */
  readonly cyclicEdges?: TableOptions<Node, readonly Edge[], void>['cyclic'];
}

/** Each node's set (the banner), read off its component's entry among `entries`'. */
export function closedSets<Note, Node extends object, Edge, Item>(
  entries: Entries<Note>,
  options: ClosedSetOptions<Node, Edge, Item>,
): (node: Node) => readonly Item[] {
  const { name, identityOf, edgesOf, targetOf, cyclicEdges } = options;
  const edgesTable = entries.table({
    name: `${name}: edges`,
    compute: (node: Node) => edgesOf(node).filter((edge) => targetOf(edge) !== node),
    ...(cyclicEdges === undefined ? {} : { cyclic: cyclicEdges }),
  });
  const edges = (node: Node) => edgesTable.get(node);
  const componentOf = entries.table({
    name: `${name}: component`,
    compute: (node: Node): Component<Node> => {
      const members = componentIn(node, (from) => edges(from).map(targetOf)).toSorted(
        (first, second) => identityOf(first) - identityOf(second),
      );
      return { key: members.map(identityOf).join(' '), members };
    },
  });
  const components: EntryTable<
    Note,
    string,
    ClosedSets<Node, Item>,
    readonly Node[]
  > = entries.table({
    name,
    compute: (_key: string, members: readonly Node[]) =>
      closedTogether(members, { ...options, edges, closed }),
    equal: sameEntries(sameItems(options.equal)),
  });
  function closed(node: Node): readonly Item[] {
    const { key, members } = componentOf.get(node);
    return components.get(key, members).get(node) ?? [];
  }
  return closed;
}

/** A strongly connected component: its members, in one order, and the key they make. */
interface Component<Node> {
  readonly key: string;
  readonly members: readonly Node[];
}

/** Each member's set of one component. */
type ClosedSets<Node, Item> = ReadonlyMap<Node, readonly Item[]>;

/**
 * The sets of `members`, one component, closed together (the banner): `edges` each one's edges,
 * `closed` the set of a target outside.
 */
function closedTogether<Node extends object, Edge, Item>(
  members: readonly Node[],
  options: ClosedSetOptions<Node, Edge, Item> & {
    readonly edges: (node: Node) => readonly Edge[];
    readonly closed: (target: Node) => readonly Item[];
  },
): ClosedSets<Node, Item> {
  const { own, through, keyOf, targetOf, edges, closed } = options;
  const inside = new Set(members);
  // Items of one key are alike: the key alone tells them apart.
  const distinct = (items: readonly Item[]) => distinctItems(items, () => true, keyOf);
  /** What `member` reads through its edges inside the component (`within`) or out of it. */
  const read = (
    member: Node,
    within: boolean,
    setOf: (target: Node) => readonly Item[] | undefined,
  ) =>
    edges(member)
      .filter((edge) => inside.has(targetOf(edge)) === within)
      .flatMap((edge) => through(member, edge, setOf(targetOf(edge)) ?? []));
  let sets: ClosedSets<Node, Item> = new Map(
    members.map((member) => [member, distinct([...own(member), ...read(member, false, closed)])]),
  );
  for (let round = 1; round < members.length; round += 1) {
    const before = sets;
    const after: ClosedSets<Node, Item> = new Map(
      members.map((member) => {
        const relayed = read(member, true, (target) => before.get(target));
        return [member, distinct([...(before.get(member) ?? []), ...relayed])];
      }),
    );
    sets = after;
    if (members.every((member) => after.get(member)?.length === before.get(member)?.length)) {
      break;
    }
  }
  return sets;
}

/** The nodes `node` reaches and is reached back by, through `targets`, itself among them. */
function componentIn<Node>(node: Node, targets: (from: Node) => readonly Node[]): readonly Node[] {
  const reached = nodesReachedFrom([node], targets);
  const componentOfNode = stronglyConnected(
    [...reached].flatMap((from) => targets(from).map((to) => ({ from, to }))),
  );
  const own = componentOfNode(node);
  return own === undefined ? [node] : [...reached].filter((each) => componentOfNode(each) === own);
}
