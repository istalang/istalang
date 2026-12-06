/**
 * A set each generic function leaves its instantiation, closed over the generic functions its code
 * calls (§8.1): what an instantiation alone decides, such as the requirement calls whose witness
 * only it chooses (constructs/declarations/expansion/) or the instances whose codec only it finds
 * (reach.ts). A caller reads each callee's set through the call, as the call instantiates it.
 *
 * - **A cycle of calls is closed together:** the functions that call each other, a strongly
 *   connected component of the graph of these calls, each read the others' items through the calls
 *   inside it, round after round, until every member's own items have reached every other. So an
 *   answer never depends on which member was asked first, and no entry reads its own while it
 *   computes: what a member reads of a function outside its component is that function's entry.
 * - **The rounds stop at the component's size:** every item reaches every member along a path of
 *   calls no longer than that. A call inside the component that grows its type arguments would
 *   make items without end; the expansion rule reports that call's own edge, so the items its
 *   further rounds would make are never needed.
 * - **A function's call of itself is no edge:** it leaves only the function's own items again, at
 *   type arguments whose growth the expansion rule judges by that call.
 */

import { distinctItems } from '../../../../foundation/structures/equality.ts';
import { nodesReachedFrom } from '../../../../foundation/structures/graphs/reachable.ts';
import { stronglyConnected } from '../../../../foundation/structures/graphs/strongly-connected.ts';
import type { Entries, EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerNote } from '../../contexts/context.ts';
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

/** Each function's set (the banner), an entry per function of `entries`. */
export function calleeClosure<Item>(
  entries: Entries<CheckerNote>,
  options: ClosureOptions<Item>,
): (declaration: FunctionDeclaration) => readonly Item[] {
  const { name, own, calls, through, keyOf } = options;
  const callsOf = entries.table({
    name: `${name}: calls`,
    compute: (declaration: FunctionDeclaration) =>
      calls(declaration).filter((call) => call.function !== declaration),
  });
  const table: EntryTable<CheckerNote, FunctionDeclaration, readonly Item[]> = entries.table({
    name,
    compute: (declaration: FunctionDeclaration): readonly Item[] => {
      const members = componentOf(declaration, (each) =>
        callsOf.get(each).map((call) => call.function),
      );
      const inside = new Set(members);
      /** What `member` reads through its calls inside the component (`within`) or out of it. */
      const read = (
        member: FunctionDeclaration,
        within: boolean,
        setOf: (callee: FunctionDeclaration) => readonly Item[] | undefined,
      ) =>
        callsOf
          .get(member)
          .filter((call) => inside.has(call.function) === within)
          .flatMap((call) => through(member, call, setOf(call.function) ?? []));
      // Items of one key are alike: the key alone tells them apart.
      const distinct = (items: readonly Item[]) => distinctItems(items, () => true, keyOf);
      let sets = new Map(
        members.map((member) => {
          const outside = read(member, false, (callee) => table.get(callee));
          return [member, distinct([...own(member), ...outside])];
        }),
      );
      for (let round = 1; round < members.length; round += 1) {
        const before = sets;
        sets = new Map(
          members.map((member) => {
            const relayed = read(member, true, (callee) => before.get(callee));
            return [member, distinct([...(before.get(member) ?? []), ...relayed])];
          }),
        );
      }
      return sets.get(declaration) ?? [];
    },
  });
  return (declaration) => table.get(declaration);
}

/** The functions `declaration` calls and is called back by, through `callees`, itself among them. */
function componentOf(
  declaration: FunctionDeclaration,
  callees: (caller: FunctionDeclaration) => readonly FunctionDeclaration[],
): readonly FunctionDeclaration[] {
  const reached = nodesReachedFrom([declaration], callees);
  const componentIn = stronglyConnected(
    [...reached].flatMap((from) => callees(from).map((to) => ({ from, to }))),
  );
  const own = componentIn(declaration);
  return own === undefined
    ? [declaration]
    : [...reached].filter((each) => componentIn(each) === own);
}
