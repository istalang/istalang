/**
 * The type a type node denotes (§4.2, §8.1, §4.6): names resolve through the binder, and the type
 * node kinds each have a handler.
 *
 * - A generic declaration's missing trailing type arguments take their declared defaults (§8.1),
 *   whatever the declaration: a struct, enum, trait, alias or function (type-arguments.ts).
 * - Every argument given for a constrained parameter must meet its constraints. Meeting one looks
 *   at function signatures, which may still be resolving their own types, so the check is noted
 *   here and runs when its module is checked (`noteCheck`). A type node resolves once
 *   (the checker memoizes `resolveType` per node), and its module's own check resolves every type
 *   node it has, defaults of type parameters included, so every check is noted by then, whichever
 *   module asked first.
 * - An alias is the type it stands for, its own parameters replaced by the arguments, written
 *   through the alias so it reads as written (§4.6).
 * - `T?` is the prelude's `Optional<T>` (§4.2), and `Self` inside a trait is the trait's implicit
 *   parameter (types/type/index.ts).
 * - `&T` is a parameter's type, or an item of the tuple of an `Fn`'s parameters; here it denotes
 *   `T`, and the signature, or `fnType`, records the reference. The parser lets a tuple's item be
 *   one, which this reports unless the tuple is an `Fn`'s.
 * - The prelude's `Fn<Args, Result, Kind, Send>` names the function type it is, built through the
 *   one constructor (`fnType`), its `Args` a tuple or a pack, reported otherwise.
 * - Fields, of a struct, an enum's variant or an anonymous struct type, resolve in the module
 *   writing them (keys/declared-fields.ts).
 * - A path past the type it names reaches its associated types, `T.Data`, and so does `.Name` after
 *   type arguments, `Field<Int>.Data` (§5.2); either reduces through `TypeRules`.
 * - A `{…}` type is an anonymous struct (§5.2), or a mapped struct type, and `keyof(S)` and `S[K]`
 *   are key types (keys/key-types.ts).
 * - A trait names no type of its own; after `any` it names the traits of one (§8.2). Nor does a
 *   shape, a condition: naming one as a type is reported with what to write instead.
 * - A recursive alias's group closes from its bodies resolved apart (`resolveClosing`): a node
 *   writing a use of the group resolves afresh, that use a placeholder, and reports and notes
 *   nothing its own resolution doesn't again; any other node resolves as the checker resolves it.
 */

import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import type { Entity } from '../../../binder/entities/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { TypeAliasDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import { awaits } from '../../../syntax/tokens/words/qualifiers.ts';
import { type Identifier, isMissingName } from '../../../syntax/tree/node.ts';
import { parentOf } from '../../../syntax/tree/traversal.ts';
import type { DifferenceType, MeetType, UnionType } from '../../../syntax/types/algebra.ts';
import type { AnyType as AnyTypeNode } from '../../../syntax/types/any-types.ts';
import type {
  FunctionType as FunctionTypeNode,
  NamedType,
  RestType,
  TypeNode,
} from '../../../syntax/types/index.ts';
import type { ReferenceType, WordedType } from '../../../syntax/types/passed-types.ts';
import { unparenthesizedType } from '../../../syntax/types/readings.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { differenceOf, meetOfAll } from '../algebra/index.ts';
import { substitute } from '../parts/substitution.ts';
import { typeText } from '../text/type-text.ts';
import { ownAssociatedType } from '../type/computed-types.ts';
import { isSimpleKind } from '../type/functions/code-kinds.ts';
import { kindSlotOf, sendSlotOf } from '../type/functions/function-qualifiers.ts';
import { functionType, headResult, isPack } from '../type/functions/function-types.ts';
import { byReference, byValueWith, type Passing, plainValue } from '../type/functions/passing.ts';
import { type NominalDeclaration, type PackType, parameterType, type Type } from '../type/index.ts';
import { errorType, noneType, unitType } from '../type/primitives.ts';
import { tupleType } from '../type/tuples.ts';
import { fieldWritten, keysWritten, structWritten } from './keys/key-types.ts';
import { operatorSpelling, writtenUnion } from './keys/literal-key.ts';
import {
  asWrittenInMatch,
  inCasePattern,
  inferWritten,
  unreducedAssociated,
  unreducedUse,
} from './matches/written-matches.ts';
import { isFnType, typeOfEntity } from './names/entity-types.ts';
import { namedPathOf } from './names/named-paths.ts';
import { nestedConditionAt } from './names/nested-conditions.ts';
import { writtenInOf } from './names/written-in.ts';
import { patternCoverOf } from './patterns/pattern-forms.ts';
import { anyGroupingOf } from './spellings/any-grouping.ts';
import { constrainArguments, noteConstraints, typeArgumentsFor } from './type-arguments.ts';
import { type PassResolution, reportWritten, type Written } from './written.ts';
import { writtenLiteral } from './written-literals.ts';
import { withWordsChecked } from './written-words.ts';

interface Resolution extends Written {
  /** The group whose bodies are closing, its uses placeholders; undefined anywhere else. */
  readonly closing?: ClosingGroup | undefined;
}

/**
 * A recursive group of bodies, aliases' and defaults', resolved to close it
 * (constructs/declarations/bodies/recursive-bodies.ts).
 */
interface ClosingGroup {
  readonly owners: ReadonlySet<TypeAliasDeclaration | TypeBinder>;
  /** What a use of one of `owners` stands as, keyed by what only that owner holds. */
  readonly placeholderOf: (owner: TypeAliasDeclaration | TypeBinder) => Type;
  /** Whether `node` writes a use of one of `owners`, at any depth. */
  readonly writesUse: (node: TypeNode) => boolean;
}

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
const typeHandlers: Handlers<Resolution, TypeNode, [], Type> = {
  NamedType: (resolution, node) => namedType(resolution, node),
  OptionalType: (resolution, node) =>
    writtenUnion([resolve(resolution, node.inner), noneType], resolution.checker.typeRules),
  ParenthesizedType: (resolution, node) => resolve(resolution, node.inner),
  ReferenceType: (resolution, node) => passedItem(resolution, node, node.referent),
  WordedType: (resolution, node) => passedItem(resolution, node, node.item),
  TupleType: (resolution, node) =>
    tupleType(
      node.elements.map((element) => resolve(resolution, element)),
      node.elements.map(writtenItemPassing),
    ),
  FunctionType: (resolution, node) => writtenFunctionType(resolution, node),
  Fields: (resolution, node) =>
    structWritten(resolution, node, (each) => resolve(resolution, each)),
  AnyType: (resolution, node) => writtenAny(resolution, node),
  UnionType: (resolution, node) => unionTypeOf(resolution, node),
  MeetType: (resolution, node) => meetTypeOf(resolution, node),
  DifferenceType: (resolution, node) => differenceTypeOf(resolution, node),
  LiteralType: (_resolution, node) => writtenLiteral(node.value) ?? errorType,
  MemberType: (resolution, node) =>
    associatedAt(resolution, resolve(resolution, node.owner), node.name),
  IndexedType: (resolution, node) =>
    fieldWritten(resolution, node, resolve(resolution, node.owner), resolve(resolution, node.key)),
  KeyofType: (resolution, node) =>
    keysWritten(resolution, node.owner, resolve(resolution, node.owner)),
  InferType: (resolution, node) => inferWritten(resolution, node),
  // At a nested position of a condition it is a variable (`typeOf`); anywhere else a mistake.
  ConditionType: (resolution, node) => {
    reportWritten(resolution, checkerDiagnostics.conditionOutsideCondition(node.span));
    return errorType;
  },
  Missing: () => errorType,
  Invalid: () => errorType,
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/**
 * The type `node` denotes in `module`, resolved afresh: the checker's `resolveType` memoizes it,
 * and is what everything else calls.
 */
export function resolveTypeNode(checker: CheckerContext, module: ModuleId, node: TypeNode): Type {
  return typeOf({ checker, module }, node);
}

/**
 * The type `node` denotes as its handler says, but where it writes a condition at a nested position
 * of one: the variable standing for the type there (names/nested-conditions.ts).
 */
function typeOf(resolution: Resolution, node: TypeNode): Type {
  const { checker, module } = resolution;
  const writtenIn = writtenInOf(checker, module);
  const nested = nestedConditionAt(writtenIn, node);
  return nested === undefined
    ? handlerOf(typeHandlers, node)(resolution, node)
    : parameterType(nested);
}

/**
 * The type `node` denotes in `pass` of the loops over a type's keys around it (written.ts): each
 * node it is built of resolved afresh, from its leaves up, with their keys bound.
 */
export function resolveInPass(
  checker: CheckerContext,
  module: ModuleId,
  node: TypeNode,
  pass: PassResolution,
): Type {
  return resolve({ checker, module, pass }, node);
}

/**
 * The type `node`, part of a body of `group`, closes from (the banner): each use of the group's
 * aliases a placeholder standing for that alias.
 */
export function resolveClosing(
  checker: CheckerContext,
  module: ModuleId,
  node: TypeNode,
  group: ClosingGroup,
): Type {
  return typeOf({ checker, module, closing: group }, node);
}

function resolve(resolution: Resolution, node: TypeNode): Type {
  const { checker, module, closing, pass } = resolution;
  if (pass !== undefined) {
    const resolved = typeOf(resolution, node);
    const type = substitute(resolved, pass.binds, checker.typeRules);
    pass.record(node, type);
    return type;
  }
  return closing?.writesUse(node) === true
    ? typeOf(resolution, node)
    : checker.resolveType(module, node);
}

function writtenFunctionType(resolution: Resolution, node: FunctionTypeNode): Type {
  const fixed = node.parameters.filter(isTypeNode);
  const rests = node.parameters.filter((parameter) => parameter.kind === 'RestType');
  const last = node.parameters.at(-1);
  for (const rest of rests.filter((each) => each !== last)) {
    reportWritten(resolution, checkerDiagnostics.packNotLast(rest.span));
  }
  const rest = last?.kind === 'RestType' ? last : undefined;
  const written = node.returnType === undefined ? unitType : resolve(resolution, node.returnType);
  // An unmarked function type is simple (proposal 8, Rule 4), but its future must be of a kind.
  const kind = kindSlotOf(resolution.checker.typeRules, node.qualifiers);
  if (awaits(node.qualifiers) && isSimpleKind(kind)) {
    reportWritten(resolution, checkerDiagnostics.unkindedFuture(node.span));
  }
  return functionType({
    send: sendSlotOf(resolution.checker.typeRules, node.qualifiers),
    mark: kind,
    parameters: fixed.map((parameter) => ({
      type: resolve(resolution, parameter),
      passing: writtenItemPassing(parameter),
    })),
    pack: rest === undefined ? undefined : packOf(resolution, rest),
    result: headResult(resolution.checker.fitting, node.qualifiers, kind, written),
  });
}

/** The pack a function type's rest names (§8.1); the error type, reported, for anything else. */
function packOf(resolution: Resolution, rest: RestType): PackType {
  const type = resolve(resolution, rest.type);
  if (type.kind === 'error' || isPack(type)) {
    return type;
  }
  reportWritten(resolution, checkerDiagnostics.restNotPack(rest.span, typeText(type)));
  return errorType;
}

/** Whether a function type's parameter is a type, rather than a rest. */
function isTypeNode(parameter: TypeNode | RestType): parameter is TypeNode {
  return parameter.kind !== 'RestType';
}

/** What naming `entity` where a type stands reports: a shape is a condition, with uses of its own. */
function notTypeDiagnostic(node: NamedType, name: string, entity: Entity) {
  return entity.kind === 'type' && entity.declaration.kind === 'ShapeDeclaration'
    ? checkerDiagnostics.shapeAsType(node.span, name)
    : checkerDiagnostics.notType(node.span, name);
}

/**
 * The type a named type names. A path past the type it names goes on with that type's associated
 * types (`T.Data`, §5.2), which the binder leaves unresolved: the type arguments then belong to
 * the last of them, which takes none.
 */
function namedType(resolution: Resolution, node: NamedType): Type {
  const { checker, module } = resolution;
  const { name, entity, members } = namedPathOf(checker.bindings, module, node);
  if (name === undefined || entity === undefined || members.some(isMissingName)) {
    return errorType;
  }
  if (
    entity.kind === 'type' &&
    entity.declaration.kind === 'TypeAliasDeclaration' &&
    resolution.closing?.owners.has(entity.declaration) === true
  ) {
    return resolution.closing.placeholderOf(entity.declaration);
  }
  const written = members.length === 0 ? node : { ...node, typeArguments: [] };
  const argumentsFor = (declaration: NominalDeclaration | TypeAliasDeclaration) =>
    argumentsOf(resolution, written, declaration);
  const unreduced = unreducedUse(resolution, node, entity, argumentsFor);
  if (unreduced !== undefined) {
    return unreduced;
  }
  const type = asWrittenInMatch(resolution, node, typeOfEntity(checker, entity, argumentsFor));
  if (type === undefined) {
    reportWritten(resolution, notTypeDiagnostic(node, name.text, entity));
    return errorType;
  }
  if (isFnType(checker, entity)) {
    checkFnArguments(resolution, node, type);
  }
  const named = members.reduce((owner, member) => associatedAt(resolution, owner, member), type);
  const last = members.at(-1) ?? name;
  const countOwed =
    members.length > 0
      ? named.kind !== 'error'
      : entity.kind !== 'type' || entity.declaration.kind === 'AssociatedType';
  if (node.typeArguments.length > 0 && countOwed) {
    reportWritten(
      resolution,
      checkerDiagnostics.typeArgumentCount(node.span, last.text, 0, node.typeArguments.length),
    );
  }
  return named;
}

/** The associated type `name` names on `owner` (§5.2), reported when it has none. */
function associatedAt(resolution: Resolution, owner: Type, name: Identifier): Type {
  const { checker } = resolution;
  const unreduced = unreducedAssociated(resolution, owner, name);
  if (unreduced !== undefined) {
    return unreduced;
  }
  const type = checker.typeRules.associatedType(owner, name.text);
  const declared =
    owner.kind === 'nominal'
      ? ownAssociatedType(owner, name.text) !== undefined
      : type !== undefined;
  if (!(declared || isMissingName(name))) {
    reportWritten(
      resolution,
      checkerDiagnostics.noAssociatedType(name.span, typeText(owner), name.text),
    );
  }
  return type ?? errorType;
}

/**
 * The written and default arguments of a named type, each noted for its parameter's constraints.
 */
function argumentsOf(
  resolution: Resolution,
  node: NamedType,
  declaration: NominalDeclaration | TypeAliasDeclaration,
): readonly Type[] | undefined {
  const { checker, module } = resolution;
  const written = node.typeArguments.map((argument) => resolve(resolution, argument));
  // Closing a recursive group re-reads its types. The ordinary written resolution owns name
  // diagnostics.
  const { closing } = resolution;
  const list = {
    at: node.span,
    declaration,
    types: written,
    nodes: closing === undefined ? node.typeArguments : undefined,
    placeholderOf:
      closing === undefined
        ? undefined
        : (parameter: TypeBinder) =>
            closing.owners.has(parameter) ? closing.placeholderOf(parameter) : undefined,
  };
  const typeArguments = typeArgumentsFor(resolution, list);
  if (typeArguments === undefined) {
    return undefined;
  }
  const complete = { ...list, types: typeArguments };
  // A closing body's node resolves again as written, which notes its checks with closed types.
  if (resolution.closing === undefined) {
    if (inCasePattern(resolution, node)) {
      noteConstraints(checker, module, complete);
    } else {
      constrainArguments(checker, module, complete);
    }
  }
  return typeArguments;
}

/**
 * The union `node` writes (§4.2), normalized: a member another one holds whole merges into it, an
 * `any` member taking every type meeting its traits.
 */
function unionTypeOf(resolution: Resolution, node: UnionType): Type {
  const members = node.members.map((member) => resolve(resolution, member));
  return writtenUnion(members, resolution.checker.typeRules);
}

/** The meet `node` writes (§4.2): the values of every part, reduced by the algebra. */
function meetTypeOf(resolution: Resolution, node: MeetType): Type {
  const parts = node.parts.map((part) => resolve(resolution, part));
  return writtenMeet(resolution, parts);
}

function writtenMeet(resolution: Resolution, parts: readonly Type[]): Type {
  return operatorSpelling(meetOfAll(parts, resolution.checker.typeRules), '&', parts);
}

/**
 * The type an `any` node writes (§8.3): `any` of its traits. A bare one's names after the first
 * that isn't a trait meet it, `any X & T` being `any(X) & T`, split as `ista fmt` groups it; where
 * the grouping isn't known, a name not resolving, every name is the `any`'s, as written.
 */
function writtenAny(resolution: Resolution, node: AnyTypeNode): Type {
  const { checker, module } = resolution;
  const taken =
    node.form === 'bare' ? anyGroupingOf(writtenInOf(checker, module), node) : node.operands.length;
  const operands = node.operands.slice(0, taken);
  const any = checker.anyTypeOf(module, operands, (argument) => resolve(resolution, argument));
  const met = node.operands.slice(operands.length).map((part) => resolve(resolution, part));
  return writtenMeet(resolution, [any, ...met]);
}

/**
 * The difference `node` writes (§4.2): the values of its left side a test of its right side
 * refuses, the right side covering what a type pattern written alike covers of the left side (Rule
 * 6, patterns/pattern-forms.ts); the error type where it covers none, reported as it says why.
 */
function differenceTypeOf(resolution: Resolution, node: DifferenceType): Type {
  const of = resolve(resolution, node.of);
  const covering = { ...resolution, resolve: (part: TypeNode) => resolve(resolution, part) };
  const minus = patternCoverOf(covering, of, node.minus);
  if (minus.kind === 'refused') {
    reportWritten(resolution, minus.why);
    return errorType;
  }
  return minus.type.kind === 'error'
    ? minus.type
    : operatorSpelling(differenceOf(of, minus.type, resolution.checker.typeRules), '-', [
        of,
        minus.type,
      ]);
}

/** Reports the `Args` the `Fn` written `node` names its `type` by where it is no tuple or pack. */
function checkFnArguments(resolution: Resolution, node: NamedType, type: Type): void {
  const [args] = node.typeArguments;
  if (args === undefined || type.kind !== 'function' || type.pack?.kind !== 'error') {
    return;
  }
  const given = resolve(resolution, args);
  if (given.kind !== 'error') {
    reportWritten(resolution, checkerDiagnostics.fnArgumentsNotTuple(args.span, typeText(given)));
  }
}

/**
 * How a function type's item, or a tuple's, `node` passes its argument as written: by reference for
 * `&T`, by value with the words of `mut T`, else plain by value (§6.4).
 */
function writtenItemPassing(node: TypeNode): Passing {
  const written = unparenthesizedType(node);
  switch (written.kind) {
    case 'ReferenceType':
      return byReference;
    case 'WordedType':
      return byValueWith(written.words);
    default:
      return plainValue;
  }
}

/**
 * The type `&T` or `mut T` denotes: `T`, how it is passed recorded by what takes it
 * (`writtenItemPassing`). The parser lets one stand on a parameter's type and on a tuple's item
 * (§7.3, §6.4); a tuple's is reported here unless the tuple is an `Fn`'s parameters (`fnType`).
 * Words on an item whose type takes none are reported here too, for every spelling alike.
 */
function passedItem(
  resolution: Resolution,
  node: ReferenceType | WordedType,
  item: TypeNode,
): Type {
  const { checker, module } = resolution;
  const tree = checker.inputs.treeOf(module);
  const holder = parentOf(tree, node);
  if (holder?.kind === 'TupleType') {
    let named = parentOf(tree, holder);
    while (named?.kind === 'ParenthesizedType') {
      named = parentOf(tree, named);
    }
    const [args] = named?.kind === 'NamedType' ? named.typeArguments : [];
    const isFnItem =
      named?.kind === 'NamedType' &&
      args !== undefined &&
      unparenthesizedType(args) === holder &&
      isFnType(checker, namedPathOf(checker.bindings, module, named).entity);
    if (!isFnItem) {
      reportWritten(resolution, checkerDiagnostics.misplacedItemPassing(node.span));
    }
  }
  return withWordsChecked(resolution, node, resolve(resolution, item));
}
