/**
 * The canonical form of each condition a module writes (proposal 22, decision 23): the bare form
 * where one reads the same, else the keyword form, decided by what the names resolve to, so
 * formatting reads it as data through compiler/compile. Whether two forms read the same is decided
 * by the rules the checker reads them by, never a copy: where a bare type reads as `within`
 * (`bareReadingOf`) and what a join's names name (`namedKindsOf`, through the joins each reader
 * takes apart).
 *
 * - `extends` goes where its operand names traits and shapes alone, `within` where its operand
 *   names types alone, and only where a bare type reads as `within`; at a nested position a keyword
 *   stays. `in` and `exactly` have no bare form.
 * - `and` and `or` of bare terms (parts, and groups of them) write as `&` and `|`: the bare form reads a meet part by part, and
 *   a union subject meets `or` member by member, as it meets a union; but not in a shape `any`
 *   takes, whose entries give one type each (`inAnyShapeEntry`).
 * - An `infer` variable keeps its keyword (decision 23's exception), so its bare parts gain one.
 * - A name naming nothing leaves its part as written: no rewrite is decided on a guess.
 */

import type { Bindings } from '../../../../binder/bindings.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { SyntaxTree } from '../../../../syntax/tree/index.ts';
import { nodesUnder } from '../../../../syntax/tree/traversal.ts';
import {
  type CanonicalConditions,
  canonicalRelationOf,
} from '../../../../syntax/types/canonical-conditions.ts';
import {
  bareReadingOf,
  type ConditionNode,
  type ConditionPartNode,
  type ConditionRelation,
  inAnyShapeEntry,
  inInferCondition,
} from '../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import { isUnnamedType } from '../../../../syntax/types/nested-positions.ts';
import { bareJoins, boundJoins, namedKindsOf, type OperandKind } from '../names/operand-kinds.ts';
import type { WrittenIn } from '../names/written-in.ts';

/** Where the conditions of `tree`, module `module`'s, differ from their canonical form. */
export function canonicalConditionsIn(
  bindings: Bindings,
  module: ModuleId,
  tree: SyntaxTree,
): CanonicalConditions {
  const written: WrittenIn = { bindings, tree, module };
  const canonical = {
    relations: new Map(),
    joined: new Set(),
    bare: new Set(),
  } satisfies CanonicalForms;
  // A group's condition is decided before the one holding it, which joins only bare groups.
  for (const node of nodesUnder(tree, tree.root).toReversed()) {
    if (node.kind === 'Condition' && bareReadingOf(tree, node) === 'within') {
      addCanonicalForm(written, node, canonical);
    }
  }
  return { relations: canonical.relations, joined: canonical.joined };
}

/** What `canonicalConditionsIn` gathers, as it gathers it. */
interface CanonicalForms {
  readonly relations: Map<ConditionPartNode, ConditionRelation | 'bare'>;
  readonly joined: Set<ConditionNode>;
  /** The conditions every term of which is bare in canonical form, a group's whole condition too. */
  readonly bare: Set<ConditionNode>;
}

/** Where `condition`, standing where a bare type reads as `within`, differs from its canonical form. */
function addCanonicalForm(
  written: WrittenIn,
  condition: ConditionNode,
  { relations, joined, bare }: CanonicalForms,
): void {
  const infer = inInferCondition(written.tree, condition);
  for (const term of condition.alternatives.flat()) {
    if (term.kind === 'ConditionPart') {
      const relation = infer ? inferRelation(written, term) : canonicalRelation(written, term);
      if (relation !== (term.relation ?? 'bare')) {
        relations.set(term, relation);
      }
    }
  }
  if (
    !(infer || inAnyShapeEntry(written.tree, condition)) &&
    termsBare(written, condition, relations, bare)
  ) {
    bare.add(condition);
    if (condition.alternatives.flat().length > 1) {
      joined.add(condition);
    }
  }
}

/** `part`'s relation in canonical form. */
function canonicalRelation(
  written: WrittenIn,
  part: ConditionPartNode,
): ConditionRelation | 'bare' {
  const { relation = 'bare', operand } = part;
  const namesOnly = (accepts: (kind: OperandKind) => boolean) =>
    namesOnlyOf(written, operand, relation === 'extends' ? boundJoins : bareJoins, accepts);
  const goes =
    (relation === 'extends' && namesOnly(isConditionKind)) ||
    (relation === 'within' && !isUnnamedType(operand) && namesOnly(isTypeKind));
  return goes ? 'bare' : relation;
}

/** A part of an `infer` variable's condition with the keyword its bare form reads as. */
function inferRelation(written: WrittenIn, part: ConditionPartNode): ConditionRelation | 'bare' {
  const { relation, operand } = part;
  if (relation !== undefined) {
    return relation;
  }
  if (!isUnnamedType(operand)) {
    if (namesOnlyOf(written, operand, boundJoins, isConditionKind)) {
      return 'extends';
    }
    if (namesOnlyOf(written, operand, bareJoins, isTypeKind)) {
      return 'within';
    }
  }
  return 'bare';
}

/** Whether every name `node` holds through `joins` names a kind `accepts` takes; nothing is none. */
function namesOnlyOf(
  written: WrittenIn,
  node: TypeNode,
  joins: ReadonlySet<TypeNode['kind']>,
  accepts: (kind: OperandKind) => boolean,
): boolean {
  return namedKindsOf(written, node, joins).every((kind) => kind !== undefined && accepts(kind));
}

function isConditionKind(kind: OperandKind): boolean {
  return kind !== 'type';
}

function isTypeKind(kind: OperandKind): boolean {
  return kind === 'type';
}

function isAnyKind(): boolean {
  return true;
}

/**
 * Whether every term of `condition` is bare in canonical form: a part whose names all resolve, `_`
 * none, or a group whose condition is.
 */
function termsBare(
  written: WrittenIn,
  condition: ConditionNode,
  relations: CanonicalConditions['relations'],
  bare: ReadonlySet<ConditionNode>,
): boolean {
  return condition.alternatives
    .flat()
    .every((term) =>
      term.kind === 'ConditionGroup'
        ? bare.has(term.condition)
        : canonicalRelationOf(relations, term) === undefined &&
          !isUnnamedType(term.operand) &&
          namesOnlyOf(written, term.operand, bareJoins, isAnyKind),
    );
}
