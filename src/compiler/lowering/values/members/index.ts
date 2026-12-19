/**
 * Members of union and `any` values in lowered code (§4.2): the one module that reads, builds and
 * tests them, which conversions, `none`, the optional operators, patterns and trait objects all go
 * through. A union's value is an enum with a variant per member (tables/type-table/index.ts); where
 * a type sits in another, and reading or building it there, is holdings.ts', testing which member a
 * value holds tests.ts', and converting into and out of a union this module's.
 *
 * - Into a union, a value goes in through one `intoUnion`, its placement saying where: as it
 *   stands, as a member's variant, or a union's variant by variant, a literal member as its base's
 *   variant. So the code is alike whatever members an instantiation's union has, which folding
 *   needs; only the placement, a dictionary slot where instances differ, does not. A member a
 *   placement can't say, converted on its way in, goes variant by variant through a switch.
 * - Out of a union, where a test has made sure which members it can be: the one member's value, or
 *   the union of those members, variant by variant. A member with one value, a literal or `none`,
 *   holds nothing, so its value is that one value, written as a constant.
 * - An instantiation may merge literals into their base (§8.1): `T | "a" | "b"` with `T = String`
 *   is `String`, or a union holding `String`. A value of the base taken as a union of those
 *   literals is compared with each, a test having made sure it is one.
 * - A literal type on its own is its base's value, so taking it as its base changes nothing; a
 *   union of literals taken as its base is a fit's (functions/fits/, `literalOf`).
 * - Into a narrower union, an `any` member goes into the `any` member of the target holding some of
 *   its values, which a test made sure it is (`any(A) | C` taken as `any(A & B) | C`).
 * - An instantiation may let an `any` member take a member whole (§4.2, §8.1): `T |
 *   any(Stringable)` with `T = Int` is `any(Stringable)`. A value of the member then sits inside
 *   the `any` type's variant, which goes into the union's variant of that `any` member, and a test
 *   of it is the union's test, then the `any` type's.
 */

import type { Register } from '../../../../definition/operands.ts';
import type { MemberPlacement, Placement } from '../../../../definition/tables/placement.ts';
import type { Value } from '../../../../definition/values/values.ts';
import { distinctItems } from '../../../../foundation/structures/equality.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { sameNormalForm } from '../../../checker/types/identity/identity.ts';
import type { AnyType, LiteralType, Type, UnionType } from '../../../checker/types/type/index.ts';
import { baseOf, isLiteralOrNone } from '../../../checker/types/type/literals.ts';
import { isPrimitive } from '../../../checker/types/type/primitives.ts';
import { unfolded } from '../../../checker/types/type/recursive-types.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CodeContext, TypedValue } from '../../context.ts';
import { emitConstant } from '../../tables/constants.ts';
import { eachVariant } from '../variant-values.ts';
import { readHeld } from './held-steps.ts';
import { anyConverted, heldAt, heldIn, holdingOf, memberValue, placedIn } from './holdings.ts';
import { branchOnHeld } from './tests.ts';

/** The value of `holder` that is the one value of `member`, a literal or `None`. */
export function oneValueIn(
  context: CodeContext,
  holder: Type,
  member: Type,
  span: AnchoredSpan,
): Register {
  const inside = () => emitConstant(context, oneValueOf(member), member, span);
  return heldIn(context, { member, inside }, holder, span);
}

/**
 * `value`, of a type `union` holds (`holdingOf`), or a union whose every member it holds, as a
 * value of `union`, or of the `any` type an instantiation collapsed it into. A literal's own value
 * is its base's, so it goes into the base's variant.
 */
export function intoUnion(
  context: CodeContext,
  value: TypedValue,
  union: UnionType | AnyType,
  span: AnchoredSpan,
): Register {
  const { register } = value;
  const type = unfolded(value.type);
  if (union.kind === 'union' && sameNormalForm(type, union)) {
    return placedIn(context, { value: register, placement: { kind: 'itself' } }, union, span);
  }
  if (sameNormalForm(type, union)) {
    return register;
  }
  if (type.kind !== 'union') {
    return heldIn(context, { member: type, inside: () => register }, union, span);
  }
  return union.kind === 'union'
    ? asUnion(context, { register, type }, union, { src: register, span })
    : eachMember(context, { register, type }, { result: union, span }, (member) =>
        intoUnion(context, member, union, span),
      );
}

/**
 * `value`, of the union `value.type`, as `to`: one of its members, a union of some of them, or the
 * union itself. A test made sure the value is one of `to`'s members. Where an instantiation
 * collapsed the union into one type, `to` is that type or literals merged into it, and where an
 * `any` type took `to`, or each of its members, whole, its value is read out of the `any` type's.
 */
export function outOfUnion(
  context: CodeContext,
  value: TypedValue,
  given: Type,
  span: AnchoredSpan,
): Register {
  const { register } = value;
  const type = unfolded(value.type);
  const to = unfolded(given);
  if (sameNormalForm(to, type)) {
    return register;
  }
  if (to.kind === 'union') {
    if (type.kind === 'any') {
      return outOfAny(context, { register, type }, to, span);
    }
    return type.kind === 'union'
      ? asUnion(context, { register, type }, to, { src: context.code.copy(register, span), span })
      : literalIn(context, value, to, span);
  }
  if (isLiteralOrNone(to)) {
    return emitConstant(context, oneValueOf(to), to, span);
  }
  return readHeld(context, { register, type }, to, span);
}

/**
 * `value`, of an `any` type that took each member of `to` whole (§4.2, §8.1), as a value of `to`,
 * which a test made sure it is: the `any` type's value tested for each type it may hold, a
 * literal's base standing for its literals, but the last, which is what is left.
 */
function outOfAny(
  context: CodeContext,
  value: TypedValue<AnyType>,
  to: UnionType,
  span: AnchoredSpan,
): Register {
  const { code } = context;
  const result = code.allocate(context.tables.types.reference(to));
  const end = code.newLabel();
  const carriers = distinctItems(to.members.map(baseOf), sameNormalForm);
  for (const [index, carrier] of carriers.entries()) {
    const next = code.newLabel();
    if (index < carriers.length - 1) {
      const here = code.newLabel();
      branchOnHeld(
        context,
        { value, members: [carrier] },
        { matched: here, otherwise: next },
        span,
      );
      code.place(here);
    }
    const inside = () => outOfUnion(context, value, carrier, span);
    const built = to.members.some((member) => sameNormalForm(member, carrier))
      ? heldIn(context, { member: carrier, inside }, to, span)
      : literalIn(context, { register: inside(), type: carrier }, to, span);
    code.emit({ kind: 'move', span, dst: result, src: code.take(built, span) });
    code.jump(end, span);
    code.place(next);
  }
  code.place(end);
  return result;
}

/** The one value of `member`, which has one: a literal's, or `none`, which is `null`. */
function oneValueOf(member: Type): Value {
  if (member.kind === 'literal') {
    return literalValue(member);
  }
  return isPrimitive(member, 'None') ? null : unreachable('Only a literal or None has one value.');
}

/** The value a literal type's one value is at run time: its base's (§4.3). */
export function literalValue(type: LiteralType): Value {
  return type.value;
}

/**
 * `value` as a value of `to`, which holds each member it may be alike: `src`, taken, put into `to`
 * member by member (`placedIn`); where a member goes in converted, switched on (`remapped`).
 */
function asUnion(
  context: CodeContext,
  value: TypedValue<UnionType>,
  to: UnionType,
  { src, span }: { readonly src: Register; readonly span: AnchoredSpan },
): Register {
  const placement = membersIn(context, value.type, to);
  return placement === undefined
    ? remapped(context, value, to, span)
    : placedIn(context, { value: src, placement }, to, span);
}

/**
 * Where each member of `from` goes in `to`, every one placed or ruled out (`destinationOf`);
 * undefined where some member goes in converted, which `remapped` does.
 */
function membersIn(context: CodeContext, from: UnionType, to: UnionType): Placement | undefined {
  const variants: MemberPlacement[] = [];
  for (const member of context.tables.types.unionMembers(from)) {
    const destination = destinationOf(context, member, to);
    if (destination.kind === 'converted') {
      return undefined;
    }
    variants.push(destination.kind === 'placed' ? destination.placement : null);
  }
  return { kind: 'members', variants };
}

/**
 * Where a union's `member` goes in `to`: placed, as the variant of the same member or, a literal,
 * its base's; converted on its way in (held otherwise, narrowed, or a base taken as a literal);
 * or nowhere, a member a test ruled out.
 */
type Destination =
  | { readonly kind: 'placed'; readonly placement: Exclude<MemberPlacement, null> }
  | { readonly kind: 'converted' }
  | { readonly kind: 'ruledOut' };

function destinationOf(context: CodeContext, member: Type, to: UnionType): Destination {
  const { types } = context.tables;
  const holding = holdingOf(context, to, member);
  if (holding?.kind === 'variant' && sameNormalForm(holding.variant, member)) {
    return { kind: 'placed', placement: types.unionVariant(to, member) };
  }
  if (holding?.kind === 'variant' && member.kind === 'literal') {
    return { kind: 'placed', placement: { literalIn: types.unionVariant(to, holding.variant) } };
  }
  const converted =
    holding !== undefined ||
    narrowedInto(context, member, to) !== undefined ||
    literalsOf(to, member).length > 0;
  return { kind: converted ? 'converted' : 'ruledOut' };
}

/**
 * `value` as a value of `to`, variant by variant: each member of `value.type` goes into the member
 * of `to` it is, its literal into its base, or a base into the literal of it `to` holds that it
 * equals. A member `to` takes none of is one a test ruled out, so its variant never runs
 * (`eachVariant`).
 */
function remapped(
  context: CodeContext,
  value: TypedValue<UnionType>,
  to: UnionType,
  span: AnchoredSpan,
): Register {
  return eachVariant(context, value, span, {
    result: to,
    each: (member) => {
      const inside = () =>
        isLiteralOrNone(member)
          ? emitConstant(context, oneValueOf(member), member, span)
          : heldAt(
              context,
              value.register,
              { variant: context.tables.types.unionVariant(value.type, member), held: member },
              span,
            );
      if (holdingOf(context, to, member) !== undefined) {
        return heldIn(context, { member, inside }, to, span);
      }
      const narrowed = narrowedInto(context, member, to);
      if (narrowed === undefined || member.kind !== 'any') {
        return literalIn(context, { register: inside(), type: member }, to, span);
      }
      const into = { value: inside(), from: member, to: narrowed };
      const held = anyConverted(context, into, span);
      return memberValue(context, { union: to, member: narrowed, held }, span);
    },
    runs: (member) => destinationOf(context, member, to).kind !== 'ruledOut',
  });
}

/**
 * The `any` member of `to` holding some of the values of `member`, an `any` type whose values a
 * test made sure it holds: `any(A & B)` of `any(A) | C` taken as `any(A & B) | C` by an `any(B)`
 * pattern.
 */
function narrowedInto(context: CodeContext, member: Type, to: UnionType): AnyType | undefined {
  return member.kind === 'any'
    ? to.members.find(
        (each): each is AnyType =>
          each.kind === 'any' && context.checker.traitObjects.holds(each, member),
      )
    : undefined;
}

/** The literal members of `union` whose base is `base`. */
function literalsOf(union: UnionType, base: Type): readonly LiteralType[] {
  return union.members.filter(
    (member): member is LiteralType =>
      member.kind === 'literal' && sameNormalForm(baseOf(member), base),
  );
}

/**
 * `value`, of a base, as the literal member of `to` it equals, which a test made sure it is: each
 * but the last is compared with it, and the last is what is left.
 */
function literalIn(
  context: CodeContext,
  value: TypedValue,
  to: UnionType,
  span: AnchoredSpan,
): Register {
  const { code } = context;
  const result = code.allocate(context.tables.types.reference(to));
  const end = code.newLabel();
  const literals = literalsOf(to, value.type);
  if (literals.length === 0) {
    unreachable('A value is taken only as literals of its own base.');
  }
  for (const [index, literal] of literals.entries()) {
    const next = code.newLabel();
    if (index < literals.length - 1) {
      const equals = code.newLabel();
      const constant = emitConstant(context, literalValue(literal), literal, span);
      code.branch(code.equal(value.register, constant, span), equals, next, span);
      code.place(equals);
    }
    const built = memberValue(context, { union: to, member: literal }, span);
    code.emit({ kind: 'move', span, dst: result, src: code.take(built, span) });
    code.jump(end, span);
    code.place(next);
  }
  code.place(end);
  return result;
}

/**
 * Switches on `value`'s variant, each member's case giving what `each` writes for the member's
 * value, into one register.
 */
export function eachMember(
  context: CodeContext,
  value: TypedValue<UnionType>,
  { result, span }: { readonly result: Type; readonly span: AnchoredSpan },
  each: (member: TypedValue) => Register,
): Register {
  return eachVariant(context, value, span, {
    result,
    each: (member) => each({ register: outOfUnion(context, value, member, span), type: member }),
  });
}

/** What `each` writes for `value`, or, where it is a union, for the member it holds. */
export function eachMemberOrSelf(
  context: CodeContext,
  value: TypedValue,
  cases: { readonly result: Type; readonly span: AnchoredSpan },
  each: (member: TypedValue) => Register,
): Register {
  const { register, type } = value;
  return type.kind === 'union' ? eachMember(context, { register, type }, cases, each) : each(value);
}
