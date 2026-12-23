/**
 * Overload clashes (§6.1, §6.3): two functions of one name, or two static functions of one name on
 * one type, are an error when some call by position fits both and choosing
 * (resolution/choosing/choice.ts) prefers neither, since no such call could be resolved. So
 * whatever tells two functions apart at a call tells them apart here too: each argument passed by
 * value or by `&` as its parameter takes it, a method's `self` either way; one taking every
 * argument as it is beating one converting one (`fn(A)` beside `async fn(A)`, an element beside its
 * one-element tuple); the most specific, by the one order of types
 * (resolution/choosing/ranking/specificity.ts), so `Int` beside `Int?` and `Array<Int>` beside
 * `Array<Int?>` coexist; one without a rest parameter beating one with.
 *
 * Generic functions with different numbers of type parameters never clash: written type arguments
 * tell them apart (§6.3). Otherwise each function's type parameters are its own, as at a call, so
 * `f<T>(x: T)` clashes with `f<T>(x: T?)` (a call giving an `Int?`), and `f<T>(a: T, b: Int)` with
 * `f<T>(a: Int, b: T)` (one giving two `Int`s), while `f<T>(x: T & Int)` and `f<U>(x: U)` coexist,
 * the first more specific as declared. A type parameter tried stands for a type every `within` bound
 * on it holds, so `f<T: Int>` and `f<T: String>` coexist (proposal 22, Rule 3).
 *
 * The calls tried, for every number of arguments both take by position, counting defaults left out
 * and a rest's items (resolution/choosing/binding/binding.ts), and where both take a trailing
 * lambda, the same before one (§6.5), so `f(x: Int = 0, cb: fn())` clashes with `f(cb: fn())`: both
 * functions' type parameters are first given what makes each position's two parameter types alike
 * where type arguments can, the same type, else one taking the other's values; then one call per
 * way of taking each argument's type from one function's parameter or the other's. A pack's items
 * take any type by value (§8.1). One function preferred by a short call may still clash with
 * another at a longer one, a default's or a rest's.
 *
 * A module's functions are compared with each other and with the prelude's of the same name, which
 * they join (§13.1): what the prelude exports, never a private function or an import of its own; a
 * static function with the others declared on what its owner names, as
 * types/written/names/named-types.ts keys it, so an alias's are its type's (§4.6). A clash is
 * reported at the later declaration.
 */

import { memo } from '../../../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../../../foundation/structures/unreachable.ts';
import { directFunction } from '../../../../../binder/function-names.ts';
import type { ModuleId } from '../../../../../program/module-ids.ts';
import type { TypeBinder } from '../../../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { searchSite } from '../../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import {
  positionalCounts,
  takesTrailing,
} from '../../../../resolution/choosing/binding/binding.ts';
import type {
  ArgumentPassing,
  CallArgument,
  SignatureSlot,
} from '../../../../resolution/choosing/binding/call-arguments.ts';
import type { Candidate } from '../../../../resolution/choosing/candidates.ts';
import {
  type Choice,
  choose,
  chosenWithBudgetHolding,
  signatureOf,
} from '../../../../resolution/choosing/choice.ts';
import { rootGoalsAt } from '../../../../resolution/conformance/witnesses/root-goals.ts';
import { isEmpty } from '../../../../types/algebra/questions.ts';
import { sameNormalForm } from '../../../../types/identity/identity.ts';
import { Inference } from '../../../../types/inference/infer.ts';
import { mentionsError } from '../../../../types/parts/type-parts.ts';
import { budgetReadingOf, mustHold } from '../../../../types/type/answers.ts';
import type { RestSlot } from '../../../../types/type/functions/function-types.ts';
import type { Type } from '../../../../types/type/index.ts';
import { unitType } from '../../../../types/type/primitives.ts';
import { clashGroups } from './clash-groups.ts';

/** Checks each newly visible pair in the complete overload set at its declaration or re-export. */
export function checkClashes(checker: CheckerContext, module: ModuleId): void {
  const shapes = new Map<FunctionDeclaration, Shape | undefined>();
  const shape = (declaration: FunctionDeclaration) =>
    memo(shapes, declaration, () => shapeOf(checker, declaration));
  for (const { name, span, trials } of clashGroups(checker, module)) {
    const clashes = trials.map(({ pair: [first, second], overloads }) =>
      clash(checker, shape(first), shape(second), overloads.map(directFunction)),
    );
    if (clashes.includes('clash')) {
      checker.report(module, checkerDiagnostics.overloadClash(span, name));
    } else if (clashes.includes('tooLarge')) {
      checker.report(
        module,
        checkerDiagnostics.questionTooLarge(
          span,
          `Whether this '${name}' takes the same parameter types as another`,
        ),
      );
    }
  }
}

/**
 * A parameter position as a call by position meets it: a pack's items, taking any type by value
 * (§8.1), or a parameter's type with how an argument is passed to it.
 */
type Slot =
  | { readonly kind: 'pack' }
  | { readonly kind: 'type'; readonly type: Type; readonly passing: ArgumentPassing };

/**
 * What a call by position meets in a function: the function, its type parameters, each fixed
 * parameter's slot positions reach, its rest parameter's items', how many arguments it needs, and
 * the shape before a trailing lambda with that lambda's slot, where it takes one (§6.5).
 */
interface Shape {
  readonly declaration: FunctionDeclaration;
  readonly typeParameters: readonly TypeBinder[];
  readonly fixed: readonly Slot[];
  readonly rest: Slot | undefined;
  readonly minimum: number;
  readonly trailing?: { readonly before: Shape; readonly slot: Slot } | undefined;
}

/**
 * Whether some call by position fits both functions and choosing among `overloads`, every function
 * of their name that may take it, prefers neither, nor another over both: `clash`; `tooLarge` where only a question
 * past its budget, counted as no, tells them apart (proposal 21, Rule 2); else `apart`.
 */
function clash(
  checker: CheckerContext,
  first: Shape | undefined,
  second: Shape | undefined,
  overloads: readonly Candidate[],
): 'clash' | 'tooLarge' | 'apart' {
  if (
    first === undefined ||
    second === undefined ||
    first.typeParameters.length !== second.typeParameters.length
  ) {
    return 'apart';
  }
  const trailing =
    first.trailing === undefined || second.trailing === undefined
      ? []
      : [
          {
            first: first.trailing.before,
            second: second.trailing.before,
            last: [first.trailing.slot, second.trailing.slot] as const,
          },
        ];
  const verdicts = [{ first, second, last: undefined }, ...trailing].map((tried) =>
    clashByPosition(checker, tried, overloads),
  );
  return verdictOrder.find((verdict) => verdicts.includes(verdict)) ?? 'apart';
}

/**
 * `clash` for calls by position of the two shapes `tried` holds, and after them a
 * trailing lambda of the `last` slots, where it holds them.
 */
function clashByPosition(
  checker: CheckerContext,
  tried: { readonly first: Shape; readonly second: Shape; readonly last: SlotPair | undefined },
  overloads: readonly Candidate[],
): 'clash' | 'tooLarge' | 'apart' {
  const { first, second, last } = tried;
  // Past both functions' fixed parameters, every position takes a rest's items alike.
  const most = Math.min(
    first.rest === undefined ? first.fixed.length : Number.POSITIVE_INFINITY,
    second.rest === undefined ? second.fixed.length : Number.POSITIVE_INFINITY,
    Math.max(first.fixed.length, second.fixed.length) + 1,
  );
  const least = last === undefined ? Math.max(first.minimum, second.minimum) : 0;
  for (let count = least; count <= most; count += 1) {
    const typeParameters = [...first.typeParameters, ...second.typeParameters];
    const positioned = slotPairs(count, first, second);
    const written = last === undefined ? positioned : [...positioned, last];
    const pairs = instantiatedPairs(checker, written, typeParameters);
    // The types tried stand for any argument meeting both functions' bounds (`BoundGoals`).
    const trial = { ...searchSite(checker), meetingEveryBound: typeParameters };
    const given = { site: first.declaration, preferring: rootGoalsAt(trial) };
    const tiedIn = (choice: Choice | undefined) =>
      [first, second].every(
        ({ declaration }) =>
          choice?.kind === 'several' &&
          choice.tied.some(({ candidate }) => candidate.declaration === declaration),
      );
    // No call passes a value of an empty type, as a meet made alike to a type it excludes is. A
    // meet's variable is made the other slot itself (`instantiatedPairs`), the least it may be, so
    // a slot emptied so is empty at every instantiation of that variable; the other function's
    // variables are taken as matching first gives them, as for every pair tried.
    const calls = mixedCalls(pairs).filter((callArguments) =>
      callArguments.every(({ type }) => type === undefined || !surelyEmpty(checker, type)),
    );
    const asked = { ...given, endsInTrailing: last !== undefined };
    if (calls.some((callArguments) => tiedIn(choose(checker, overloads, callArguments, asked)))) {
      return 'clash';
    }
    const tiedHolding = (callArguments: readonly CallArgument[]) =>
      tiedIn(chosenWithBudgetHolding(checker, overloads, callArguments, asked));
    if (calls.some(tiedHolding)) {
      return 'tooLarge';
    }
  }
  return 'apart';
}

/** The verdicts of `clash`, the first found among the calls tried winning. */
const verdictOrder = ['clash', 'tooLarge'] as const;

/** Whether `type` holds no value, so no call passes one of it (proposal 21, Rule 1). */
function surelyEmpty(checker: CheckerContext, type: Type): boolean {
  return mustHold(isEmpty(type, checker.fitting), budgetReadingOf(checker.fitting));
}

/**
 * The slots a call of `count` arguments by position meets in each function, position by position.
 */
function slotPairs(count: number, first: Shape, second: Shape): readonly SlotPair[] {
  const slotAt = (shape: Shape, index: number) =>
    shape.fixed[index] ??
    shape.rest ??
    unreachable('A call never passes more than a function takes.');
  return Array.from({ length: count }, (_, index) => [slotAt(first, index), slotAt(second, index)]);
}

type SlotPair = readonly [Slot, Slot];

/**
 * `pairs` with both functions' type parameters (`typeParameters`) given what makes each position's
 * two slots alike where type arguments can: the same type, else one taking the other's values.
 */
function instantiatedPairs(
  checker: CheckerContext,
  pairs: readonly SlotPair[],
  typeParameters: readonly TypeBinder[],
): readonly SlotPair[] {
  const inference = new Inference(typeParameters, checker.fitting);
  for (const [slot, other] of pairs) {
    if (slot.kind === 'type' && other.kind === 'type') {
      const [one, another] = [slot.type, other.type];
      const alike =
        inference.matchExactly(one, inference.open(another)) ||
        inference.match(one, inference.open(another));
      if (!alike) {
        inference.match(another, inference.open(one));
      }
    }
  }
  const instantiated = (slot: Slot): Slot =>
    slot.kind === 'pack' ? slot : { ...slot, type: inference.substituted(slot.type) };
  return pairs.map(([slot, other]) => [instantiated(slot), instantiated(other)]);
}

/**
 * Every call taking each argument from one of its position's two slots; a position whose slots
 * are the same type gives one.
 */
function mixedCalls(pairs: readonly SlotPair[]): readonly (readonly CallArgument[])[] {
  return pairs.reduce<(readonly CallArgument[])[]>(
    (calls, [slot, other]) => {
      const choices = isSameSlot(slot, other)
        ? [argumentFor(slot, other)]
        : [argumentFor(slot, other), argumentFor(other, slot)];
      return calls.flatMap((call) => choices.map((choice) => [...call, choice]));
    },
    [[]],
  );
}

/** The argument `slot` takes, one of `other`'s type for a pack, which takes any by value. */
function argumentFor(slot: Slot, other: Slot): CallArgument {
  if (slot.kind === 'type') {
    return { type: slot.type, passing: slot.passing };
  }
  return { type: other.kind === 'type' ? other.type : unitType, passing: 'value' };
}

/** Whether one argument stands for both slots: they take one type, passed one way. */
function isSameSlot(slot: Slot, other: Slot): boolean {
  return slot.kind === 'type' && other.kind === 'type'
    ? slot.passing === other.passing && sameNormalForm(slot.type, other.type)
    : slot.kind === other.kind;
}

/**
 * The shape of `declaration`; undefined when a parameter type didn't resolve, which was reported
 * already, so it clashes with nothing.
 */
function shapeOf(checker: CheckerContext, declaration: FunctionDeclaration): Shape | undefined {
  if (checker.parametersOf(declaration).some((parameter) => mentionsError(parameter.type))) {
    return undefined;
  }
  // A call by position never reaches a context, so two functions apart only in one clash.
  const { parameters: slots, typeParameters } = signatureOf(checker, declaration);
  const shape = (taken: readonly SignatureSlot[]): Shape => {
    const restAt = taken.findIndex((slot) => slot.rest !== undefined);
    const rest = taken[restAt]?.rest;
    // Positions reach the fixed parameters before a rest; only a trailing lambda reaches past it.
    const fixed = restAt === -1 ? taken : taken.slice(0, restAt);
    return {
      declaration,
      typeParameters,
      fixed: fixed.map(slotOf),
      rest: rest === undefined ? undefined : restSlotOf(rest),
      minimum: positionalCounts(taken).minimum,
    };
  };
  const last = slots.at(-1);
  const trailing =
    last !== undefined && takesTrailing(slots)
      ? { before: shape(slots.slice(0, -1)), slot: slotOf(last) }
      : undefined;
  return { ...shape(slots), trailing };
}

/** The slot a call by position meets at `slot`. */
function slotOf(slot: SignatureSlot): Slot {
  return { kind: 'type', type: slot.type, passing: passingOf(slot) };
}

/** How a call passes an argument to `slot`: a method's `self` in method notation, either way. */
function passingOf(slot: SignatureSlot): ArgumentPassing {
  if (slot.isReceiver) {
    return 'receiver';
  }
  return slot.passing.kind;
}

/** The slot of every item a rest parameter takes: an array's element's, or a pack's. */
function restSlotOf(rest: RestSlot): Slot {
  return rest.kind === 'pack' ? packSlot : { kind: 'type', type: rest.item, passing: 'value' };
}

const packSlot: Slot = { kind: 'pack' };
