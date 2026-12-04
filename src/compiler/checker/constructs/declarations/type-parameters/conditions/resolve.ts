/**
 * The one resolver of written conditions (proposal 22, Rule 2): a `ConditionNode` to a `Condition`
 * (types/conditions/condition/index.ts), wherever it is written, a type parameter's, an associated
 * type requirement's, an `infer` variable's, a shape's, a type `match` case's; each site's reading
 * is here, the reading itself reading.ts's. No reader reads a condition's syntax after this: a
 * question about a declared bound asks the condition.
 *
 * - Each trait's `Self` stands for the subject: a type parameter, an associated type of its trait's
 *   own `Self`; in a shape's entry the trait's own (reading.ts).
 * - A case's alternative finds the `infer` variables it writes, and only those (Q186).
 * - A member union naming one type rather than members to choose from bounds nothing: the error
 *   type, reported here (`namesOneType`). A mapped entry's key ranges over its union
 *   less the names its braces give fields of their own.
 * - `exactly` on a type parameter or an associated type is reported: it would make the binder a
 *   second name for its type. An `infer` variable takes it, as a test. So is, as a warning, `within`
 *   alone of a type nothing but `Never` is narrower than, a non-generic declared struct: it makes
 *   the binder that type, and was likely meant as the type itself or as `extends`.
 */

import type { ModuleId } from '../../../../../program/module-ids.ts';
import type { TypeBinder } from '../../../../../syntax/declarations/binders.ts';
import type { ShapeDeclaration } from '../../../../../syntax/declarations/type-declarations.ts';
import type { SyntaxNode } from '../../../../../syntax/tree/index.ts';
import { fieldChildrenOf, parentOf } from '../../../../../syntax/tree/traversal.ts';
import { type ConditionPartNode, partsOf } from '../../../../../syntax/types/conditions.ts';
import type { InferType, TypeNode } from '../../../../../syntax/types/index.ts';
import type { TypeCase } from '../../../../../syntax/types/type-matches.ts';
import { inferTypesIn } from '../../../../../syntax/types/type-matches.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { conditionOf, unconstrained } from '../../../../types/conditions/condition/index.ts';
import { emptyConjunction } from '../../../../types/conditions/reading/guarantees.ts';
import { namesOneType } from '../../../../types/fitting/member-arguments.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { isStructType, withoutKeys } from '../../../../types/traits/fields/struct-keys.ts';
import type {
  Condition,
  ConditionPart,
  ConditionStage,
  Shape,
} from '../../../../types/type/conditions/conditions.ts';
import { type NestedCondition, parameterType, type Type } from '../../../../types/type/index.ts';
import { errorType } from '../../../../types/type/primitives.ts';
import { inferVariableOf } from '../../../../types/written/matches/written-matches.ts';
import {
  bareCondition,
  nestedVariablesOf,
  noVariables,
  type Reading,
  resolveCondition,
  resolveShape,
} from './reading.ts';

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
  const site = parentOf(checker.inputs.treeOf(module), binder);
  const written: Written = { checker, module, binder, site };
  const condition = resolveCondition(
    {
      checker,
      module,
      stage,
      selfOf: () => subject,
      resolve,
      memberUnion: (operand) => memberUnionWritten(written, operand, resolve(operand)),
      variablesOf: noVariables,
      reportsEmpty: site?.kind !== 'MappedField',
    },
    binder.condition,
  );
  if (stage === 'whole' && site?.kind !== 'InferType') {
    refuseExactly(written);
    warnBoundToOneType(written, condition);
  }
  return condition;
}

/** Reports `exactly` on a type parameter or an associated type (the banner). */
function refuseExactly({ checker, module, binder }: Written): void {
  const exact = partsOf(binder.condition).find((part) => part.relation === 'exactly');
  if (exact !== undefined) {
    checker.report(module, checkerDiagnostics.exactlyOnBinder(exact.span, binder.name.text));
  }
}

/** Warns of `condition`, `binder`'s, asking only `within` a type no other type is within (the banner). */
function warnBoundToOneType({ checker, module, binder }: Written, condition: Condition): void {
  const [{ within } = emptyConjunction] = condition.alternatives;
  const only =
    within !== undefined &&
    isStructType(within) &&
    within.kind === 'nominal' &&
    within.arguments.length === 0 &&
    condition.key === conditionOf([{ kind: 'within', type: within }], checker.typeRules).key;
  if (only && binder.condition !== undefined) {
    const diagnostic = checkerDiagnostics.boundToOneType(
      binder.condition.span,
      binder.name.text,
      typeText(within),
    );
    checker.report(module, diagnostic);
  }
}

/**
 * What the case `node` of a type `match` matches, resolved in `module`: anything for `_`, else its
 * pattern's condition, each alternative finding the `infer` variables it writes (§4.6). A trait's
 * `Self` is its own, as in an entry: the subject is no binder.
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
  const variableOf = (infer: InferType) => inferVariableOf(checker, module, infer);
  for (const infer of inferredUnevenly(variableOf, pattern)) {
    checker.report(
      module,
      checkerDiagnostics.inferredOnOneSide(infer.parameter.name.span, infer.parameter.name.text),
    );
  }
  const resolve = (operand: TypeNode) => checker.resolveType(module, operand);
  const variablesOf = (parts: readonly ConditionPartNode[]): readonly ConditionPart[] =>
    firstOfEachVariable(variableOf, parts.flatMap(inferTypesIn)).map((infer) => ({
      kind: 'variable',
      variable: {
        variable: variableOf(infer),
        name: infer.parameter.name.text,
        condition: checker.conditionOf(infer.parameter),
      },
    }));
  return resolveCondition(
    {
      checker,
      module,
      stage: 'whole',
      selfOf: parameterType,
      resolve,
      memberUnion: resolve,
      variablesOf,
      reportsEmpty: true,
    },
    pattern,
  );
}

/**
 * What the shape `declaration`, declared in `module`, asks of a struct's fields, its type
 * parameters standing for themselves; each entry's trait's `Self` its own.
 */
export function resolveDeclaredShape(
  checker: CheckerContext,
  module: ModuleId,
  declaration: ShapeDeclaration,
): Shape {
  const resolve = (operand: TypeNode) => checker.resolveType(module, operand);
  return resolveShape(
    {
      checker,
      module,
      stage: 'whole',
      selfOf: parameterType,
      resolve,
      memberUnion: resolve,
      variablesOf: noVariables,
      reportsEmpty: true,
    },
    declaration.fields,
  );
}

/**
 * What the condition written at a nested position (types/written/names/nested-conditions.ts) asks
 * of the type standing there, to `stage`: a keyword condition as written, a struct type's entry
 * with its bare parts read by what they name, `_` nothing, and a trait, a shape or a join of them
 * as a bare condition reads it; each trait's `Self` that type.
 */
export function resolveNestedCondition(
  checker: CheckerContext,
  key: NestedCondition,
  stage: ConditionStage,
): Condition {
  const { node, module } = key;
  const resolve = (operand: TypeNode) => checker.resolveType(module, operand);
  const reading: Reading = {
    checker,
    module,
    stage,
    selfOf: () => parameterType(key),
    resolve,
    memberUnion: resolve,
    variablesOf: noVariables,
    reportsEmpty: true,
  };
  switch (node.kind) {
    case 'Condition':
      return resolveCondition(reading, node);
    case 'ConditionType':
      return resolveCondition(reading, node.condition);
    default:
      return conditionOf(
        [
          { kind: 'condition', condition: bareCondition(reading, node) },
          ...nestedVariablesOf(reading, [node]),
        ],
        checker.typeRules,
      );
  }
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

/** A binder whose condition is resolved, the module it is written in, and the node holding it. */
interface Written {
  readonly checker: CheckerContext;
  readonly module: ModuleId;
  readonly binder: TypeBinder;
  readonly site: SyntaxNode | undefined;
}

/**
 * The union `binder`'s `in` part names, `operand` resolved to `union`: a mapped entry's key's, less
 * every name its braces give a field of their own; the error type where it names one type rather
 * than members to choose from (`namesOneType`), a mistake reported here but for a mapped key.
 */
function memberUnionWritten(
  { checker, module, binder, site: entry }: Written,
  operand: TypeNode,
  union: Type,
): Type {
  const holding =
    entry?.kind === 'MappedField' ? parentOf(checker.inputs.treeOf(module), entry) : undefined;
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

/** The binder declaring an `infer`'s variable (`inferVariableOf`). */
type VariableOf = (infer: InferType) => TypeBinder;

/**
 * The `infer`s of `node` whose variable some other alternative of an `or` holding them doesn't
 * infer, as a value or-pattern's alternatives bind different names (§11.3): the first of each
 * variable in each alternative.
 */
function inferredUnevenly(variableOf: VariableOf, node: SyntaxNode): readonly InferType[] {
  const nested = fieldChildrenOf(node).flatMap((child) => inferredUnevenly(variableOf, child));
  if (node.kind !== 'Condition' || node.alternatives.length < 2) {
    return nested;
  }
  const inferred = node.alternatives.map((terms) =>
    firstOfEachVariable(variableOf, terms.flatMap(inferTypesIn)),
  );
  const variables = inferred.map((infers) => new Set(infers.map(variableOf)));
  const uneven = inferred
    .flat()
    .filter((infer) => variables.some((each) => !each.has(variableOf(infer))));
  return [...uneven, ...nested.filter((infer) => !uneven.includes(infer))];
}

/** The first `infer` of each variable among `infers`: a name inferred again names the first's. */
function firstOfEachVariable(
  variableOf: VariableOf,
  infers: readonly InferType[],
): readonly InferType[] {
  const seen = new Set<TypeBinder>();
  return infers.filter((infer) => {
    const variable = variableOf(infer);
    const first = !seen.has(variable);
    seen.add(variable);
    return first;
  });
}
