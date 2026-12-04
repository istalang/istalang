/**
 * What an operand of a condition names (proposal 22, Rule 3): a trait, a shape or a type, the one
 * derivation the bare form's reading and a bare `any`'s grouping ask. A name is what its declaration
 * makes it, read through `namedPathOf`, so a qualified name is read as what it names; an associated
 * type read past a name is a type. Braces are what their site makes them (`fieldsKindOf`).
 *
 * It reads one operand: joins (`&`, `|`) are their readers' to take apart, since each reads its
 * parts by its own rule.
 */

import type { Bindings } from '../../../../binder/bindings.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type {
  ShapeDeclaration,
  TraitDeclaration,
} from '../../../../syntax/declarations/type-declarations.ts';
import type { SyntaxTree } from '../../../../syntax/tree/index.ts';
import { fieldsKindOf } from '../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import { type NamedPath, namedPathOf } from './named-paths.ts';

/** What an operand names. */
export type OperandKind = 'trait' | 'shape' | 'type';

/** What a name names as an operand, with its declaration where it is a condition. */
export type NamedOperand =
  | { readonly kind: 'trait'; readonly declaration: TraitDeclaration }
  | { readonly kind: 'shape'; readonly declaration: ShapeDeclaration }
  | { readonly kind: 'type' };

/**
 * What `path` names as an operand: a trait or a shape by its declaration, anything else a type, as
 * an associated type read past a name is; undefined where it names nothing.
 */
export function namedOperandOf({ entity, members }: NamedPath): NamedOperand | undefined {
  if (entity === undefined) {
    return undefined;
  }
  if (entity.kind !== 'type' || members.length > 0) {
    return { kind: 'type' };
  }
  const { declaration } = entity;
  switch (declaration.kind) {
    case 'TraitDeclaration':
      return { kind: 'trait', declaration };
    case 'ShapeDeclaration':
      return { kind: 'shape', declaration };
    default:
      return { kind: 'type' };
  }
}

/** What `node`, written in `module`'s `tree`, names; undefined where its name names nothing. */
export function operandKindOf(
  bindings: Bindings,
  tree: SyntaxTree,
  module: ModuleId,
  node: TypeNode,
): OperandKind | undefined {
  switch (node.kind) {
    case 'ParenthesizedType':
      return operandKindOf(bindings, tree, module, node.inner);
    case 'Fields':
      return fieldsKindOf(tree, node) === 'shape' ? 'shape' : 'type';
    case 'NamedType':
      return namedOperandOf(namedPathOf(bindings, module, node))?.kind;
    default:
      return 'type';
  }
}
