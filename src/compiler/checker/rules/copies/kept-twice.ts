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
 * - **Where paths meet,** a holder may hold what it does on either (`may`), so a keep on one path,
 *   then a second after they meet, is the second; but a value kept brings only what it holds on
 *   both (`must`): `state`, written `before` ahead of a loop and `after` at each pass's end, brings
 *   neither surely, so keeping it each pass keeps `before` once.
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
  const reaching = runForward(flow, keeping(false), {
    may: new Map(),
    must: new Map(),
    written: new Map(),
  });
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

/** What each holder (`holderKey`) holds, by `heldKey`. */
type Holdings = Map<string, Map<string, Held>>;

/** What is known at a position (the banner). */
interface Known {
  /** What each holder may hold, on some path here. */
  readonly may: Holdings;
  /** What each holder holds on every path here. */
  readonly must: Holdings;
  /** By variable, the writes that may have given the value it holds now. */
  readonly written: Map<ValueId, Set<string>>;
}

const heldKey = ({ variable, written }: Held) => `${variable}@${written}`;

/** What `states` know together, in maps of their own. */
function joined(states: readonly Known[]): Known {
  const [first, ...others] = states;
  const all: Known = { may: new Map(), must: new Map(), written: new Map() };
  for (const { may, written } of states) {
    for (const [holder, values] of may) {
      all.may.set(holder, new Map([...(all.may.get(holder) ?? []), ...values]));
    }
    for (const [variable, writes] of written) {
      all.written.set(variable, new Set([...(all.written.get(variable) ?? []), ...writes]));
    }
  }
  for (const [holder, values] of first?.must ?? []) {
    const onAll = [...values].filter(([key]) =>
      others.every(({ must }) => must.get(holder)?.has(key)),
    );
    all.must.set(holder, new Map(onAll));
  }
  return all;
}

/** How much `known` holds: `may` and `written` only grow where paths meet, `must` only shrinks. */
function countOf({ may, must, written }: Known): string {
  const size = (maps: Iterable<{ readonly size: number }>) =>
    [...maps].reduce((count, each) => count + each.size, 0);
  return `${size(may.values()) + size(written.values())} ${size(must.values())}`;
}

/**
 * What `value` holds now, as `holdings` has it: its variable's value, where it is one, and what
 * was kept in it; nothing for a `clone`'s value, a holder of its own, or one holding no node.
 */
function heldBy(copy: CopyFlow, known: Known, holdings: Holdings, value: ValueId): readonly Held[] {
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
  return [...own, ...(holdings.get(`value:${value}`)?.values() ?? [])];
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
  const taken = whole === undefined ? undefined : bringingOf(copy, known, whole.from);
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
  for (const { value, into } of puts) {
    const holder = holderKey(into);
    const use = `${holder} ${value}`;
    // No keep of a value in itself, or in the variable it is read out of: a call may keep what it
    // was given in that same argument.
    const itself =
      holder === `value:${value}` || holder === `value:${String(copy.sourceOf(value))}`;
    if (holder !== undefined && !itself && !once.has(use)) {
      once.add(use);
      const bringing = bringingOf(copy, known, value);
      const held = known.may.get(holder);
      const site = copy.siteOf(value);
      if (site !== undefined && bringing.must.some((each) => held?.has(heldKey(each)))) {
        report?.(site);
      }
      hold(known, holder, bringing);
    }
  }
}

/** What a value put in a holder brings: what it may hold, and what it holds on every path. */
interface Bringing {
  readonly may: readonly Held[];
  readonly must: readonly Held[];
}

function bringingOf(copy: CopyFlow, known: Known, value: ValueId): Bringing {
  return {
    may: heldBy(copy, known, known.may, value),
    must: heldBy(copy, known, known.must, value),
  };
}

/** Notes that `holder` holds what `bringing` brings. */
function hold(known: Known, holder: string, bringing: Bringing): void {
  for (const side of ['may', 'must'] as const) {
    const holds = known[side].get(holder) ?? new Map<string, Held>();
    known[side].set(holder, holds);
    for (const each of bringing[side]) {
      holds.set(heldKey(each), each);
    }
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
function forget({ may, must }: Known, value: ValueId): void {
  for (const holdings of [may, must]) {
    holdings.delete(`value:${value}`);
    for (const values of holdings.values()) {
      for (const [key, { variable }] of values) {
        if (variable === value) {
          values.delete(key);
        }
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
