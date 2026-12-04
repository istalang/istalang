/**
 * Conditions and the fields braces list (§8.1, §4.6, §5.2): one node for what a subject must meet,
 * wherever it is written, and one node for braces or an indented block of fields, whatever they
 * stand for.
 *
 * - A condition is an `or` of `and`s of parts, each a relation and its operand; a part written with
 *   no relation is bare, and its site reads it. The old `is A & B` is an `is` part each, kept as its
 *   own relation until the migration removes it, since braces after it list a struct constraint
 *   whose bare entries are exact, unlike a shape's.
 * - Braces keep only whether `struct` was written. Whether they are a struct type or a shape is
 *   their site's to say (proposal 22, decision 32), so it is derived (`fieldsKindOf`), never stored:
 *   one parse serves every site, and the rule deciding it has this one home. A site assigns its
 *   kind, nested braces inherit it, and `struct` switches to a struct type. Its parent lookups are
 *   a few steps in the tree's memoized parent map.
 * - The peeks (`writtenMemberOf`, `writtenBounds`) serve only the readers a resolved condition
 *   can't: a field loop's key, resolved anew in each pass (constructs/loops/, `keyOwnerOfValue`,
 *   `memberParameterValue`); the form a declaration writes, whether `in` or `is`, which variance,
 *   inference settling and `standsForOneMember` ask while bounds resolve; and a span to report at
 *   (key-types.ts). Every other reader asks the resolver's condition.
 */

import type { TypeBinder } from '../declarations/binders.ts';
import type { Annotatable } from '../items.ts';
import type { SyntaxNode, SyntaxTree } from '../tree/index.ts';
import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import { parentOf } from '../tree/traversal.ts';
import type { TypeNode } from './index.ts';
import type { MappedField } from './structs.ts';

/** How a part relates its subject to its operand; a bare part has none written. */
export type ConditionRelation = 'extends' | 'within' | 'in' | 'exactly' | 'is';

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
 * What the site of braces assigns them: a struct type where a type stands, a shape where a
 * condition does, or the old struct constraint's reading (`legacy`): `struct` braces a shape whose
 * bare entries are exact, and other braces a struct type.
 */
export type BracesSite = 'type' | 'condition' | 'legacy';

/** Whether `node` is a struct type or a shape in `tree`, by its site (`bracesSiteOf`). */
export function fieldsKindOf(tree: SyntaxTree, node: FieldsNode): FieldsKind {
  const site = bracesSiteOf(tree, node);
  if (site === 'legacy') {
    return node.isStruct ? 'shape' : 'structType';
  }
  return site === 'condition' && !node.isStruct ? 'shape' : 'structType';
}

/**
 * What the nearest site of `node` assigns it (decision 32). A shape declaration's body, an
 * `extends` operand and a bare part after a binder, an `infer`, a case or a shape's entry are
 * conditions; an `is` operand reads as before the migration; a `within`, `exactly` or `in` operand,
 * and braces anywhere else, are types. A site's kind reaches braces nested in its operand, type
 * arguments included, since a type argument is no site.
 */
export function bracesSiteOf(tree: SyntaxTree, node: FieldsNode): BracesSite {
  let held: SyntaxNode = node;
  for (let holder = parentOf(tree, held); holder !== undefined; holder = parentOf(tree, held)) {
    if (holder.kind === 'ShapeDeclaration') {
      return 'condition';
    }
    if (holder.kind === 'ConditionPart' && holder.operand === held) {
      return partSiteOf(tree, holder);
    }
    if (!passingKinds.has(holder.kind)) {
      return 'type';
    }
    held = holder;
  }
  return 'type';
}

/** Type nodes a site's kind passes through to the braces they hold. */
const passingKinds = new Set<SyntaxNode['kind']>([
  'MeetType',
  'UnionType',
  'ParenthesizedType',
  'NamedType',
  'OptionalType',
  'TupleType',
  'FunctionType',
  'ReferenceType',
  'DifferenceType',
  'IndexedType',
  'KeyofType',
]);

/** What `part`'s relation and site assign braces standing in its operand. */
function partSiteOf(tree: SyntaxTree, holder: ConditionPartNode): BracesSite {
  switch (holder.relation) {
    case 'is':
      return 'legacy';
    case 'extends':
      return 'condition';
    case undefined:
      return bareSiteOf(tree, holder);
    default:
      return 'type';
  }
}

/**
 * What a bare part's site makes of it: a condition after a binder, an `infer` variable, a case or a
 * new shape's entry, read by what its operand names; a type anywhere else, an entry's of a struct
 * type or of the old struct constraint.
 */
export function bareSiteOf(tree: SyntaxTree, part: ConditionPartNode): BracesSite {
  const condition = parentOf(tree, part);
  const site = condition === undefined ? undefined : parentOf(tree, condition);
  switch (site?.kind) {
    case 'TypeBinder':
    case 'TypeCase':
      return 'condition';
    case 'FieldEntry': {
      const braces = parentOf(tree, site);
      return braces?.kind === 'Fields' &&
        fieldsKindOf(tree, braces) === 'shape' &&
        bracesSiteOf(tree, braces) !== 'legacy'
        ? 'condition'
        : 'type';
    }
    default:
      return 'type';
  }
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

/** What `condition` writes after `is` or `extends`, each operand as written; none for neither. */
export function writtenBounds(condition: ConditionNode | undefined): readonly TypeNode[] {
  return partsOf(condition).flatMap((part) => (isBoundPart(part) ? [part.operand] : []));
}

/** Whether `part` is written after `is` or `extends`: its operand a bound, a trait or a shape. */
export function isBoundPart(part: ConditionPartNode): boolean {
  return part.relation === 'is' || part.relation === 'extends';
}
