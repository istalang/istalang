/**
 * Testing which member a union or `any` value holds (§4.2, §8.1), where holdings.ts says each sits:
 * a `switch` on the union's variants, then on the variants of an `any` type that took a member
 * whole. An instantiation may have collapsed the union into one type, which a member of that type
 * passes and no other, or merged a literal member into its base, whose value is then compared
 * with the literal; a tuple holding a literal, as a difference's right side may be (proposal 21,
 * Rule 6), is tested item by item.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { hasMember, sameNormalForm } from '../../../checker/types/identity/identity.ts';
import { unfolded } from '../../../checker/types/type/computed-types.ts';
import {
  type AnyType,
  type LiteralType,
  membersOf,
  type TupleType,
  type Type,
  type UnionType,
} from '../../../checker/types/type/index.ts';
import { baseOf, boolType } from '../../../checker/types/type/primitives.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CodeContext, TypedValue } from '../../context.ts';
import type { Branch, Label } from '../../functions/code-writer.ts';
import { emitConstant } from '../../tables/constants.ts';
import { equal } from '../operators.ts';
import { branchOnVariants } from '../variant-values.ts';
import { heldAt, heldVariants, holdingOf, readHeld, unionsHolding } from './holdings.ts';

/** What a member test tests: a value, and the members it passes for. */
interface MembersTest {
  readonly value: TypedValue;
  readonly members: readonly Type[];
}

/**
 * Jumps to `matched` when `value` holds one of `members`, else to `otherwise`. A member the value
 * doesn't hold whole and whose values are only some of what holds them, a literal or a tuple holding
 * one, passes where the value read is among them (`branchOnValue`).
 */
export function branchOnMembers(
  context: CodeContext,
  { value, members }: MembersTest,
  { matched, otherwise }: Branch,
  span: AnchoredSpan,
): void {
  const { code } = context;
  const holder = unfolded(value.type);
  const tested = { register: value.register, type: holder };
  const isOwn = (member: Type) =>
    holder.kind === 'union' ? hasMember(holder, member) : sameNormalForm(holder, member);
  const compared = members.filter(
    (member): member is ComparedMember => isComparedByValue(member) && !isOwn(member),
  );
  const held = members.filter((member) => !compared.includes(member as ComparedMember));
  let next = compared.length === 0 ? otherwise : code.newLabel();
  branchOnHeld(context, { value: tested, members: held }, { matched, otherwise: next }, span);
  for (const [index, member] of compared.entries()) {
    code.place(next);
    next = index === compared.length - 1 ? otherwise : code.newLabel();
    branchOnValue(context, { value: tested, member }, { matched, otherwise: next }, span);
  }
}

/** A member whose values are only some of those of what holds them (`branchOnMembers`). */
type ComparedMember = LiteralType | TupleType;

function isComparedByValue(member: Type): member is ComparedMember {
  return (
    member.kind === 'literal' ||
    (member.kind === 'tuple' &&
      member.elements.some((element) => membersOf(element).some(isComparedByValue)))
  );
}

/**
 * Jumps to `matched` when `value` holds a value of `member`, else to `otherwise`: what holds the
 * member's values read, a literal's base or a tuple of its arity the value may hold, then a
 * literal's value compared, or each item of a tuple tested against the member's item.
 */
function branchOnValue(
  context: CodeContext,
  { value, member }: { readonly value: TypedValue; readonly member: ComparedMember },
  { matched, otherwise }: Branch,
  span: AnchoredSpan,
): void {
  const { code } = context;
  const layouts = member.kind === 'literal' ? [baseOf(member)] : tuplesHolding(value.type, member);
  if (layouts.length === 0) {
    heldNone(context, { matched, otherwise }, span);
    return;
  }
  for (const [index, layout] of layouts.entries()) {
    const failed = index === layouts.length - 1 ? otherwise : code.newLabel();
    const holds = code.newLabel();
    branchOnHeld(
      context,
      { value, members: [layout] },
      { matched: holds, otherwise: failed },
      span,
    );
    code.place(holds);
    const inside = readHeld(context, value, layout, span);
    if (member.kind === 'literal') {
      const constant = emitConstant(context, member.value, member, span);
      code.branch(equal(context, span, [inside, constant]), matched, failed, span);
    } else if (layout.kind === 'tuple') {
      const items = { register: inside, type: layout };
      branchOnItems(context, { value: items, member }, { matched, otherwise: failed }, span);
    }
    if (failed !== otherwise) {
      code.place(failed);
    }
  }
}

/** The tuples of `member`'s arity a value of `type` may hold: it, or members of its union. */
function tuplesHolding(type: Type, member: TupleType): readonly TupleType[] {
  const arity = member.elements.length;
  return membersOf(unfolded(type)).filter(
    (each): each is TupleType => each.kind === 'tuple' && each.elements.length === arity,
  );
}

/**
 * Jumps to `matched` when each item of the tuple `value` holds a value of `member`'s item there,
 * else to `otherwise`.
 */
function branchOnItems(
  context: CodeContext,
  { value, member }: { readonly value: TypedValue<TupleType>; readonly member: TupleType },
  { matched, otherwise }: Branch,
  span: AnchoredSpan,
): void {
  const { code, tables } = context;
  const { elements } = value.type;
  for (const [index, type] of elements.entries()) {
    const passed = index === elements.length - 1 ? matched : code.newLabel();
    const item = code.tupleItem(value.register, index, tables.types.reference(type), span);
    const members = membersOf(member.elements[index] ?? unreachable('A tuple of another arity.'));
    const tested = { value: { register: item, type }, members };
    branchOnMembers(context, tested, { matched: passed, otherwise }, span);
    if (passed !== matched) {
      code.place(passed);
    }
  }
}

/**
 * Jumps to `matched` when `value` holds a value of one of `members` (`holdingOf`), else to
 * `otherwise`. A literal member held as its base takes a comparison, `branchOnMembers`'.
 */
export function branchOnHeld(
  context: CodeContext,
  { value, members }: MembersTest,
  { matched, otherwise }: Branch,
  span: AnchoredSpan,
): void {
  const { code } = context;
  const type = unfolded(value.type);
  const held = members.flatMap((member) => {
    const holding = holdingOf(context, type, member);
    return holding === undefined ? [] : [{ member, holding }];
  });
  if (held.length === 0) {
    heldNone(context, { matched, otherwise }, span);
    return;
  }
  if (type.kind !== 'union') {
    const absorbed = held.filter(({ holding }) => holding.kind === 'inAny');
    if (absorbed.length < held.length || type.kind !== 'any') {
      code.jump(matched, span);
      return;
    }
    const any = { register: value.register, type };
    branchOnAnyVariants(
      context,
      { value: any, members: absorbed.map(({ member }) => member) },
      { matched, otherwise },
      span,
    );
    return;
  }
  const pending: { label: Label; variant: number; inside: AnyType; members: Type[] }[] = [];
  const targets = context.tables.types.unionMembers(type).map((variant, position) => {
    const here = held.filter(
      ({ holding }) =>
        (holding.kind === 'variant' || holding.kind === 'variantInAny') &&
        sameNormalForm(holding.variant, variant),
    );
    if (here.some(({ holding }) => holding.kind === 'variant')) {
      return matched;
    }
    if (here.length === 0 || variant.kind !== 'any') {
      return otherwise;
    }
    const label = code.newLabel();
    pending.push({
      label,
      variant: position,
      inside: variant,
      members: here.map(({ member }) => member),
    });
    return label;
  });
  code.switch(value.register, targets, span, otherwise);
  for (const { label, variant, inside, members: absorbed } of pending) {
    code.place(label);
    const inner = heldAt(context, value.register, { variant, held: inside }, span);
    const any = { register: inner, type: inside };
    branchOnAnyVariants(context, { value: any, members: absorbed }, { matched, otherwise }, span);
  }
}

/**
 * Jumps to `matched` when the `any` value `value` holds one of `members`, else to `otherwise`, by
 * the variants holding them (`heldVariants`).
 */
function branchOnAnyVariants(
  context: CodeContext,
  { value, members }: { readonly value: TypedValue<AnyType>; readonly members: readonly Type[] },
  branch: Branch,
  span: AnchoredSpan,
): void {
  const variants = members.flatMap((member) => heldVariants(context, value.type, member));
  const unions = members.flatMap((member) =>
    unionsHolding(context, value.type, member).map((each) => ({ ...each, member })),
  );
  if (unions.length > 0) {
    branchIntoUnions(context, { value, variants, unions }, branch, span);
    return;
  }
  if (variants.length === 0) {
    heldNone(context, branch, span);
    return;
  }
  branchOnVariants(context, { register: value.register, variants }, branch, span);
}

/** An `any` value's variants holding a tested member, and those holding a union holding one. */
interface AnyHoldings {
  readonly value: TypedValue<AnyType>;
  readonly variants: readonly number[];
  readonly unions: readonly {
    readonly variant: number;
    readonly union: UnionType;
    readonly member: Type;
  }[];
}

/**
 * Jumps to `matched` when the `any` value holds a tested member in its own variant, or inside a
 * union's variant holding one (`unionsHolding`), tested there for the members it may hold.
 */
function branchIntoUnions(
  context: CodeContext,
  { value, variants, unions }: AnyHoldings,
  { matched, otherwise }: Branch,
  span: AnchoredSpan,
): void {
  const { code, tables } = context;
  const inside = [...new Set(unions.map(({ variant }) => variant))].map((variant) => ({
    variant,
    label: code.newLabel(),
    held: unions.filter((each) => each.variant === variant),
  }));
  const targets = tables.types.anyMembers(value.type).map((_, variant) => {
    if (variants.includes(variant)) {
      return matched;
    }
    return inside.find((each) => each.variant === variant)?.label ?? otherwise;
  });
  code.switch(value.register, targets, span, otherwise);
  for (const { variant, label, held } of inside) {
    code.place(label);
    const [first] = held;
    const union = first?.union ?? unreachable('A union variant holds a tested member.');
    const register = heldAt(context, value.register, { variant, held: union }, span);
    const members = held.map(({ member }) => member);
    branchOnHeld(
      context,
      { value: { register, type: union }, members },
      { matched, otherwise },
      span,
    );
  }
}

/**
 * Goes to `otherwise` from a test no member of which the value may hold, as an instantiation may
 * leave a meet's (`T & String` at `T = Int`, §11.3): by a branch on false, never a jump, so the
 * code it guards, writing what the pattern binds, stays on a path, since an `is` gives its binding
 * to code its value guards and a read needs its register owning on some path
 * (definition/validation/ownership.ts).
 */
function heldNone(context: CodeContext, { matched, otherwise }: Branch, span: AnchoredSpan): void {
  context.code.branch(context.constant(false, boolType, span), matched, otherwise, span);
}

/** Jumps to `to` when `value` holds a value of `member`, else carries on. */
export function jumpIfHeld(
  context: CodeContext,
  { value, member }: { readonly value: TypedValue; readonly member: Type },
  to: Label,
  span: AnchoredSpan,
): void {
  const past = context.code.newLabel();
  branchOnHeld(context, { value, members: [member] }, { matched: to, otherwise: past }, span);
  context.code.place(past);
}
