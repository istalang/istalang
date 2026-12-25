/**
 * A value kept twice in one holder (proposal 25B, rule 2: "two holders of one value inside the
 * flow's own composites count as two"): `batch.push(o); batch.push(o)`, `(xs, xs)`. The holder
 * then holds one node twice, so opening it through either copies, and both leaving leaves two
 * holders; the second keep writes the `clone`.
 *
 * What a holder holds is state, counted forward on each path; what an operation puts where is the
 * flow's structure (keeps.ts). The two meet where a value is kept: it brings what it holds now.
 *
 * - **A holder is a value of the flow,** whatever made it: the root a call keeps an argument in or
 *   a write writes into, a value made of parts, a call's result holding an argument, and the value
 *   a copy or a whole write gives all that its source holds.
 * - **A collection spread** puts in the items it holds, not itself: `[...xs]` holds no `xs`.
 * - **What a value holds** is its variable's value, where it is one, and what was kept in it. So a
 *   holder kept in another brings its keeps: `let grid = [row]` then `grid.push(row)`, and
 *   `grid.push(inner)` of an `inner` made of `row`, keep `row` twice in `grid`.
 * - **The same value** is the variable's as one write gave it (`Held.written`): a keep is forgotten
 *   once its variable or its holder is written whole or let go of, so a loop keeping the item of
 *   each pass keeps a value of its own each time; and reads of one variable its writes on other
 *   paths gave, the passes of a field loop, are values apart.
 * - **State is one holder:** at most one holder of a value leaves the flow without `clone`, so two
 *   keeps of it in state, in one handle's or two, directly or inside a value state then keeps, are
 *   two.
 * - Only a value that may hold an unbounded node copies twice held, a handle's none, naming state
 *   that holds it; and one from `clone` is a holder of its own.
 * - **Where paths meet,** a holder may hold what it does on either, and a value kept brings what
 *   it may hold: it may ask for a `clone` that costs nothing, never miss one (§7.2). So `state`,
 *   written `before` ahead of a loop and `after` at each pass's end, kept each pass, is taken to
 *   keep `before` each time.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { Operation, ValueId } from '../../surface/flow/flow-ir.ts';
import { type ForwardRule, runForward } from '../flow/solve.ts';
import type { SummaryAt } from './blame.ts';
import type { CopyFlow } from './flow-facts.ts';
import { heldInResult, type KeptIn, type KeptValue, keptValuesOf } from './keeps.ts';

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
      keptAfter(copy, known, operation, {
        puts: keptValuesOf(copy, summaryAt, operation),
        given: heldInResult(copy, summaryAt, operation),
        report: reporting ? (site) => sites.push(site) : undefined,
      });
      return known;
    },
  });
  const reaching = runForward(flow, keeping(false), { held: new Map(), written: new Map() });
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

/** A variable's value as one of its writes gave it, `entry` for the one it holds at the entry. */
interface Held {
  readonly variable: ValueId;
  readonly written: string;
}

/** What is known at a position (the banner). */
interface Known {
  /** By holder (`holderKey`), the values it may hold, by `heldKey`. */
  readonly held: Map<string, Map<string, Held>>;
  /** By variable, the writes that may have given the value it holds now. */
  readonly written: Map<ValueId, Set<string>>;
}

const heldKey = ({ variable, written }: Held) => `${variable}@${written}`;

/** What `states` know together, in maps of their own. */
function joined(states: readonly Known[]): Known {
  const all: Known = { held: new Map(), written: new Map() };
  for (const { held, written } of states) {
    for (const [holder, values] of held) {
      all.held.set(holder, new Map([...(all.held.get(holder) ?? []), ...values]));
    }
    for (const [variable, writes] of written) {
      all.written.set(variable, new Set([...(all.written.get(variable) ?? []), ...writes]));
    }
  }
  return all;
}

/** How much `known` holds, which only grows where paths meet. */
function countOf({ held, written }: Known): number {
  const sizes = [...held.values(), ...written.values()].map((each) => each.size);
  return sizes.reduce((count, size) => count + size, 0);
}

/**
 * What `value` may hold now: its variable's value, where it is one, and what was kept in it;
 * nothing for a `clone`'s value, a holder of its own, or one holding no node.
 */
function heldBy(copy: CopyFlow, known: Known, value: ValueId): readonly Held[] {
  if (copy.fromClone(value) || !copy.mayHoldNodes(value)) {
    return [];
  }
  const own =
    copy.flow.values[value]?.kind === 'variable'
      ? [...(known.written.get(value) ?? ['entry'])].map((written) => ({
          variable: value,
          written,
        }))
      : [];
  return [...own, ...(known.held.get(`value:${value}`)?.values() ?? [])];
}

/** What the items of `value`, a collection, may hold: what it holds but its own variable's value. */
function itemsOf(copy: CopyFlow, known: Known, value: ValueId): readonly Held[] {
  const own = copy.sourceOf(value) ?? value;
  return heldBy(copy, known, value).filter(({ variable }) => variable !== own);
}

/**
 * Updates `known` before `operation` to after it, `puts` being the values it puts into holders: a
 * value a holder already holds is kept twice, reported at the use putting it there. What its
 * result may hold of its arguments (`given`) is noted, never reported: `pick(c, xs, xs)` gives one
 * of them, and a summary doesn't tell that from a pair of both.
 */
function keptAfter(
  copy: CopyFlow,
  known: Known,
  operation: Operation,
  {
    puts,
    given,
    report,
  }: {
    readonly puts: readonly KeptValue[];
    readonly given: readonly KeptValue[];
    readonly report: ((site: NodeOf<string>) => void) | undefined;
  },
): void {
  const whole = wholeWriteOf(operation);
  // Read before the value written whole is forgotten: it may be given what it held itself.
  const taken = whole === undefined ? undefined : heldBy(copy, known, whole.from);
  const into = whole?.into ?? ('into' in operation ? operation.into : undefined);
  // A collection built in steps is a part of its own next step, and stays the value it was.
  if (into !== undefined && !puts.some(({ value }) => value === into)) {
    writtenWhole(copy, known, into, operation);
  }
  if (whole !== undefined && taken !== undefined) {
    hold(known, `value:${whole.into}`, taken);
    return;
  }
  putEach(copy, known, puts, report);
  putEach(copy, known, given, undefined);
  // A value let go of is no more: a keep of the variable after is of a value written since, on
  // every path the flow's tests allow.
  if (operation.op === 'release') {
    for (const value of operation.values) {
      forget(known, value);
    }
  }
}

/** Puts each of `puts` in its holder with what it holds, reporting one bringing what is held there. */
function putEach(
  copy: CopyFlow,
  known: Known,
  puts: readonly KeptValue[],
  report: ((site: NodeOf<string>) => void) | undefined,
): void {
  // One use put in several holders that are one here, two handles' state, is kept there once.
  const once = new Set<string>();
  for (const { value, into, spread } of puts) {
    const holder = holderKey(into);
    const use = `${holder} ${value}`;
    // No keep of a value in itself, or in the variable it is read out of: a call may keep what it
    // was given in that same argument.
    const itself =
      holder === `value:${value}` || holder === `value:${String(copy.sourceOf(value))}`;
    if (holder !== undefined && !itself && !once.has(use)) {
      once.add(use);
      const bringing = spread ? itemsOf(copy, known, value) : heldBy(copy, known, value);
      const held = known.held.get(holder);
      const site = copy.siteOf(value);
      if (site !== undefined && bringing.some((each) => held?.has(heldKey(each)))) {
        report?.(site);
      }
      hold(known, holder, bringing);
    }
  }
}

/** Notes that `holder` holds what `bringing` brings. */
function hold({ held }: Known, holder: string, bringing: readonly Held[]): void {
  const holds = held.get(holder) ?? new Map<string, Held>();
  held.set(holder, holds);
  for (const each of bringing) {
    holds.set(heldKey(each), each);
  }
}

/** The value `operation` writes whole and what it writes it into: a copy, or a write at a name. */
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

/** Notes that `operation` writes `value` whole: a new value, held nowhere and holding nothing yet. */
function writtenWhole(copy: CopyFlow, known: Known, value: ValueId, operation: Operation): void {
  forget(known, value);
  const at = copy.positionOf(operation);
  if (at !== undefined) {
    known.written.set(value, new Set([`${at.block}.${at.index}`]));
  }
}

/** Forgets what `value` holds, and that anything holds it, once it is written whole or let go of. */
function forget({ held }: Known, value: ValueId): void {
  held.delete(`value:${value}`);
  for (const values of held.values()) {
    for (const [key, { variable }] of values) {
      if (variable === value) {
        values.delete(key);
      }
    }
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
