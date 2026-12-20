/**
 * How a call's arguments fill its function's parameters (§6.1): the one rule a written call, a call
 * the language makes, a witness and a function named as a value are all bound by, so choosing
 * (../choice.ts), overload clashes (constructs/declarations/functions/clashes.ts) and lowering
 * agree on which argument a parameter takes.
 *
 * - Positional arguments fill the parameters in order; once they run past the fixed ones, or from
 *   the first spread on, the rest parameter collects them, spreads included. A spread with no rest
 *   parameter to collect it, or a positional argument past the last parameter, doesn't fit.
 * - A named argument fills the parameter of its name, the rest parameter taking a whole array. A
 *   method's `self` has no name to give (§6.2), and a parameter can be given only once.
 * - A trailing lambda (§6.5) is the argument for the last parameter, which must be function-typed
 *   (`takesTrailing`), as in Kotlin; positional arguments then fill the parameters before it.
 * - Every parameter left out takes its default; one without a default makes the call not fit, named
 *   where a name, a spread or a trailing lambda is given, or where positions can't reach it past a
 *   default or a rest parameter (a callback after its options, §6.1), else counted; a rest
 *   parameter nothing fills is empty.
 * - A function named as a value is bound as its type calls it (`bindValue`): by position, its rest
 *   parameter one array, its trailing parameters left to their defaults (§6.4); a trailing lambda
 *   is its last positional argument, for a last parameter function-typed.
 * - A pack's rest parameter (§8.1) collects as an array's does, by position only, since its
 *   arguments have no names; its type flattens into a function value's parameters, so `bindValue`
 *   collects into it too. Which arguments a pack takes is choosing's to judge (../choice.ts).
 * - A hidden parameter (`SignatureParameter.hidden`), a function's `__context` (proposal 24),
 *   follows every other: positions, a trailing lambda and a function value's arguments reach the
 *   ones before it, which alone decide what is last, and it takes its context, which the call
 *   fills by name. A struct spread, the last argument but a trailing lambda, fills it whole
 *   instead (§6.1), as no other argument can; with no context to fill, it doesn't fit.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import {
  type Binding,
  type PartialBinding,
  parameterOfArgument,
} from '../../../surface/calls/call-bindings.ts';
import type { RestSlot } from '../../../types/type/functions/function-types.ts';
import { plainValue } from '../../../types/type/functions/passing.ts';
import type { ParameterSlot, Type } from '../../../types/type/index.ts';
import { unfolded } from '../../../types/type/recursive-types.ts';

/**
 * What binding needs to know of a parameter: its name, if it can be named, its kind, and its type,
 * where it may take a trailing lambda.
 */
export interface BoundSlot {
  readonly name?: string | undefined;
  readonly hasDefault: boolean;
  /** Whether it is hidden (`SignatureParameter.hidden`): after the others, filled by its context. */
  readonly hidden?: boolean | undefined;
  readonly rest?: Pick<RestSlot, 'kind'> | undefined;
  readonly type?: Type | undefined;
}

/**
 * What binding needs to know of an argument: its name, when named, whether it spreads, and what
 * (call-arguments.ts `CallArgument.spreadsStruct`).
 */
export interface BoundArgument {
  readonly name?: string | undefined;
  readonly isSpread?: boolean | undefined;
  readonly spreadsStruct?: boolean | undefined;
}

/** Why arguments can't fill a function's parameters. */
export type BindingFailure =
  /** Too many arguments by position, or too few with every argument by position. */
  | { readonly kind: 'arity'; readonly minimum: number; readonly maximum: number }
  /** A named argument names no parameter. */
  | { readonly kind: 'unnamed'; readonly name: string }
  /** A parameter is given twice, by position and by name, or twice by name. */
  | { readonly kind: 'twice'; readonly name: string }
  /** A named argument names a pack's rest parameter, whose arguments have no names (§8.1). */
  | { readonly kind: 'packNamed'; readonly name: string }
  /** A parameter without a default is given no argument. */
  | { readonly kind: 'missing'; readonly name: string }
  /** A spread with no rest parameter to collect it. */
  | { readonly kind: 'spread' }
  /** A trailing lambda is given, and the last parameter isn't function-typed (§6.5). */
  | { readonly kind: 'takesNoTrailing' };

/**
 * How arguments are bound: as a call passes them, or as a function value's type does. A call's
 * trailing lambda (§6.5) comes apart from the others, numbered after them, so it is the last and
 * the only one.
 */
export type Binder = (
  slots: readonly BoundSlot[],
  callArguments: readonly BoundArgument[],
  trailing?: BoundArgument,
) => Binding | BindingFailure;

/**
 * `written`, a call's arguments as numbered, taken apart for a binder: the others, and the last
 * where it is the call's trailing lambda (`endsInTrailing`, §6.5).
 */
export function bindingInputs<Argument>(
  written: readonly Argument[],
  endsInTrailing: boolean,
): readonly [readonly Argument[], Argument | undefined] {
  return endsInTrailing ? [written.slice(0, -1), written.at(-1)] : [written, undefined];
}

/**
 * How many arguments a call may pass `slots` by position: one per fixed parameter without a
 * default, up to all, or any number into a rest parameter.
 */
export function positionalCounts(slots: readonly BoundSlot[]): {
  readonly minimum: number;
  readonly maximum: number;
} {
  const positioned = positionedSlots(slots);
  const fixed = positioned.filter((slot) => slot.rest === undefined);
  return {
    minimum: fixed.filter((slot) => !slot.hasDefault).length,
    maximum: fixed.length < positioned.length ? Number.POSITIVE_INFINITY : fixed.length,
  };
}

/** The slots positions can reach, before the hidden one, which follows them all. */
function positionedSlots(slots: readonly BoundSlot[]): readonly BoundSlot[] {
  const hidden = slots.findIndex((slot) => slot.hidden === true);
  return hidden === -1 ? slots : slots.slice(0, hidden);
}

/** The binding of `callArguments` to `slots` as a call passes them, or why they don't fit. */
export const bindArguments: Binder = (slots, callArguments, trailing) =>
  withContextSpread(slots, callArguments, (written) => {
    const bound = boundSoFar(slots, written, trailing);
    return isBinding(bound.sources)
      ? filled(slots, bound.sources, bound.unpositioned)
      : bound.sources;
  });

/**
 * `bind`'s binding of `callArguments` but a struct spread filling the context, which, last of them,
 * fills the hidden parameter instead (the banner); the trailing lambda after it keeps its number.
 */
function withContextSpread(
  slots: readonly BoundSlot[],
  callArguments: readonly BoundArgument[],
  bind: (written: readonly BoundArgument[]) => Binding | BindingFailure,
): Binding | BindingFailure {
  const spread = callArguments.length - 1;
  const last = callArguments[spread];
  if (last?.spreadsStruct !== true || last.name !== undefined) {
    return bind(callArguments);
  }
  const hidden = slots.findIndex((slot) => slot.hidden === true);
  if (hidden === -1) {
    return { kind: 'spread' };
  }
  const bound = bind(callArguments.slice(0, spread));
  if (!isBinding(bound)) {
    return bound;
  }
  // Bound without it, a trailing lambda after it was numbered as standing in its place.
  const renumbered = bound.map((source) =>
    source.kind === 'argument' && source.index >= spread
      ? { ...source, index: source.index + 1 }
      : source,
  );
  return renumbered.with(hidden, { kind: 'context', spread });
}

/**
 * The parameters the arguments of a call still being written fill so far, bound as `bindArguments`
 * binds them, a parameter no argument gives yet left unfilled; or why the written ones don't fit.
 */
export function bindWrittenSoFar(
  slots: readonly BoundSlot[],
  callArguments: readonly BoundArgument[],
  trailing?: BoundArgument,
): PartialBinding | BindingFailure {
  return boundSoFar(slots, callArguments, trailing).sources;
}

/**
 * The parameters `callArguments` fill, before the unfilled ones take their defaults; and whether a
 * count of positional arguments says nothing of what is missing (`unpositioned`).
 */
function boundSoFar(
  slots: readonly BoundSlot[],
  callArguments: readonly BoundArgument[],
  trailingArgument: BoundArgument | undefined,
): { readonly sources: Sources | BindingFailure; readonly unpositioned: boolean } {
  const numbered = callArguments.map((argument, index) => ({ argument, index }));
  const trailing = trailingArgument === undefined ? undefined : { index: callArguments.length };
  const positional = numbered.filter(({ argument }) => argument.name === undefined);
  const named = numbered.flatMap(({ argument, index }) =>
    argument.name === undefined ? [] : [{ name: argument.name, index }],
  );
  // Past a spread, a name or a trailing lambda, a count of positional arguments says nothing of
  // what is missing.
  const spreads = positional.some(({ argument }) => argument.isSpread === true);
  const unpositioned = named.length > 0 || spreads || trailing !== undefined;
  if (trailing !== undefined && !takesTrailing(slots)) {
    return { sources: { kind: 'takesNoTrailing' }, unpositioned };
  }
  // Positions fill the parameters before the one a trailing lambda is the argument for.
  const reached = positionedSlots(slots);
  const positioned = trailing === undefined ? reached : reached.slice(0, -1);
  const byPosition = bindByPosition(positioned, positional);
  if (!isBinding(byPosition)) {
    return { sources: byPosition, unpositioned };
  }
  const unfilledLast = trailing === undefined ? [] : [undefined];
  const byName = bindByName(slots, [...byPosition, ...unfilledLast], named);
  const sources =
    trailing === undefined || !isBinding(byName) ? byName : bindTrailing(reached, byName, trailing);
  return { sources, unpositioned };
}

/**
 * Whether a function of `slots` takes a trailing lambda (§6.5): its last parameter is
 * function-typed, as a type, not an optional of one or a type parameter, and no rest parameter.
 */
export function takesTrailing(slots: readonly BoundSlot[]): boolean {
  const last = positionedSlots(slots).at(-1);
  return (
    last !== undefined &&
    last.rest === undefined &&
    last.type !== undefined &&
    isFunctionTyped(last.type)
  );
}

/**
 * The binding of a function value's arguments, all by position, an array's rest parameter one
 * array, a pack's collecting what is left.
 */
export const bindValue: Binder = (slots, callArguments, trailing) =>
  withContextSpread(slots, callArguments, (written) => bindPositions(slots, written, trailing));

/** `bindValue`'s binding, every argument by position (the banner). */
function bindPositions(
  slots: readonly BoundSlot[],
  callArguments: readonly BoundArgument[],
  trailing: BoundArgument | undefined,
): Binding | BindingFailure {
  if (slots.some((slot) => slot.rest?.kind === 'pack')) {
    return bindArguments(slots, callArguments, trailing);
  }
  if (trailing !== undefined && !takesTrailing(slots)) {
    return { kind: 'takesNoTrailing' };
  }
  // A trailing lambda is the last argument by position (§6.5).
  const count = callArguments.length + (trailing === undefined ? 0 : 1);
  return count > positionedSlots(slots).length
    ? arityOf(slots)
    : filled(
        slots,
        slots.map((_, index) => (index < count ? { kind: 'argument', index } : undefined)),
        false,
      );
}

/** The parameters' sources found so far, a parameter none fills yet unfilled. */
type Sources = PartialBinding;

/**
 * The parameters `positional` fill: the fixed ones in order until the arguments run past them or
 * a spread starts, the rest parameter every argument from there on.
 */
function bindByPosition(
  slots: readonly BoundSlot[],
  positional: readonly { readonly argument: BoundArgument; readonly index: number }[],
): Sources | BindingFailure {
  const restIndex = slots.findIndex((slot) => slot.rest !== undefined);
  const fixed = restIndex === -1 ? slots.length : restIndex;
  const spread = positional.findIndex(({ argument }) => argument.isSpread === true);
  const toFixed = positional.slice(0, Math.min(fixed, spread === -1 ? fixed : spread));
  const toRest = positional.slice(toFixed.length);
  if (restIndex === -1 && toRest.length > 0) {
    return spread === -1 ? arityOf(slots) : { kind: 'spread' };
  }
  return slots.map((_, parameter): Binding[number] | undefined => {
    const given = toFixed[parameter];
    if (given !== undefined) {
      return { kind: 'argument', index: given.index };
    }
    return parameter === restIndex && toRest.length > 0
      ? {
          kind: 'rest',
          items: toRest.map(({ argument, index }) => ({
            kind: 'passed',
            index,
            isSpread: argument.isSpread === true,
          })),
        }
      : undefined;
  });
}

/**
 * `sources` with each of `named` filling the parameter of its name, which nothing else may fill.
 */
function bindByName(
  slots: readonly BoundSlot[],
  sources: Sources,
  named: readonly { readonly name: string; readonly index: number }[],
): Sources | BindingFailure {
  const bound = [...sources];
  for (const { name, index } of named) {
    const parameter = slots.findIndex((slot) => slot.name === name);
    if (parameter === -1) {
      return { kind: 'unnamed', name };
    }
    if (slots[parameter]?.rest?.kind === 'pack') {
      return { kind: 'packNamed', name };
    }
    if (bound[parameter] !== undefined) {
      return { kind: 'twice', name };
    }
    bound[parameter] = { kind: 'argument', index };
  }
  return bound;
}

/**
 * `sources` with `trailing` filling the last of `slots`, the parameters positions reach, which
 * nothing else may fill (§6.5).
 */
function bindTrailing(
  slots: readonly BoundSlot[],
  sources: Sources,
  trailing: { readonly index: number },
): Sources | BindingFailure {
  const last = slots.length - 1;
  const name = slots[last]?.name;
  if (sources[last] !== undefined) {
    // Only a parameter with a name is given both by name and by a trailing lambda.
    return { kind: 'twice', name: name ?? unreachable('An unnamed parameter is given by name.') };
  }
  return sources.with(last, { kind: 'argument', index: trailing.index });
}

/**
 * `sources`, every parameter still unfilled taking its default, a rest parameter an empty array,
 * or why one can't: the parameter missing, where the arguments aren't all by position (`byName`,
 * a name, a spread or a trailing lambda among them) or positions reach it only past a default or
 * a rest parameter, else their count.
 */
function filled(
  slots: readonly BoundSlot[],
  sources: Sources,
  byName: boolean,
): Binding | BindingFailure {
  const binding: Binding[number][] = [];
  for (const [index, slot] of slots.entries()) {
    const source = sources[index] ?? unfilled(slot);
    if (source === undefined) {
      const pastOptional = slots.slice(0, index).some((each) => each.hasDefault || each.rest);
      return (byName || pastOptional) && slot.name !== undefined
        ? { kind: 'missing', name: slot.name }
        : arityOf(slots);
    }
    binding.push(source);
  }
  return binding;
}

/**
 * What a parameter no argument fills takes: its context, its default, or an empty rest; nothing
 * otherwise.
 */
function unfilled(slot: BoundSlot): Binding[number] | undefined {
  if (slot.hidden === true) {
    return { kind: 'context' };
  }
  if (slot.rest !== undefined) {
    return { kind: 'rest', items: [] };
  }
  return slot.hasDefault ? { kind: 'default' } : undefined;
}

function arityOf(slots: readonly BoundSlot[]): BindingFailure {
  return { kind: 'arity', ...positionalCounts(slots) };
}

/** A bound argument inherits the formal's passing mode and receiver inference. */
export interface ArgumentSlot extends ParameterSlot {
  readonly isReceiver: boolean;
}

/**
 * By argument number, the slot `binding` passes each argument to; a pack's arguments have none of
 * their own, since together they fill it (packs.ts). Choosing computes it once per candidate that
 * binds (applicability.ts `Taken`).
 */
export function argumentSlotsOf(
  slots: readonly (ArgumentSlot & { readonly rest?: RestSlot | undefined })[],
  binding: PartialBinding,
): ReadonlyMap<number, ArgumentSlot> {
  const slotOfArgument = new Map<number, ArgumentSlot>();
  for (const [argument, parameter] of parameterOfArgument(binding)) {
    const slot = slots[parameter];
    if (slot !== undefined && binding[parameter]?.kind !== 'rest') {
      slotOfArgument.set(argument, slot);
    } else if (slot?.rest?.kind === 'array') {
      slotOfArgument.set(argument, {
        type: slot.rest.item,
        passing: plainValue,
        isReceiver: false,
      });
    }
  }
  return slotOfArgument;
}

/** Whether `bound` is a binding, not why one failed. */
export function isBinding<Item>(bound: readonly Item[] | BindingFailure): bound is readonly Item[] {
  return Array.isArray(bound);
}

/**
 * Whether `type` is function-typed, as a parameter a trailing lambda fills must be (§6.5): a
 * function type, through what it unfolds to; an optional function or a type parameter isn't.
 */
function isFunctionTyped(type: Type): boolean {
  return unfolded(type).kind === 'function';
}
