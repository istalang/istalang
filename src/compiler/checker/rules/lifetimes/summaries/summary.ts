/**
 * What a function does to what reaches what, over its inputs (design.md §5.3): the summary a call
 * site applies instead of the callee's body, so the analysis never clones heaps per instantiation.
 *
 * - Inputs name parameters, captures, globals and invocation results without depending on a body's
 *   positions. An edit that preserves the summary lets callers keep their earlier analyses (§8).
 * - An effect makes `from` reach `to`, or only what `to` reaches (`inside`), landing in `from`'s
 *   value or behind it (`lands`), as a field or an item holds it. A self-effect can
 *   connect the input's parts. Reassignments name storage that may have a different value even
 *   if no new pair of inputs came to reach each other.
 * - Requirements exclude a value already reaching the holder it will be written into. The holder
 *   type at the instantiation determines whether a disposable is involved. `always` carries the
 *   holder types of writes that close a cycle for any arguments.
 * - Call reach includes what an async frame holds at any await and its result. The future's settled
 *   value has its own relations, independent of how long the frame lives. Leaks, unseen code and
 *   calls of supplied functions describe which inputs that code can reach.
 * - **One shape at both grains** (type-facts/reach.ts): `requirements`, `always`, `conversions` and
 *   `invocations` are both grains' alike; `requirements`, `always` and `conversions` are the
 *   `handles` grain's, `opens`, `writes` and the lends of its `&` parameters (`lendsToAsync`,
 *   `lendsToCalls`) the `nodes` grain's, each empty at the other. One fields table keeps one form, one equality and one composition for
 *   every summary, which two shapes would each need their own of.
 * - A native's `@Keeps` supplies writes and requirements. Its handle result holds its arguments.
 *   A value result can take their parts and what argument handles hold, including what any
 *   watching handle can give (§6.3–4). Its future settles with what an argument directly holds
 *   of the awaited type, or with anything its arguments are or hold when none does.
 */

import { sameItems } from '../../../../../foundation/structures/equality.ts';
import type { Conversion } from '../../../types/fitting/any-conversions.ts';
import { typeKeys } from '../../../types/identity/type-keys/index.ts';
import type { Type } from '../../../types/type/index.ts';
import { cyclePathOf } from '../findings/reports.ts';
import {
  exactInputKey,
  type Input,
  type InvokedInput,
  invokedKey,
  isFunctionValueInput,
  rootInput,
  sameInput,
} from '../input.ts';
import {
  canonicalValue,
  joinedArgument,
  joinedValue,
  mappedValue,
  sameValue,
} from './given-value.ts';
import {
  conversionKey,
  cycleKey,
  type Effect,
  effectKey,
  type GivenValue,
  type Invocation,
  type InvokedArgument,
  type LentToCall,
  lentToCallKey,
  mappedCycle,
  nodeItemKey,
  type Opening,
  type Requirement,
  requirementKey,
  type TypedCycle,
  unrelatedValue,
  type Write,
} from './summary-items.ts';
import { canonical, sameBy } from './summary-lists.ts';

export interface Summary {
  readonly effects: readonly Effect[];
  readonly result: GivenValue;
  /** What the future the call gives settles with. */
  readonly gives: GivenValue;
  readonly requirements: readonly Requirement[];
  readonly always: readonly TypedCycle[];
  readonly callReach: readonly Input[];
  readonly leaks: readonly Input[];
  readonly unseen: boolean;
  /**
   * The function values among its inputs it calls: a caller giving one it made knows that code,
   * so calling those is no unseen code of its own (design.md §5.4).
   */
  readonly calls: readonly Input[];
  /** Storage the call can overwrite, even when the replacement adds no edge among inputs. */
  readonly reassigns: readonly Input[];
  /** The inputs the unseen code it runs may reach. */
  readonly access: readonly Input[];
  /**
   * Those of `access` the unseen code may come to hold: all but the ones every such code was only
   * given to read, a plain parameter's argument. A parameter's own words say it for a function; a
   * closure's captures have none, so a caller applying its summary reads it here: a capture its
   * body only passes to plain parameters stays its maker's.
   */
  readonly holdable: readonly Input[];
  /**
   * What it puts into an `any` whose witnesses only its instantiation names: each call
   * instantiating it checks them, or lifts them to its own callers (dispatch.ts).
   */
  readonly conversions: readonly Conversion[];
  /** The unbounded nodes it may make writable, at the `nodes` grain (proposal 25B, rule 1). */
  readonly opens: readonly Opening[];
  /** The handles whose state it may write, at the `nodes` grain. */
  readonly writes: readonly Write[];
  /** Its calls of its function parameters, at the `nodes` grain, which callers substitute. */
  readonly invocations: readonly Invocation[];
  /**
   * Its `&` parameters it passes by `&` on to an async call, at the `nodes` grain: a caller may lend
   * them no element (proposal 25B, rule 7; analysis/calls/lends.ts).
   */
  readonly lendsToAsync: readonly Input[];
  /** Its `&` parameters' places it lends to calls of its function inputs, at the `nodes` grain. */
  readonly lendsToCalls: readonly LentToCall[];
}

/** How a summary is re-expressed: each input it names by `input` (none where it gives none), each type by `type`. */
interface SummaryMapping {
  readonly input: (input: Input) => Input | undefined;
  readonly type: (type: Type) => Type;
}

/**
 * What a field of a summary is: before anything is known, in its one form, alike another, joined
 * with others a call may do instead, and over mapped inputs and types.
 */
interface SummaryField<Value> {
  readonly empty: Value;
  readonly canonical: (value: Value) => Value;
  readonly same: (first: Value, second: Value) => boolean;
  readonly joined: (values: readonly Value[]) => Value;
  readonly mapped: (value: Value, mapping: SummaryMapping) => Value;
}

/**
 * A field listing items told apart by `key`, each mapped to the items `mapped` gives, its one form
 * after `reduced` takes out what it needn't say.
 */
function listField<Item>(
  key: (item: Item) => string,
  mapped: (item: Item, mapping: SummaryMapping) => readonly Item[],
  reduced: (items: readonly Item[]) => readonly Item[] = (items) => items,
): SummaryField<readonly Item[]> {
  return {
    empty: [],
    canonical: (items) => canonical(reduced(items), key),
    same: sameBy(key),
    joined: (lists) => lists.flat(),
    mapped: (items, mapping) => items.flatMap((item) => mapped(item, mapping)),
  };
}

/** A field listing inputs. */
const inputsField = listField<Input>(exactInputKey, (input, mapping) => {
  const mapped = mapping.input(input);
  return mapped === undefined ? [] : [mapped];
});

/** A field saying whether the call does something at all. */
const flagField: SummaryField<boolean> = {
  empty: false,
  canonical: (value) => value,
  same: (first, second) => first === second,
  joined: (values) => values.some(Boolean),
  mapped: (value) => value,
};

/** A field of a value the call gives. */
const valueField: SummaryField<GivenValue> = {
  empty: unrelatedValue,
  canonical: canonicalValue,
  same: sameValue,
  joined: joinedValue,
  mapped: (value, mapping) => mappedValue(value, mapping.input),
};

/** A field of an argument of a function input's calls: a value it gives, and how the input takes it. */
const invokedArgumentField: SummaryField<InvokedArgument> = {
  empty: { ...unrelatedValue, taking: 'read' },
  canonical: (argument) => ({ ...valueField.canonical(argument), taking: argument.taking }),
  same: (first, second) => first.taking === second.taking && valueField.same(first, second),
  joined: joinedArgument,
  mapped: (argument, mapping) => ({
    ...valueField.mapped(argument, mapping),
    taking: argument.taking,
  }),
};

/** A field of openings or writes: each its input and a type. */
const nodeItemsField = <Item extends Opening | Write>() =>
  listField<Item>(nodeItemKey, (item, mapping) => {
    const input = mapping.input(item.input);
    return input === undefined ? [] : [{ ...item, input, type: mapping.type(item.type) }];
  });

/**
 * The invocations of function inputs, one per input: a call of it may give any of the arguments
 * its calls give. A witness is the function's own type parameter's, which no mapping renames.
 */
const invocationsField: SummaryField<readonly Invocation[]> = {
  empty: [],
  canonical: (invocations) =>
    canonical(joinedInvocations(invocations), ({ of }) => invokedKey(of)).map((invocation) => ({
      ...invocation,
      arguments: invocation.arguments.map(invokedArgumentField.canonical),
    })),
  same: sameItems<Invocation>(
    (first, second) =>
      invokedKey(first.of) === invokedKey(second.of) &&
      typeKeys.spelledKey(first.result) === typeKeys.spelledKey(second.result) &&
      sameItems(invokedArgumentField.same)(first.arguments, second.arguments),
  ),
  joined: (lists) => lists.flat(),
  mapped: (invocations, mapping) =>
    invocations.flatMap(({ of, arguments: given, result }) => {
      const mapped = mappedInvoked(of, mapping);
      const mappedArguments = given.map((each) => invokedArgumentField.mapped(each, mapping));
      return mapped === undefined
        ? []
        : [{ of: mapped, arguments: mappedArguments, result: mapping.type(result) }];
    }),
};

/** An invoked function input as `mapping` takes it: a function value to the one it maps to, if any. */
function mappedInvoked(of: InvokedInput, mapping: SummaryMapping): InvokedInput | undefined {
  if (of.kind === 'witness') {
    return of;
  }
  const mapped = mapping.input(of);
  return mapped !== undefined && isFunctionValueInput(mapped)
    ? { kind: mapped.kind, index: mapped.index }
    : undefined;
}

/** `invocations`, one per input, each argument what any of them gives there. */
function joinedInvocations(invocations: readonly Invocation[]): readonly Invocation[] {
  const byInput = new Map<string, Invocation>();
  for (const invocation of invocations) {
    const key = invokedKey(invocation.of);
    const known = byInput.get(key);
    const given = invocation.arguments.map((value, index) =>
      invokedArgumentField.joined([known?.arguments[index] ?? invokedArgumentField.empty, value]),
    );
    byInput.set(key, { ...invocation, arguments: given });
  }
  return [...byInput.values()];
}

/**
 * Every field of a summary, the one place each is listed: empty, canonical, alike, joined and
 * mapped summaries derive from it. Cheap comparisons come first, as `sameSummary` asks in order.
 */
const summaryFields: { readonly [Field in keyof Summary]: SummaryField<Summary[Field]> } = {
  unseen: flagField,
  calls: inputsField,
  reassigns: inputsField,
  access: inputsField,
  holdable: inputsField,
  effects: listField<Effect>(effectKey, (effect, mapping) => {
    const from = mapping.input(effect.from);
    const to = mapping.input(effect.to);
    return from === undefined || to === undefined ? [] : [{ ...effect, from, to }];
  }),
  result: valueField,
  gives: valueField,
  requirements: listField<Requirement>(
    requirementKey,
    (requirement, mapping) => mappedRequirement(requirement, mapping.input, mapping.type),
    (requirements) => withoutCoveredShares(requirements),
  ),
  always: listField<TypedCycle>(cycleKey, (cycle, mapping) => [mappedCycle(cycle, mapping.type)]),
  callReach: inputsField,
  leaks: inputsField,
  conversions: listField<Conversion>(conversionKey, ({ to, member }, mapping) => {
    const into = mapping.type(to);
    return into.kind === 'any' ? [{ to: into, member: mapping.type(member) }] : [];
  }),
  opens: nodeItemsField<Opening>(),
  writes: nodeItemsField<Write>(),
  invocations: invocationsField,
  lendsToAsync: inputsField,
  lendsToCalls: listField<LentToCall>(lentToCallKey, (item, mapping) => {
    const place = mapping.input(item.place);
    const call = mapping.input(item.call);
    return place === undefined || call === undefined ? [] : [{ place, call }];
  }),
};

const fieldNames = Object.keys(summaryFields) as readonly (keyof Summary)[];

/** A summary of each field `field` makes. */
function summaryBy(field: <Field extends keyof Summary>(name: Field) => Summary[Field]): Summary {
  return Object.fromEntries(fieldNames.map((name) => [name, field(name)])) as unknown as Summary;
}

/** What a function summed up so far, before anything is known: it does nothing. */
export const emptySummary: Summary = summaryBy((name) => summaryFields[name].empty);

/**
 * `summary` with each list once each item, in one order: the one form a summary is built in.
 * Joining the summaries of the many witnesses a call through `any` may run repeats most of what
 * each says, and every repeat would be applied again at every call; and a group's analysis stops
 * only once a round's summaries are its last's, which an order alone mustn't tell apart.
 */
export function summaryOf(summary: Summary): Summary {
  return summaryBy((name) => summaryFields[name].canonical(summary[name]));
}

/**
 * The captures, by value or by cell, among a closure's `parts` (its `make`'s, by position) that its
 * `summary` reassigns or opens: the one answer to what a closure writes of what it captured.
 */
export function writtenCaptures<Part>(summary: Summary, parts: readonly Part[]): readonly Part[] {
  return capturesAmong([...summary.reassigns, ...openedInputs(summary)], parts);
}

/**
 * The captures among a closure's `parts` that its `summary` opens, writing through them: what it
 * may copy of what it captured, never a capture it only reassigns, which copies nothing.
 */
export function openedCaptures<Part>(summary: Summary, parts: readonly Part[]): readonly Part[] {
  return capturesAmong(openedInputs(summary), parts);
}

function openedInputs(summary: Summary): readonly Input[] {
  return summary.opens.map(({ input }) => input);
}

/** The `parts` the captures among `inputs` stand for, by position, each once. */
function capturesAmong<Part>(inputs: readonly Input[], parts: readonly Part[]): readonly Part[] {
  const positions = inputs.flatMap((input) => {
    const root = rootInput(input);
    return root.kind === 'capture' || root.kind === 'cell' ? [root.index] : [];
  });
  return [...new Set(positions)].flatMap((index) => (index in parts ? [parts[index] as Part] : []));
}

/** Whether two summaries say alike, so a caller's analysis may stop at an edit keeping it. */
export function sameSummary(first: Summary, second: Summary): boolean {
  return first === second || fieldNames.every((name) => sameField(name, first, second));
}

/** Whether `first` and `second` say alike in their field `name`. */
function sameField<Field extends keyof Summary>(name: Field, first: Summary, second: Summary) {
  return summaryFields[name].same(first[name], second[name]);
}

/** What a call that may run any of `summaries`' functions does: what each may. */
export function joinedSummaries(summaries: readonly Summary[]): Summary {
  return summaryOf(
    summaryBy((name) => summaryFields[name].joined(summaries.map((summary) => summary[name]))),
  );
}

/** `summary` re-expressed by `mapping`. */
export function mappedSummary(summary: Summary, mapping: SummaryMapping): Summary {
  return summaryOf(summaryBy((name) => mappedField(summary, name, mapping)));
}

/** The fields `names` of `summary`, re-expressed by `mapping`, each as its row maps it. */
export function mappedFields<Name extends keyof Summary>(
  summary: Pick<Summary, Name>,
  names: readonly Name[],
  mapping: SummaryMapping,
): Pick<Summary, Name> {
  return Object.fromEntries(
    names.map((name) => [name, mappedField(summary, name, mapping)]),
  ) as unknown as Pick<Summary, Name>;
}

/** `summary`'s field `name`, re-expressed by `mapping`. */
function mappedField<Name extends keyof Summary>(
  summary: Pick<Summary, Name>,
  name: Name,
  mapping: SummaryMapping,
): Summary[Name] {
  return summaryFields[name].mapped(summary[name], mapping);
}

/**
 * `requirements` without each `share` pair another covers: what shares nothing with a value shares
 * nothing with its parts either, so one on an input checks those on the parts of it a body read,
 * and a caller reports one cycle once (findings/reports.ts).
 */
function withoutCoveredShares(requirements: readonly Requirement[]): readonly Requirement[] {
  return requirements.filter(
    (requirement) => !requirements.some((other) => coversShare(other, requirement)),
  );
}

function coversShare(whole: Requirement, part: Requirement): boolean {
  if (
    whole.kind !== 'share' ||
    part.kind !== 'share' ||
    whole.origin !== part.origin ||
    whole.lands !== part.lands ||
    !oneCycle(whole, part)
  ) {
    return false;
  }
  const holderWithin = isWithin(part.holder, whole.holder);
  const valueWithin = isWithin(part.value, whole.value);
  const oneHolder = sameInput(part.holder, whole.holder);
  const oneValue = sameInput(part.value, whole.value);
  const anyValueType =
    !oneValue ||
    whole.valueType === undefined ||
    (part.valueType !== undefined &&
      typeKeys.spelledKey(whole.valueType) === typeKeys.spelledKey(part.valueType));
  return holderWithin && valueWithin && !(oneHolder && oneValue) && anyValueType;
}

/**
 * Whether `part`, a share of `whole`'s origin, is `whole`'s cycle (findings/reports.ts): on one
 * cycle path, or separations, whose holder type the whole's holds.
 */
function oneCycle(whole: Requirement, part: Requirement): boolean {
  return (
    whole.origin === 'separation' || cyclePathOf(whole.holderType) === cyclePathOf(part.holderType)
  );
}

/** Whether `part` is `whole`, or a part of it read (design.md §5.7). */
function isWithin(part: Input, whole: Input): boolean {
  return sameInput(part, whole) || (part.kind === 'path' && isWithin(part.of, whole));
}

/** `requirement` over mapped inputs and types; none where an input it names maps to none. */
function mappedRequirement(
  requirement: Requirement,
  mapped: (input: Input) => Input | undefined,
  substitute: (type: Type) => Type,
): readonly Requirement[] {
  const holder = mapped(requirement.holder);
  const value = mapped(requirement.value);
  return holder === undefined || value === undefined
    ? []
    : [
        {
          ...requirement,
          holder,
          value,
          holderType: substitute(requirement.holderType),
          valueType:
            requirement.valueType === undefined ? undefined : substitute(requirement.valueType),
        },
      ];
}
