/**
 * Where a value of one type sits in a value of another (§4.2, §8.1), as an instantiation made both,
 * and reading or building it there: every way in and out of a union or `any` type (index.ts,
 * tests.ts) derives it here, so a layout an instantiation changed is never patched afterwards.
 *
 * - A union's value is the variant of its enum holding a member (tables/type-table.ts): the
 *   member's own, its literal's base, whose value a literal is, or the `any` member it is inside.
 * - An `any` type's value is the variant of its enum holding a concrete type's value, its base's
 *   for a literal, or a union's that entered it whole, inside which a test or read looks too. Whether an `any` type, alone or a union's member, holds a type is the checker's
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
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { hasMember, sameNormalForm } from '../../../checker/types/identity/identity.ts';
import { unfolded } from '../../../checker/types/type/computed-types.ts';
import type { AnyType, Type, UnionType } from '../../../checker/types/type/index.ts';
import { baseOf, isLiteralOrNone } from '../../../checker/types/type/primitives.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { emitCall } from '../../calls/emit-call.ts';
import type { CodeContext, TypedValue } from '../../context.ts';
import type { HeldVariant } from '../../tables/type-table/index.ts';
import { variantAt } from '../variant-values.ts';

/**
 * Where a value sits in a value of a holder, both as an instantiation made them (§4.2, §8.1): the
 * holder itself, of the value's type or its literal's base; inside the `any` holder that may hold
 * it; in the variant of the holder `union`'s member `variant`, its own or its literal's base; or
 * inside the `any` member `variant` of `union` that may hold it.
 */
export type Holding =
  | { readonly kind: 'itself' }
  | { readonly kind: 'inAny'; readonly any: AnyType }
  | { readonly kind: 'variant'; readonly union: UnionType; readonly variant: Type }
  | { readonly kind: 'variantInAny'; readonly union: UnionType; readonly variant: AnyType };

/** Where `holder` holds a value of `member` (`Holding`); undefined when it holds none. */
export function holdingOf(context: CodeContext, given: Type, member: Type): Holding | undefined {
  const { traitObjects } = context.checker;
  const holder = unfolded(given);
  if (holder.kind !== 'union') {
    if (sameNormalForm(holder, member) || sameNormalForm(holder, baseOf(member))) {
      return { kind: 'itself' };
    }
    return holder.kind === 'any' && traitObjects.holds(member, holder)
      ? { kind: 'inAny', any: holder }
      : undefined;
  }
  if (hasMember(holder, member)) {
    return { kind: 'variant', union: holder, variant: member };
  }
  if (member.kind === 'literal' && hasMember(holder, baseOf(member))) {
    return { kind: 'variant', union: holder, variant: baseOf(member) };
  }
  const inside = traitObjects.holdingMember(holder.members, member);
  return inside === undefined
    ? undefined
    : { kind: 'variantInAny', union: holder, variant: inside };
}

/**
 * The variants of the `any` type `from` holding values of `member`: a type's own, its base's for a
 * literal; for an `any` type, every one so far whose type it may hold, so code naming them is
 * written again once the enum gains one (type-table.ts). A test and a conversion of an `any(X)`
 * pattern's value both read it, so they pick out the same variants.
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
      : readInAny(context, { register, type: any }, member, span);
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
 * The variants of `any` holding a union that holds `member`, one that entered it whole
 * (`TraitObjects.enteredAs`): a value of `Int?` inside `any(Describe)` is an `Int` or `none`, so a
 * test or read of either looks inside them too (§8.3). Read as the variants are so far, so code
 * naming them is written again once the enum gains one (type-table.ts).
 */
export function unionsHolding(
  context: CodeContext,
  any: AnyType,
  member: Type,
): readonly { readonly variant: number; readonly union: UnionType }[] {
  if (member.kind === 'any') {
    return [];
  }
  return context.tables.types
    .anyMembers(any)
    .flatMap((type, variant) =>
      type.kind === 'union' && holdingOf(context, type, member) !== undefined
        ? [{ variant, union: type }]
        : [],
    );
}

/**
 * Reads the value of `member` an `any` value holds, which a test made sure it does: in its own
 * variant, or inside a union's variant holding it (`unionsHolding`), switched on into one register.
 */
function readInAny(
  context: CodeContext,
  value: TypedValue<AnyType>,
  member: Type,
  span: AnchoredSpan,
): Register {
  const { code, tables } = context;
  const own = tables.types.anyVariant(value.type, member);
  const unions = unionsHolding(context, value.type, member);
  if (unions.length === 0) {
    return heldAt(context, value.register, own, span);
  }
  const result = code.allocate(tables.types.reference(own.held));
  const end = code.newLabel();
  const ownLabel = code.newLabel();
  const unionLabels = unions.map(() => code.newLabel());
  const targets = tables.types.anyMembers(value.type).map((_, variant) => {
    const at = unions.findIndex((each) => each.variant === variant);
    return unionLabels[at] ?? ownLabel;
  });
  code.switch(value.register, targets, span);
  const moved = (read: Register) => {
    code.emit({ kind: 'move', span, dst: result, src: code.take(read, span) });
    code.jump(end, span);
  };
  code.place(ownLabel);
  moved(heldAt(context, value.register, own, span));
  for (const [index, { variant, union }] of unions.entries()) {
    code.place(unionLabels[index] ?? unreachable('A label per union.'));
    const inner = heldAt(context, value.register, { variant, held: union }, span);
    moved(readHeld(context, { register: inner, type: union }, member, span));
  }
  code.place(end);
  return result;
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
      const fields = isLiteralOrNone(holding.variant) ? [] : [inside()];
      return memberValue(context, { union: holding.union, member: holding.variant, fields }, span);
    }
    case 'variantInAny': {
      const into = { value: inside(), from: member, to: holding.variant };
      const fields = [heldInAny(context, into, span)];
      return memberValue(context, { union: holding.union, member: holding.variant, fields }, span);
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

/** A value of `union` built as its `member`'s variant, holding `fields`. */
interface MemberBuilt {
  readonly union: UnionType;
  readonly member: Type;
  readonly fields: readonly Register[];
}

/** A value of `union` as its `member`'s variant, holding `fields`. */
export function memberValue(
  context: CodeContext,
  { union, member, fields }: MemberBuilt,
  span: AnchoredSpan,
): Register {
  const variant = context.tables.types.unionVariant(union, member);
  return variantAt(context, { type: union, variant, fields }, span);
}
