/**
 * A set each generic function leaves its instantiation, closed over the generic functions its code
 * calls (§8.1): what an instantiation alone decides, such as the requirement calls whose witness
 * only it chooses (constructs/declarations/expansion/) or the instances whose codec only it finds
 * (reach.ts). A caller reads each callee's set through the call, as the call instantiates it.
 *
 * - **A cycle of calls is closed together:** the functions that call each other, a strongly
 *   connected component of the graph of these calls, each read the others' items through the calls
 *   inside it, round after round, until every member's own items have reached every other. One
 *   entry, keyed by its members, closes a component, each member reading its own set off it, so an
 *   answer never depends on which member was asked first, and no entry reads its own while it
 *   computes: what a member reads of a function outside its component is that component's entry.
 * - **The rounds stop at the component's size,** or once one adds nothing: every item reaches every
 *   member along a path of calls no longer than that. A call inside the component that grows its type arguments would
 *   make items without end; the expansion rule reports that call's own edge, so the items its
 *   further rounds would make are never needed.
 * - **A function's call of itself is no edge:** it leaves only the function's own items again, at
 *   type arguments whose growth the expansion rule judges by that call.
 */

import { distinctItems } from '../../../../foundation/structures/equality.ts';
import { nodesReachedFrom } from '../../../../foundation/structures/graphs/reachable.ts';
import { stronglyConnected } from '../../../../foundation/structures/graphs/strongly-connected.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import type { FunctionCall } from '../../surface/calls/resolved-call.ts';

/** What a set closed over callees is made of, for one table. */
interface ClosureOptions<Item> {
  /** Unique among the revision's tables; the table of calls is named after it. */
  readonly name: string;
  /** The items `declaration`'s own code leaves its instantiation. */
  readonly own: (declaration: FunctionDeclaration) => readonly Item[];
  /** The calls of `declaration`'s through which it leaves what their callees leave. */
  readonly calls: (declaration: FunctionDeclaration) => readonly FunctionCall[];
  /** `items`, a callee's, as `call` in `caller` instantiates them, kept where `caller` leaves them. */
  readonly through: (
    caller: FunctionDeclaration,
    call: FunctionCall,
    items: readonly Item[],
  ) => readonly Item[];
  /** Equal for items alike, which a member keeps once. */
  readonly keyOf: (item: Item) => string;
}

/** Each function's set (the banner), read off its component's entry among `checker`'s. */
export function calleeClosure<Item>(
  checker: Pick<CheckerContext, 'entries' | 'typeKeys'>,
  options: ClosureOptions<Item>,
): (declaration: FunctionDeclaration) => readonly Item[] {
  const { entries, typeKeys } = checker;
  const callsOf = entries.table({
    name: `${options.name}: calls`,
    compute: (declaration: FunctionDeclaration) =>
      options.calls(declaration).filter((call) => call.function !== declaration),
  });
  const componentOf = entries.table({
    name: `${options.name}: component`,
    compute: (declaration: FunctionDeclaration): Component => {
      const members = componentIn(declaration, (caller) =>
        callsOf.get(caller).map((call) => call.function),
      ).toSorted((first, second) => typeKeys.identityOf(first) - typeKeys.identityOf(second));
      return { key: members.map((member) => typeKeys.identityOf(member)).join(' '), members };
    },
  });
  const components: EntryTable<
    CheckerNote,
    string,
    ClosedSets<Item>,
    Component['members']
  > = entries.table({
    name: options.name,
    compute: (_key: string, members: Component['members']) =>
      closedTogether(members, { ...options, callsOf: (member) => callsOf.get(member), closed }),
  });
  function closed(declaration: FunctionDeclaration): readonly Item[] {
    const { key, members } = componentOf.get(declaration);
    return components.get(key, members).get(declaration) ?? [];
  }
  return closed;
}

/** A strongly connected component of calls: its members, in one order, and the key they make. */
interface Component {
  readonly key: string;
  readonly members: readonly FunctionDeclaration[];
}

/** Each member's set of one component. */
type ClosedSets<Item> = ReadonlyMap<FunctionDeclaration, readonly Item[]>;

/**
 * The sets of `members`, one component, closed together (the banner): `callsOf` each one's calls,
 * `closed` the set of a callee outside.
 */
function closedTogether<Item>(
  members: readonly FunctionDeclaration[],
  options: ClosureOptions<Item> & {
    readonly callsOf: (member: FunctionDeclaration) => readonly FunctionCall[];
    readonly closed: (callee: FunctionDeclaration) => readonly Item[];
  },
): ClosedSets<Item> {
  const { own, through, keyOf, callsOf, closed } = options;
  const inside = new Set(members);
  // Items of one key are alike: the key alone tells them apart.
  const distinct = (items: readonly Item[]) => distinctItems(items, () => true, keyOf);
  /** What `member` reads through its calls inside the component (`within`) or out of it. */
  const read = (
    member: FunctionDeclaration,
    within: boolean,
    setOf: (callee: FunctionDeclaration) => readonly Item[] | undefined,
  ) =>
    callsOf(member)
      .filter((call) => inside.has(call.function) === within)
      .flatMap((call) => through(member, call, setOf(call.function) ?? []));
  let sets: ClosedSets<Item> = new Map(
    members.map((member) => [member, distinct([...own(member), ...read(member, false, closed)])]),
  );
  for (let round = 1; round < members.length; round += 1) {
    const before = sets;
    const after: ClosedSets<Item> = new Map(
      members.map((member) => {
        const relayed = read(member, true, (callee) => before.get(callee));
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

/** The functions `declaration` calls and is called back by, through `callees`, itself among them. */
function componentIn(
  declaration: FunctionDeclaration,
  callees: (caller: FunctionDeclaration) => readonly FunctionDeclaration[],
): readonly FunctionDeclaration[] {
  const reached = nodesReachedFrom([declaration], callees);
  const componentOfNode = stronglyConnected(
    [...reached].flatMap((from) => callees(from).map((to) => ({ from, to }))),
  );
  const own = componentOfNode(declaration);
  return own === undefined
    ? [declaration]
    : [...reached].filter((each) => componentOfNode(each) === own);
}
