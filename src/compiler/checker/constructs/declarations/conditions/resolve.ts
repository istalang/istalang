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

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import type { SyntaxNode, SyntaxTree } from '../../../../syntax/tree/index.ts';
import { fieldChildrenOf, parentOf } from '../../../../syntax/tree/traversal.ts';
import { type ConditionPartNode, partsOf } from '../../../../syntax/types/conditions.ts';
import type { InferType, TypeNode } from '../../../../syntax/types/index.ts';
import { unparenthesizedType } from '../../../../syntax/types/readings.ts';
import type { TypeCase } from '../../../../syntax/types/type-matches.ts';
import { inferTypesIn } from '../../../../syntax/types/type-matches.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { conditionOf, unconstrained } from '../../../types/conditions/condition/index.ts';
import { distributedOf } from '../../../types/conditions/reading/distributed.ts';
import { namesMemberParameter, namesOneType } from '../../../types/fitting/member-arguments.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { isStructType, withoutKeys } from '../../../types/traits/fields/struct-keys.ts';
import type {
  Condition,
  ConditionPart,
  ConditionStage,
} from '../../../types/type/conditions/conditions.ts';
import { emptyConjunction } from '../../../types/type/conditions/conditions.ts';
import { type NestedCondition, parameterType, type Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { inferVariableOf } from '../../../types/written/matches/written-matches.ts';
import { nestedConditionAt } from '../../../types/written/names/nested-conditions.ts';
import { type WrittenIn, writtenInOf } from '../../../types/written/names/written-in.ts';
import { impliedCondition } from './implied.ts';
import { nestedConditionsIn } from './nested-ownership.ts';
import { bareCondition, mistaken, nestedVariablesOf, resolveCondition } from './reading.ts';
import { readingIn } from './site-reading.ts';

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
  const tree = checker.inputs.treeOf(module);
  const site = parentOf(tree, binder);
  const subject = subjectOf(tree, binder, site);
  if (subject === undefined) {
    return unconstrained;
  }
  const written: Written = { checker, module, binder, site };
  const condition = resolveCondition(
    readingIn(checker, module, {
      stage,
      selfOf: () => subject,
      resolve,
      memberUnion: (operand) => memberUnionWritten(written, operand, resolve(operand)),
      reportsEmpty: site?.kind !== 'MappedField',
    }),
    binder.condition,
  );
  if (site?.kind === 'InferType') {
    return conditionOf(
      [condition, impliedCondition(checker, module, binder, stage)],
      checker.typeRules,
    );
  }
  if (stage === 'whole') {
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
  const [{ within } = emptyConjunction] = distributedOf(condition);
  const only =
    within !== undefined &&
    isStructType(within) &&
    within.kind === 'nominal' &&
    within.arguments.length === 0 &&
    condition.key === conditionOf([{ within }], checker.typeRules).key;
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
 *
 * A name inferred on one side of an `or` only is reported here, and its own condition reads as a
 * mistake (`mistaken`): where the side matched doesn't infer it, the error took its place, as a met
 * condition naming an error binds it (resolution/meets/index.ts `Unbound`).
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
  const uneven = inferredUnevenly(variableOf, pattern);
  for (const infer of uneven) {
    checker.report(
      module,
      checkerDiagnostics.inferredOnOneSide(infer.parameter.name.span, infer.parameter.name.text),
    );
  }
  const mistakenVariables = new Set(uneven.map(variableOf));
  const ownConditionOf = (infer: InferType): Condition => {
    const own = checker.conditionOf(infer.parameter);
    return mistakenVariables.has(variableOf(infer))
      ? conditionOf([own, ...mistaken], checker.typeRules)
      : own;
  };
  const variablesOf = (parts: readonly ConditionPartNode[]): readonly ConditionPart[] => [
    {
      variables: firstOfEachVariable(variableOf, parts.flatMap(inferTypesIn)).map((infer) => ({
        variable: variableOf(infer),
        name: infer.parameter.name.text,
        condition: ownConditionOf(infer),
      })),
    },
  ];
  return resolveCondition(readingIn(checker, module, { variablesOf }), pattern);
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
  const reading = readingIn(checker, module, { stage, selfOf: () => parameterType(key) });
  switch (node.kind) {
    case 'Condition':
      return resolveCondition(reading, node);
    case 'ConditionType':
      return resolveCondition(reading, node.condition);
    default:
      return conditionOf(
        [bareCondition(reading, node), ...nestedVariablesOf(reading, [node])],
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
  tree: SyntaxTree,
  binder: TypeBinder,
  site: SyntaxNode | undefined,
): Type | undefined {
  if (site?.kind !== 'RequiredAssociatedType') {
    return parameterType(binder);
  }
  const trait = parentOf(tree, site);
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
 * than members to choose from (`namesOneType`), a mistake reported here, a mapped key's when one of
 * its members is a member parameter, or
 * where it writes a condition at a nested position (`{ [_]: Node }`), which no member is: a member
 * union mentions earlier parameters only (§8.1).
 */
function memberUnionWritten(
  { checker, module, binder, site: entry }: Written,
  operand: TypeNode,
  union: Type,
): Type {
  const holding =
    entry?.kind === 'MappedField' ? parentOf(checker.inputs.treeOf(module), entry) : undefined;
  if (writesNestedCondition(writtenInOf(checker, module), operand)) {
    checker.report(
      module,
      checkerDiagnostics.conditionInMemberUnion(operand.span, binder.name.text),
    );
    return errorType;
  }
  if (namesOneType(union, checker)) {
    // A member-bounded associated type keys a mapped struct (§5.2); a union naming a member
    // parameter, one key already, keys none, whatever else it names (§8.1, D34).
    if (entry?.kind !== 'MappedField' || namesMemberParameter(union, checker)) {
      const at = oneTypeNamedIn(checker, module, operand);
      checker.report(module, checkerDiagnostics.memberOfMemberParameter(at.span, binder.name.text));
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

/**
 * The member of the union `operand` writes that names one type already (`namesOneType`), where
 * 5135 points: `K` of `K | "c"`; `operand` itself where it names one alone.
 */
function oneTypeNamedIn(checker: CheckerContext, module: ModuleId, operand: TypeNode): TypeNode {
  const inner = unparenthesizedType(operand);
  if (inner.kind !== 'UnionType') {
    return operand;
  }
  const naming = inner.members.find((member) =>
    namesOneType(checker.resolveType(module, member), checker),
  );
  return naming === undefined ? operand : oneTypeNamedIn(checker, module, naming);
}

/** Whether `operand`, or a type it is built of, writes a condition at a nested position. */
function writesNestedCondition(written: WrittenIn, operand: TypeNode): boolean {
  return (
    nestedConditionAt(written, operand) !== undefined ||
    nestedConditionsIn(written, operand).length > 0
  );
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
