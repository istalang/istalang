/**
 * What an operand of a condition names (proposal 22, Rule 3): a trait, a shape or a type, the one
 * derivation the bare form's reading and a bare `any`'s grouping ask. A name is what its declaration
 * makes it, read through `namedPathOf`, so a qualified name is read as what it names; an associated
 * type read past a name is a type. Braces are what their site makes them (`fieldsKindOf`).
 *
 * It reads one operand; `namedKindsOf` reads every name a join holds, through the joins a reader
 * takes apart (`extends`'s, `boundJoins`; a bare type's, `bareJoins`), the one walk every reader of
 * what a join names shares.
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
import type { WrittenIn } from './written-in.ts';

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

/** What `extends` reads part by part: `&`, `|` and parentheses. */
export const boundJoins: ReadonlySet<TypeNode['kind']> = new Set([
  'MeetType',
  'UnionType',
  'ParenthesizedType',
]);

/** What a bare type is read through to tell what it names: `extends`'s joins and `?`. */
export const bareJoins: ReadonlySet<TypeNode['kind']> = new Set([...boundJoins, 'OptionalType']);

/** What each name `node` holds through `joins` names, in the order written. */
export function namedKindsOf(
  written: WrittenIn,
  node: TypeNode,
  joins: ReadonlySet<TypeNode['kind']>,
): readonly (OperandKind | undefined)[] {
  const { bindings, tree, module } = written;
  return joins.has(node.kind)
    ? joinedOf(node).flatMap((each) => namedKindsOf(written, each, joins))
    : [operandKindOf(bindings, tree, module, node)];
}

/** The types a join holds. */
function joinedOf(node: TypeNode): readonly TypeNode[] {
  switch (node.kind) {
    case 'MeetType':
      return node.parts;
    case 'UnionType':
      return node.members;
    case 'ParenthesizedType':
    case 'OptionalType':
      return [node.inner];
    default:
      return [node];
  }
}
