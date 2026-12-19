/**
 * What an operand of a condition names (proposal 22, Rule 3): a trait, a shape or a type, the one
 * derivation the bare form's reading and a bare `any`'s grouping ask. A name is what its declaration
 * makes it, read through `namedPathOf`, so a qualified name is read as what it names; an associated
 * type read past a name is a type. Braces are what their site makes them (`fieldsKindOf`). An
 * operand carries the declaration it names, so a condition's reader resolves a name once and
 * dispatches on what it found (`operandOf`).
 *
 * It reads one operand; `namedKindsOf` reads every name a join holds, through the joins a reader
 * takes apart (`extends`'s, `boundJoins`; a bare type's, `bareJoins`), the one walk every reader of
 * what a join names shares.
 */

import type {
  ShapeDeclaration,
  TraitDeclaration,
} from '../../../../syntax/declarations/type-declarations.ts';
import { type FieldsNode, fieldsKindOf } from '../../../../syntax/types/conditions.ts';
import type { NamedType, TypeNode } from '../../../../syntax/types/index.ts';
import { type NamedPath, namedPathOf } from './named-paths.ts';
import type { WrittenIn } from './written-in.ts';

/** What an operand names. */
export type OperandKind = Operand['kind'];

/**
 * What an operand names, with what its reader resolves it from: a trait or a shape by its
 * declaration and the name writing it, a shape written as braces by those, anything else a type.
 */
export type Operand =
  | { readonly kind: 'trait'; readonly declaration: TraitDeclaration; readonly node: NamedType }
  | { readonly kind: 'shape'; readonly written: NamedShape | FieldsNode }
  | { readonly kind: 'type' };

/** A shape named by its declaration, with the name writing it. */
export interface NamedShape {
  readonly declaration: ShapeDeclaration;
  readonly node: NamedType;
}

/** What `node`, written where `written` says, names; undefined where its name names nothing. */
export function operandOf(written: WrittenIn, node: TypeNode): Operand | undefined {
  switch (node.kind) {
    case 'ParenthesizedType':
      return operandOf(written, node.inner);
    case 'Fields':
      return fieldsKindOf(written.tree, node) === 'shape'
        ? { kind: 'shape', written: node }
        : { kind: 'type' };
    case 'NamedType':
      return namedOperandOf(namedPathOf(written.bindings, written.module, node.path), node);
    default:
      return { kind: 'type' };
  }
}

/**
 * What `path`, written by `node`, names as an operand: a trait or a shape by its declaration,
 * anything else a type, as an associated type read past a name is; undefined where it names nothing.
 */
function namedOperandOf({ entity, members }: NamedPath, node: NamedType): Operand | undefined {
  if (entity === undefined) {
    return undefined;
  }
  if (entity.kind !== 'type' || members.length > 0) {
    return { kind: 'type' };
  }
  const { declaration } = entity;
  switch (declaration.kind) {
    case 'TraitDeclaration':
      return { kind: 'trait', declaration, node };
    case 'ShapeDeclaration':
      return { kind: 'shape', written: { declaration, node } };
    default:
      return { kind: 'type' };
  }
}

/** What `extends` reads part by part: `&`, `|` and parentheses. */
export const boundJoins: ReadonlySet<TypeNode['kind']> = new Set([
  'MeetType',
  'UnionType',
  'ParenthesizedType',
]);

/** What a union is read member by member through: `|` and parentheses. */
export const unionJoins: ReadonlySet<TypeNode['kind']> = new Set([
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
  return operandsJoinedIn(node, joins).map((each) => operandOf(written, each)?.kind);
}

/** The operands `node` joins through `joins`, at any depth, in the order written. */
export function operandsJoinedIn(
  node: TypeNode,
  joins: ReadonlySet<TypeNode['kind']>,
): readonly TypeNode[] {
  return joins.has(node.kind)
    ? joinedOf(node).flatMap((each) => operandsJoinedIn(each, joins))
    : [node];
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
