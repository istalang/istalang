/**
 * The one resolver of written conditions (proposal 22, Rule 2): a `ConditionNode` to a `Condition`
 * (types/conditions/condition/index.ts), wherever it is written, a type parameter's, an associated
 * type requirement's, an `infer` variable's, a shape entry's, a type `match` case's. No reader reads a condition's syntax
 * after this: a question about a declared bound asks the condition.
 *
 * - Today's spellings: `in U` is one member of `U`, `is A & B` a trait or a shape each, a field's
 *   bare type is exactly that type; `within` and `exactly` are what they say.
 * - Braces after `is`, and a case's bare `struct` braces, are a shape where `fieldsKindOf` says,
 *   the one rule deciding it. A case's other bare pattern is the type itself (`exactly`).
 * - Each trait's `Self` stands for the subject: a type parameter, an associated type of its trait's
 *   own `Self`; in a shape's entry the trait's own, as `any` takes it, since each field is its own
 *   type, applied where a field's type is judged.
 * - A member union naming one type rather than members to choose from bounds nothing: the error
 *   type, reported here (`namesOneType`). A mapped entry's key ranges over its union
 *   less the names its braces give fields of their own.
 * - One `[_]` entry at most, the others reported here.
 */

import type { ModuleId } from '../../../../../program/module-ids.ts';
import type { TypeBinder } from '../../../../../syntax/declarations/binders.ts';
import type { TraitDeclaration } from '../../../../../syntax/declarations/type-declarations.ts';
import { isMissingName } from '../../../../../syntax/tree/node.ts';
import { parentOf } from '../../../../../syntax/tree/traversal.ts';
import {
  type ConditionNode,
  type ConditionPartNode,
  type FieldsNode,
  fieldsKindOf,
} from '../../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../../syntax/types/index.ts';
import { inferTypesIn, type TypeCase } from '../../../../../syntax/types/type-matches.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import {
  conditionOf,
  eitherOf,
  shapeOf,
  unconstrained,
  withVariables,
} from '../../../../types/conditions/condition/index.ts';
import { namesOneType } from '../../../../types/fitting/member-arguments.ts';
import { resolveConstraint } from '../../../../types/traits/constraints/index.ts';
import { withoutKeys } from '../../../../types/traits/fields/struct-keys.ts';
import type {
  Condition,
  ConditionPart,
  ConditionStage,
  Shape,
} from '../../../../types/type/conditions/conditions.ts';
import { parameterType, type Type } from '../../../../types/type/index.ts';
import { errorType } from '../../../../types/type/primitives.ts';

/** How one condition is read: where it is written, and how its types resolve there. */
interface Reading {
  readonly checker: CheckerContext;
  readonly module: ModuleId;
  readonly stage: ConditionStage;
  /** What a trait's `Self` stands for in it. */
  readonly selfOf: (trait: TraitDeclaration) => Type;
  readonly resolve: (node: TypeNode) => Type;
  /** The union an `in` part names, as its site reads it. */
  readonly memberUnion: (operand: TypeNode) => Type;
}

/**
 * What `binder` is declared to meet, resolved in `module` to `stage`, its
 * types resolved as `resolve` says (where it is written, or in a pass binding a loop's key).
 */
export function resolveBinderCondition(
  checker: CheckerContext,
  module: ModuleId,
  binder: TypeBinder,
  {
    stage,
    resolve = (node) => checker.resolveType(module, node),
  }: { readonly stage: ConditionStage; readonly resolve?: ((node: TypeNode) => Type) | undefined },
): Condition {
  const subject = subjectOf(checker, module, binder);
  if (subject === undefined) {
    return unconstrained;
  }
  return resolveCondition(
    {
      checker,
      module,
      stage,
      selfOf: () => subject,
      resolve,
      memberUnion: (operand) =>
        memberUnionWritten({ checker, module, binder }, operand, resolve(operand)),
    },
    binder.condition,
  );
}

/**
 * What the case `node` of a type `match` matches, resolved in `module`: anything for `_`, else its
 * pattern's condition, finding each `infer` variable it writes (§4.6). A trait's `Self` is its own,
 * as in an entry: the subject is no binder.
 */
export function resolveCaseCondition(
  checker: CheckerContext,
  module: ModuleId,
  node: TypeCase,
): Condition {
  const { pattern } = node;
  if (pattern.kind === 'WildcardPattern') {
    return unconstrained;
  }
  const resolve = (operand: TypeNode) => checker.resolveType(module, operand);
  const condition = resolveCondition(
    { checker, module, stage: 'whole', selfOf: parameterType, resolve, memberUnion: resolve },
    pattern,
  );
  const variables = inferTypesIn(pattern).map(({ parameter }) => ({
    variable: parameter,
    name: parameter.name.text,
    condition: checker.conditionOf(parameter),
  }));
  return withVariables(condition, variables, checker.typeRules);
}

/** A shape entry's condition, resolved in `module`: each trait's `Self` its own. */
function resolveEntryCondition(reading: Reading, node: ConditionNode): Condition {
  return resolveCondition({ ...reading, selfOf: parameterType }, node);
}

function resolveCondition(reading: Reading, node: ConditionNode | undefined): Condition {
  if (node === undefined) {
    return unconstrained;
  }
  return eitherOf(
    node.alternatives.map((parts) =>
      conditionOf(
        parts.flatMap((part) => resolvePart(reading, part)),
        reading.checker.typeRules,
      ),
    ),
    reading.checker.typeRules,
  );
}

function resolvePart(reading: Reading, part: ConditionPartNode): readonly ConditionPart[] {
  const { checker, module, resolve } = reading;
  switch (part.relation) {
    case 'in':
      return [{ kind: 'memberOf', type: reading.memberUnion(part.operand) }];
    case 'within':
      return [{ kind: 'within', type: resolve(part.operand) }];

    case 'extends': {
      const shape = shapeWritten(checker, module, part.operand);
      if (shape !== undefined) {
        return reading.stage === 'whole'
          ? [{ kind: 'shape', shape: resolveShape(reading, shape) }]
          : [];
      }
      const bound = resolveConstraint(checker, module, part.operand, {
        keyword: 'is',
        selfOf: reading.selfOf,
        argumentType: resolve,
      });
      return bound === undefined ? [] : [{ kind: 'trait', bound }];
    }
    // `exactly`, or a bare part: a field's type, a case's pattern, or a shape where braces are one.
    default: {
      const shape =
        part.relation === undefined ? shapeWritten(checker, module, part.operand) : undefined;
      return shape === undefined
        ? [{ kind: 'exactly', type: resolve(part.operand) }]
        : [{ kind: 'shape', shape: resolveShape(reading, shape) }];
    }
  }
}

/** `node` as a shape where its site reads braces as one; undefined for anything else. */
function shapeWritten(
  checker: CheckerContext,
  module: ModuleId,
  node: TypeNode,
): FieldsNode | undefined {
  return node.kind === 'Fields' && fieldsKindOf(checker.inputs.treeOf(module), node) === 'shape'
    ? node
    : undefined;
}

function resolveShape(reading: Reading, node: FieldsNode): Shape {
  const { checker, module } = reading;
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

/**
 * What a trait's `Self` stands for in `binder`'s condition: the type parameter itself, or, an
 * associated type requirement's, that associated type of its trait's own `Self`; undefined for a
 * requirement no trait holds, which nothing reads.
 */
function subjectOf(
  checker: CheckerContext,
  module: ModuleId,
  binder: TypeBinder,
): Type | undefined {
  const tree = checker.inputs.treeOf(module);
  const requirement = parentOf(tree, binder);
  if (requirement?.kind !== 'RequiredAssociatedType') {
    return parameterType(binder);
  }
  const trait = parentOf(tree, requirement);
  return trait?.kind === 'TraitDeclaration'
    ? { kind: 'associated', of: parameterType(trait), name: binder.name.text }
    : undefined;
}

/** A binder whose condition is resolved, and the module it is written in. */
interface Written {
  readonly checker: CheckerContext;
  readonly module: ModuleId;
  readonly binder: TypeBinder;
}

/**
 * The union `binder`'s `in` part names, `operand` resolved to `union`: a mapped entry's key's, less
 * every name its braces give a field of their own; the error type where it names one type rather
 * than members to choose from (`namesOneType`), a mistake reported here but for a mapped key.
 */
function memberUnionWritten(
  { checker, module, binder }: Written,
  operand: TypeNode,
  union: Type,
): Type {
  const tree = checker.inputs.treeOf(module);
  const entry = parentOf(tree, binder);
  const holding = entry?.kind === 'MappedField' ? parentOf(tree, entry) : undefined;
  if (namesOneType(union, checker)) {
    if (entry?.kind !== 'MappedField') {
      const diagnostic = checkerDiagnostics.memberOfMemberParameter(operand.span, binder.name.text);
      checker.report(module, diagnostic);
    }
    return errorType;
  }
  if (holding?.kind !== 'Fields') {
    return union;
  }
  const named = holding.entries.flatMap((each) =>
    each.kind === 'FieldEntry' && each.field.kind === 'Identifier' ? [each.field.text] : [],
  );
  return withoutKeys(checker, union, named);
}
