/**
 * Equality while inferring (§8.1): where a value must have a type exactly (invariant, `&`, a
 * spread's items, a pack, a witness), a declared type and a given one must be the very same, and
 * each variable the declared one holds is bound to what stands in its place (infer.ts).
 *
 * - A union matches as its members do: those written without a variable take theirs among the
 *   given ones, and its one member with variables takes what is left, so `none` given for a `T?`
 *   leaves `T` to be found elsewhere. Several members with variables take what is left, each the
 *   one given member it could equal, where that pairing is the only one; with several, they don't
 *   match, and the type arguments are written.
 * - A recursive type is matched as what it unfolds to, on either side, a pair met again holding
 *   (types/identity/unfolding-pairs.ts).
 * - A type standing for what its parameters make it (an associated type, a field, keys, a mapped
 *   type, a type `match`) tells nothing while one is to be found: not yet (Rule 2), matched as it
 *   is once the variables settle. A meet or a difference over one equates its parts holding one
 *   with the given type, then waits alike (through-parts.ts).
 * - The error type matches anything and binds nothing, noted for the variables it met.
 * - Either side may hold the variables: a call's result holds them where it is matched against the
 *   type expected of it, and a joined call's where it is passed (design.md §4); a variable either
 *   side is takes the other side.
 */

import { unionOf } from '../algebra/index.ts';
import { type AsIsRules, standsAsIs } from '../fitting/as-is.ts';
import { sameNormalForm } from '../identity/identity.ts';
import type { UnfoldingPairs } from '../identity/unfolding-pairs.ts';
import { openKeysIn, waitsOnFinding } from '../parts/type-parts.ts';
import {
  type Answer,
  answerFor,
  budgetReadingOf,
  everyAnswer,
  mayHold,
  noAnswer,
  pendingAnswer,
  someAnswer,
  yesAnswer,
} from '../type/answers.ts';
import { qualifierPairs } from '../type/form-variance.ts';
import { functionShapeFits } from '../type/function-types.ts';
import type {
  AnonymousStructType,
  AnyType,
  FunctionType,
  OpenKey,
  Type,
  UnionType,
} from '../type/index.ts';
import { membersOf } from '../type/index.ts';
import { typeChildren } from '../type/type-children.ts';
import { relatedThroughParts } from './through-parts.ts';

/** What matching for equality needs of the inference it serves. */
interface Equating {
  /** The program's rules, which decide two types holding no variable (`standsAsIs`). */
  readonly fitting: AsIsRules;
  readonly unfolding: UnfoldingPairs;
  readonly isUnknown: (parameter: OpenKey) => boolean;
  /** Binds `parameter` exactly to `type`; whether its bounds agree. */
  readonly bind: (parameter: OpenKey, type: Type) => boolean;
  /** Notes the variables `declared` mentions, the error type given where it stands. */
  readonly meetError: (declared: Type) => void;
}

/**
 * Whether `declared` and `given` are the same type, binding `declared`'s variables: not yet where a
 * type standing for what its parameters make it holds one still to be found.
 */
export function equalTypes(declared: Type, given: Type, equating: Equating): Answer {
  if (given.kind === 'error') {
    equating.meetError(declared);
    return yesAnswer;
  }
  if (givesNothing(declared)) {
    return pendingAnswer;
  }
  const mentionsUnknown = (type: Type) => openKeysIn(type).some(equating.isUnknown);
  if (!mentionsUnknown(declared)) {
    // Equality is symmetric: the side holding the variables is matched as the declared one, as the
    // expected type matches a result's (infer.ts `expect`); two holding none are the same set.
    return mentionsUnknown(given)
      ? equalTypes(given, declared, equating)
      : answerFor(standsAsIs(given, declared, equating.fitting));
  }
  if (declared.kind === 'recursive' || given.kind === 'recursive') {
    // A pair met again holds, as it binds nothing; one inside not decided yet stays so.
    return equating.unfolding.relate(
      declared,
      given,
      yesAnswer,
      (unfoldedDeclared, unfoldedGiven) => equalTypes(unfoldedDeclared, unfoldedGiven, equating),
    );
  }
  if (declared.kind === 'variable' && equating.isUnknown(declared.variable)) {
    // A variable is equal to itself, which bounds it by nothing.
    return answerFor(
      (given.kind === 'variable' && given.variable === declared.variable) ||
        equating.bind(declared.variable, given),
    );
  }
  if (given.kind === 'variable' && equating.isUnknown(given.variable)) {
    return answerFor(equating.bind(given.variable, declared));
  }
  return equalHolding(declared, given, equating);
}

/** Whether `declared`, holding variables but no variable itself, is `given`, as `equalTypes` says. */
function equalHolding(declared: Type, given: Type, equating: Equating): Answer {
  const throughParts = relatedThroughParts(declared, equating.isUnknown, (part) =>
    equalTypes(part, given, equating),
  );
  if (throughParts !== undefined) {
    return throughParts;
  }
  if (waitsOnFinding(declared, equating.isUnknown)) {
    // A type computed from a variable not found yet reduces only once that is found.
    return pendingAnswer;
  }
  return declared.kind === 'union'
    ? equalUnion(declared, given, equating)
    : equalParts(declared, given, equating);
}

/** Whether `declared`, built of other types or none, is `given`, part by part. */
function equalParts(declared: Type, given: Type, equating: Equating): Answer {
  const all = (declaredParts: readonly Type[], givenParts: readonly Type[]) =>
    declaredParts.length === givenParts.length
      ? everyAnswer(declaredParts.keys(), (index) =>
          equalTypes(declaredParts[index] as Type, givenParts[index] as Type, equating),
        )
      : noAnswer;
  switch (declared.kind) {
    case 'nominal':
      return given.kind === 'nominal' && given.entity === declared.entity
        ? all(declared.arguments, given.arguments)
        : noAnswer;
    case 'anonymous':
      return given.kind === 'anonymous' && sameFieldNames(declared, given)
        ? all(typeChildren(declared), typeChildren(given))
        : noAnswer;
    case 'tuple':
      return given.kind === 'tuple' ? all(declared.elements, given.elements) : noAnswer;
    case 'function':
      return given.kind === 'function' ? equalFunctions(declared, given, equating) : noAnswer;
    case 'any':
      return given.kind === 'any' ? equalConstraints(declared, given, all) : noAnswer;
    default:
      return answerFor(sameNormalForm(declared, given) || declared.kind === 'error');
  }
}

/**
 * Whether two function types are the same: their mark and sendability, then their shape, paired as
 * `functionShapeFits` pairs them. Each pair's answer is kept, so one not yet decided stays so.
 */
function equalFunctions(declared: FunctionType, given: FunctionType, equating: Equating): Answer {
  const answers: Answer[] = [];
  const holds = (part: Type, other: Type) => {
    const answer = equalTypes(part, other, equating);
    answers.push(answer);
    return mayHold(answer, budgetReadingOf(equating.fitting));
  };
  const paired =
    qualifierPairs(declared, given).every((pair) => holds(pair.declared, pair.given)) &&
    functionShapeFits(declared, given, holds);
  return paired ? everyAnswer(answers, (answer) => answer) : noAnswer;
}

/** A union matched against a type it must equal, as the banner says. */
function equalUnion(declared: UnionType, given: Type, equating: Equating): Answer {
  const mentionsUnknown = (member: Type) => openKeysIn(member).some(equating.isUnknown);
  const open = declared.members.filter(mentionsUnknown);
  const fixed = declared.members.filter((member) => !mentionsUnknown(member));
  const givenMembers = membersOf(given);
  if (!fixed.every((member) => givenMembers.some((each) => sameNormalForm(each, member)))) {
    return noAnswer;
  }
  const left = givenMembers.filter((each) => !fixed.some((member) => sameNormalForm(each, member)));
  if (left.length === 0) {
    return yesAnswer;
  }
  const [only] = open;
  if (open.length <= 1) {
    return only === undefined
      ? noAnswer
      : equalTypes(only, unionOf(left, equating.fitting), equating);
  }
  const pairs = pairedByShape(open, left, equating);
  return pairs === undefined
    ? noAnswer
    : everyAnswer(pairs, ([member, other]) => equalTypes(member, other, equating));
}

/**
 * `open` and `given`, members of two unions, each open member paired with a given member it could
 * equal, its unknown variables standing for anything, where that pairing is the only one, so neither
 * union's order decides (B126): `(A, Int) | (String, B)` against `(Bool, Int) | (String, Int)`.
 * Undefined where there is none, or several, as `Box<A> | Box<B>` against `Box<Int> | Box<String>`,
 * whose type arguments are then written.
 */
function pairedByShape(
  open: readonly Type[],
  given: readonly Type[],
  equating: Equating,
): readonly (readonly [Type, Type])[] | undefined {
  if (open.length !== given.length) {
    return undefined;
  }
  const edges = open.flatMap((member) =>
    given
      .filter((other) => couldEqual(member, other, equating))
      .map((other) => [member, other] as const),
  );
  return onlyPairing(edges, open.length);
}

/**
 * The one way to pair `size` members with as many others along `edges`, each member and other in
 * one pair; undefined for none or several. A member or other with one edge left is paired along it:
 * where the pairing is the only one, such a member or other is always left (Kotzig), so taking
 * them finds it, and where none is left, the pairing isn't the only one.
 */
function onlyPairing(
  edges: readonly (readonly [Type, Type])[],
  size: number,
): readonly (readonly [Type, Type])[] | undefined {
  if (size === 0) {
    return [];
  }
  const forced = forcedEdge(edges);
  if (forced === undefined) {
    return undefined;
  }
  const [member, other] = forced;
  const rest = onlyPairing(
    edges.filter(([each, another]) => each !== member && another !== other),
    size - 1,
  );
  return rest === undefined ? undefined : [forced, ...rest];
}

/** An edge of `edges` whose member or other has no other edge; undefined where none has. */
function forcedEdge(edges: readonly (readonly [Type, Type])[]): readonly [Type, Type] | undefined {
  const edgesOf = (side: 0 | 1, end: Type) => edges.filter((edge) => edge[side] === end).length;
  return edges.find(([member, other]) => edgesOf(0, member) === 1 || edgesOf(1, other) === 1);
}

/**
 * Whether `declared` could be `given` once its unknown variables are found: the same structure
 * wherever `declared` holds no unknown variable. Binds nothing.
 */
function couldEqual(declared: Type, given: Type, equating: Equating): boolean {
  if (declared.kind === 'variable' && equating.isUnknown(declared.variable)) {
    return true;
  }
  if (!openKeysIn(declared).some(equating.isUnknown)) {
    return sameNormalForm(declared, given);
  }
  const children = typeChildren(declared);
  const others = typeChildren(given);
  return (
    declared.kind === given.kind &&
    (declared.kind !== 'nominal' ||
      (given.kind === 'nominal' && declared.entity === given.entity)) &&
    children.length === others.length &&
    children.every((child, index) => couldEqual(child, others[index] as Type, equating))
  );
}

/** Each of `declared`'s constraints matched by one of `given`'s, a set like it (§8.2). */
function equalConstraints(
  declared: AnyType,
  given: AnyType,
  all: (declared: readonly Type[], given: readonly Type[]) => Answer,
): Answer {
  return given.constraints.length === declared.constraints.length
    ? everyAnswer(declared.constraints, (constraint) =>
        someAnswer(given.constraints, (other) =>
          other.trait === constraint.trait ? all(constraint.arguments, other.arguments) : noAnswer,
        ),
      )
    : noAnswer;
}

/** Whether two shapes name the same fields; both keep them in name order (types/type/index.ts). */
function sameFieldNames(first: AnonymousStructType, second: AnonymousStructType): boolean {
  return (
    first.fields.length === second.fields.length &&
    first.fields.every((field, index) => field.name === second.fields[index]?.name)
  );
}

/**
 * Whether inference learns nothing from `declared`: a type written as an associated type
 * (`Field<T>.Data`), which inference never looks through (§8.1); a value is still fitted to it.
 */
export function givesNothing(declared: Type): boolean {
  return declared.alias?.kind === 'associated';
}
