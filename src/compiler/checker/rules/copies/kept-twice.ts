/**
 * A value kept twice in one holder (proposal 25B, rule 2: "two holders of one value inside the
 * flow's own composites count as two"): `batch.push(o); batch.push(o)`, `(xs, xs)`. The holder
 * then holds one node twice, so opening it through either copies, and both leaving leaves two
 * holders; the second keep writes the `clone`.
 *
 * - **A keep** puts a value read out of a variable at its name into a holder: a call whose summary
 *   keeps the argument in another argument's value (by its root), a write into a place (its root),
 *   a value made of parts (the value made).
 * - **The same value** is the variable's, unchanged since: the keeps are counted on each path until
 *   the variable or the holder is written whole or let go of, so a loop keeping the item of each
 *   pass keeps a value of its own each time.
 * - **State is one holder:** at most one holder of a value leaves the flow without `clone`, so two
 *   keeps of it in state, in one handle's or two, or in a value the flow made and state then keeps,
 *   are two.
 * - Only a value that may hold an unbounded node copies twice held, and one from `clone` is a holder
 *   of its own.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { Operation, ValueId } from '../../surface/flow/flow-ir.ts';
import { type ForwardRule, runForward } from '../flow/solve.ts';
import type { SummaryAt } from './blame.ts';
import type { CopyFlow } from './flow-facts.ts';
import { originOf } from './flow-values.ts';
import { type Keep, type KeptIn, keepsOf, keptValuesOf } from './keeps.ts';

/** The uses of a value kept a second time in one holder (the banner). */
export function keptTwiceSites(
  copy: CopyFlow,
  { summaryAt }: { readonly summaryAt: SummaryAt },
): readonly NodeOf<string>[] {
  const { flow } = copy;
  const keptBy = (operation: Operation) =>
    keepsOf(copy, summaryAt, operation).filter(
      ({ variable, into }) => copy.mayHoldNodes(variable) && holderKey(into) !== undefined,
    );
  // The values made in the flow an operation keeps in state, whose own keeps leave with them.
  const madeKeptInState = (operation: Operation) =>
    keptValuesOf(copy, summaryAt, operation).flatMap(({ value, into }) => {
      const origin =
        into.kind === 'kept' && into.root !== undefined ? originOf(copy, value) : undefined;
      return origin?.op === 'make' ? [origin.into] : [];
    });
  const sites: NodeOf<string>[] = [];
  const keeping = (reporting: boolean): ForwardRule<Known> => ({
    join: (states) => new Map(states.flatMap((state) => [...state])),
    settled: (earlier, later) => later.size === earlier.size,
    enter: (state) => new Map(state),
    operation: (operation, known) => {
      keptAfter(known, operation, {
        keeps: keptBy(operation),
        madeKeptInState: madeKeptInState(operation),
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
        new Map(entering),
      );
    }
  });
  return sites;
}

/** The keeps known at a position, `holder|variable`, each with the use that kept it. */
type Known = Map<string, NodeOf<string>>;

/**
 * Updates the keeps `known` before `operation` to after it, `keeps` being its keeps: one already
 * known is a value kept twice, reported. What a value made in the flow keeps, kept in state with
 * it, is kept in state.
 */
function keptAfter(
  known: Known,
  operation: Operation,
  {
    keeps,
    madeKeptInState,
    report,
  }: {
    readonly keeps: readonly Keep[];
    readonly madeKeptInState: readonly ValueId[];
    readonly report: ((site: NodeOf<string>) => void) | undefined;
  },
): void {
  // What the operation writes whole is a new value before anything is kept in it.
  if ('into' in operation) {
    forget(known, operation.into);
  }
  const kept = (key: string, site: NodeOf<string>) => {
    if (known.has(key)) {
      report?.(site);
    }
    known.set(key, site);
  };
  for (const keep of keeps) {
    kept(`${holderKey(keep.into)}|${keep.variable}`, keep.site);
  }
  for (const made of madeKeptInState) {
    for (const [key, site] of [...known]) {
      const [holder, variable] = key.split('|');
      if (holder === `made:${made}`) {
        kept(`state|${variable}`, site);
      }
    }
  }
  if (operation.op === 'write' && operation.place.path.length === 0) {
    forget(known, operation.place.root);
  }
  // A value let go of is no more: a keep of the variable after is of a value written since, on
  // every path the flow's tests allow.
  if (operation.op === 'release') {
    for (const value of operation.values) {
      forget(known, value);
    }
  }
}

/** Forgets the keeps of `value`, and in it, once it is written whole. */
function forget(kept: Known, value: ValueId): void {
  for (const key of [...kept.keys()]) {
    const [holder, variable] = key.split('|');
    if (variable === String(value) || holder === `value:${value}` || holder === `made:${value}`) {
      kept.delete(key);
    }
  }
}

/**
 * What tells holders a value is kept in apart: the value at their root, or the value made; the
 * state of the flow's handles is one, since at most one holder of a value leaves the flow without
 * `clone`; none for state no value of the flow roots, which a callee may overwrite as it keeps.
 */
function holderKey(into: KeptIn): string | undefined {
  switch (into.kind) {
    case 'value':
      return `value:${into.value}`;
    case 'kept':
      return into.root === undefined ? undefined : 'state';
    case 'made':
      return `made:${into.into}`;
    default:
      return unreachable('No other holder.');
  }
}
