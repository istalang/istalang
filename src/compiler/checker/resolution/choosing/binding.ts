/**
 * How a call's arguments fill its function's parameters (§6.1): the one rule a written call, a call
 * the language makes, a witness and a function named as a value are all bound by, so choosing
 * (choice.ts), overload clashes (constructs/declarations/functions/clashes.ts) and lowering agree
 * on which argument a parameter takes.
 *
 * - Positional arguments fill the parameters in order; once they run past the fixed ones, or from
 *   the first spread on, the rest parameter collects them, spreads included. A spread with no rest
 *   parameter to collect it, or a positional argument past the last parameter, doesn't fit.
 * - A named argument fills the parameter of its name, the rest parameter taking a whole array. A
 *   method's `self` has no name to give (§6.2), and a parameter can be given only once.
 * - The function a deferred call gives its taker (§6.5) is given neither by position nor by name:
 *   it fills the first parameter the others leave unfilled whose type is a function type taking
 *   nothing, so `retry(times: 5) fetchUser(id)` gives `retry` its `f`; a function with no such
 *   parameter left doesn't take the call.
 * - Every parameter left out takes its default; one without a default makes the call not fit, named
 *   where a name, a spread or a deferred call's function is given, else counted, and a rest
 *   parameter nothing fills is empty.
 * - A function named as a value is bound as its type calls it (`bindValue`): by position, its rest
 *   parameter one array, its trailing parameters left to their defaults (§6.4).
 * - A pack's rest parameter (§8.1) collects as an array's does, by position only, since its
 *   arguments have no names; its type flattens into a function value's parameters, so `bindValue`
 *   collects into it too. Which arguments a pack takes is choosing's to judge (choice.ts).
 */

import {
  type Binding,
  type PartialBinding,
  parameterOfArgument,
} from '../../surface/resolved-call.ts';
import { type RestSlot, takesNothing } from '../../types/type/function-types.ts';
import type { ParameterSlot, Type } from '../../types/type/index.ts';

/**
 * What binding needs to know of a parameter: its name, if it can be named, its kind, and its type,
 * where it may take the function a deferred call gives.
 */
export interface BoundSlot {
  readonly name?: string | undefined;
  readonly hasDefault: boolean;
  readonly rest?: Pick<RestSlot, 'kind'> | undefined;
  readonly type?: Type | undefined;
}

/**
 * What binding needs to know of an argument: its name, when named, whether it spreads, and whether
 * it is the function a deferred call gives its taker (§6.5).
 */
export interface BoundArgument {
  readonly name?: string | undefined;
  readonly isSpread?: boolean | undefined;
  readonly isDeferred?: boolean | undefined;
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
  /** No parameter of a function type taking nothing is left for a deferred call's function. */
  | { readonly kind: 'takesNoCall' };

/** How arguments are bound: as a call passes them, or as a function value's type does. */
export type Binder = (
  slots: readonly BoundSlot[],
  callArguments: readonly BoundArgument[],
) => Binding | BindingFailure;

/**
 * How many arguments a call may pass `slots` by position: one per fixed parameter without a
 * default, up to all, or any number into a rest parameter.
 */
export function positionalCounts(slots: readonly BoundSlot[]): {
  readonly minimum: number;
  readonly maximum: number;
} {
  const fixed = slots.filter((slot) => slot.rest === undefined);
  return {
    minimum: fixed.filter((slot) => !slot.hasDefault).length,
    maximum: fixed.length < slots.length ? Number.POSITIVE_INFINITY : fixed.length,
  };
}

/** The binding of `callArguments` to `slots` as a call passes them, or why they don't fit. */
export const bindArguments: Binder = (slots, callArguments) => {
  const bound = boundSoFar(slots, callArguments);
  return isBinding(bound.sources)
    ? filled(slots, bound.sources, bound.unpositioned)
    : bound.sources;
};

/**
 * The parameters the arguments of a call still being written fill so far, bound as `bindArguments`
 * binds them, a parameter no argument gives yet left unfilled; or why the written ones don't fit.
 */
export function bindWrittenSoFar(
  slots: readonly BoundSlot[],
  callArguments: readonly BoundArgument[],
): PartialBinding | BindingFailure {
  return boundSoFar(slots, callArguments).sources;
}

/**
 * The parameters `callArguments` fill, before the unfilled ones take their defaults; and whether a
 * count of positional arguments says nothing of what is missing (`unpositioned`).
 */
function boundSoFar(
  slots: readonly BoundSlot[],
  callArguments: readonly BoundArgument[],
): { readonly sources: Sources | BindingFailure; readonly unpositioned: boolean } {
  const numbered = callArguments.map((argument, index) => ({ argument, index }));
  const deferred = numbered.filter(({ argument }) => argument.isDeferred === true);
  const positional = numbered.filter(
    ({ argument }) => argument.name === undefined && argument.isDeferred !== true,
  );
  const named = numbered.flatMap(({ argument, index }) =>
    argument.name === undefined ? [] : [{ name: argument.name, index }],
  );
  // Past a spread, a name or a deferred call's function, a count of positional arguments says
  // nothing of what is missing.
  const spreads = positional.some(({ argument }) => argument.isSpread === true);
  const unpositioned = named.length > 0 || spreads || deferred.length > 0;
  const byPosition = bindByPosition(slots, positional);
  if (!isBinding(byPosition)) {
    return { sources: byPosition, unpositioned };
  }
  const byName = bindByName(slots, byPosition, named);
  const sources = isBinding(byName) ? bindDeferred(slots, byName, deferred) : byName;
  return { sources, unpositioned };
}

/**
 * The binding of a function value's arguments, all by position, an array's rest parameter one
 * array, a pack's collecting what is left.
 */
export const bindValue: Binder = (slots, callArguments) => {
  if (slots.some((slot) => slot.rest?.kind === 'pack')) {
    return bindArguments(slots, callArguments);
  }
  return callArguments.length > slots.length
    ? arityOf(slots)
    : filled(
        slots,
        slots.map((_, index) =>
          index < callArguments.length ? { kind: 'argument', index } : undefined,
        ),
        false,
      );
};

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
  return slots.map((_, parameter) => {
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
 * `sources` with each of `deferred`, the function a deferred call gives (§6.5), filling the first
 * parameter still unfilled of a function type taking nothing.
 */
function bindDeferred(
  slots: readonly BoundSlot[],
  sources: Sources,
  deferred: readonly { readonly index: number }[],
): Sources | BindingFailure {
  const bound = [...sources];
  for (const { index } of deferred) {
    const parameter = slots.findIndex((slot, at) => bound[at] === undefined && takesCall(slot));
    if (parameter === -1) {
      return { kind: 'takesNoCall' };
    }
    bound[parameter] = { kind: 'argument', index };
  }
  return bound;
}

/** Whether `slot` may take the function a deferred call gives: of a type taking nothing. */
function takesCall(slot: BoundSlot): boolean {
  return slot.rest === undefined && slot.type !== undefined && takesNothing(slot.type);
}

/**
 * `sources`, every parameter still unfilled taking its default, a rest parameter an empty array,
 * or why one can't: the parameter missing, where the arguments aren't all by position (`byName`,
 * a name or a spread among them), else their count.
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
      return byName && slot.name !== undefined
        ? { kind: 'missing', name: slot.name }
        : arityOf(slots);
    }
    binding.push(source);
  }
  return binding;
}

/** What a parameter no argument fills takes: its default, or an empty rest; nothing otherwise. */
function unfilled(slot: BoundSlot): Binding[number] | undefined {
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
      slotOfArgument.set(argument, { type: slot.rest.item, reference: false, isReceiver: false });
    }
  }
  return slotOfArgument;
}

/** Whether `bound` is a binding, not why one failed. */
export function isBinding<Item>(bound: readonly Item[] | BindingFailure): bound is readonly Item[] {
  return Array.isArray(bound);
}
