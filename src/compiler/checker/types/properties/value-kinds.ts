/**
 * A value's data kind (proposal 8, Rule 2), in one home: the kinds the parts a value holds are of,
 * read on the walk over what a value holds (value-walk.ts), as whether it may leave its instance is
 * (traits/derived/sendability.ts). The data rule (rules/kinds/data-kinds.ts) holds every value code
 * handles to its code's mark.
 *
 * - A handle that stays in its process (`extern live struct`) is `live`; a value a `dispose` of a
 *   kind may take is of it, since releasing it calls that code (Rule 2's implicit calls), whatever
 *   that dispose's constraints: meeting a trait asks a type's kinds (Rule 4), so they never ask it.
 *   So a slot, whose runtime `dispose` is `ista`, is ista, and a future and a resolver are of their
 *   kind, `live`, `ista` or a variable, as their `K fn dispose` is, and a `Deferred<M>` of its mark
 *   variable, which `M fn dispose` makes a kind once given. Anything holding one at any depth is
 *   of its kind, whatever else it holds, a future's value among it, so one type may hold both
 *   kinds, which no code may handle.
 * - A function is simple data, whatever its mark: holding one isn't calling it (Rule 2).
 * - A type parameter's values are simple where they are handled: generic code passes them through,
 *   and the code that names their type handles them (Rule 3). An associated type of one, or an
 *   entry of one (`S[K]`), is named by no caller, so its kinds are those its bounds allow (§9.2,
 *   traits/derived/data-kind.ts).
 * - An unreduced type `match` may be any of its cases' types, as its arguments instantiate them
 *   (§4.6), what a case takes from a type not known yet passing through as a parameter does.
 * - A type holds what its written types do (value-walk.ts `handledView`): a struct's fields', an
 *   enum's variants', an extern type's arguments, every one whatever its `@Holds` says (§5.5),
 *   since a native may give back a value of an argument the handle only watches, as `deref` does,
 *   which code then handles. A field whose type its default gives adds no kind (§9.1: its default
 *   is judged as code of the kind its written fields give, and one holding a part whose kind the
 *   type arguments decide, `partsDecidedBy`, is refused, rules/kinds/data-kinds.ts), so no default
 *   is checked to find a kind, which a body still being checked may ask (a lambda inferring its
 *   mark).
 */

import { distinctItems } from '../../../../foundation/structures/equality.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { isMarkVariable, isOneKind } from '../marks/marks.ts';
import { substitute, substitutionFor } from '../parts/substitution.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import { isComputed } from '../type/computed-types.ts';
import { kindType } from '../type/functions/code-kinds.ts';
import {
  type NominalEntity,
  type NominalType,
  nominalType,
  parameterType,
  type Type,
} from '../type/index.ts';
import { aboveBottom, markOrder } from '../type/mark-orders.ts';
import { isConfined, staysInProcess } from './handles.ts';
import { handledView, heldPartsOf, typesHeld } from './value-walk.ts';

/**
 * What the values of a nominal type's declaration hold of kinds, its own type parameters standing
 * for its arguments, found by one walk over what they hold (value-walk.ts), kept per declaration:
 * the kinds of the parts no argument decides (`marks`), and each part an argument decides that may
 * add a kind once instantiated (`dependent`), read again for each instantiation
 * (`composedKindsOf`), so a type's kinds compose without walking its layout again.
 */
interface DeclaredKinds {
  readonly marks: readonly Type[];
  readonly dependent: readonly Type[];
}

/** What the values of `entity`'s declaration hold of kinds (`DeclaredKinds`). */
export function declaredKindsOf(checker: CheckerContext, entity: NominalEntity): DeclaredKinds {
  const parameters = typeParametersOf(entity.declaration.typeParameters);
  const own = nominalType(entity, parameters.map(parameterType));
  const parts = typesHeld(handledView(checker), own);
  const decided = decidedBy(parameters);
  return {
    marks: distinctKinds(
      parts.flatMap((part) => (decided(part) ? [] : ownValueKindsOf(checker, part))),
    ),
    dependent: dependentAmong(parts, decided),
  };
}

/**
 * The parts a value of `type` holds that `parameters` decide and that may add a kind once they
 * are instantiated, as a declaration's are found (`DeclaredKinds.dependent`).
 */
export function partsDecidedBy(
  checker: CheckerContext,
  type: Type,
  parameters: readonly TypeBinder[],
): readonly Type[] {
  return dependentAmong(typesHeld(handledView(checker), type), decidedBy(parameters));
}

/** Whether a type names one of `parameters`, so their arguments decide it. */
function decidedBy(parameters: readonly TypeBinder[]): (part: Type) => boolean {
  return (part) =>
    openKeysIn(part).some((parameter) => parameters.some((each) => each === parameter));
}

/**
 * The parts of `parts`, a walk's, that `decided` picks and that may add a kind: a parameter, a type
 * its arguments compute, or one of a kind of its own. The walk lists every part at any depth, so
 * a part holding others, `List<T>`, adds only its own kind, and the parts it holds, `T`, are
 * read again themselves.
 */
function dependentAmong(parts: readonly Type[], decided: (part: Type) => boolean): readonly Type[] {
  const adds = (part: Type) => part.kind === 'parameter' || isComputed(part) || mayOwnKind(part);
  return distinctItems(
    parts.filter((part) => decided(part) && adds(part)),
    sameNormalForm,
  );
}

/**
 * The distinct kinds the parts a value of `type` holds are of, outermost first; none where no part
 * has one. They are composed (`composedKindsOf`), each kept under its type's key, but for a
 * recursive type's, walked whole under its own, since its unfolding holds it again, and those of a
 * type whose arguments its declaration only passes through (`passesArgumentsThrough`).
 */
export function heldKindsOf(checker: CheckerContext, type: Type, kept: KeptKinds): readonly Type[] {
  if (holdsNoKind(type)) {
    return [];
  }
  if (type.kind === 'recursive') {
    return kept.walkedOf(type);
  }
  if (type.kind === 'nominal' && passesArgumentsThrough(kept.declaredOf(type.entity))) {
    return composedKindsOf(checker, type, kept);
  }
  return kept.composedOf(type);
}

/**
 * Whether a type of a declaration of `declared` composes its kinds with no key of its own: every
 * part its arguments decide is an argument itself, so composing reads only its arguments' kinds,
 * each a type smaller than it, kept on its own, a recursive one walked under its own key. So no
 * type is reached again while its kinds compose, and a key would cost as much as composing.
 */
function passesArgumentsThrough(declared: DeclaredKinds): boolean {
  return declared.dependent.every((part) => part.kind === 'parameter');
}

/**
 * The kinds of `type`, composed of its parts': a nominal type's its declaration's (`declaredOf`),
 * with those of each part its arguments decide, instantiated: an argument's own, a type its
 * arguments compute walked whole, any other part's own kind, its own parts being parts of the
 * declaration's too; any other type's its own and its parts'.
 */
export function composedKindsOf(
  checker: CheckerContext,
  type: Type,
  kept: KeptKinds,
): readonly Type[] {
  if (type.kind !== 'nominal') {
    return distinctKinds([
      ...ownValueKindsOf(checker, type),
      ...heldPartsOf(handledView(checker), type).flatMap((part) => checker.valueKindsOf(part)),
    ]);
  }
  const declared = kept.declaredOf(type.entity);
  const substitution = substitutionFor(
    typeParametersOf(type.entity.declaration.typeParameters),
    type.arguments,
  );
  return distinctKinds([
    ...declared.marks,
    ...declared.dependent.flatMap((part) =>
      instantiatedKindsOf(checker, kept, part, substitute(part, substitution, checker.typeRules)),
    ),
  ]);
}

/** The kinds `instantiated`, a part of a declaration its arguments decide (`part`), adds. */
function instantiatedKindsOf(
  checker: CheckerContext,
  kept: KeptKinds,
  part: Type,
  instantiated: Type,
): readonly Type[] {
  if (part.kind === 'parameter') {
    return checker.valueKindsOf(instantiated);
  }
  if (isComputed(part)) {
    return kept.walkedOf(instantiated);
  }
  return ownValueKindsOf(checker, instantiated);
}

/**
 * What finding a type's kinds reads of the checker's entries, each kept per declaration or type:
 * each declaration's kinds, a type's kinds composed (`composedKindsOf`), and those of a type
 * walked whole (`walkedKindsOf`).
 */
export interface KeptKinds {
  readonly declaredOf: (entity: NominalEntity) => DeclaredKinds;
  readonly composedOf: (type: Type) => readonly Type[];
  readonly walkedOf: (type: Type) => readonly Type[];
}

/**
 * The kinds of `type` found by walking what it holds whole: for a recursive type, whose key is that
 * of its unfolding, which its parts hold again, and for a type a declaration's arguments compute,
 * which may be any type; it asks no kinds of the checker's entries, so none is asked again while it
 * computes. Where a type recurs it holds nothing more (value-walk.ts).
 */
export function walkedKindsOf(checker: CheckerContext, type: Type): readonly Type[] {
  return distinctKinds(
    typesHeld(handledView(checker), type).flatMap((part) => ownValueKindsOf(checker, part)),
  );
}

/** `kinds` but simple ones, each once. */
function distinctKinds(kinds: readonly Type[]): readonly Type[] {
  return aboveBottom(kinds, markOrder.bottom, sameNormalForm);
}

/**
 * Whether a value of `part` may be of a kind by what it is, whatever its arguments: a handle that
 * stays in its process, or a value with an identity of its own, which may be disposable, a future
 * and a resolver among them.
 */
function mayOwnKind(part: Type): part is NominalType {
  if (part.kind !== 'nominal') {
    return false;
  }
  const { declaration } = part.entity;
  return staysInProcess(declaration) || isConfined(declaration);
}

/**
 * The kinds a value of `part` is of itself, by what it is, not what it holds: an associated type or
 * an entry of a type not known yet those its bounds allow.
 */
function ownValueKindsOf(checker: CheckerContext, part: Type): readonly Type[] {
  if (part.kind === 'associated' || part.kind === 'field') {
    return checker.boundKindsOf(part);
  }
  if (!mayOwnKind(part)) {
    return [];
  }
  if (staysInProcess(part.entity.declaration)) {
    return [kindType('live')];
  }
  // Only a value with an identity of its own is disposable (rules/disposal/disposal.ts). One of no
  // mark, `Future<Int, Int>`, is refused where it is written; it holds no kind. A mark variable
  // that may be simple, `Deferred<M>`'s `M`, is a kind its code takes too: it is one once given.
  return checker
    .disposeKindsOf(part)
    .filter((kind) => isOneKind(checker, kind) || isMarkVariable(checker, kind));
}

/**
 * Whether no value of `type` holds anything of a kind, by its form alone: a primitive, a literal, a
 * function (simple data, proposal 8, Rule 2) or a type parameter's value (passed through, Rule 3).
 * Most values a body computes are, so their kinds need no key. Any other type, a meet or a
 * difference among them, may hold one, so its kinds are computed.
 */
function holdsNoKind(type: Type): boolean {
  switch (type.kind) {
    case 'primitive':
    case 'literal':
    case 'function':
    case 'parameter':
    case 'variable':
    case 'error':
      return true;
    default:
      return false;
  }
}
