/**
 * Reading a written condition (proposal 22, Rules 2 and 3): a `ConditionNode` to a `Condition`,
 * wherever it is written, the site's own reading given by its `Reading` (resolve.ts).
 *
 * - Each keyword takes its kind of operand: `in U` one member of `U`; `within` and `exactly` a type,
 *   a trait or a shape reported; `extends` a trait, a shape, named or braces, or a struct type's
 *   shape (struct-shapes.ts), its `&` joining and its `|` giving either, another type reported.
 * - A bare part where a condition stands reads by what it names (`operandKindOf`): a trait or a
 *   shape as `extends`, a type as `within`, a join part by part but one of types alone as the one
 *   type it writes. Elsewhere (a case's top, the old struct constraint's entries) it is the type
 *   itself, `exactly`, or a shape where braces are one, until the migration flips them.
 * - The old `is` is a trait, or a struct constraint where braces are one (`fieldsKindOf`).
 * - Each alternative finds the variables its site says it writes, and binds only those (Q186).
 * - `in` and `exactly` take no `or`, and a condition no type with values meets is reported, once,
 *   where it is resolved whole, but in an old spelling, which keeps its meaning.
 * - In a shape's entry each trait's `Self` is its own, as `any` takes it, since each field is its
 *   own type; one `[_]` entry at most, and no mapped one, the others reported here.
 */

import { unreachable } from '../../../../../../foundation/structures/unreachable.ts';
import type { ModuleId } from '../../../../../program/module-ids.ts';
import { isMissingName } from '../../../../../syntax/tree/node.ts';
import {
  bareSiteOf,
  type ConditionNode,
  type ConditionPartNode,
  type FieldsNode,
  fieldsKindOf,
  partsOf,
} from '../../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../../syntax/types/index.ts';
import { namedTypeText, unparenthesizedType } from '../../../../../syntax/types/readings.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import {
  conditionOf,
  eitherOf,
  shapeConditionsMapped,
  shapeOf,
  substituteCondition,
  unconstrained,
} from '../../../../types/conditions/condition/index.ts';
import { substitutionFor } from '../../../../types/parts/substitution.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { resolveConstraint } from '../../../../types/traits/constraints/index.ts';
import type {
  Condition,
  ConditionPart,
  ConditionStage,
  Shape,
} from '../../../../types/type/conditions/conditions.ts';
import { parameterType, type Type } from '../../../../types/type/index.ts';
import type { Trait } from '../../../../types/type/traits/trait.ts';
import { namedPathOf } from '../../../../types/written/names/named-paths.ts';
import {
  namedOperandOf,
  type OperandKind,
  operandKindOf,
} from '../../../../types/written/names/operand-kinds.ts';
import { typeArgumentsFor } from '../../../../types/written/type-arguments.ts';
import { isUninhabited } from './emptiness.ts';
import { structShapeOf } from './struct-shapes.ts';

/** How one condition is read: where it is written, and how its types resolve there. */
export interface Reading {
  readonly checker: CheckerContext;
  readonly module: ModuleId;
  readonly stage: ConditionStage;
  /** What a trait's `Self` stands for in it. */
  readonly selfOf: (trait: Trait) => Type;
  readonly resolve: (node: TypeNode) => Type;
  /** The union an `in` part names, as its site reads it. */
  readonly memberUnion: (operand: TypeNode) => Type;
  /** The variables an alternative of `parts` finds, as `variable` parts. */
  readonly variablesOf: (parts: readonly ConditionPartNode[]) => readonly ConditionPart[];
  /**
   * Whether a condition no type meets is reported: everywhere but a mapped entry's key, whose empty
   * union maps no field (§3).
   */
  readonly reportsEmpty: boolean;
}

/** No variables: what every site but a type `match`'s case finds. */
export const noVariables: Reading['variablesOf'] = () => [];

/** A shape entry's condition, resolved in `module`: each trait's `Self` its own. */
function resolveEntryCondition(reading: Reading, node: ConditionNode): Condition {
  return resolveCondition({ ...reading, selfOf: parameterType, variablesOf: noVariables }, node);
}

export function resolveCondition(reading: Reading, node: ConditionNode | undefined): Condition {
  if (node === undefined) {
    return unconstrained;
  }
  const { checker, module } = reading;
  const rules = checker.typeRules;
  refuseOneTypeAlternatives(reading, node);
  const condition = eitherOf(
    node.alternatives.map((parts) =>
      conditionOf(
        [...parts.flatMap((part) => resolvePart(reading, part)), ...reading.variablesOf(parts)],
        rules,
      ),
    ),
    rules,
  );
  if (
    reading.stage === 'whole' &&
    reading.reportsEmpty &&
    !isWrittenOld(reading, node) &&
    isUninhabited(condition, rules)
  ) {
    checker.report(module, checkerDiagnostics.uninhabitedCondition(node.span));
  }
  return condition;
}

/**
 * Whether `node` is written in an old spelling, an `is` or a case's bare top, which keeps what it
 * meant, with no emptiness report, until the old spellings are removed.
 */
function isWrittenOld(reading: Reading, node: ConditionNode): boolean {
  const tree = reading.checker.inputs.treeOf(reading.module);
  return partsOf(node).some(
    (part) =>
      part.relation === 'is' ||
      (part.relation === undefined && bareSiteOf(tree, part) === 'legacy'),
  );
}

/** Reports `in` and `exactly` beside `or`, each standing for one type (Rule 2). */
function refuseOneTypeAlternatives(reading: Reading, node: ConditionNode): void {
  const oneType = partsOf(node).find(
    (part) => part.relation === 'in' || part.relation === 'exactly',
  );
  if (node.alternatives.length > 1 && oneType?.relation !== undefined) {
    const diagnostic = checkerDiagnostics.alternativeOfOneType(oneType.span, oneType.relation);
    reading.checker.report(reading.module, diagnostic);
  }
}

function resolvePart(reading: Reading, part: ConditionPartNode): readonly ConditionPart[] {
  const { resolve } = reading;
  switch (part.relation) {
    case 'in':
      return [{ kind: 'memberOf', type: reading.memberUnion(part.operand) }];
    case 'within':
    case 'exactly':
      return takesType(reading, part.relation, part.operand)
        ? [{ kind: part.relation, type: resolve(part.operand) }]
        : [];
    case 'is':
      return isBound(reading, part.operand);
    case 'extends':
      return [{ kind: 'condition', condition: extendsCondition(reading, part.operand, false) }];
    default:
      return bareSiteOf(reading.checker.inputs.treeOf(reading.module), part) === 'condition'
        ? [{ kind: 'condition', condition: bareCondition(reading, part.operand) }]
        : exactBare(reading, part.operand);
  }
}

/**
 * The old `is` operand: a trait, or a struct constraint where braces are one (`fieldsKindOf`).
 * Removed with the old spellings.
 */
function isBound(reading: Reading, operand: TypeNode): readonly ConditionPart[] {
  const shape = shapeWritten(reading, operand);
  if (shape !== undefined) {
    return reading.stage === 'whole'
      ? [{ kind: 'shape', shape: resolveShape(reading, shape) }]
      : [];
  }
  return traitBound(reading, operand, 'is');
}

/** A bare part where no condition stands: a type exactly, or a shape where braces are one. */
function exactBare(reading: Reading, operand: TypeNode): readonly ConditionPart[] {
  const shape = shapeWritten(reading, operand);
  return shape === undefined
    ? [{ kind: 'exactly', type: reading.resolve(operand) }]
    : [{ kind: 'shape', shape: resolveShape(reading, shape) }];
}

/**
 * A bare operand where a condition stands, read by what it names (Rule 3): a trait or a shape as
 * `extends` reads it, a type as `within`. `&` and `|` read part by part, but a join of types alone
 * is one type, the subject within it.
 */
function bareCondition(reading: Reading, node: TypeNode): Condition {
  const rules = reading.checker.typeRules;
  if (!namesCondition(reading, node)) {
    return conditionOf([{ kind: 'within', type: reading.resolve(node) }], rules);
  }
  const inner = unparenthesizedType(node);
  switch (inner.kind) {
    case 'MeetType':
      return joined(
        reading,
        inner.parts.map((part) => bareCondition(reading, part)),
      );
    case 'UnionType':
      return eitherOf(
        inner.members.map((member) => bareCondition(reading, member)),
        rules,
      );
    default:
      return extendsCondition(reading, inner, false);
  }
}

/** Whether some part of `node`, through `&` and `|`, names a trait or a shape. */
function namesCondition(reading: Reading, node: TypeNode): boolean {
  const inner = unparenthesizedType(node);
  switch (inner.kind) {
    case 'MeetType':
      return inner.parts.some((part) => namesCondition(reading, part));
    case 'UnionType':
      return inner.members.some((member) => namesCondition(reading, member));
    default: {
      const kind = kindOf(reading, inner);
      return kind === 'trait' || kind === 'shape';
    }
  }
}

/**
 * `extends`'s operand (Rule 3): `&` joins its parts, `|` gives either; each part a trait, a shape,
 * or a struct type's shape; another type is reported, `inUnion` naming the alternative it may be.
 */
function extendsCondition(reading: Reading, node: TypeNode, inUnion: boolean): Condition {
  const rules = reading.checker.typeRules;
  const inner = unparenthesizedType(node);
  switch (inner.kind) {
    case 'MeetType':
      return joined(
        reading,
        inner.parts.map((part) => extendsCondition(reading, part, inUnion)),
      );
    case 'UnionType':
      return eitherOf(
        inner.members.map((member) => extendsCondition(reading, member, true)),
        rules,
      );
    default:
      return conditionOf(extendsPart(reading, inner, inUnion), rules);
  }
}

function extendsPart(reading: Reading, node: TypeNode, inUnion: boolean): readonly ConditionPart[] {
  switch (kindOf(reading, node)) {
    case 'trait':
      return traitBound(reading, node, 'extends');
    case 'shape':
      return reading.stage === 'whole' ? [{ kind: 'shape', shape: shapeNamed(reading, node) }] : [];
    case 'type':
      return reading.stage === 'whole' ? structShapePart(reading, node, inUnion) : [];
    default:
      // A name naming nothing was reported where it is written.
      return [];
  }
}

/** The shape of the struct type `node` writes; another type reported. */
function structShapePart(
  reading: Reading,
  node: TypeNode,
  inUnion: boolean,
): readonly ConditionPart[] {
  const { checker, module } = reading;
  const type = reading.resolve(node);
  if (type.kind === 'error') {
    return [];
  }
  const shape = structShapeOf(checker, module, type);
  if (typeof shape === 'object') {
    return [{ kind: 'shape', shape }];
  }
  const text = typeText(type);
  checker.report(
    module,
    shape === 'handle'
      ? checkerDiagnostics.fieldsOfHandle(node.span, text)
      : checkerDiagnostics.notExtendable(node.span, text, inUnion),
  );
  return [];
}

/** Whether `operand` of `within` or `exactly` is a type, as each takes; reported where it isn't. */
function takesType(reading: Reading, relation: string, operand: TypeNode): boolean {
  const kind = kindOf(reading, operand);
  if (kind === 'trait' || kind === 'shape') {
    const text = operand.kind === 'NamedType' ? namedTypeText(operand) : relation;
    reading.checker.report(
      reading.module,
      checkerDiagnostics.conditionAsType(operand.span, relation, text, kind),
    );
    return false;
  }
  return true;
}

function kindOf(reading: Reading, node: TypeNode): OperandKind | undefined {
  const { checker, module } = reading;
  return operandKindOf(checker.bindings, checker.inputs.treeOf(module), module, node);
}

function traitBound(
  reading: Reading,
  operand: TypeNode,
  keyword: 'is' | 'extends',
): readonly ConditionPart[] {
  const { checker, module, resolve } = reading;
  const bound = resolveConstraint(checker, module, operand, {
    keyword,
    selfOf: reading.selfOf,
    argumentType: resolve,
  });
  return bound === undefined ? [] : [{ kind: 'trait', bound }];
}

/** `conditions` joined by `and`. */
function joined(reading: Reading, conditions: readonly Condition[]): Condition {
  return conditionOf(
    conditions.map((condition) => ({ kind: 'condition', condition })),
    reading.checker.typeRules,
  );
}

/**
 * The shape `node` names, its declaration's with the type arguments `node` writes; the error
 * type's fields where they don't fit.
 */
function shapeNamed(reading: Reading, node: TypeNode): Shape {
  const { checker, module } = reading;
  const fields = shapeWritten(reading, node);
  if (fields !== undefined) {
    return resolveShape(reading, fields);
  }
  const named = unparenthesizedType(node);
  const operand =
    named.kind === 'NamedType'
      ? namedOperandOf(namedPathOf(checker.bindings, module, named))
      : undefined;
  if (named.kind !== 'NamedType' || operand?.kind !== 'shape') {
    return unreachable('A shape operand is braces or a name of a shape.');
  }
  const { declaration } = operand;
  const typeArguments = typeArgumentsFor(
    { checker, module },
    {
      at: named.span,
      declaration,
      types: named.typeArguments.map(reading.resolve),
      nodes: named.typeArguments,
    },
  );
  const declared = checker.declaredShapeOf(declaration);
  if (typeArguments === undefined) {
    return declared;
  }
  const rules = checker.typeRules;
  const substitution = substitutionFor(declaration.typeParameters, typeArguments);
  return shapeConditionsMapped(
    declared,
    (condition) => substituteCondition(condition, substitution, rules),
    rules,
  );
}

/** `node` as a shape where its site reads braces as one; undefined for anything else. */
function shapeWritten(reading: Reading, node: TypeNode): FieldsNode | undefined {
  const tree = reading.checker.inputs.treeOf(reading.module);
  return node.kind === 'Fields' && fieldsKindOf(tree, node) === 'shape' ? node : undefined;
}

export function resolveShape(reading: Reading, node: FieldsNode): Shape {
  const { checker, module } = reading;
  for (const mapped of node.entries.filter((entry) => entry.kind === 'MappedField')) {
    checker.report(module, checkerDiagnostics.mappedEntryInShape(mapped.span));
  }
  const entries = node.entries.filter((entry) => entry.kind === 'FieldEntry');
  const others = entries.filter((entry) => entry.field.kind === 'OtherFields');
  for (const extra of others.slice(1)) {
    checker.report(module, checkerDiagnostics.severalOtherFields(extra.field.span));
  }
  const named = entries.flatMap((entry) =>
    entry.field.kind === 'Identifier' && !isMissingName(entry.field)
      ? [{ field: entry.field.text, condition: resolveEntryCondition(reading, entry.condition) }]
      : [],
  );
  const [other] = others;
  return shapeOf(
    named,
    other === undefined ? undefined : resolveEntryCondition(reading, other.condition),
    checker.typeRules,
  );
}
