/**
 * A chosen call's arguments fitted to the parameters they fill, and the argument list as reports
 * spell it: one rule for a written call (resolution/calls/resolve/index.ts,
 * constructs/expressions/calls/value-calls.ts) and an implicit one (implicit.ts), so every
 * argument's implicit wraps are recorded where it is given.
 *
 * - An argument with no node stands for no expression of its own (an implicit call's operand
 *   that isn't wrappable), so there is nothing to wrap and it isn't fitted.
 * - A spread's items are copied or iterated as they are (§6.1), so a spread isn't fitted either.
 * - A placeholder judged before the call settled what it fills, a `struct{…}` built as its own
 *   anonymous struct, which then doesn't fit the type it fills, is built as that type (§5.2,
 *   §8.1 rule 3): the error says which field, or there is none.
 */

import type { Expression } from '../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { isPlaceholder } from '../../types/inference/variables.ts';
import { type Substitution, substitute } from '../../types/parts/substitution.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { Type } from '../../types/type/index.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';
import { givenKeyType } from '../../types/written/keys/key-types.ts';
import type { Taken } from '../choosing/binding/applicability.ts';
import type { CallArgument } from '../choosing/binding/call-arguments.ts';
import type { Application } from '../choosing/choice.ts';
import type { ChosenInstantiation } from '../chosen-instantiation.ts';

/** An argument as fitting sees it; its type is undefined when the chosen function decides it. */
interface FittedArgument extends Pick<CallArgument, 'type' | 'literal' | 'isSpread'> {
  readonly node?: Expression | undefined;
  /** Whether its type was solved from a placeholder, which gives no type of its own (§5.2). */
  readonly fromPlaceholder?: boolean | undefined;
}

/**
 * The type each of `count` arguments fills in the call `taken` binds (its `slots`, by argument
 * number), as `substitution` instantiates it; undefined for none.
 */
export function filledTypes(
  rules: TypeRules,
  { slots }: Pick<Taken, 'slots'>,
  substitution: Substitution,
  count: number,
): readonly (Type | undefined)[] {
  return Array.from({ length: count }, (_, index) => {
    const slot = slots.get(index);
    return slot === undefined ? undefined : substitute(slot.type, substitution, rules);
  });
}

/**
 * Records each String literal argument given for a parameter whose type is a struct's keys, or a
 * member parameter within them, as a key of the struct the instantiation makes it (§5.2).
 */
export function recordArgumentKeys(
  context: BodyContext,
  argumentList: readonly FittedArgument[],
  { application, instantiation }: { application: Application; instantiation: ChosenInstantiation },
): void {
  const { slots } = application;
  argumentList.forEach(({ node }, index) => {
    const slot = slots.get(index);
    if (node !== undefined && slot !== undefined) {
      context.recordKey(node, givenKeyType(context.checker, slot.type, instantiation.substitution));
    }
  });
}

/**
 * Fits each argument to the type it fills, `expected` by argument number, checking first one the
 * chosen function decides that wasn't judged already, and checking a scalar literal again, which
 * has its literal type where the type it fills expects one (§4.3).
 */
export function fitArguments(
  context: BodyContext,
  argumentList: readonly FittedArgument[],
  expected: readonly (Type | undefined)[],
): void {
  argumentList.forEach((argument, index) => {
    const { node, type, isSpread, fromPlaceholder } = argument;
    const parameter = expected[index];
    if (node === undefined || parameter === undefined) {
      return;
    }
    if (isSpread !== true) {
      // A decided argument judged already, a lambda or a `struct{…}`, keeps what it was checked to be.
      const own = type ?? context.checkedTypeOf(node);
      if (fromPlaceholder === true && !fitsAsChecked(context, node, parameter)) {
        context.expectSettled(node, parameter);
        return;
      }
      const checked = own === undefined || argument.literal !== undefined;
      context.fit(checked ? context.expression(node, parameter) : own, parameter, node);
    }
  });
}

/**
 * `given`, the arguments of a call just chosen, each `&` of a value narrowing narrowed as the chosen
 * function's parameter at it (`taken`) takes it (`takesNarrowed`): as it reads, its facts kept but
 * of its parts, which its callee may change, as any it takes by `&` (a receiver too); else whole, as
 * declared, which its callee may change, so nothing is known of it from here on (proposal 19, Rule
 * 2). Decided once, where the call stands, before what follows is checked.
 */
export function passedViews<
  Argument extends Pick<CallArgument, 'type' | 'stored' | 'passing'> & {
    readonly node: Expression;
  },
>(
  context: BodyContext,
  given: readonly Argument[],
  taken: Pick<Taken, 'slots' | 'inference'>,
): readonly Argument[] {
  return given.map((argument, index) => {
    const slot = taken.slots.get(index);
    const { node, stored } = argument;
    const place = node.kind === 'Reference' ? node.expression : node;
    if (
      stored !== undefined &&
      slot !== undefined &&
      !takesNarrowed(taken.inference.substituted(slot.type), argument)
    ) {
      context.narrowing.passWhole(place);
      return { ...argument, type: stored, stored: undefined };
    }
    if (slot?.passing.kind === 'reference' && argument.passing !== 'value') {
      context.narrowing.changedWithin(place);
    }
    return argument;
  });
}

/**
 * The types of a call's arguments as its argument list reads, `_` for a decided one: `&Stack, _`.
 */
export function argumentListText(
  argumentList: readonly Pick<CallArgument, 'type' | 'passing'>[],
): string {
  return argumentList
    .map(({ type, passing }) => {
      const text = type === undefined ? '_' : typeText(type);
      return passing === 'reference' ? `&${text}` : text;
    })
    .join(', ');
}

/** `given`, each argument's type as `solved` reads it, as once its constraint scope is solved. */
export function withSolvedTypes<Argument extends { readonly type: Type | undefined }>(
  given: readonly Argument[],
  solved: (type: Type) => Type,
): readonly (Argument & Pick<FittedArgument, 'fromPlaceholder'>)[] {
  return given.map((argument) =>
    argument.type === undefined
      ? argument
      : { ...argument, type: solved(argument.type), fromPlaceholder: isPlaceholder(argument.type) },
  );
}

/**
 * Whether `argument`, `&` of a variable narrowing narrowed, passes it as it reads to a parameter of
 * `type`, solved: one of the narrowed type. Else it passes it whole, as declared (`stored`).
 */
function takesNarrowed(type: Type, argument: Pick<CallArgument, 'type' | 'stored'>): boolean {
  return (
    argument.stored !== undefined &&
    argument.type !== undefined &&
    sameNormalForm(type, argument.type)
  );
}

/** Whether `node`, as it was checked, fits `expected`. */
function fitsAsChecked(context: BodyContext, node: Expression, expected: Type): boolean {
  const checked = context.checkedTypeOf(node);
  return checked !== undefined && context.checker.fitOf(checked, expected) !== undefined;
}
