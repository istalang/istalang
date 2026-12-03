/**
 * Conditions and the fields braces list (§8.1, §4.6, §5.2): one node for what a subject must meet,
 * wherever it is written, and one node for braces or an indented block of fields, whatever they
 * stand for.
 *
 * - A condition is an `or` of `and`s of parts, each a relation and its operand; a part written with
 *   no relation is bare, and its site reads it. Today's spellings: a binder's `in U` is an `in`
 *   part, its `is A & B` an `extends` part each, and a field's or a case's type one bare part.
 * - Braces keep only whether `struct` was written. Whether they are a struct type or a shape is
 *   their site's to say, so it is derived (`fieldsKindOf`), never stored: one parse serves every
 *   site, and the rule deciding it has this one home. Its parent lookups are memoized by the tree.
 * - The peeks (`writtenMemberOf`, `writtenBounds`, `writtenShape`, `writtenPattern`) serve only the
 *   readers a resolved condition can't: a field loop's key, resolved anew in each pass
 *   (constructs/loops/, `keyOwnerOfValue`, `memberParameterValue`); the form a declaration writes,
 *   whether `in` or `is`, which variance, inference settling and `standsForOneMember` ask while
 *   bounds resolve; a span to report at (key-types.ts); and type `match` patterns, until type
 *   matches read conditions. Every other reader asks the resolver's condition.
 */

import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { TypeBinder } from '../declarations/binders.ts';
import type { Annotatable } from '../items.ts';
import type { SyntaxTree } from '../tree/index.ts';
import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import { parentOf } from '../tree/traversal.ts';
import type { TypeNode } from './index.ts';
import type { MappedField } from './structs.ts';

/** How a part relates its subject to its operand; a bare part has none written. */
export type ConditionRelation = 'extends' | 'within' | 'in' | 'exactly';

/** `or` of `and`s of parts: what a subject must meet. */
export interface ConditionNode extends NodeOf<'Condition'> {
  readonly alternatives: readonly (readonly ConditionPartNode[])[];
}

/** One relation and its operand; `relation` is undefined where none is written. */
export interface ConditionPartNode extends NodeOf<'ConditionPart'> {
  readonly relation: ConditionRelation | undefined;
  readonly operand: TypeNode;
}

/**
 * Braces, `struct` braces, bare `struct`, or an indented block of fields under a field: a struct
 * type or a shape, as `fieldsKindOf` says. One entry of a struct type may map a union of keys to
 * fields (`{ id: String, [F in keyof(S)]: S[F]? }`, §5.2), which makes it a mapped struct type.
 */
export interface FieldsNode extends NodeOf<'Fields'> {
  /** Whether `struct` was written before the braces. */
  readonly isStruct: boolean;
  readonly entries: readonly (FieldEntry | MappedField | Invalid)[];
}

/** `title: String`, `meta is struct { … }`, `[_]: Int`: what a field, or every other one, meets. */
export interface FieldEntry extends NodeOf<'FieldEntry'>, Annotatable {
  readonly field: EntryField;
  readonly condition: ConditionNode;
}

/** `[_]` among fields: every field the other entries don't name. */
export interface OtherFields extends NodeOf<'OtherFields'> {}

/** What an entry is about: one named field, or the others. */
type EntryField = Identifier | OtherFields;

/** What braces stand for where they are written. */
type FieldsKind = 'structType' | 'shape';

/**
 * Whether `node` is a struct type or a shape in `tree`, by its site: `struct` braces are a shape as
 * an `extends` part's operand (after `is`) and as a type `match` case's pattern; braces anywhere
 * else are a struct type.
 */
export function fieldsKindOf(tree: SyntaxTree, node: FieldsNode): FieldsKind {
  const part = parentOf(tree, node);
  if (!node.isStruct || part?.kind !== 'ConditionPart' || part.operand !== node) {
    return 'structType';
  }
  if (part.relation === 'extends') {
    return 'shape';
  }
  const condition = parentOf(tree, part);
  const site = condition === undefined ? undefined : parentOf(tree, condition);
  return site?.kind === 'TypeCase' && site.pattern === condition ? 'shape' : 'structType';
}

/**
 * Every part `condition` holds, in the order written, alternatives flattened; none for no condition.
 * For walks over every operand only: what a condition means reads its alternatives apart.
 */
export function partsOf(condition: ConditionNode | undefined): readonly ConditionPartNode[] {
  return condition?.alternatives.flat() ?? [];
}

/** The operand of `condition` when it is one bare part, as a field's or a case's type is. */
export function bareOperandOf(condition: ConditionNode): TypeNode | undefined {
  const [only, ...others] = partsOf(condition);
  return only?.relation === undefined && others.length === 0 ? only?.operand : undefined;
}

/** The union `binder` ranges over, `in U`; undefined for a binder with none. */
export function writtenMemberOf(binder: TypeBinder): TypeNode | undefined {
  return partsOf(binder.condition).find((part) => part.relation === 'in')?.operand;
}

/** What `condition` writes after `is`, each operand as written; none for no `is`. */
export function writtenBounds(condition: ConditionNode | undefined): readonly TypeNode[] {
  return partsOf(condition).flatMap((part) => (part.relation === 'extends' ? [part.operand] : []));
}

/** `node` as a shape where `tree` reads it as one (`fieldsKindOf`); undefined for anything else. */
export function writtenShape(tree: SyntaxTree, node: TypeNode): FieldsNode | undefined {
  return node.kind === 'Fields' && fieldsKindOf(tree, node) === 'shape' ? node : undefined;
}

/** What a type `match` case's pattern matches: the one bare operand the parser reads there. */
export function writtenPattern(pattern: ConditionNode): TypeNode {
  return bareOperandOf(pattern) ?? unreachable('A case pattern is one bare operand.');
}
