/**
 * The one resolver of written conditions (proposal 22, Rule 2): a `ConditionNode` to a `Condition`
 * (types/conditions/condition.ts), wherever it is written, a type parameter's, an associated type
 * requirement's, an `infer` variable's, a shape entry's. No reader reads a condition's syntax after
 * this: a question about a declared bound asks the condition.
 *
 * - Today's spellings: `in U` is one member of `U`, `is A & B` a trait or a shape each, a field's
 *   bare type is exactly that type; `within` and `exactly` are what they say.
 * - Braces after `is` are a shape where `fieldsKindOf` says, the one rule deciding it.
 * - Each trait's `Self` stands for the subject: a type parameter, an associated type of its trait's
 *   own `Self`; in a shape's entry the trait's own, as `any` takes it, since each field is its own
 *   type, applied where a field's type is judged.
 * - A member union naming one type rather than members to choose from bounds nothing: the error
 *   type, reported where it is written (`namesOneType`). A mapped entry's key ranges over its union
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
import type { CheckerContext } from '../../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import {
  conditionOf,
  eitherOf,
  shapeOf,
  unconstrained,
} from '../../../../types/conditions/condition.ts';
import { namesOneType } from '../../../../types/fitting/member-arguments.ts';
import { resolveConstraint } from '../../../../types/traits/constraints/index.ts';
import { withoutKeys } from '../../../../types/traits/fields/struct-keys.ts';
import type { Condition, ConditionPart, Shape } from '../../../../types/type/conditions.ts';
import { parameterType, type Type } from '../../../../types/type/index.ts';
import { errorType } from '../../../../types/type/primitives.ts';

/**
 * Which parts of a condition are resolved: all of them, or all but its shapes, which a reader of
 * its union and traits never needs (`CheckerContext.shapelessConditionOf`).
 */
export type ResolvedParts = 'whole' | 'shapeless';

/** How one condition is read: where it is written, and how its types resolve there. */
interface Reading {
  readonly checker: CheckerContext;
  readonly module: ModuleId;
  readonly parts: ResolvedParts;
  /** What a trait's `Self` stands for in it. */
  readonly selfOf: (trait: TraitDeclaration) => Type;
  readonly resolve: (node: TypeNode) => Type;
  /** The union an `in` part names, as its site reads it. */
  readonly memberUnion: (operand: TypeNode) => Type;
}

/**
 * What `binder` is declared to meet, resolved in `module`: its written condition's `parts`, its
 * types resolved as `resolve` says (where it is written, or in a pass binding a loop's key).
 */
export function resolveBinderCondition(
  checker: CheckerContext,
  module: ModuleId,
  binder: TypeBinder,
  {
    parts,
    resolve = (node) => checker.resolveType(module, node),
  }: { readonly parts: ResolvedParts; readonly resolve?: ((node: TypeNode) => Type) | undefined },
): Condition {
  const subject = subjectOf(checker, module, binder);
  if (subject === undefined) {
    return unconstrained;
  }
  return resolveCondition(
    {
      checker,
      module,
      parts,
      selfOf: () => subject,
      resolve,
      memberUnion: (operand) => memberUnionWritten(checker, module, binder, resolve(operand)),
    },
    binder.condition,
  );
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
        return reading.parts === 'whole'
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
    // `exactly`, or a bare part: a field's type.
    default:
      return [{ kind: 'exactly', type: resolve(part.operand) }];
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

/**
 * The union `binder`'s `in` part names, `union` resolved: the error type where it names one type
 * rather than members to choose from (`namesOneType`), a mistake reported where it is written; a
 * mapped entry's key's, less every name its braces give a field of their own.
 */
function memberUnionWritten(
  checker: CheckerContext,
  module: ModuleId,
  binder: TypeBinder,
  union: Type,
): Type {
  if (namesOneType(union, checker)) {
    return errorType;
  }
  const tree = checker.inputs.treeOf(module);
  const entry = parentOf(tree, binder);
  const holding = entry?.kind === 'MappedField' ? parentOf(tree, entry) : undefined;
  if (holding?.kind !== 'Fields') {
    return union;
  }
  const named = holding.entries.flatMap((each) =>
    each.kind === 'FieldEntry' && each.field.kind === 'Identifier' ? [each.field.text] : [],
  );
  return withoutKeys(checker, union, named);
}
