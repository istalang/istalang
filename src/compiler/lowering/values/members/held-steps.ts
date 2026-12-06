/** Reading a held member out of its holder: the steps from a holder to the member it holds. */

import type { PlaceStep } from '../../../../definition/instructions/places.ts';
import type { Register } from '../../../../definition/operands.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { sameNormalForm } from '../../../checker/types/identity/identity.ts';
import type { AnyType, Type, UnionType } from '../../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CodeContext, TypedValue } from '../../context.ts';
import { eachVariant } from '../variant-values.ts';
import { anyConverted, heldAt, heldStep, holdingOf } from './holdings.ts';

/**
 * Borrows the value of `member` that `value` holds where `holdingOf` says, which a test made sure
 * it does: out of its union's variant, then out of the `any` type's variant holding it; where
 * several `any` members may hold it, out of the one the union's variant says, copied into one
 * register (`eachVariant`). Either way a caller takes what it keeps, as of any borrow.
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
    case 'variantInAny': {
      const { union, variants } = holding;
      const cases = variants.map((variant) => ({ variant }));
      const anyOf = (variant: Type) => heldCaseOf(cases, variant)?.variant;
      return eachVariant(context, { register: value.register, type: union }, span, {
        result: member,
        each: (variant) => {
          const any = anyOf(variant) ?? unreachable('A variant no case names runs.');
          return inAny(inUnion(union, any), any);
        },
        runs: (variant) => anyOf(variant) !== undefined,
      });
    }
    default: {
      const unhandled: never = holding;
      return unhandled;
    }
  }
}

/** The case of `cases`, one per `any` member holding a type, the union's variant `variant` is. */
export function heldCaseOf<Case extends { readonly variant: AnyType }>(
  cases: readonly Case[],
  variant: Type,
): Case | undefined {
  return cases.find((each) => sameNormalForm(each.variant, variant));
}

/**
 * The steps of a place into a held member: one path, or, where several `any` members of `union`
 * may hold it, one per member, the union's variant choosing which (`cases`). One `any` member is
 * one path, so a place into it loads nothing to switch on.
 */
export type HeldPath =
  | { readonly kind: 'steps'; readonly steps: readonly PlaceStep[] }
  | {
      readonly kind: 'byVariant';
      readonly union: UnionType;
      readonly cases: readonly {
        readonly variant: AnyType;
        readonly steps: readonly PlaceStep[];
      }[];
    };

/**
 * The steps of a place into the value of `member` a value of `given` holds where `holdingOf` says,
 * which a test made sure it does: a variable narrowed, changed where it is (proposal 19, Rule 2).
 * None for a conversion into another `any` type, which builds a value rather than reaching one.
 */
export function heldSteps(context: CodeContext, given: Type, member: Type): HeldPath | undefined {
  const { types } = context.tables;
  const holding = holdingOf(context, given, member);
  const steps = (path: readonly PlaceStep[]): HeldPath => ({ kind: 'steps', steps: path });
  const inAny = (any: AnyType) => heldStep(types.anyVariant(any, member).variant);
  switch (holding?.kind) {
    case undefined:
    case 'itself':
      return steps([]);
    case 'variant':
      return steps([heldStep(types.unionVariant(holding.union, holding.variant))]);
    case 'inAny':
      return member.kind === 'any' ? undefined : steps([inAny(holding.any)]);
    case 'variantInAny': {
      if (member.kind === 'any') {
        return;
      }
      const { union, variants } = holding;
      const stepsIn = (variant: AnyType) => [
        heldStep(types.unionVariant(union, variant)),
        inAny(variant),
      ];
      const [only, ...others] = variants;
      return others.length === 0
        ? steps(stepsIn(only))
        : {
            kind: 'byVariant',
            union,
            cases: variants.map((variant) => ({ variant, steps: stepsIn(variant) })),
          };
    }
    default: {
      const unhandled: never = holding;
      return unhandled;
    }
  }
}
