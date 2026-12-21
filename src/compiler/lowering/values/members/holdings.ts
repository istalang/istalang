/**
 * Where a value of one type sits in a value of another (§4.2, §8.1), as an instantiation made both,
 * and reading (held-steps.ts) or building it there: every way in and out of a union or `any` type
 * (index.ts, tests.ts) derives it here, so a layout an instantiation changed is never patched
 * afterwards.
 *
 * - A union's value is the variant of its enum holding a member (tables/type-table/index.ts): the
 *   member's own, its literal's base, whose value a literal is, or the `any` member it is inside.
 * - An `any` type's value is the variant of its enum holding a concrete type's value, its base's
 *   for a literal. Whether an `any` type, alone or a union's member, holds a type is the checker's
 *   one rule (`TraitObjects.canHold`, variance included, §8.2), which a type test asks too, so a
 *   test never names a variant for a type the `any` type can't hold: it jumps past it. An `any`
 *   type whose values it holds all of (`any(A & B)` in `any(A)`, an `any(X)` pattern's) is the
 *   variants it may hold, read converted into it (`anyConverted`).
 * - A member's variant holds its value as its one field; a member with one value, a literal or
 *   `none`, holds nothing there.
 * - A recursive type is laid out as what it unfolds to (§4.6), one type, and a recursive union in
 *   a union is flattened into it, so a union holds each member directly.
 */

import type { PlaceStep } from '../../../../definition/instructions/places.ts';
import type { Register } from '../../../../definition/operands.ts';
import type { Placement } from '../../../../definition/tables/placement.ts';
import { variantValue } from '../../../../definition/values/builders.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { memberHolding, sameNormalForm } from '../../../checker/types/identity/identity.ts';
import type { AnyType, Type, UnionType } from '../../../checker/types/type/index.ts';
import { isLiteralOrNone } from '../../../checker/types/type/literals.ts';
import { unfolded } from '../../../checker/types/type/recursive-types.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { emitCall } from '../../calls/call-instructions.ts';
import type { CodeContext } from '../../context.ts';
import { emitConstant } from '../../tables/constants.ts';
import type { HeldVariant } from '../../tables/type-table/index.ts';
import { variantAt } from '../variant-values.ts';

/**
 * Where a value sits in a value of a holder, both as an instantiation made them (§4.2, §8.1): the
 * holder itself, of the value's type or its literal's base; inside the `any` holder that may hold
 * it; in the variant of the holder `union`'s member `variant`, its own or its literal's base; or
 * inside any of the `any` members `variants` of `union` that may hold it, a value built going into
 * the first, so a test and a read look in each.
 */
type Holding =
  | { readonly kind: 'itself' }
  | { readonly kind: 'inAny'; readonly any: AnyType }
  | { readonly kind: 'variant'; readonly union: UnionType; readonly variant: Type }
  | {
      readonly kind: 'variantInAny';
      readonly union: UnionType;
      readonly variants: readonly [AnyType, ...AnyType[]];
    };

/** Where `holder` holds a value of `member` (`Holding`); undefined when it holds none. */
export function holdingOf(context: CodeContext, given: Type, member: Type): Holding | undefined {
  const { traitObjects } = context.checker;
  const holder = unfolded(given);
  const variant = memberHolding(holder, member);
  if (holder.kind !== 'union') {
    if (variant !== undefined) {
      return { kind: 'itself' };
    }
    return holder.kind === 'any' && traitObjects.holds(member, holder)
      ? { kind: 'inAny', any: holder }
      : undefined;
  }
  if (variant !== undefined) {
    return { kind: 'variant', union: holder, variant };
  }
  const [first, ...others] = traitObjects.holdingMembers(holder.members, member);
  return first === undefined
    ? undefined
    : { kind: 'variantInAny', union: holder, variants: [first, ...others] };
}

/**
 * The variants of the `any` type `from` holding values of `member`: a type's own, its base's for a
 * literal; for an `any` type, every one so far whose type it may hold, so code naming them is
 * written again once the enum gains one (tables/type-table/index.ts). A test and a conversion of an
 * `any(X)` pattern's value both read it, so they pick out the same variants.
 */
export function heldVariants(context: CodeContext, from: AnyType, member: Type): readonly number[] {
  const { tables, checker } = context;
  return member.kind === 'any'
    ? tables.types
        .anyMembers(from)
        .flatMap((type, variant) => (checker.traitObjects.canHold(type, member) ? [variant] : []))
    : [tables.types.anyVariant(from, member).variant];
}

/** Borrows the value of `held` the `variant`-th variant of the union or `any` value holds. */
export function heldAt(
  context: CodeContext,
  holder: Register,
  { variant, held }: HeldVariant,
  span: AnchoredSpan,
): Register {
  const reference = context.tables.types.reference(held);
  return context.code.variantField(holder, { variant, field: 0 }, reference, span);
}

/** The step of a place into the value the `variant`-th variant of a union or `any` value holds. */
export function heldStep(variant: number): PlaceStep {
  return { kind: 'variant', variant, field: 0 };
}

/** A value of a type, which `inside` gives once asked, with its type. */
interface HeldValue {
  readonly member: Type;
  readonly inside: () => Register;
}

/**
 * The value `held` gives as the value of `holder` holding it; a member with one value holds
 * nothing in its own variant, so `inside` is asked only where the value goes inside.
 */
export function heldIn(
  context: CodeContext,
  { member, inside }: HeldValue,
  given: Type,
  span: AnchoredSpan,
): Register {
  const holding =
    holdingOf(context, given, member) ?? unreachable('A value goes only where it is held.');
  switch (holding.kind) {
    case 'itself':
      return inside();
    case 'inAny':
      return heldInAny(context, { value: inside(), from: member, to: holding.any }, span);
    case 'variant': {
      const held = isLiteralOrNone(holding.variant) ? undefined : inside();
      return memberValue(context, { union: holding.union, member: holding.variant, held }, span);
    }
    case 'variantInAny': {
      const [variant] = holding.variants;
      const held = heldInAny(context, { value: inside(), from: member, to: variant }, span);
      return memberValue(context, { union: holding.union, member: variant, held }, span);
    }
    default: {
      const unhandled: never = holding;
      return unhandled;
    }
  }
}

/**
 * `value`, of the `any` type `from`, as a value of the `any` type `to`: itself where they are one
 * type, else through the entry converting it variant by variant (synthesized/trait-objects.ts),
 * which takes only the variants `to` holds, so a test made sure it is one where `to` holds fewer.
 */
export function anyConverted(
  context: CodeContext,
  { value, from, to }: IntoAny & { readonly from: AnyType },
  span: AnchoredSpan,
): Register {
  const { tables } = context;
  return sameNormalForm(from, to)
    ? value
    : emitCall(
        context,
        { span, callee: tables.index({ kind: 'anyConversion', from, to }), arguments: [value] },
        tables.types.reference(to),
      );
}

/** A value converted into an `any` type: the register holding it, its concrete type, the target. */
export interface IntoAny {
  readonly value: Register;
  readonly from: Type;
  readonly to: AnyType;
}

/**
 * `value`, of a type neither `any` nor a union, as the variant of the `any` type holding it: its
 * base's for a literal, whose value it is (§4.3), so a downcast to the base finds it.
 */
export function heldInAny(context: CodeContext, { value, from, to }: IntoAny, span: AnchoredSpan) {
  const { variant } = context.tables.types.anyVariant(to, from);
  return variantAt(context, { type: to, variant, fields: [value] }, span);
}

/** A value of `union` built as its `member`'s variant, holding `held`, where the member has values. */
interface MemberBuilt {
  readonly union: UnionType;
  readonly member: Type;
  readonly held?: Register | undefined;
}

/**
 * A value of `union` as its `member`'s variant: the value `held` put into it, or, for a member with
 * one value, a literal or `none`, the union's constant holding it, so code differing only in which
 * one-value member, or which constant, it writes folds (tables/folding/operands.ts).
 */
export function memberValue(
  context: CodeContext,
  { union, member, held }: MemberBuilt,
  span: AnchoredSpan,
): Register {
  const { types } = context.tables;
  const variant = types.unionVariant(union, member);
  if (held === undefined) {
    return emitConstant(context, variantValue(types.index(union), variant, []), union, span);
  }
  return placedIn(context, { value: held, placement: { kind: 'member', variant } }, union, span);
}

/** A value, taken, and where it goes in a union (definition/tables/placement.ts). */
interface Placed {
  readonly value: Register;
  readonly placement: Placement;
}

/**
 * `value` as a value of `union` where `placement` puts it: the one instruction putting a value into
 * a union, so how many variants an instantiation gave either type never changes the code's shape.
 */
export function placedIn(
  context: CodeContext,
  { value, placement }: Placed,
  union: UnionType,
  span: AnchoredSpan,
): Register {
  const { code } = context;
  const dst = code.allocate(context.tables.types.reference(union));
  code.emit({ kind: 'intoUnion', span, dst, src: code.take(value, span), placement });
  return dst;
}
