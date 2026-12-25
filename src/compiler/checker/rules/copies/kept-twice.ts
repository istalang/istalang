/**
 * A value kept twice in one holder (proposal 25B, rule 2: "two holders of one value inside the
 * flow's own composites count as two"): `batch.push(o); batch.push(o)`, `(xs, xs)`. The holder
 * then holds one node twice, so opening it through either copies, and both leaving leaves two
 * holders; the second keep writes the `clone`.
 *
 * - **A keep** puts a value read out of a variable at its name into a holder: a call whose summary
 *   keeps the argument in another argument's value (by its root), a write into a place (its root),
 *   a value made of parts (the value made).
 * - **A holder is a value of the flow,** whatever made it: a value made of parts is the holder its
 *   parts are kept in, and so is the variable it is then copied into, since a copy hands the node
 *   on. So `let grid = [row]` then `grid.push(row)` keeps `row` twice in `grid`.
 * - **A holder kept in another hands its keeps on** (`handedOn`): the outer one holds, through it,
 *   what it keeps, so `grid.push([row])` and `let a = [row]; grid.push(a)` each keep `row` in
 *   `grid`. A `clone` of the inner one is a holder of its own and hands on nothing; nor does a
 *   handle, which names its state and holds none of it: what it keeps is in state already.
 * - **The same value** is the variable's, unchanged since: the keeps are counted on each path until
 *   the variable or the holder is written whole or let go of, so a loop keeping the item of each
 *   pass keeps a value of its own each time.
 * - **State is one holder:** at most one holder of a value leaves the flow without `clone`, so two
 *   keeps of it in state, in one handle's or two, or in a holder state then keeps, are two.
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
  const sites: NodeOf<string>[] = [];
  const keeping = (reporting: boolean): ForwardRule<Known> => ({
    join: (states) => new Map(states.flatMap((state) => [...state])),
    settled: (earlier, later) => later.size === earlier.size,
    enter: (state) => new Map(state),
    operation: (operation, known) => {
      keptAfter(known, operation, {
        keeps: keptBy(operation),
        handedOn: handedOn(copy, summaryAt, operation),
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
 * The keeps of one holder handed on to the holder keyed `to`, at the use `site`; `from`, the values
 * of the flow that holder is (`holdersOf`).
 */
interface HandedOn {
  readonly from: readonly ValueId[];
  readonly to: string;
  readonly site: NodeOf<string> | undefined;
}

/**
 * What `operation` hands on (the banner): a copy, its source's keeps to the value written; a keep
 * of a holder, that holder's keeps to the one it is kept in.
 */
function handedOn(copy: CopyFlow, summaryAt: SummaryAt, operation: Operation): readonly HandedOn[] {
  if (operation.op === 'copy') {
    const to = `value:${operation.into}`;
    return [{ from: holdersOf(copy, operation.from), to, site: undefined }];
  }
  return keptValuesOf(copy, summaryAt, operation).flatMap(({ value, into }) => {
    const to = holderKey(into);
    return to === undefined || copy.fromClone(value)
      ? []
      : [{ from: holdersOf(copy, value), to, site: copy.siteOf(value) }];
  });
}

/**
 * The holders `value` is: itself, the variable it is read out of at its name, the value made; none
 * for a value holding no node of its own, a handle's among them.
 */
function holdersOf(copy: CopyFlow, value: ValueId): readonly ValueId[] {
  if (!copy.mayHoldNodes(value)) {
    return [];
  }
  const origin = originOf(copy, value);
  const made = origin?.op === 'make' ? origin.into : undefined;
  return [...new Set([value, copy.sourceOf(value), made])].filter((each) => each !== undefined);
}

/**
 * Updates the keeps `known` before `operation` to after it, `keeps` being its keeps: one already
 * known is a value kept twice, reported, and so is one a holder hands on to a holder already
 * keeping the value, at the use handing it on.
 */
function keptAfter(
  known: Known,
  operation: Operation,
  {
    keeps,
    handedOn: handed,
    report,
  }: {
    readonly keeps: readonly Keep[];
    readonly handedOn: readonly HandedOn[];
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
  // What earlier operations kept is handed on; what this one keeps, it keeps once, by whichever of
  // its effects (`slot.put(order)` keeps `order` in `slot`, and `slot` in the state of its result).
  const before = [...known];
  for (const keep of keeps) {
    kept(`${holderKey(keep.into)}|${keep.variable}`, keep.site);
  }
  if (operation.op === 'write' && operation.place.path.length === 0) {
    forget(known, operation.place.root);
  }
  for (const [key, site] of keepsHandedOn(before, handed)) {
    kept(key, site);
  }
  // A value let go of is no more: a keep of the variable after is of a value written since, on
  // every path the flow's tests allow.
  if (operation.op === 'release') {
    for (const value of operation.values) {
      forget(known, value);
    }
  }
}

/**
 * The keeps `handed` hands on of those known `before`, each with the use handing it on: a holder
 * under several values of the flow (the value made, a conversion of it, the variable read at its
 * name) hands each of its keeps on once.
 */
function keepsHandedOn(
  before: readonly (readonly [string, NodeOf<string>])[],
  handed: readonly HandedOn[],
): readonly (readonly [string, NodeOf<string>])[] {
  return handed.flatMap(({ from, to, site }) => {
    const holders = new Set(from.map((each) => `value:${each}`));
    const keeps = new Map<string, NodeOf<string>>();
    for (const [key, keptAt] of before) {
      const [holder, variable] = key.split('|');
      if (holder !== undefined && holder !== to && holders.has(holder)) {
        keeps.set(`${to}|${variable}`, site ?? keptAt);
      }
    }
    return [...keeps];
  });
}

/** Forgets the keeps of `value`, and in it, once it is written whole. */
function forget(kept: Known, value: ValueId): void {
  for (const key of [...kept.keys()]) {
    const [holder, variable] = key.split('|');
    if (variable === String(value) || holder === `value:${value}`) {
      kept.delete(key);
    }
  }
}

/**
 * What tells holders a value is kept in apart: the value at their root, the value made being one;
 * the state of the flow's handles is one, since at most one holder of a value leaves the flow without
 * `clone`; none for state no value of the flow roots, which a callee may overwrite as it keeps.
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
