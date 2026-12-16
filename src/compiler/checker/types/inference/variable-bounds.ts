/**
 * What one variable of an inference is bounded by (design.md §4), as the bound store holds it
 * (system/bounding/bounds/index.ts): the bounds and the role each plays, and what reading them
 * tells — which only advise, which come from a consumer, which parameters they mention. Inference
 * and settling read these without the store.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { TypedProducer } from '../fitting/producer.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import type { LiteralType, OpenKey, Type } from '../type/index.ts';
import type { CallVariables } from './variables.ts';

/**
 * What gave a bound (design.md §4), which decides how firmly it holds (`strengthOf`): the expected
 * type's advice; a condition of its call's (proposal 22, Rule 4), its variable's `own` or another
 * parameter's shape `entry` naming it (settling/condition-bounds.ts), or one a condition relating
 * two variables handed on (`related`, system/bounding/bounds/index.ts `relate`); or a construct's
 * `match`.
 */
export type BoundSource = 'expected' | 'own' | 'entry' | 'related' | 'match';

/**
 * How firmly a bound holds, weakest first: where bounds leave a variable no type, settling sets
 * the weakest aside in turn (settling/settle.ts), and a bound being added is judged only against
 * those as firm (system/bounding/bounds/index.ts).
 */
export const strengths = ['advice', 'condition', 'requirement'] as const;

/** How firmly a bound holds (`strengths`). */
export type Strength = (typeof strengths)[number];

/** Each source's strength (`strengths`). */
const sourceStrengths = {
  expected: 'advice',
  own: 'condition',
  entry: 'condition',
  related: 'condition',
  match: 'requirement',
} as const satisfies Record<BoundSource, Strength>;

/**
 * What a bound says beside its type: what gave it, and which construct's match made it, if one
 * did. Whether it comes from what consumes its variable's construct, which settling's rule 2 may
 * choose, is read against the variable holding it (`fromConsumer`), so a bound handed from one
 * variable to another (`BoundStore.relate`) reads as the other's.
 */
export interface BoundRole {
  readonly source: BoundSource;
  readonly by: CallVariables | undefined;
}

/** How firmly `bound` holds (`strengths`). */
export function strengthOf(bound: BoundRole): Strength {
  return sourceStrengths[bound.source];
}

/** Whether `bound` only advises: the expected type's, set aside where it disagrees. */
export function isAdvice(bound: BoundRole): boolean {
  return bound.source === 'expected';
}

/**
 * Whether `bound`, of a variable of `call`, is what takes that construct's value: the expected
 * type's, or one another construct's match made, as an enclosing call's parameter.
 */
export function fromConsumer(bound: BoundRole, call: CallVariables | undefined): boolean {
  return isAdvice(bound) || (bound.by !== undefined && bound.by !== call);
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
    ? { type, source: 'match', by }
    : { type, source: 'match', by, site, chosen: true };
}

/**
 * What one parameter is bound by: from below, exactly, from above, and the types its values convert
 * into (`converting`), where an upper bound would be refused and the match holds by converting each
 * of its values instead, as `[Stat{…}, Bad{…}]` going into an `Array<any(Component<E>)>` does. A
 * converting bound decides nothing, refuses nothing and is never checked against the others: it
 * tells only where the values go (system-reading.ts `destinationIn`). It is not an apart lower
 * bound's converse: an apart lower says the values share no type to agree on, so the upper bound is
 * kept unchecked against them; a converting bound says the destination is reached by conversion.
 */
export interface VariableBounds {
  readonly equal: Bound | undefined;
  readonly lower: readonly LowerBound[];
  readonly upper: readonly Bound[];
  readonly converting: readonly Bound[];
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

/** What made a relation between two variables: a match, or a condition (`related`). */
export type RelationSource = Extract<BoundSource, 'match' | 'related'>;

/**
 * The variables one is related to (`BoundStore.relate`), those below it and those above it, each
 * by what made the relation.
 */
export interface Related {
  readonly below: ReadonlyMap<OpenKey, RelationSource>;
  readonly above: ReadonlyMap<OpenKey, RelationSource>;
}

/** Every variable `related` names, below and above. */
export function relativesOf({ below, above }: Related): readonly OpenKey[] {
  return [...below.keys(), ...above.keys()];
}

/**
 * `bound` as a relation made by `source` hands it on: as `related`, of condition strength, across
 * one a condition made; advice stays advice, any other as it is.
 */
export function handedAcross<Handed extends Bound>(
  bound: Handed,
  source: RelationSource | undefined,
): Handed {
  return source === 'related' && !isAdvice(bound) ? { ...bound, source: 'related' } : bound;
}

/**
 * Whether `bound` is a struct literal's anonymous struct, which a struct it settles to may take
 * (§5.2).
 */
export function isAnonymousStruct(bound: Bound | LowerBound): boolean {
  return 'isAnonymousStruct' in bound && bound.isAnonymousStruct;
}

/** `bounds` without those weaker than `strength` (`strengths`). */
export function atLeast(bounds: VariableBounds, strength: Strength): VariableBounds {
  const floor = strengths.indexOf(strength);
  const holds = (bound: Bound) => strengths.indexOf(strengthOf(bound)) >= floor;
  return {
    equal: bounds.equal !== undefined && holds(bounds.equal) ? bounds.equal : undefined,
    lower: bounds.lower.filter(holds),
    upper: bounds.upper.filter(holds),
    converting: bounds.converting,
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
export const noBounds: VariableBounds = { equal: undefined, lower: [], upper: [], converting: [] };

/** A bound as a lower bound: neither fresh nor a struct literal's (an equality, as one above sees it). */
export function asLower(equal: Bound): LowerBound {
  return { ...equal, fresh: false, isAnonymousStruct: false };
}

/**
 * The lower bounds of `lower` its variable's other bounds are checked against: all but items apart.
 */
export function joining(lower: readonly LowerBound[]): readonly LowerBound[] {
  return lower.filter(({ isApart }) => isApart !== true);
}

/** What `bounds` gives its variable from below: its joining lower bounds, and its equal one. */
export function givenFromBelow({ lower, equal }: VariableBounds): readonly LowerBound[] {
  return [...joining(lower), ...(equal === undefined ? [] : [asLower(equal)])];
}
