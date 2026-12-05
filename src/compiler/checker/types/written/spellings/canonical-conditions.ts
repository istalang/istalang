/**
 * The canonical form of each condition a module writes (proposal 22, decision 23): the bare form
 * where one reads the same, else the keyword form, decided by what the names resolve to, so
 * formatting reads it as data through compiler/compile.
 *
 * - Only where a condition stands whole (`readsBareTypeWithin`) does a bare type read as `within`;
 *   at a nested position it reads by variance, so a keyword there stays.
 * - `extends` goes where its operand names traits and shapes alone, `within` where its operand
 *   names types alone; `in` and `exactly` have no bare form.
 * - `and` and `or` of bare parts write as `&` and `|`: the bare form reads a meet part by part, and
 *   a union subject meets `or` member by member, as it meets a union; but not in a shape `any`
 *   takes, whose entries give one type each.
 * - An `infer` variable keeps its keyword (decision 23's exception), so its bare parts gain one.
 * - A name naming nothing leaves its part as written: no rewrite is decided on a guess.
 */

import type { Bindings } from '../../../../binder/bindings.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { SyntaxTree } from '../../../../syntax/tree/index.ts';
import { nodesUnder, parentOf } from '../../../../syntax/tree/traversal.ts';
import {
  type CanonicalConditions,
  canonicalRelationOf,
} from '../../../../syntax/types/canonical-conditions.ts';
import {
  type ConditionNode,
  type ConditionPartNode,
  type ConditionRelation,
  inInferCondition,
  readsBareTypeWithin,
} from '../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import { isUnnamedType } from '../../../../syntax/types/nested-positions.ts';
import type { WrittenIn } from '../names/nested-conditions.ts';
import { type OperandKind, operandKindOf } from '../names/operand-kinds.ts';

/** Where the conditions of `tree`, module `module`'s, differ from their canonical form. */
export function canonicalConditionsIn(
  bindings: Bindings,
  module: ModuleId,
  tree: SyntaxTree,
): CanonicalConditions {
  const written: WrittenIn = { bindings, tree, module };
  const canonical = { relations: new Map(), joined: new Set() } satisfies CanonicalForms;
  for (const node of nodesUnder(tree, tree.root)) {
    if (node.kind === 'Condition') {
      addCanonicalForm(written, node, canonical);
    }
  }
  return canonical;
}

/** What `canonicalConditionsIn` gathers, as it gathers it. */
interface CanonicalForms {
  readonly relations: Map<ConditionPartNode, ConditionRelation | undefined>;
  readonly joined: Set<ConditionNode>;
}

/** Where `condition` differs from its canonical form, added to `canonical`. */
function addCanonicalForm(
  written: WrittenIn,
  condition: ConditionNode,
  { relations, joined }: CanonicalForms,
): void {
  const infer = inInferCondition(written.tree, condition);
  if (!(infer || readsBareTypeWithin(written.tree, condition))) {
    return;
  }
  for (const part of ownPartsOf(condition)) {
    const relation = infer ? inferRelation(written, part) : canonicalRelation(written, part);
    if (relation !== part.relation) {
      relations.set(part, relation);
    }
  }
  if (
    !(infer || inAnyOperand(written.tree, condition)) &&
    joinsBare(written, condition, relations)
  ) {
    joined.add(condition);
  }
}

/**
 * Whether `condition` is an entry of a shape an `any` takes, which must give one type (§8.3, Rule
 * 1): there `x: Int or String` is an error, and `|` would make it one type, so no form means the same.
 */
function inAnyOperand(tree: SyntaxTree, condition: ConditionNode): boolean {
  for (
    let holder = parentOf(tree, condition);
    holder !== undefined;
    holder = parentOf(tree, holder)
  ) {
    if (holder.kind === 'AnyType') {
      return true;
    }
  }
  return false;
}

/** `part`'s relation in canonical form where a bare type reads as `within`. */
function canonicalRelation(
  written: WrittenIn,
  part: ConditionPartNode,
): ConditionRelation | undefined {
  const { relation, operand } = part;
  if (relation === 'extends' && namesOnly(written, operand, isConditionKind, meetsAndUnions)) {
    return undefined;
  }
  if (
    relation === 'within' &&
    !isUnnamedType(operand) &&
    namesOnly(written, operand, isTypeKind, typeJoins)
  ) {
    return undefined;
  }
  return relation;
}

/** A bare part of an `infer` variable's condition with the keyword its bare form reads as. */
function inferRelation(written: WrittenIn, part: ConditionPartNode): ConditionRelation | undefined {
  const { relation, operand } = part;
  if (relation !== undefined || isUnnamedType(operand)) {
    return relation;
  }
  if (namesOnly(written, operand, isConditionKind, meetsAndUnions)) {
    return 'extends';
  }
  return namesOnly(written, operand, isTypeKind, typeJoins) ? 'within' : undefined;
}

/**
 * Whether every name `node` joins through `joins` is of a kind `accepts` takes; a name naming
 * nothing is none.
 */
function namesOnly(
  written: WrittenIn,
  node: TypeNode,
  accepts: (kind: OperandKind) => boolean,
  joins: ReadonlySet<TypeNode['kind']>,
): boolean {
  if (joins.has(node.kind)) {
    return joinedOf(node).every((each) => namesOnly(written, each, accepts, joins));
  }
  const kind = operandKindOf(written.bindings, written.tree, written.module, node);
  return kind !== undefined && accepts(kind);
}

/** What `extends` reads part by part: `&`, `|` and parentheses. */
const meetsAndUnions = new Set<TypeNode['kind']>(['MeetType', 'UnionType', 'ParenthesizedType']);

/** What a bare type is read through to tell it names no trait or shape, `?` included. */
const typeJoins = new Set<TypeNode['kind']>([...meetsAndUnions, 'OptionalType']);

function isConditionKind(kind: OperandKind): boolean {
  return kind !== 'type';
}

function isTypeKind(kind: OperandKind): boolean {
  return kind === 'type';
}

/** The types `node` joins, for a join's kind. */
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

/** The parts `condition`'s own alternatives write, a group's left to its own condition. */
function ownPartsOf(condition: ConditionNode): readonly ConditionPartNode[] {
  return condition.alternatives.flat().filter((term) => term.kind === 'ConditionPart');
}

/**
 * Whether `condition` joins terms, each a part written bare in canonical form whose names all
 * resolve, `_` none.
 */
function joinsBare(
  written: WrittenIn,
  condition: ConditionNode,
  relations: CanonicalConditions['relations'],
): boolean {
  const terms = condition.alternatives.flat();
  return (
    terms.length > 1 &&
    terms.every(
      (term) =>
        term.kind === 'ConditionPart' &&
        canonicalRelationOf(relations, term) === undefined &&
        !isUnnamedType(term.operand) &&
        namesOnly(written, term.operand, isAnyKind, typeJoins),
    )
  );
}

function isAnyKind(): boolean {
  return true;
}
