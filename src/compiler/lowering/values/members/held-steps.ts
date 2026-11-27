/** Reading a held member out of its holder: the steps from a holder to the member it holds. */

import type { PlaceStep } from '../../../../definition/instructions/places.ts';
import type { Register } from '../../../../definition/operands.ts';
import type { AnyType, Type, UnionType } from '../../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CodeContext, TypedValue } from '../../context.ts';
import { anyConverted, heldAt, heldStep, holdingOf } from './holdings.ts';

/**
 * Borrows the value of `member` that `value` holds where `holdingOf` says, which a test made sure
 * it does: out of its union's variant, then out of the `any` type's variant holding it.
 */
export function readHeld(
  context: CodeContext,
  value: TypedValue,
  member: Type,
  span: AnchoredSpan,
): Register {
  const { tables } = context;
  const holding = holdingOf(context, value.type, member);
  const inUnion = (union: UnionType, variant: Type) =>
    heldAt(
      context,
      value.register,
      { variant: tables.types.unionVariant(union, variant), held: variant },
      span,
    );
  const inAny = (register: Register, any: AnyType) =>
    member.kind === 'any'
      ? anyConverted(context, { value: register, from: any, to: member }, span)
      : heldAt(context, register, tables.types.anyVariant(any, member), span);
  switch (holding?.kind) {
    case undefined:
    case 'itself':
      return value.register;
    case 'inAny':
      return inAny(value.register, holding.any);
    case 'variant':
      return inUnion(holding.union, holding.variant);
    case 'variantInAny':
      return inAny(inUnion(holding.union, holding.variant), holding.variant);
    default: {
      const unhandled: never = holding;
      return unhandled;
    }
  }
}

/**
 * The steps of a place into the value of `member` a value of `given` holds where `holdingOf` says,
 * which a test made sure it does: a variable narrowed, changed where it is (proposal 19, Rule 2).
 * None for a conversion into another `any` type, which builds a value rather than reaching one.
 */
export function heldSteps(
  context: CodeContext,
  given: Type,
  member: Type,
): readonly PlaceStep[] | undefined {
  const { types } = context.tables;
  const holding = holdingOf(context, given, member);
  const inAny = (any: AnyType) =>
    member.kind === 'any' ? undefined : heldStep(types.anyVariant(any, member).variant);
  switch (holding?.kind) {
    case undefined:
    case 'itself':
      return [];
    case 'inAny': {
      const step = inAny(holding.any);
      return step === undefined ? undefined : [step];
    }
    case 'variant':
      return [heldStep(types.unionVariant(holding.union, holding.variant))];
    case 'variantInAny': {
      const step = inAny(holding.variant);
      const variant = heldStep(types.unionVariant(holding.union, holding.variant));
      return step === undefined ? undefined : [variant, step];
    }
    default: {
      const unhandled: never = holding;
      return unhandled;
    }
  }
}
