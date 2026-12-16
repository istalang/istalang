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
 * - An `infer` variable keeps its keyword (decision 23's exception), so its bare parts gain one;
 *   alternatives holding one keep `and` and `or`, which a meet's and a union's members read otherwise.
 * - A name naming nothing leaves its part as written: no rewrite is decided on a guess.
 */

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
import { inferTypesIn } from '../../../../syntax/types/type-matches.ts';
import { bareJoins, boundJoins, namedKindsOf, type OperandKind } from '../names/operand-kinds.ts';
import type { WrittenIn } from '../names/written-in.ts';

/** Where the conditions of `written`'s tree differ from their canonical form. */
export function canonicalConditionsIn(written: WrittenIn): CanonicalConditions {
  const { tree } = written;
  const conditions = nodesUnder(tree, tree.root).filter(
    (node): node is ConditionNode =>
      node.kind === 'Condition' && bareReadingOf(tree, node) === 'within',
  );
  const relations = new Map(
    conditions.flatMap((condition) => changedRelations(written, condition)),
  );
  const joined = new Set(
    conditions.filter(
      (condition) =>
        condition.alternatives.flat().length > 1 && termsBare(written, condition, relations),
    ),
  );
  return { relations, joined };
}

/** The parts of `condition` whose canonical relation isn't the one written, with that relation. */
function changedRelations(
  written: WrittenIn,
  condition: ConditionNode,
): readonly [ConditionPartNode, ConditionRelation | 'bare'][] {
  const infer = inInferCondition(written.tree, condition);
  return condition.alternatives.flat().flatMap((term) => {
    if (term.kind !== 'ConditionPart') {
      return [];
    }
    const relation = infer ? inferRelation(written, term) : canonicalRelation(written, term);
    return relation === (term.relation ?? 'bare') ? [] : [[term, relation] as const];
  });
}

/** `part`'s relation in canonical form: bare where the bare form reads as the keyword written. */
function canonicalRelation(
  written: WrittenIn,
  part: ConditionPartNode,
): ConditionRelation | 'bare' {
  const { relation = 'bare', operand } = part;
  return (relation === 'extends' || relation === 'within') &&
    readsBareAs(written, operand, relation)
    ? 'bare'
    : relation;
}

/** A part of an `infer` variable's condition with the keyword its bare form reads as. */
function inferRelation(written: WrittenIn, part: ConditionPartNode): ConditionRelation | 'bare' {
  const { relation, operand } = part;
  return (
    relation ?? bareKeywords.find((keyword) => readsBareAs(written, operand, keyword)) ?? 'bare'
  );
}

const bareKeywords = ['extends', 'within'] as const;

/**
 * Whether `operand` written bare reads as `keyword`: `extends` where it names only traits and
 * shapes, `within` where only types; never `_`.
 */
function readsBareAs(
  written: WrittenIn,
  operand: TypeNode,
  keyword: (typeof bareKeywords)[number],
): boolean {
  return (
    !isUnnamedType(operand) &&
    (keyword === 'extends'
      ? namesOnlyOf(written, operand, boundJoins, (kind) => kind !== 'type')
      : namesOnlyOf(written, operand, bareJoins, (kind) => kind === 'type'))
  );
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

function isAnyKind(): boolean {
  return true;
}

/**
 * Whether every term of `condition` is bare in canonical form, so its `and` and `or` may write as `&`
 * and `|`: a part whose names all resolve, `_` none, or a group whose condition is. Never in an
 * `infer` variable's condition, which keeps its keywords, nor in a shape `any` takes, nor where a
 * term holds an `infer` variable: `or` alternatives each bind its names (§4.6), which a union's
 * members holding variables don't.
 */
function termsBare(
  written: WrittenIn,
  condition: ConditionNode,
  relations: CanonicalConditions['relations'],
): boolean {
  if (
    inInferCondition(written.tree, condition) ||
    inAnyShapeEntry(written.tree, condition) ||
    inferTypesIn(condition).length > 0
  ) {
    return false;
  }
  return condition.alternatives
    .flat()
    .every((term) =>
      term.kind === 'ConditionGroup'
        ? termsBare(written, term.condition, relations)
        : canonicalRelationOf(relations, term) === undefined &&
          !isUnnamedType(term.operand) &&
          namesOnlyOf(written, term.operand, bareJoins, isAnyKind),
    );
}
