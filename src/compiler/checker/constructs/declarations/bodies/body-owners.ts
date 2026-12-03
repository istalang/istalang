/**
 * What owns a body these units resolve (§4.6, §8.1), and each way its kinds differ, in one place:
 *
 * - An alias's body is its type, written over its own parameters, in its module; while its group
 *   closes, a use of it stands as a placeholder keyed by its declaration; a cycle or an irregular
 *   use is told of as the alias's.
 * - A type parameter's default is a body too, written over the parameters before it, in its
 *   declaration's module; its placeholder is keyed by its `DefaultBody`, never by the parameter,
 *   which a later default may name open; it is told of as a default.
 * - An associated type has a body as an alias does, in its item's module, but takes no part in
 *   recursion (body-recursion.ts).
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import { isGenericDeclaration, typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type {
  AliasDeclaration,
  TypeAliasDeclaration,
} from '../../../../syntax/declarations/type-declarations.ts';
import { parentOf } from '../../../../syntax/tree/traversal.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import {
  type DefaultBody,
  type ParameterKey,
  parameterType,
  type Type,
} from '../../../types/type/index.ts';

/** What a body that may be recursive belongs to: an alias, or a type parameter's default. */
export type BodyOwner = TypeAliasDeclaration | TypeBinder;

/** What these units resolve a body of: an owner, or an associated type. */
export type BodyHolder = AliasDeclaration | TypeBinder;

/** The body a recursive owner closes from: an alias's type, a parameter's default. */
export function bodyNodeOf(owner: BodyOwner): TypeNode | undefined {
  if (owner.kind === 'TypeBinder') {
    return owner.defaultType;
  }
  return owner.type.kind === 'TypeMatch' ? undefined : owner.type;
}

/** The module writing `holder`, where its body resolves: an associated type's item's. */
export function moduleOfBody(checker: CheckerContext, holder: BodyHolder): ModuleId {
  return holder.kind === 'AssociatedType'
    ? (checker.bindings.itemModuleOf(holder) ??
        unreachable("An associated type is an item's part."))
    : checker.moduleOf(holder);
}

/** The parameters a body is written over: an alias's own, a default's the ones before it. */
export function ownParametersOf(checker: CheckerContext, owner: BodyOwner): readonly TypeBinder[] {
  if (owner.kind === 'TypeAliasDeclaration') {
    return typeParametersOf(owner.typeParameters);
  }
  const declaration = parentOf(checker.inputs.treeOf(moduleOfBody(checker, owner)), owner);
  const all =
    declaration !== undefined && isGenericDeclaration(declaration)
      ? typeParametersOf(declaration.typeParameters)
      : [];
  return all.slice(0, Math.max(0, all.indexOf(owner)));
}

const defaultBodies = new WeakMap<TypeBinder, DefaultBody>();

/** What a use of `owner` stands as while its group closes is keyed by, which nothing else holds. */
export function placeholderKeyOf(owner: BodyOwner): ParameterKey {
  return owner.kind === 'TypeBinder'
    ? memo(defaultBodies, owner, () => ({ kind: 'DefaultBody', parameter: owner }))
    : owner;
}

/** What a use of `owner` stands as while its group closes (recursive-bodies.ts). */
export function placeholderFor(owner: BodyOwner): Type {
  return parameterType(placeholderKeyOf(owner));
}

/** Reports `holder` reached again where it would have to be known first. */
export function reportCycle(checker: CheckerContext, holder: BodyHolder): void {
  const { span, text } = holder.name;
  checker.report(
    moduleOfBody(checker, holder),
    holder.kind === 'TypeBinder'
      ? checkerDiagnostics.defaultCycle(span, text)
      : checkerDiagnostics.aliasCycle(span, text),
  );
}

/** Reports `owner`'s body naming `named` without passing its own parameters, in order. */
export function reportIrregular(checker: CheckerContext, owner: BodyOwner, named: string): void {
  const { span, text } = owner.name;
  checker.report(
    moduleOfBody(checker, owner),
    owner.kind === 'TypeBinder'
      ? checkerDiagnostics.irregularDefault(span, text, named)
      : checkerDiagnostics.irregularAlias(span, text, named),
  );
}
