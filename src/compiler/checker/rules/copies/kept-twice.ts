/**
 * A value kept twice in one holder (proposal 25B, rule 2: "two holders of one value inside the
 * flow's own composites count as two"): `batch.push(o); batch.push(o)`, `(xs, xs)`. The holder
 * then holds one node twice, so opening it through either copies, and both leaving leaves two
 * holders; the second keep writes the `clone`.
 *
 * - **A keep** puts a variable's value into a holder (keeps.ts): a call whose summary keeps the
 *   argument in another argument's value (by its root), a write into a place (its root), a value
 *   made of parts (the value made); read at the variable's name, or held inside the value kept, so
 *   `grid.push([row])` keeps `row` in `grid`, and so does `grid.push(inner)` of an `inner` made of it.
 * - **A holder is a value of the flow.** A variable written whole takes what the value written
 *   holds inside (`takenWhole`): `let grid = [row]` leaves `row` kept in `grid`, where the
 *   `grid.push(row)` after is the second keep. The value's own variable is none of them: `b = a`
 *   is a second holder of `a`'s value, the copy events' to demand (events.ts), not a keep in `b`.
 * - **The same value** is the variable's, unchanged since: the keeps are counted on each path until
 *   the variable or the holder is written whole or let go of, so a loop keeping the item of each
 *   pass keeps a value of its own each time.
 * - **State is one holder:** at most one holder of a value leaves the flow without `clone`, so two
 *   keeps of it in state, in one handle's or two, directly or inside a value state then keeps, are
 *   two.
 * - Only a value that may hold an unbounded node copies twice held, and one from `clone` is a holder
 *   of its own.
 *
 * Blame (blame.ts `keptInHolders`) asks the other way, from a holder of an opened node back to the
 * keep that handed it on; both step over the one relation of where a value comes from
 * (flow-values.ts), this one through `heldInside`.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { Operation, ValueId } from '../../surface/flow/flow-ir.ts';
import { type ForwardRule, runForward } from '../flow/solve.ts';
import type { SummaryAt } from './blame.ts';
import type { CopyFlow } from './flow-facts.ts';
import { type Keep, type KeptIn, keepsOf, variablesHeldIn } from './keeps.ts';

/** The uses of a value kept a second time in one holder (the banner). */
export function keptTwiceSites(
  copy: CopyFlow,
  { summaryAt }: { readonly summaryAt: SummaryAt },
): readonly NodeOf<string>[] {
  const { flow } = copy;
  const sites: NodeOf<string>[] = [];
  const keeping = (reporting: boolean): ForwardRule<Known> => ({
    join: (states) => joined(states),
    settled: (earlier, later) => countOf(later) === countOf(earlier),
    enter: (state) => joined([state]),
    operation: (operation, known) => {
      keptAfter(known, operation, {
        keeps: keepsOf(copy, summaryAt, operation),
        taken: takenWhole(copy, summaryAt, operation),
        report: reporting ? (site) => sites.push(site) : undefined,
      });
      return known;
    },
  });
  const reaching = runForward(flow, keeping(false), new Map());
  // Each block once more from what settled reaching it, reporting.
  const reported = keeping(true);
  flow.blocks.forEach(({ operations }, block) => {
    const entering = reaching[block];
    if (entering !== undefined) {
      operations.reduce(
        (state, operation) => reported.operation(operation, state),
        joined([entering]),
      );
    }
  });
  return sites;
}

/** The keeps known at a position: by holder (`holderKey`), the variables kept in it, each with the use that kept it. */
type Known = Map<string, Map<ValueId, NodeOf<string>>>;

/** The keeps of `states` together, in maps of their own. */
function joined(states: readonly Known[]): Known {
  const all: Known = new Map();
  for (const state of states) {
    for (const [holder, kept] of state) {
      all.set(holder, new Map([...(all.get(holder) ?? []), ...kept]));
    }
  }
  return all;
}

/** How many keeps `known` holds. */
function countOf(known: Known): number {
  return [...known.values()].reduce((count, kept) => count + kept.size, 0);
}

/** A variable written whole, and the variables whose values it then holds inside (the banner). */
interface TakenWhole {
  readonly into: ValueId;
  readonly holds: readonly ValueId[];
}

/** What `operation` writes whole into a variable: a copy into one, or a write at its name. */
function takenWhole(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  operation: Operation,
): TakenWhole | undefined {
  const written = wholeWriteOf(operation);
  if (written === undefined || copy.flow.values[written.into]?.kind !== 'variable') {
    return undefined;
  }
  const { into, from } = written;
  const own = copy.flow.values[from]?.kind === 'variable' ? from : copy.sourceOf(from);
  const holds = variablesHeldIn(copy, summaryAt, { value: from, at: operation }).filter(
    (each) => each !== own,
  );
  return { into, holds };
}

/** The value `operation` writes whole, and the value it writes it into, variable or not. */
function wholeWriteOf(
  operation: Operation,
): { readonly into: ValueId; readonly from: ValueId } | undefined {
  if (operation.op === 'copy') {
    return { into: operation.into, from: operation.from };
  }
  return operation.op === 'write' && operation.place.path.length === 0
    ? { into: operation.place.root, from: operation.value }
    : undefined;
}

/**
 * Updates the keeps `known` before `operation` to after it, `keeps` being its keeps: one already
 * known is a value kept twice, reported.
 */
function keptAfter(
  known: Known,
  operation: Operation,
  {
    keeps,
    taken,
    report,
  }: {
    readonly keeps: readonly Keep[];
    readonly taken: TakenWhole | undefined;
    readonly report: ((site: NodeOf<string>) => void) | undefined;
  },
): void {
  // What the operation writes whole is a new value before anything is kept in it.
  if ('into' in operation) {
    forget(known, operation.into);
  }
  if (taken === undefined) {
    keepEach(known, keeps, report);
  } else {
    forget(known, taken.into);
    const kept = keptIn(known, `value:${taken.into}`);
    for (const variable of taken.holds) {
      kept.set(variable, operation.site);
    }
  }
  // A value let go of is no more: a keep of the variable after is of a value written since, on
  // every path the flow's tests allow.
  if (operation.op === 'release') {
    for (const value of operation.values) {
      forget(known, value);
    }
  }
}

/** Adds `keeps` to `known`, reporting each one already there. */
function keepEach(
  known: Known,
  keeps: readonly Keep[],
  report: ((site: NodeOf<string>) => void) | undefined,
): void {
  // One use kept in several holders that are one here, two handles' state, is kept there once.
  const once = new Set<string>();
  for (const { into, variable, value, site } of keeps) {
    const holder = holderKey(into);
    const use = `${holder} ${variable} ${value}`;
    const kept = holder === undefined || once.has(use) ? undefined : keptIn(known, holder);
    once.add(use);
    if (kept?.has(variable)) {
      report?.(site);
    }
    kept?.set(variable, site);
  }
}

/** The keeps `known` holds in `holder`, to add to. */
function keptIn(known: Known, holder: string): Map<ValueId, NodeOf<string>> {
  const found = known.get(holder) ?? new Map<ValueId, NodeOf<string>>();
  known.set(holder, found);
  return found;
}

/** Forgets the keeps of `value`, and in it, once it is written whole. */
function forget(known: Known, value: ValueId): void {
  known.delete(`value:${value}`);
  for (const kept of known.values()) {
    kept.delete(value);
  }
}

/**
 * What tells holders a value is kept in apart: the value at their root, the value made being one;
 * the state of the flow's handles is one, since at most one holder of a value leaves the flow
 * without `clone`; none for state no value of the flow roots, which a callee may overwrite as it
 * keeps.
 */
function holderKey(into: KeptIn): string | undefined {
  switch (into.kind) {
    case 'value':
      return `value:${into.value}`;
    case 'kept':
      return into.root === undefined ? undefined : 'state';
    case 'made':
      return `value:${into.into}`;
    default:
      return unreachable('No other holder.');
  }
}
