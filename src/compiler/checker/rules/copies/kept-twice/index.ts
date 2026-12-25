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
 * - **A part kept** is named by its variable and the steps into it (names.ts): a holder keeping
 *   a whole and a part of it, or one part twice, keeps the part twice, and so does one keeping a
 *   part of itself beside where it lies (`grid.push(grid[0])`, `s.a = s.b`). A write into a part
 *   ends what was read out of it before.
 * - **The same value** is the variable's as one write gave it (`Named.written`): a keep is forgotten
 *   once its variable or its holder is written whole or let go of, so a loop keeping the item of
 *   each pass keeps a value of its own each time; and reads of one variable its writes on other
 *   paths gave, the passes of a field loop, are values apart.
 * - **State is one holder:** at most one holder of a value leaves the flow without `clone`, so two
 *   keeps of it in state, in one handle's or two, directly or inside a value state then keeps, are
 *   two.
 * - Only a value that may hold an unbounded node copies twice held, a handle's none, naming state
 *   that holds it; and one from `clone` is a holder of its own.
 * - **Where paths meet,** a holder may hold what it does on either, and a value kept brings what
 *   it may hold: there it asks for a `clone` that costs nothing sooner than miss one (§7.2). So
 *   `state`, written `before` ahead of a loop and `after` at each pass's end, kept each pass, is
 *   taken to keep `before` each time.
 * - **What it misses:** a value is found by its name (names.ts), so one that travels a way naming
 *   doesn't follow has none and counts as not kept: the shapes of tracker B929 and B930, whose root
 *   is Q255.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { Operation, ValueId } from '../../../surface/flow/flow-ir.ts';
import { type ForwardRule, runForward } from '../../flow/solve.ts';
import type { SummaryAt } from '../blame.ts';
import type { CopyFlow } from '../flow-facts.ts';
import {
  type CopyReading,
  heldInResult,
  type KeptIn,
  type KeptValue,
  keptValuesOf,
} from '../keeps.ts';
import {
  isPlaceOf,
  type Named,
  nameKey,
  namesClash,
  namesGivenBy,
  somePartOf,
  startsWith,
  type WrittenPart,
  writtenPartOf,
} from './names.ts';

/** The uses of a value kept a second time in one holder (the banner). */
export function keptTwiceSites(
  copy: CopyFlow,
  { summaryAt }: { readonly summaryAt: SummaryAt },
): readonly NodeOf<string>[] {
  const { flow } = copy;
  const reading: CopyReading = { copy, summaryAt };
  const sites: NodeOf<string>[] = [];
  const keeping = (reporting: boolean): ForwardRule<Known> => ({
    join: (states) => joined(states),
    settled: (earlier, later) => countOf(later) === countOf(earlier),
    enter: (state) => joined([state]),
    operation: (operation, known) => {
      keptAfter(reading, known, operation, {
        puts: keptValuesOf(reading, operation),
        given: heldInResult(reading, operation),
        report: reporting ? (site) => sites.push(site) : undefined,
      });
      return known;
    },
  });
  const reaching = runForward(flow, keeping(false), {
    held: new Map(),
    written: new Map(),
    named: new Map(),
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

/** What is known at a position (the banner). */
interface Known {
  /** By holder (`holderKey`), the values it may hold, by `nameKey`. */
  readonly held: Map<string, Map<string, Named>>;
  /** By variable, the writes that may have given the value it holds now. */
  readonly written: Map<ValueId, Set<string>>;
  /**
   * By value, what it names beside itself, as read where it was given: a temporary the variable's
   * value or the part it read, a variable the value it was written whole from.
   */
  readonly named: Map<ValueId, Map<string, Named>>;
}

/** What `states` know together, in maps of their own. */
function joined(states: readonly Known[]): Known {
  const all: Known = { held: new Map(), written: new Map(), named: new Map() };
  for (const { held, written, named } of states) {
    for (const [value, names] of named) {
      all.named.set(value, new Map([...(all.named.get(value) ?? []), ...names]));
    }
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
function countOf({ held, written, named }: Known): number {
  const sizes = [...held.values(), ...written.values(), ...named.values()].map((each) => each.size);
  return sizes.reduce((count, size) => count + size, 0);
}

/**
 * What `value` names now: a variable its own value, and whatever value it was written whole from
 * names; a temporary what it was given as.
 */
function namedBy({ copy }: CopyReading, known: Known, value: ValueId): readonly Named[] {
  const given = [...(known.named.get(value)?.values() ?? [])];
  return copy.flow.values[value]?.kind === 'variable'
    ? [
        ...[...(known.written.get(value) ?? ['entry'])].map((written) => ({
          variable: value,
          written,
          path: [],
          keyedBy: [],
          type: copy.flow.values[value]?.type,
        })),
        ...given,
      ]
    : given;
}

const byKey = (names: readonly Named[]) => new Map(names.map((each) => [nameKey(each), each]));

/** The holder a value of the flow is, by its id (`holderKey`). */
const valueHolder = (value: ValueId | undefined) => `value:${String(value)}`;

/**
 * What `value` brings where it is put or written whole: what it names and what was kept in it;
 * nothing for a `clone`'s value, a holder of its own, or one holding no node.
 */
function takenFrom(
  reading: CopyReading,
  known: Known,
  value: ValueId,
): { readonly names: readonly Named[]; readonly held: readonly Named[] } {
  if (reading.copy.fromClone(value) || !reading.copy.mayHoldNodes(value)) {
    return { names: [], held: [] };
  }
  return {
    names: namedBy(reading, known, value),
    held: [...(known.held.get(valueHolder(value))?.values() ?? [])],
  };
}

/** What `value` may hold now: what it names, a variable's value or a part of one, and what it keeps. */
function heldBy(reading: CopyReading, known: Known, value: ValueId): readonly Named[] {
  const { names, held } = takenFrom(reading, known, value);
  return [...names, ...held];
}

/**
 * What the items of `value`, a collection, may hold: what was kept in it, and of what it names
 * some part, an item being one, where an item may hold a node.
 */
function itemsOf(reading: CopyReading, known: Known, value: ValueId): readonly Named[] {
  const { names, held } = takenFrom(reading, known, value);
  return [...(reading.copy.itemsMayHoldNodes(value) ? names.map(somePartOf) : []), ...held];
}

/**
 * Updates `known` before `operation` to after it, `puts` being the values it puts into holders: a
 * value a holder already holds is kept twice, reported at the use putting it there. What its
 * result may hold of its arguments (`given`) is noted, never reported: `pick(c, xs, xs)` gives one
 * of them, and a summary doesn't tell that from a pair of both.
 */
function keptAfter(
  reading: CopyReading,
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
  const { copy } = reading;
  // Named of what it reads now, before any of it is forgotten.
  const names = namesGivenBy(
    { ...reading, namesOf: (value) => namedBy(reading, known, value) },
    operation,
  );
  const whole = wholeWriteOf(operation);
  // Read before the value written whole is forgotten: it may be given what it held itself.
  const taken = whole === undefined ? undefined : takenFrom(reading, known, whole.from);
  const into = whole?.into ?? ('into' in operation ? operation.into : undefined);
  // A collection built in steps is a part of its own next step, and stays the value it was.
  if (into !== undefined && !puts.some(({ value }) => value === into)) {
    writtenWhole(copy, known, into, operation);
  }
  if (into !== undefined && copy.flow.values[into]?.kind === 'temporary') {
    known.named.set(into, byKey(names));
  }
  if (whole !== undefined && taken !== undefined) {
    // The value written is the one read: it names what that named, and holds what that held.
    known.named.set(whole.into, byKey(taken.names));
    hold(known, valueHolder(whole.into), taken.held);
    return;
  }
  // What a write puts into a part ends what was read out of that part, and is no second keep of
  // the part it replaces.
  const written = writtenPartOf(reading, operation);
  if (written !== undefined) {
    forgetUnder(known, written);
  }
  putEach(reading, known, puts, { report, written });
  putEach(reading, known, given, { report: undefined, written: undefined });
  // A value let go of is no more: a keep of the variable after is of a value written since, on
  // every path the flow's tests allow.
  if (operation.op === 'release') {
    for (const value of operation.values) {
      forget(known, value);
    }
  }
}

/**
 * Puts each of `puts` in its holder with what it holds, reporting one bringing what is held there,
 * or a part of the holder itself, which it holds where the part lies; the part a write replaces
 * (`written`) is no keep beside itself.
 */
function putEach(
  reading: CopyReading,
  known: Known,
  puts: readonly KeptValue[],
  {
    report,
    written,
  }: {
    readonly report: ((site: NodeOf<string>) => void) | undefined;
    readonly written: WrittenPart | undefined;
  },
): void {
  const { copy } = reading;
  // One use put in several holders that are one here, two handles' state, is kept there once.
  const once = new Set<string>();
  for (const { value, into, spread, at } of puts) {
    const holder = holderKey(into);
    const use = `${holder} ${value}`;
    // No keep of a value in itself, or in the variable it is read out of: a call may keep what it
    // was given in that same argument.
    const itself = holder === valueHolder(value) || holder === valueHolder(copy.sourceOf(value));
    if (holder !== undefined && !itself && !once.has(use)) {
      once.add(use);
      const brought = spread ? itemsOf(reading, known, value) : heldBy(reading, known, value);
      const bringing = brought.filter((each) => !isPlaceOf(each, written));
      const held = [...(known.held.get(holder)?.values() ?? [])];
      const site = at ?? copy.siteOf(value);
      const twice = bringing.some(
        (each) =>
          (each.path.length > 0 && holder === valueHolder(each.variable)) ||
          held.some((other) => namesClash(other, each, copy.mayShare)),
      );
      if (site !== undefined && twice) {
        report?.(site);
      }
      hold(known, holder, bringing);
    }
  }
}

/** Notes that `holder` holds what `bringing` brings. */
function hold({ held }: Known, holder: string, bringing: readonly Named[]): void {
  const holds = held.get(holder) ?? new Map<string, Named>();
  held.set(holder, holds);
  for (const each of bringing) {
    holds.set(nameKey(each), each);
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

/**
 * Forgets what `value` holds, that anything holds it or a part of it, and the elements its value
 * was the key of, once it is written whole or let go of.
 */
function forget({ held, named }: Known, value: ValueId): void {
  held.delete(valueHolder(value));
  named.delete(value);
  for (const values of [...held.values(), ...named.values()]) {
    for (const [key, { variable, keyedBy }] of values) {
      if (variable === value || keyedBy.includes(value)) {
        values.delete(key);
      }
    }
  }
}

/** Forgets that anything holds what was read out of the part `written` writes. */
function forgetUnder({ held, named }: Known, { root, path }: WrittenPart): void {
  for (const values of [...held.values(), ...named.values()]) {
    for (const [key, each] of values) {
      if (each.variable === root && path.length > 0 && startsWith(each.path, path)) {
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
      return valueHolder(into.value);
    case 'kept':
      return into.root === undefined ? undefined : 'state';
    case 'made':
      return valueHolder(into.into);
    default:
      return unreachable('No other holder.');
  }
}
