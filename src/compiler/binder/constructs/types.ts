/**
 * Binding names in types (§4.1, §5.2, §6.4): every type name resolves in the scope the type is
 * written in, where type parameters and `Self` are visible.
 *
 * Fields live in their own namespace, so they are checked for convention and repeats but never
 * defined in a scope, except as the variables the defaults after them read (declarations.ts, §5.2).
 *
 * A mapped entry's type parameter (`[F in keyof(S)]: T`, §5.2) is visible in its field's type
 * alone; its union is bound in the type's own scope, where `F` is not yet defined.
 *
 * A type `match` case's `infer` variables (§4.6) are visible in its whole case: its pattern, so a
 * later bare `T` names the same part as `infer T`, and its type.
 *
 * A type binder's condition and default are bound by one walk (`bindTypeBinder`) whatever declares
 * the binder; where its name is declared is its site's.
 */

import { type Handlers, handlerOf } from '../../../foundation/structures/kind-table.ts';
import type { TypeBinder } from '../../syntax/declarations/binders.ts';
import type { Field } from '../../syntax/declarations/fields.ts';
import type { AliasBody } from '../../syntax/declarations/type-declarations.ts';
import type { SyntaxNode, SyntaxTree } from '../../syntax/tree/index.ts';
import type { Identifier, Invalid } from '../../syntax/tree/node.ts';
import { fieldChildrenOf, parentOf } from '../../syntax/tree/traversal.ts';
import {
  atNestedPosition,
  bareReadingOf,
  type ConditionNode,
  type ConditionPartNode,
  type FieldEntry,
  type FieldsNode,
  partsOf,
} from '../../syntax/types/conditions.ts';
import type { TypeNode } from '../../syntax/types/index.ts';
import { isUnnamedType } from '../../syntax/types/nested-positions.ts';
import type { MappedField } from '../../syntax/types/structs.ts';
import type { TypeCase } from '../../syntax/types/type-matches.ts';
import { typeEntity } from '../entities/types.ts';
import type { LocalBinder } from '../module/local-binder.ts';
import { Scope } from '../module/scope.ts';
import { bindAlternatives } from './alternatives.ts';
import { bindRejected, holdsNoNames } from './shared-handlers.ts';

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
const typeHandlers: Handlers<LocalBinder, TypeNode, [Scope], void> = {
  NamedType: (binder, node, scope) => {
    if (!readsAsUnnamed(binder.tree, node)) {
      binder.path(node.path, scope, 'type');
    }
    bindTypes(binder, node.typeArguments, scope);
  },
  OptionalType: (binder, node, scope) => bindType(binder, node.inner, scope),
  ParenthesizedType: (binder, node, scope) => bindType(binder, node.inner, scope),
  ReferenceType: (binder, node, scope) => bindType(binder, node.referent, scope),
  TupleType: (binder, node, scope) => bindTypes(binder, node.elements, scope),
  FunctionType: (binder, node, scope) => {
    bindTypes(
      binder,
      node.parameters.map((parameter) =>
        parameter.kind === 'RestType' ? parameter.type : parameter,
      ),
      scope,
    );
    bindTypes(binder, node.returnType === undefined ? [] : [node.returnType], scope);
  },
  Fields: (binder, node, scope) => bindFieldsNode(binder, node, scope),
  AnyType: (binder, node, scope) => bindTypes(binder, node.operands, scope),
  UnionType: (binder, node, scope) => bindTypes(binder, node.members, scope),
  MeetType: (binder, node, scope) => bindTypes(binder, node.parts, scope),
  DifferenceType: (binder, node, scope) => bindTypes(binder, [node.of, node.minus], scope),
  LiteralType: holdsNoNames,
  MemberType: (binder, node, scope) => bindType(binder, node.owner, scope),
  IndexedType: (binder, node, scope) => bindTypes(binder, [node.owner, node.key], scope),
  KeyofType: (binder, node, scope) => bindType(binder, node.owner, scope),
  InferType: (binder, node, scope) => bindTypeBinder(binder, node.parameter, scope),
  ConditionType: (binder, node, scope) => bindCondition(binder, node.condition, scope),
  Missing: holdsNoNames,
  Invalid: bindRejected,
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

export function bindType(binder: LocalBinder, node: TypeNode, scope: Scope): void {
  binder.enter(node, scope);
  handlerOf(typeHandlers, node)(binder, node, scope);
}

function bindTypes(binder: LocalBinder, nodes: readonly TypeNode[], scope: Scope): void {
  for (const node of nodes) {
    bindType(binder, node, scope);
  }
}

/**
 * What an alias or an associated type stands for: a type, or a type `match`'s subject and cases.
 */
export function bindAliasBody(binder: LocalBinder, node: AliasBody, scope: Scope): void {
  if (node.kind !== 'TypeMatch') {
    bindType(binder, node, scope);
    return;
  }
  binder.enter(node, scope);
  bindType(binder, node.subject, scope);
  binder.eachItem(node.cases, scope, (each) => bindTypeCase(binder, each, scope));
}

/** `case P: T`, in a scope of its own declaring the `infer` variables `P` writes (the banner). */
function bindTypeCase(binder: LocalBinder, node: TypeCase, scope: Scope): void {
  const inner = Scope.nested(scope);
  declareInfers(binder, node.pattern, inner);
  binder.enter(node, inner);
  if (node.pattern.kind !== 'WildcardPattern') {
    bindCondition(binder, node.pattern, inner);
  }
  bindType(binder, node.type, inner);
}

/**
 * Declares in `into` the `infer` variables `node` writes, at any depth; the alternatives of an `or`
 * bind as an or-pattern's (./alternatives.ts), so one name inferred in several is one variable.
 */
function declareInfers(binder: LocalBinder, node: SyntaxNode, into: Scope): void {
  if (node.kind === 'Condition' && node.alternatives.length > 1) {
    bindAlternatives(binder, into, node.alternatives, (terms, own) => {
      for (const term of terms) {
        declareInfers(binder, term, own);
      }
    });
    return;
  }
  if (node.kind === 'InferType') {
    const entity = typeEntity(binder.module, node.parameter);
    binder.declare(into, node.parameter.name, entity, { convention: 'type' });
  }
  for (const child of fieldChildrenOf(node)) {
    declareInfers(binder, child, into);
  }
}

/**
 * Braces' entries, a struct type's or a shape's: names checked as a field list's, conditions bound,
 * and mapped entries each in its own scope.
 */
function bindFieldsNode(binder: LocalBinder, node: FieldsNode, scope: Scope): void {
  checkFieldNames(binder, node.entries);
  binder.eachItem(node.entries, scope, (entry) =>
    entry.kind === 'MappedField'
      ? bindMappedField(binder, entry, scope)
      : bindCondition(binder, entry.condition, scope),
  );
}

/** `[F in U]: T`: `U` in the type's scope, `T` where `F` names the parameter (the banner). */
function bindMappedField(binder: LocalBinder, node: MappedField, scope: Scope): void {
  const { parameter } = node;
  bindTypeBinder(binder, parameter, scope);
  const inner = Scope.nested(scope);
  binder.declare(inner, parameter.name, typeEntity(binder.module, parameter), {
    convention: 'type',
  });
  binder.enter(node, inner);
  bindType(binder, node.type, inner);
}

/** Every operand of `condition`, bound in `scope`. */
function bindCondition(binder: LocalBinder, condition: ConditionNode, scope: Scope): void {
  bindParts(binder, partsOf(condition), scope);
}

function bindParts(binder: LocalBinder, parts: readonly ConditionPartNode[], scope: Scope): void {
  for (const part of parts) {
    bindType(binder, part.operand, scope);
  }
}

/** `node`'s condition and default, bound in `scope` at once. */
export function bindTypeBinder(binder: LocalBinder, node: TypeBinder, scope: Scope): void {
  bindBinderAhead(binder, node, scope);
  bindBinderBehind(binder, node, scope);
}

/**
 * What of `node` names only the binders before it: its member bound and its default (§8.1), which
 * a type parameter's site binds before declaring its name.
 */
export function bindBinderAhead(binder: LocalBinder, node: TypeBinder, scope: Scope): void {
  bindParts(
    binder,
    partsOf(node.condition).filter((part) => part.relation === 'in'),
    scope,
  );
  if (node.defaultType !== undefined) {
    bindType(binder, node.defaultType, scope);
  }
}

/** The rest of `node`'s condition, which sees every binder of its site, its own name included. */
export function bindBinderBehind(binder: LocalBinder, node: TypeBinder, scope: Scope): void {
  bindParts(
    binder,
    partsOf(node.condition).filter((part) => part.relation !== 'in'),
    scope,
  );
}

/** A field list of a struct, a variant or an extern struct: names checked, types bound. */
export function bindFields(
  binder: LocalBinder,
  fields: readonly (Field | Invalid)[],
  scope: Scope,
): void {
  checkFieldNames(binder, fields);
  binder.eachItem(fields, scope, (field) => bindFieldType(binder, field, scope));
}

/**
 * Checks the names of the fields among a list's `members`, which live in their own namespace: a
 * declared field's, and a braces entry's (a shape's `[_]` names none).
 */
export function checkFieldNames(
  binder: LocalBinder,
  members: readonly { readonly kind: string }[],
): void {
  binder.checkMemberNames(members.flatMap(fieldNamesOf), 'value');
}

function fieldNamesOf(member: { readonly kind: string }): readonly Identifier[] {
  if (isField(member)) {
    return [member.name];
  }
  return isFieldEntry(member) && member.field.kind === 'Identifier' ? [member.field] : [];
}

/** Binds the type `field` is written with, if any. */
export function bindFieldType(binder: LocalBinder, field: Field, scope: Scope): void {
  if (field.type !== undefined) {
    bindType(binder, field.type, scope);
  }
}

function isField(member: { readonly kind: string }): member is Field {
  return member.kind === 'FieldDeclaration' || member.kind === 'DeclaredField';
}

function isFieldEntry(member: { readonly kind: string }): member is FieldEntry {
  return member.kind === 'FieldEntry';
}

/**
 * Whether `node` is `_` read as the unnamed type a condition's judge finds (proposal 22, Rule 2): at
 * a nested position of a condition, or as a bare part a site reads as a condition (`T: _`, a shape's
 * `x: _`, a struct type's `y: _` inside a condition), so no name is read.
 */
function readsAsUnnamed(tree: SyntaxTree, node: TypeNode): boolean {
  if (!isUnnamedType(node)) {
    return false;
  }
  const part = parentOf(tree, node);
  return (
    atNestedPosition(tree, node) ||
    (part?.kind === 'ConditionPart' &&
      part.relation === undefined &&
      bareReadingOf(tree, part) !== 'type')
  );
}
