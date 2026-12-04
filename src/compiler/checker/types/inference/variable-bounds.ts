/**
 * What one variable of an inference is bounded by (design.md §4), as the bound store holds it
 * (system/bounding/bounds.ts): the bounds and the role each plays, and what reading them tells —
 * which only advise, which come from a consumer, which parameters they mention. Inference and
 * settling read these without the store.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { TypedProducer } from '../fitting/producer.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import type { LiteralType, OpenKey, Type } from '../type/index.ts';
import type { CallVariables } from './variables.ts';

/**
 * What a bound says beside its type (design.md §4): whether it only advises, the expected type's,
 * set aside where it disagrees; and which construct's match made it, if one did. Whether it comes
 * from what consumes its variable's construct, which settling's rule 2 may choose, is read against
 * the variable holding it (`fromConsumer`), so a bound handed from one variable to another
 * (`BoundStore.relate`) reads as the other's.
 */
export interface BoundRole {
  readonly advice: boolean;
  readonly by: CallVariables | undefined;
}

/** Whether `bound` only advises: the expected type's, set aside where it disagrees. */
export function isAdvice(bound: BoundRole): boolean {
  return bound.advice;
}

/**
 * Whether `bound`, of a variable of `call`, is what takes that construct's value: the expected
 * type's, or one another construct's match made, as an enclosing call's parameter.
 */
export function fromConsumer(bound: BoundRole, call: CallVariables | undefined): boolean {
  return bound.advice || (bound.by !== undefined && bound.by !== call);
}

/** A type a parameter's argument must be at least; `fresh` when a written literal gave it. */
export interface LowerBound extends Bound {
  readonly fresh: boolean;
  /**
   * Whether it is a struct literal's anonymous struct, which a struct its fields give takes (§5.2).
   */
  readonly isAnonymousStruct: boolean;
  /**
   * Whether it bounds its own variable alone, never one related to it: an item of a collection
   * literal whose items agree on no one type, which settles on what it goes into (design.md §4).
   */
  readonly isApart?: boolean | undefined;
  /**
   * What a type argument's join takes of it, read with what is settled: the literals written open
   * in it as their bases, so they reach the type argument widened (§8.1,
   * settling/settled-bounds.ts).
   */
  readonly joined?: Type | undefined;
}

/** A type a parameter's argument must be at most, or exactly. */
export interface Bound extends BoundRole, TypedProducer {
  /**
   * The use written in the code that gave it, if one did: a call's, or a place a value is read
   * into; none for the expected type's advice, or a bound one variable hands another (proposal 21,
   * Rule 3 names an earlier use by it).
   */
  readonly site?: NodeOf<string> | undefined;
  /** Whether a choice made now at its site fixed it so (proposal 21, Rule 2; system/fixing.ts). */
  readonly chosen?: boolean | undefined;
}

/** The equality fixing a variable as `type`, made at `site` where a choice made now fixed it. */
export function fixedBound(type: Type, by: CallVariables | undefined, site?: Bound['site']): Bound {
  return site === undefined
    ? { type, advice: false, by }
    : { type, advice: false, by, site, chosen: true };
}

/** What one parameter is bound by. */
export interface VariableBounds {
  readonly equal: Bound | undefined;
  readonly lower: readonly LowerBound[];
  readonly upper: readonly Bound[];
}

/** A bound in its role, as a use of a body's local gave it: what a report of the local names. */
export type BoundUse =
  | { readonly role: 'lower'; readonly bound: LowerBound }
  /** From above, exactly, or exactly as a choice made now fixed it. */
  | { readonly role: 'upper' | 'equal'; readonly bound: Bound };

/** `bounds` as the uses that gave them, each in its role. */
export function usesIn({ equal, lower, upper }: VariableBounds): readonly BoundUse[] {
  return [
    ...(equal === undefined ? [] : [{ role: 'equal', bound: equal } as const]),
    ...lower.map((bound) => ({ role: 'lower' as const, bound })),
    ...upper.map((bound) => ({ role: 'upper' as const, bound })),
  ];
}

/** The variables one is related to (`BoundStore.relate`): those below it, and those above it. */
export interface Related {
  readonly below: readonly OpenKey[];
  readonly above: readonly OpenKey[];
}

/** Whether a variable is related to any other. */
export function isRelated({ below, above }: Related): boolean {
  return below.length > 0 || above.length > 0;
}

/**
 * Whether `bound` is a struct literal's anonymous struct, which a struct it settles to may take
 * (§5.2).
 */
export function isAnonymousStruct(bound: Bound | LowerBound): boolean {
  return 'isAnonymousStruct' in bound && bound.isAnonymousStruct;
}

/** `bounds` without the expected type's advice. */
export function requirementsOf(bounds: VariableBounds): VariableBounds {
  const isRequired = (bound: Bound) => !isAdvice(bound);
  return {
    equal: bounds.equal !== undefined && isRequired(bounds.equal) ? bounds.equal : undefined,
    lower: bounds.lower.filter(isRequired),
    upper: bounds.upper.filter(isRequired),
  };
}

/** The parameters `bounds` mention. */
export function mentionedBy(bounds: VariableBounds): readonly OpenKey[] {
  return memo(mentions, bounds, () => {
    const { equal, lower, upper } = bounds;
    return [...(equal === undefined ? [] : [equal]), ...lower, ...upper].flatMap(({ type }) =>
      openKeysIn(type),
    );
  });
}

/**
 * What `mentionedBy` found, by the bounds it read: a store's bounds are replaced, never changed.
 */
const mentions = new WeakMap<VariableBounds, readonly OpenKey[]>();

/**
 * The literals written open `bounds` hold as fresh lower bounds (§4.3), several where branches join
 * into one variable (`if c: 1 else: "b"`).
 */
export function freshLiteralsIn({ lower }: VariableBounds): readonly LiteralType[] {
  return lower.flatMap(({ fresh, type }) => (fresh && type.kind === 'literal' ? [type] : []));
}

/** Whether `bounds` hold any bound at all. */
export function hasBounds({ equal, lower, upper }: VariableBounds): boolean {
  return equal !== undefined || lower.length > 0 || upper.length > 0;
}

/** What bounds nothing. */
export const noBounds: VariableBounds = { equal: undefined, lower: [], upper: [] };

/** An equality as the lower bound it is to a variable above the one it holds for. */
export function asLower(equal: Bound): LowerBound {
  return { ...equal, fresh: false, isAnonymousStruct: false };
}
