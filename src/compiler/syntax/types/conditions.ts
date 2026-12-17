/**
 * Conditions and the fields braces list (§8.1, §4.6, §5.2): one node for what a subject must meet,
 * wherever it is written, and one node for braces or an indented block of fields, whatever they
 * stand for.
 *
 * - A condition is an `or` of `and`s of terms, each a part (a relation and its operand) or a
 *   parenthesized condition, kept as written so it prints back; the resolver distributes `and` over
 *   a group's `or`. A part written with no relation is bare, and its site reads it.
 * - Braces keep only whether `struct` was written. Whether they are a struct type or a shape is
 *   their site's to say (proposal 22, decision 32), so it is derived (`fieldsKindOf`), never
 *   stored: one parse serves every site, and the rule deciding it has this one home. A site
 *   assigns its kind, nested braces inherit it, and `struct` switches to a struct type. Its parent
 *   lookups are a few steps in the tree's memoized parent map.
 * - The peek `writtenMemberOf` serves only the readers a resolved condition can't: a field loop's
 *   key, resolved anew in each pass (constructs/loops/, `keyOwnerOfValue`, `memberParameterValue`);
 *   whether a declaration writes `in`, which variance and `standsForOneMember` ask while bounds
 *   resolve; and a span to report at (key-types.ts). Every other reader asks the resolver's
 *   condition.
 */

import type { TypeBinder } from '../declarations/binders.ts';
import type { Annotatable } from '../items.ts';
import { conditionRelations } from '../tokens/words/type-words.ts';
import type { SyntaxNode, SyntaxTree } from '../tree/index.ts';
import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import { parentOf } from '../tree/traversal.ts';
import type { TypeNode } from './index.ts';
import type { MappedField } from './structs.ts';

/** How a part relates its subject to its operand; a bare part has none written. */
export type ConditionRelation = (typeof conditionRelations)[number];

/** `or` of `and`s of terms: what a subject must meet. */
export interface ConditionNode extends NodeOf<'Condition'> {
  readonly alternatives: readonly (readonly ConditionTerm[])[];
}

/** What `and` joins: a part, or a parenthesized condition. */
export type ConditionTerm = ConditionPartNode | ConditionGroup;

/** `(A or B)` among an alternative's terms: a condition `and` joins whole (Rule 2). */
export interface ConditionGroup extends NodeOf<'ConditionGroup'> {
  readonly condition: ConditionNode;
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

/** `title: String`, `meta: { … }`, `[_]: Int`: what a field, or every other one, meets. */
export interface FieldEntry extends NodeOf<'FieldEntry'>, Annotatable {
  readonly field: EntryField;
  readonly condition: ConditionNode;
}

/** `[_]` among fields: every field the other entries don't name. */
export interface OtherFields extends NodeOf<'OtherFields'> {}

/** What an entry is about: one named field, or the others. */
type EntryField = Identifier | OtherFields;

/** The relation `part` stands with: the one written, or one a rewrite gives it. */
type RelationOf = (part: ConditionPartNode) => ConditionRelation | undefined;

/** The relation written. */
const writtenRelation: RelationOf = (part) => part.relation;

/** What braces stand for where they are written. */
type FieldsKind = 'structType' | 'shape';

/**
 * What a site makes what it holds: braces a struct type where a type stands, a shape where a
 * condition does; a trait may be named only where a condition does.
 */
export type Site = 'type' | 'condition';

/** Whether `node` is a struct type or a shape in `tree`, by its site (`siteOf`). */
export function fieldsKindOf(tree: SyntaxTree, node: FieldsNode): FieldsKind {
  return siteOf(tree, node) === 'condition' && !node.isStruct ? 'shape' : 'structType';
}

/** What the braces holding `entry` are; undefined where none hold it. */
export function entryBracesKindOf(tree: SyntaxTree, entry: FieldEntry): FieldsKind | undefined {
  const braces = parentOf(tree, entry);
  return braces?.kind === 'Fields' ? fieldsKindOf(tree, braces) : undefined;
}

/**
 * What the nearest site of `node`, braces or a type, assigns it (decision 32). A shape declaration's
 * body, an `extends` operand, an `any` one, and a bare part after a binder, an `infer`, a case or a
 * shape's entry are conditions; a `within`, `exactly` or `in` operand, and anywhere else, are types.
 * A site's kind reaches nodes nested in its operand, type arguments included, since a type argument
 * is no site; but for `any`'s, whose traits' arguments are the types its values meet them at
 * (§8.3), so `any(Holds<{ b: Int }>)` holds a struct type. Each part stands with `relationOf`'s
 * relation: the one written, or the one a rewrite prints.
 */
export function siteOf(
  tree: SyntaxTree,
  node: SyntaxNode,
  relationOf: RelationOf = writtenRelation,
): Site {
  const stop = climbPast(tree, node, passingKinds);
  if (stop === undefined) {
    return 'type';
  }
  const { site, held, passed } = stop;
  switch (site.kind) {
    case 'ShapeDeclaration':
      return 'condition';
    // `any` takes its operand as `extends` does (§8.3), its traits' arguments as types.
    case 'AnyType':
      return passed.some((each) => each.kind === 'NamedType') ? 'type' : 'condition';
    case 'ConditionPart':
      return site.operand === held ? partSiteOf(tree, site, relationOf(site)) : 'type';
    default:
      return 'type';
  }
}

/** Where a climb up from a node stops: the first holder it doesn't pass, holding `held`. */
interface ClimbStop {
  readonly site: SyntaxNode;
  readonly held: SyntaxNode;
  /** The holders passed on the way, innermost first. */
  readonly passed: readonly SyntaxNode[];
}

/**
 * The first holder of `node` whose kind `passes` lacks, climbing through the ones it has: the one
 * walk every site rule here asks, each judging only where it stops; undefined past the root.
 */
function climbPast(
  tree: SyntaxTree,
  node: SyntaxNode,
  passes: ReadonlySet<SyntaxNode['kind']>,
): ClimbStop | undefined {
  const passed: SyntaxNode[] = [];
  let held = node;
  for (let holder = parentOf(tree, held); holder !== undefined; holder = parentOf(tree, held)) {
    if (!passes.has(holder.kind)) {
      return { site: holder, held, passed };
    }
    passed.push(holder);
    held = holder;
  }
  return undefined;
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
  'WordedType',
  'DifferenceType',
  'IndexedType',
  'KeyofType',
]);

/** What `relation` and `holder`'s site assign braces standing in its operand. */
function partSiteOf(
  tree: SyntaxTree,
  holder: ConditionPartNode,
  relation: ConditionRelation | undefined,
): Site {
  switch (relation) {
    case 'extends':
      return 'condition';
    case undefined:
      return bareReadingOf(tree, holder) === 'type' ? 'type' : 'condition';
    default:
      return 'type';
  }
}

/**
 * How a bare type standing in `node` reads at its site (Rule 3), the one home of that rule for the
 * checker and for canonical spelling alike: `within`, where a condition stands whole (after a
 * binder or an `infer` variable, in a head's `implements` or `extends` clause, as a case's pattern,
 * as a shape's entry), the subject within it and a trait or a shape read as `extends`; `byVariance` at a nested position (a keyword type, a
 * struct type's entry inside a condition), the type there compared by its position's variance;
 * `type` anywhere else, a struct type's entry's, the type itself.
 */
export function bareReadingOf(
  tree: SyntaxTree,
  node: ConditionPartNode | ConditionNode,
): 'within' | 'byVariance' | 'type' {
  const site = conditionSiteOf(tree, node);
  switch (site?.kind) {
    case 'TypeBinder':
    case 'TypeCase':
    case 'StructDeclaration':
    case 'SharedStructDeclaration':
    case 'ExternStructDeclaration':
    case 'EnumDeclaration':
    case 'TraitDeclaration':
    case 'ShapeDeclaration':
      return 'within';
    case 'ConditionType':
      return 'byVariance';
    case 'FieldEntry':
      if (entryBracesKindOf(tree, site) === 'shape') {
        return 'within';
      }
      return atNestedPosition(tree, site.condition) ? 'byVariance' : 'type';
    default:
      return 'type';
  }
}

/** Whether `node` stands in an `infer` variable's condition (`infer V within Int`). */
export function inInferCondition(
  tree: SyntaxTree,
  node: ConditionPartNode | ConditionNode,
): boolean {
  const site = conditionSiteOf(tree, node);
  return site?.kind === 'TypeBinder' && isInferVariable(tree, site);
}

/** Whether `binder` is an `infer` variable's. */
function isInferVariable(tree: SyntaxTree, binder: TypeBinder): boolean {
  return parentOf(tree, binder)?.kind === 'InferType';
}

/**
 * The relations the condition of `holder`, a binder or a part, may start with: `exactly` everywhere
 * but a type parameter's or an associated type's own condition, where it would make the binder a
 * second name (§8.5); an `infer` variable's tests identity.
 */
export function relationsAt(
  tree: SyntaxTree,
  holder: TypeBinder | ConditionPartNode,
): readonly ConditionRelation[] {
  const site = holder.kind === 'TypeBinder' ? holder : conditionSiteOf(tree, holder);
  return site?.kind === 'TypeBinder' && !isInferVariable(tree, site)
    ? conditionRelations.filter((relation) => relation !== 'exactly')
    : conditionRelations;
}

/**
 * Whether `condition` is an entry of a shape an `any` takes (§8.3, Rule 1), nested shapes included:
 * each such entry gives one type, so its `or` and `and` are no union's or meet's.
 */
export function inAnyShapeEntry(tree: SyntaxTree, condition: ConditionNode): boolean {
  return climbPast(tree, condition, conditionPassingKinds)?.site.kind === 'AnyType';
}

/** The node holding the whole condition `node` stands in, past any groups around it. */
function conditionSiteOf(
  tree: SyntaxTree,
  node: ConditionPartNode | ConditionNode,
): SyntaxNode | undefined {
  return climbPast(tree, node, groupingKinds)?.site;
}

/** What a part or a condition passes through to the whole condition holding it. */
const groupingKinds = new Set<SyntaxNode['kind']>(['Condition', 'ConditionGroup']);

/**
 * Every part `condition` holds, in the order written, alternatives and groups flattened; none for
 * no condition. For walks over every operand only: what a condition means reads its alternatives
 * apart.
 */
export function partsOf(condition: ConditionNode | undefined): readonly ConditionPartNode[] {
  return (
    condition?.alternatives
      .flat()
      .flatMap((term) => (term.kind === 'ConditionGroup' ? partsOf(term.condition) : [term])) ?? []
  );
}

/** The operand of `condition` when it is one bare part, as a field's or a case's type is. */
export function bareOperandOf(condition: ConditionNode): TypeNode | undefined {
  const [[only, ...others] = [], ...alternatives] = condition.alternatives;
  return only?.kind === 'ConditionPart' &&
    only.relation === undefined &&
    others.length === 0 &&
    alternatives.length === 0
    ? only.operand
    : undefined;
}

/** The union `binder` ranges over, `in U`; undefined for a binder with none. */
export function writtenMemberOf(binder: TypeBinder): TypeNode | undefined {
  return partsOf(binder.condition).find((part) => part.relation === 'in')?.operand;
}

/**
 * Whether `node` stands at a nested position of a condition (proposal 22, Rules 3, 5 and 7): a type
 * argument, a tuple's item, a function type's parameter or result, or a struct type's entry, inside
 * a binder's condition, a case's pattern or a shape's body. There a condition may stand for the type
 * at that position, where elsewhere only a type does. `any(…)` is a type, so its operand holds none.
 */
export function atNestedPosition(tree: SyntaxTree, node: SyntaxNode): boolean {
  const holder = parentOf(tree, node);
  if (holder === undefined || !holdsPosition(tree, holder, node)) {
    return false;
  }
  return standsInCondition(tree, holder.kind === 'FieldEntry' ? parentOf(tree, holder) : holder);
}

/**
 * Whether `holder` holds `node` at a position of its own (the kinds `atNestedPosition` names); a
 * shape's entry is a condition of its own, no position.
 */
function holdsPosition(tree: SyntaxTree, holder: SyntaxNode, node: SyntaxNode): boolean {
  switch (holder.kind) {
    case 'NamedType':
      return holder.typeArguments.some((each) => each === node);
    case 'TupleType':
      return holder.elements.some((each) => each === node);
    case 'FunctionType':
      return holder.returnType === node || holder.parameters.some((each) => each === node);
    case 'FieldEntry':
      return holder.condition === node && entryBracesKindOf(tree, holder) === 'structType';
    default:
      return false;
  }
}

/**
 * Whether `node` is part of a condition's operand: inside a binder's condition, a case's pattern or a
 * shape's body, through types, braces and conditions only.
 */
function standsInCondition(tree: SyntaxTree, node: SyntaxNode | undefined): boolean {
  const stop = node && climbPast(tree, node, conditionPassingKinds);
  if (stop === undefined) {
    return false;
  }
  const { site, held } = stop;
  switch (site.kind) {
    case 'TypeBinder':
      return site.condition === held;
    case 'TypeCase':
      return site.pattern === held;
    default:
      return site.kind === 'ShapeDeclaration';
  }
}

/** What a condition's operand passes through to a nested position: types, braces and conditions. */
const conditionPassingKinds = new Set<SyntaxNode['kind']>([
  ...passingKinds,
  'Fields',
  'FieldEntry',
  'Condition',
  'ConditionGroup',
  'ConditionPart',
  'ConditionType',
]);
