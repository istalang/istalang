/**
 * Matching a structural head exposes its children with their roles (§4.6, §8.1).
 * Fixed type cases read function slots in written order. Inference, and a case pattern's
 * `...infer A`, may instead bind a pack to the other's fixed suffix (`FunctionPairing`), inference
 * checking qualifiers first, preserving partial evidence.
 */

import { sameItems } from '../../../../../foundation/structures/equality.ts';
import {
  argumentVariance,
  argumentVariances,
  type FormPosition,
  type FormRole,
  type FormVariance,
  formPosition,
  formPositions,
  type StructuralForm,
  sameArity,
} from '../../type/form-variance.ts';
import { type FunctionSlots, functionSlots } from '../../type/functions/function-slots.ts';
import type { FieldMember, FunctionType, TraitBound, Type } from '../../type/index.ts';
import { tuplePassings, tupleType } from '../../type/tuples.ts';
import { typeChildren } from '../../type/type-children.ts';
import type { TypeRules } from '../../type/type-rules.ts';

export interface TypePair {
  readonly first: Type;
  readonly second: Type;
  readonly role: FormRole | 'argument';
  readonly variance: FormVariance;
}

function pair(slot: FormPosition, second: Type): TypePair {
  return { first: slot.type, second, role: slot.role, variance: slot.variance };
}

/** Nominal or trait argument pairs, invariant for an exact match or an unspecified variance. */
function pairedArguments(
  first: readonly Type[],
  second: readonly Type[],
  variances: readonly FormVariance[] = [],
): readonly TypePair[] | undefined {
  return first.length === second.length
    ? first.map((type, index) => ({
        first: type,
        second: second[index] as Type,
        role: 'argument',
        variance: variances[index] ?? argumentVariance(undefined),
      }))
    : undefined;
}

const sameTrait = (first: TraitBound, second: TraitBound) => first.trait === second.trait;

/** The child pairs once a trait requirement has been selected by its caller's search. */
export function pairedTraitBound(
  first: TraitBound,
  second: TraitBound,
  variances?: () => readonly FormVariance[],
): readonly TypePair[] | undefined {
  return sameTrait(first, second)
    ? pairedArguments(first.arguments, second.arguments, variances?.())
    : undefined;
}

const sameNames = sameItems<FieldMember>((first, second) => first.name === second.name);

/**
 * Each of `first`'s trait bounds' arguments paired with those of `second`'s trait bound of the same
 * trait: an `any` type's traits are a set (§8.3), so either may be written in any order, and two of
 * one trait pair in the order written. Undefined when the traits differ.
 */
function pairedTraits(
  first: readonly TraitBound[],
  second: readonly TraitBound[],
): readonly TypePair[] | undefined {
  if (first.length !== second.length) {
    return;
  }
  const rest = [...second];
  const pairs: TypePair[] = [];
  for (const traitBound of first) {
    const index = rest.findIndex((other) => sameTrait(traitBound, other));
    const paired = index < 0 ? undefined : pairedTraitBound(traitBound, rest[index] as TraitBound);
    if (paired === undefined) {
      return;
    }
    rest.splice(index, 1);
    pairs.push(...paired);
  }
  return pairs;
}

/**
 * How two function types pair their parameters: slot by slot at one arity (`fixedSlots`), or a
 * pack taking the other's remaining parameters as one tuple (`bindPack`), as a call's inference and
 * a case pattern's `...infer A` bind one (§4.6, §8.1).
 */
export type FunctionPairing = 'bindPack' | 'fixedSlots';

/** Fitting uses declaration identity and program variance when comparing nominal arguments. */
export function pairedFitParts(
  first: Type,
  second: Type,
  rules: Pick<TypeRules, 'varianceOf' | 'awaitedOf'>,
  functions: FunctionPairing = 'fixedSlots',
): readonly TypePair[] | undefined {
  if (first.kind !== 'nominal') {
    return pairedParts(first, second, functions);
  }
  return second.kind === 'nominal' && first.entity.declaration === second.entity.declaration
    ? pairedArguments(first.arguments, second.arguments, argumentVariances(first, rules))
    : undefined;
}

/** How a head of one kind pairs its parts with another type's, or that its kind pairs none. */
type HeadPairing<Head extends Type> =
  | ((first: Head, second: Type, functions: FunctionPairing) => readonly TypePair[] | undefined)
  | 'unpaired';

/** The children of two heads of one form, in written order. */
function pairedForms(first: StructuralForm, second: StructuralForm): readonly TypePair[] {
  const others = typeChildren(second);
  return formPositions(first).map((slot, index) => pair(slot, others[index] as Type));
}

/**
 * The one home of which kinds pair part by part with a type of their head (`pairsByHead`) and how
 * (`pairedParts`): exhaustive, so a new kind says which it is.
 */
const headPairings: {
  readonly [Kind in Type['kind']]: HeadPairing<Extract<Type, { kind: Kind }>>;
} = {
  nominal: (first, second) =>
    second.kind === 'nominal' && first.entity === second.entity
      ? pairedArguments(first.arguments, second.arguments)
      : undefined,
  any: (first, second) =>
    second.kind === 'any' ? pairedTraits(first.traitBounds, second.traitBounds) : undefined,
  function: (first, second, functions) =>
    second.kind === 'function' ? functionPairs(first, second, functions) : undefined,
  anonymous: (first, second) =>
    second.kind === 'anonymous' && sameNames(first.fields, second.fields)
      ? pairedForms(first, second)
      : undefined,
  tuple: (first, second) =>
    second.kind === 'tuple' &&
    second.elements.length === first.elements.length &&
    samePassings(first, second)
      ? pairedForms(first, second)
      : undefined,
  primitive: 'unpaired',
  parameter: 'unpaired',
  variable: 'unpaired',
  literal: 'unpaired',
  union: 'unpaired',
  meet: 'unpaired',
  difference: 'unpaired',
  associated: 'unpaired',
  field: 'unpaired',
  keys: 'unpaired',
  mapped: 'unpaired',
  match: 'unpaired',
  recursive: 'unpaired',
  error: 'unpaired',
};

/** Whether `pairedParts` pairs `type`'s parts with those of a type of its head. */
export function pairsByHead(type: Type): boolean {
  return headPairings[type.kind] !== 'unpaired';
}

/**
 * Structural children in written order, of two types of one head, two function types' paired as
 * `functions` says; undefined where the heads differ, or `first`'s kind pairs by no head
 * (`pairsByHead`). Exact nominal heads share their bound entity.
 */
export function pairedParts(
  first: Type,
  second: Type,
  functions: FunctionPairing = 'fixedSlots',
): readonly TypePair[] | undefined {
  const pairing = headPairings[first.kind] as HeadPairing<Type>;
  return pairing === 'unpaired' ? undefined : pairing(first, second, functions);
}

/** In a fixed match no binding is visible until the two heads agree on passing and arity. */
function functionPairs(
  first: FunctionType,
  second: FunctionType,
  functions: FunctionPairing,
): readonly TypePair[] | undefined {
  const pairs: TypePair[] = [];
  const take = (part: TypePair) => {
    pairs.push(part);
    return true;
  };
  return matchFunctionParts(first, second, take, functions) ? pairs : undefined;
}

/** Visits function pairs in matching order, aligning a pack with the other's remaining parameters. */
export function matchFunctionParts(
  first: FunctionType,
  second: FunctionType,
  visit: (part: TypePair) => boolean,
  policy: FunctionPairing = 'bindPack',
): boolean {
  const one = functionSlots(first, formPosition);
  const other = functionSlots(second, formPosition);
  const qualifiers = () =>
    one.qualifiers.every((slot, index) =>
      visit(pair(slot, (other.qualifiers[index] as FormPosition).type)),
    );
  if (!(policy === 'fixedSlots' ? sameArity(first, second) : qualifiers())) {
    return false;
  }
  const fixed = Math.min(one.parameters.length, other.parameters.length);
  for (let index = 0; index < fixed; index += 1) {
    const left = one.parameters[index] as FormPosition;
    const right = other.parameters[index] as FormPosition;
    if (left.role !== right.role || !visit(pair(left, right.type))) {
      return false;
    }
  }
  if (one.pack !== undefined || other.pack !== undefined) {
    const left = suffixOf(first, one, fixed);
    const right = suffixOf(second, other, fixed);
    if (
      left === undefined ||
      right === undefined ||
      !visit(pair(formPosition('pack', left), right))
    ) {
      return false;
    }
  } else if (one.parameters.length !== other.parameters.length) {
    return false;
  }
  return visit(pair(one.result, other.result.type)) && (policy === 'bindPack' || qualifiers());
}

/**
 * A fixed suffix of `type`'s parameters becomes a tuple of by-value arguments, each item passed with
 * its words (§8.1). An open suffix must be the entire pack.
 */
function suffixOf(
  type: FunctionType,
  slots: FunctionSlots<FormPosition>,
  start: number,
): Type | undefined {
  const rest = type.parameters.slice(start);
  if (slots.pack !== undefined) {
    return rest.length === 0 ? slots.pack.type : undefined;
  }
  return rest.some((slot) => slot.passing.kind === 'reference')
    ? undefined
    : tupleType(
        rest.map((slot) => slot.type),
        rest.map((slot) => slot.passing),
      );
}

/** Whether two tuples pass each item alike: tuples passing them otherwise are unrelated. */
function samePassings(first: Type, second: Type): boolean {
  const others = tuplePassings(second);
  return tuplePassings(first).every((passing, index) => passing === others[index]);
}
