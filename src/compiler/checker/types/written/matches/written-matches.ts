/**
 * Type `match`es as written (§4.6), what only resolving a written type decides:
 *
 * - Inside a type `match`, a use of a declaration whose body is a type `match`, an alias or an
 *   associated type (§5.2), stays unreduced (type-match.ts): a case's type is resolved once with
 *   its alias's parameters open, and a use substitutes them.
 * - `infer` stands only in a case's pattern; anywhere else it is reported.
 * - A use naming no type is the error type carrying it: the check noted for its instantiation
 *   reports it where it is written, as for any it reaches
 *   (constructs/declarations/noted-checks/reduction-requirements.ts).
 * - The subject written as a type parameter, in the type of a `case struct …:`, stands for a member
 *   meeting that constraint, so its keys and fields are known there as a constrained parameter's.
 */

import type { Entity } from '../../../../binder/entities/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { NominalDeclaration } from '../../../../syntax/declarations/associated-types.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import type {
  AliasDeclaration,
  TypeAliasDeclaration,
} from '../../../../syntax/declarations/type-declarations.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import { parentOf } from '../../../../syntax/tree/traversal.ts';
import type { InferType, NamedType } from '../../../../syntax/types/index.ts';
import { matchPlaceOf } from '../../../../syntax/types/type-matches.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { guaranteedBy } from '../../conditions/reading/guarantees.ts';
import { aliasedAs } from '../../type/alias-uses.ts';
import { ownAssociatedType } from '../../type/computed/computed-types.ts';
import { parameterType, type Type, typeParameterOf } from '../../type/index.ts';
import { errorType } from '../../type/primitives.ts';
import { isWrittenFnArgs } from '../names/entity-types.ts';
import { reportWritten, type Written } from '../written.ts';
import { caseHolding, matchUse } from './type-match.ts';

/**
 * The unreduced use `node` writes of a type `match` alias inside a type `match`, given the
 * arguments `argumentsFor` finds; undefined for any other named type, or outside one.
 */
export function unreducedUse(
  written: Written,
  node: NamedType,
  entity: Entity,
  argumentsFor: (
    declaration: NominalDeclaration | TypeAliasDeclaration,
  ) => readonly Type[] | undefined,
): Type | undefined {
  const alias =
    entity.kind === 'type' && entity.declaration.kind === 'TypeAliasDeclaration'
      ? entity.declaration
      : undefined;
  if (alias === undefined || !isTypeMatchBodied(alias) || !insideMatch(written, node)) {
    return undefined;
  }
  const typeArguments = argumentsFor(alias) ?? [];
  const use = matchUse(alias, typeArguments);
  return aliasedAs(use, { kind: 'alias', declaration: alias, arguments: typeArguments });
}

/**
 * The unreduced use `name` writes of `owner`'s associated type of that name inside a type `match`,
 * when its body is one, given `owner`'s arguments; undefined for any other, or outside one.
 */
export function unreducedAssociated(
  written: Written,
  owner: Type,
  name: Identifier,
): Type | undefined {
  if (owner.kind !== 'nominal' || !insideMatch(written, name)) {
    return undefined;
  }
  const found = ownAssociatedType(owner, name.text);
  if (found === undefined || !isTypeMatchBodied(found)) {
    return undefined;
  }
  const use = matchUse(found, owner.arguments, owner.entity);
  return aliasedAs(use, { kind: 'associated', of: owner, name: name.text });
}

/**
 * `type`, which `node` names, as written where it stands: a struct case's subject meeting its
 * constraint (the banner).
 */
export function asWrittenInMatch(
  written: Written,
  node: NamedType,
  type: Type | undefined,
): Type | undefined {
  if (type?.kind !== 'parameter') {
    return type;
  }
  const declaration = typeParameterOf(type);
  if (declaration === undefined) {
    return type;
  }
  const found = caseHolding(treeOf(written), node);
  const form =
    found === undefined ? undefined : written.checker.typeMatches.typeMatchOf(found.alias);
  const pattern = form?.cases.find((each) => each.node === found?.node)?.pattern;
  return form?.subjectParameter === declaration &&
    pattern !== undefined &&
    guaranteedBy(pattern).shape !== undefined
    ? { ...type, meeting: pattern }
    : type;
}

/**
 * Whether `node` stands in a type `match` case's pattern, which is matched, not used: a type, so
 * its arguments meet their constraints, but nothing there is reduced (§4.6).
 */
export function inCasePattern(written: Written, node: SyntaxNode): boolean {
  return matchPlaceOf(treeOf(written), node) === 'pattern';
}

/** `infer T` (§4.6): its type variable, in a case's pattern; anywhere else, reported. */
export function inferWritten(written: Written, node: InferType): Type {
  if (!inCasePattern(written, node)) {
    reportWritten(written, checkerDiagnostics.inferOutsideCase(node.span));
    return errorType;
  }
  if (node.parameter.isPack) {
    checkPackInfer(written, node);
  }
  return parameterType(inferVariableOf(written.checker, written.module, node));
}

/**
 * Reports what `...infer A` breaks of a pack's rules: it stands as `Fn`'s parameters or a function
 * type's rest, and takes no condition (§8.1).
 */
function checkPackInfer(written: Written, node: InferType): void {
  const { checker, module } = written;
  const { name, condition } = node.parameter;
  const holder = parentOf(checker.inputs.treeOf(module), node);
  if (holder?.kind !== 'RestType' && !isWrittenFnArgs(checker, module, node)) {
    reportWritten(written, checkerDiagnostics.misplacedPackInfer(node.span, name.text));
  }
  if (condition !== undefined) {
    reportWritten(written, checkerDiagnostics.packConstrained(name.span, name.text, 'condition'));
  }
}

/**
 * The binder declaring `node`'s variable: its own, or, the name inferred again in a later `or`
 * alternative, the first's, which the binder made it name (binder/constructs/alternatives.ts).
 */
export function inferVariableOf(
  checker: CheckerContext,
  module: ModuleId,
  node: InferType,
): TypeBinder {
  const entity = checker.bindings.entityOf(module, node.parameter.name);
  return entity?.kind === 'type' && entity.declaration.kind === 'TypeBinder'
    ? entity.declaration
    : node.parameter;
}

/** Whether `declaration`'s body is a type `match` (§4.6). */
function isTypeMatchBodied(declaration: AliasDeclaration): boolean {
  return declaration.type.kind === 'TypeMatch';
}

/** Whether `node` stands inside a type `match`, where uses of one stay unreduced (the banner). */
function insideMatch(written: Written, node: SyntaxNode): boolean {
  return matchPlaceOf(treeOf(written), node) !== 'outside';
}

function treeOf({ checker, module }: Written) {
  return checker.inputs.treeOf(module);
}
