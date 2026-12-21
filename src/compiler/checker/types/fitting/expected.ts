/**
 * What a value built from the expected type takes from it (§4.2, §5.2, §8.1, §11.3): the one home for
 * taking an expected type apart, which every construct with no type of its own reads, as does
 * judging a postponed lambda (constructs/expressions/postponed.ts).
 *
 * - A value with no type of its own is built as the one member of the expected union that takes it
 *   (`memberBuilt`, which every expression's check goes through), then goes into the union: `[]`
 *   where an `Array<Int>?` is expected builds an empty `Array<Int>`, and `[1, "a"]`, whose items
 *   agree on no one type, an `Array<Json>` where a `Json` is. So is a collection literal whose own
 *   type only checking tells, before its items are checked, so each is checked against the
 *   member's item: `[1 + 1, "a"]` builds an `Array<Json>` too, an item with no type known yet
 *   taking any member's item, unless an `any` member might take the literal's own type whole. A
 *   value of a type of its own goes in as fitting puts it, converted where its parts need (§8.1):
 *   `[1, 2]`, an `Array<Int>`, converts where a `Json` is expected. Where an
 *   array and a map member both take an empty literal, `[]` is the array and `[:]` the map. A
 *   construct reading the expected type itself sees past `None` (`builtFrom`).
 * - A struct, tuple, array or map literal and a lambda each read one part of it: the struct the
 *   expected type is, a tuple's element types, a collection's item or entry types, a function's
 *   parameters.
 * - A bare variant may be of an enum among the expected union's members: the checker chooses
 *   among them, and completion offers them (../written/names/named-types.ts `enumsExpected`).
 * - A value named without type arguments, a fieldless generic struct or a bare variant, takes them
 *   from the expected type, else from its declaration's defaults (`expectedNominal`).
 */

import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { NominalDeclaration } from '../../../syntax/declarations/associated-types.ts';
import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { CheckedModule, CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { optionalInner } from '../identity/identity.ts';
import type { Futures } from '../type/functions/futures.ts';
import {
  type FunctionType,
  type NominalEntity,
  type NominalType,
  nominalType,
  type Type,
} from '../type/index.ts';
import { errorType, expectsError } from '../type/primitives.ts';
import { unfolded } from '../type/recursive-types.ts';
import { arrayElement, wellKnownArguments } from '../type/well-known.ts';
import { candidatesOf } from '../written/names/named-types.ts';
import { constrainArguments, typeArgumentsFor } from '../written/type-arguments.ts';

/**
 * What taking an expected type apart needs of the program: its well-known types, and its rules,
 * by which a recursive type is taken apart as what it unfolds to (§4.6).
 */
type Expecting = Pick<CheckerContext, 'wellKnownType' | 'typeRules'>;

/**
 * `admits`, taking as well a type whose value it is built as (constructs/expressions/postponed.ts):
 * what a recursive type unfolds to, and a union of whose members it takes one, at any depth, as the
 * value is then built as that member: `[1, [2]]` takes `Json`, and `((1, none), 2)` takes `((Int,
 * Int?) | String, Int)`. Unfolding ends, since a guarded alias reaches itself only inside another
 * type (§4.6).
 */
export function takingUnfolded(accepts: Admits): Admits {
  const taking: Admits = (expected, isOpen) => {
    if (accepts(expected, isOpen)) {
      return true;
    }
    const target = unfolded(expected);
    return target.kind === 'union'
      ? target.members.some((member) => taking(member, isOpen))
      : target !== expected && taking(target, isOpen);
  };
  return taking;
}

/**
 * The member of `expected`, a union, a value `admits` says it can be is built as (§4.2): the one
 * member `admits` takes, a part being found taking nothing, at any depth, so a lambda against an
 * optional function is the function, and one against `T | Thunk<T>` the `Thunk<T>`; `prefer` picks
 * among several. `expected` itself where none or several are taken, which fitting then judges.
 */
export function memberTaken(
  expected: Type,
  admits: Admits,
  prefer: (taking: readonly Type[]) => readonly Type[] = (taking) => taking,
): Type {
  const union = unfolded(expected);
  if (union.kind !== 'union') {
    return expected;
  }
  const taking = union.members.filter((member) => admits(member, () => false));
  const preferred = taking.length > 1 ? prefer(taking) : taking;
  const [only] = preferred;
  return preferred.length === 1 && only !== undefined
    ? memberTaken(only, admits, prefer)
    : expected;
}

/**
 * The type a value built where `expected` is expected takes its type from (§4.2): past `None`, and
 * a recursive type as what it unfolds to (§4.6).
 */
export function builtFrom(expected: Type | undefined): Type | undefined {
  return expected === undefined ? undefined : unfolded(optionalInner(expected) ?? expected);
}

/** The element types `expected` asks a tuple of `length` elements for. */
export function expectedTuple(
  expected: Type | undefined,
  length: number,
): readonly Type[] | undefined {
  const target = builtFrom(expected);
  return target?.kind === 'tuple' && target.elements.length === length
    ? target.elements
    : undefined;
}

/** The function type `expected` asks a lambda or a function value for. */
export function expectedFunction(expected: Type | undefined): FunctionType | undefined {
  const target = builtFrom(expected);
  return target?.kind === 'function' ? target : undefined;
}

/**
 * What a function giving no future, a variant's (§5.3), is expected to give where `expected` asks
 * for a function value: its result, or the value of the future it is, which the function's value
 * is made (§6.4).
 */
export function plainResultExpected(
  expected: Type | undefined,
  { awaitedOf }: Pick<Futures, 'awaitedOf'>,
): Type | undefined {
  const result = expectedFunction(expected)?.result;
  return result === undefined ? undefined : (awaitedOf(result)?.value ?? result);
}

/**
 * What an array or map literal builds where `expected` is expected (§4.2): an `Array`'s items, a
 * `Map`'s entries, or another declared type, built through its `default()`; undefined when it
 * doesn't guide the literal.
 */
type CollectionTarget =
  | { readonly kind: 'array'; readonly item: Type }
  | { readonly kind: 'map'; readonly type: Type; readonly arguments: readonly Type[] }
  | { readonly kind: 'declared'; readonly type: NominalType };

export function collectionTarget(
  checker: Expecting,
  expected: Type | undefined,
): CollectionTarget | undefined {
  const type = builtFrom(expected);
  if (type === undefined || type.kind !== 'nominal') {
    return undefined;
  }
  const item = arrayElement(checker, type);
  if (item !== undefined) {
    return { kind: 'array', item };
  }
  const entry = wellKnownArguments(checker, wellKnown.map, type);
  return entry === undefined ? { kind: 'declared', type } : { kind: 'map', type, arguments: entry };
}

/**
 * The nominal type of `declaration` that `expected` asks for: it, or its one member of that
 * declaration; none where a union holds several of its instances (`Opt<Int> | Opt<String>`), whose
 * type arguments then come from elsewhere.
 */
export function sameNominal(
  expected: Type | undefined,
  declaration: NominalDeclaration,
): NominalType | undefined {
  const [only, ...others] = candidatesOf(expected).filter(
    (candidate): candidate is NominalType =>
      candidate.kind === 'nominal' && candidate.entity.declaration === declaration,
  );
  return others.length === 0 ? only : undefined;
}

/**
 * The type a value of `entity`'s type named at `at` without type arguments has (§5.2, §11.3): the
 * one `expected` asks for, else its declaration's defaults; the error type after reporting a type
 * parameter with neither.
 */
export function expectedNominal(
  context: CheckedModule,
  at: AnchoredSpan,
  entity: NominalEntity,
  expected: Type | undefined,
): Type {
  const { declaration } = entity;
  const same = sameNominal(expected, declaration);
  if (same !== undefined) {
    return same;
  }
  if (expectsError(expected)) {
    return errorType;
  }
  const open = typeParametersOf(declaration.typeParameters).find(
    (parameter) => parameter.defaultType === undefined,
  );
  if (open !== undefined) {
    context.report(checkerDiagnostics.cannotInfer(at, declaration.name.text, open.name.text));
    return errorType;
  }
  return writtenNominal(context, at, entity, { types: [], nodes: [] });
}

/**
 * The type of `entity` given `written` type arguments at `at`, the defaults of those left out
 * completing them, noted for their constraints and the type `match`es they reach as a written
 * type's are (§8.1); the error type after reporting too few or too many.
 */
export function writtenNominal(
  context: Pick<CheckedModule, 'checker' | 'module'>,
  at: AnchoredSpan,
  entity: NominalEntity,
  given: { types: readonly Type[]; nodes: readonly TypeNode[] | undefined },
): Type {
  const { checker, module } = context;
  const list = { at, declaration: entity.declaration, ...given };
  const typeArguments = typeArgumentsFor({ checker, module }, list);
  if (typeArguments === undefined) {
    return errorType;
  }
  constrainArguments(checker, module, { ...list, types: typeArguments });
  return nominalType(entity, typeArguments);
}

/**
 * Whether a placeholder's expression can be a value of `bound` (i2-scope.md §3), where a part
 * `isOpen` says mentions a variable can be anything.
 */
export type Admits = (bound: Type, isOpen: (part: Type) => boolean) => boolean;
