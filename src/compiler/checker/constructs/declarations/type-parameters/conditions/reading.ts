/**
 * Reading a written condition (proposal 22, Rules 2 and 3): a `ConditionNode` to a `Condition`,
 * wherever it is written, the site's own reading given by its `Reading` (resolve.ts).
 *
 * - Each keyword takes its kind of operand: `in U` one member of `U`; `within` and `exactly` a type,
 *   a trait or a shape reported; `extends` a trait, a shape, named or braces, or a struct type's
 *   shape (struct-shapes.ts), its `&` joining and its `|` giving either, another type reported.
 * - A bare part where a condition stands reads by what it names (`operandKindOf`): a trait or a
 *   shape as `extends`, a type as `within`, a join part by part but one of types alone as the one
 *   type it writes. Elsewhere, a struct type's entry, it is the type itself, `exactly`.
 * - A group's `or` distributes over the `and` holding it, as the constructor's normal form does.
 * - Each alternative finds the variables its site says it writes, and binds only those (Q186).
 * - `in` and `exactly` take no `or` some distributed alternative lacks them by (decision 34), and
 *   a condition no type with values meets is reported, once, where it is resolved whole.
 * - In a shape's entry each trait's `Self` is its own, as `any` takes it, since each field is its
 *   own type; one `[_]` entry at most, and no mapped one, the others reported here.
 * - A shape declaration's entries name its `Self` for the struct type meeting it (Rule 1): a named
 *   shape takes its site's subject for it, as a trait does, and keeps it open where the site has
 *   none, for `meets` to replace (`shapeOnSubject`).
 */

import { unreachable } from '../../../../../../foundation/structures/unreachable.ts';
import type { ModuleId } from '../../../../../program/module-ids.ts';
import type { ShapeDeclaration } from '../../../../../syntax/declarations/type-declarations.ts';
import type { SyntaxNode } from '../../../../../syntax/tree/index.ts';
import { isMissingName } from '../../../../../syntax/tree/node.ts';
import { nodesUnder, parentOf } from '../../../../../syntax/tree/traversal.ts';
import {
  bareReadingOf,
  type ConditionNode,
  type ConditionPartNode,
  type ConditionTerm,
  type FieldsNode,
  fieldsKindOf,
  partsOf,
} from '../../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../../syntax/types/index.ts';
import { isUnnamedType } from '../../../../../syntax/types/nested-positions.ts';
import { namedTypeText, unparenthesizedType } from '../../../../../syntax/types/readings.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import {
  conditionOf,
  eitherOf,
  shapeConditionsMapped,
  shapeOf,
  shapeOnSubject,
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
import { errorType, noneType } from '../../../../types/type/primitives.ts';
import type { Trait } from '../../../../types/type/traits/trait.ts';
import { namedPathOf } from '../../../../types/written/names/named-paths.ts';
import { namesCondition } from '../../../../types/written/names/nested-conditions.ts';
import {
  namedOperandOf,
  type OperandKind,
  operandKindOf,
} from '../../../../types/written/names/operand-kinds.ts';
import { writtenInOf } from '../../../../types/written/names/written-in.ts';
import { typeArgumentsFor } from '../../../../types/written/type-arguments.ts';
import { type ResolvedParts, refuseDividedOneTypes } from './divided-parts.ts';
import { isUninhabited } from './emptiness.ts';
import { nestedConditionsIn } from './nested-ownership.ts';
import { structShapeOf } from './struct-shapes.ts';

/** How one condition is read: where it is written, and how its types resolve there. */
export interface Reading {
  readonly checker: CheckerContext;
  readonly module: ModuleId;
  readonly stage: ConditionStage;
  /** What a trait's or a shape's `Self` stands for in it. */
  readonly selfOf: (owner: Trait | ShapeDeclaration) => Type;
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

/**
 * What a part reported as a mistake reads as: within the error type, which carries it, as a written
 * type naming nothing is the error type; so what reads the condition knows it is one, and reports
 * nothing more of it.
 */
const mistaken: readonly ConditionPart[] = [{ kind: 'within', type: errorType }];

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
  const parts: ResolvedParts = new Map(
    partsOf(node).map((part) => [part, resolvePart(reading, part)]),
  );
  const condition = alternativesOf(reading, node, parts);
  refuseDividedOneTypes(checker, module, parts, condition);
  if (reading.stage === 'whole' && reading.reportsEmpty && isUninhabited(condition, rules)) {
    checker.report(module, checkerDiagnostics.uninhabitedCondition(node.span));
  }
  return condition;
}

/**
 * `node`'s alternatives, each its terms joined, a group's distributed by the constructor, with the
 * variables it finds: its site's, and the conditions written at its nested positions.
 */
function alternativesOf(reading: Reading, node: ConditionNode, parts: ResolvedParts): Condition {
  const rules = reading.checker.typeRules;
  return eitherOf(
    node.alternatives.map((terms) => {
      const written = terms.filter((term) => term.kind === 'ConditionPart');
      return conditionOf(
        [
          ...terms.flatMap((term) => resolveTerm(reading, term, parts)),
          ...reading.variablesOf(written),
          ...nestedVariablesOf(reading, written),
        ],
        rules,
      );
    }),
    rules,
  );
}

/**
 * The variables the conditions written at nested positions in `nodes` stand for, each with its own:
 * the one walk finding the ones a condition owns (nested-ownership.ts).
 */
export function nestedVariablesOf(
  reading: Reading,
  nodes: readonly SyntaxNode[],
): readonly ConditionPart[] {
  const { checker } = reading;
  const written = writtenInOf(reading.checker, reading.module);
  return nodes
    .flatMap((node) => nestedConditionsIn(written, node))
    .map((key) => ({
      kind: 'variable',
      variable: { variable: key, name: undefined, condition: checker.nestedConditionOf(key) },
    }));
}

function resolveTerm(
  reading: Reading,
  term: ConditionTerm,
  parts: ResolvedParts,
): readonly ConditionPart[] {
  return term.kind === 'ConditionGroup'
    ? [{ kind: 'condition', condition: alternativesOf(reading, term.condition, parts) }]
    : (parts.get(term) ?? unreachable(`condition part read before ${term.kind}`));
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
        : mistaken;
    case 'extends':
      return [{ kind: 'condition', condition: extendsCondition(reading, part.operand, written) }];
    default:
      return bareReadingOf(reading.checker.inputs.treeOf(reading.module), part) === 'type'
        ? [{ kind: 'exactly', type: resolve(part.operand) }]
        : [{ kind: 'condition', condition: bareCondition(reading, part.operand) }];
  }
}

/**
 * A bare operand where a condition stands, read by what it names (Rule 3): a trait or a shape as
 * `extends` reads it, a type as `within`, `_` as no condition (the unnamed type, Rule 2). `&`, `|`
 * and `?` read part by part, but a join of types alone is one type, the subject within it.
 */
export function bareCondition(reading: Reading, node: TypeNode): Condition {
  const rules = reading.checker.typeRules;
  if (isUnnamedType(node)) {
    return unconstrained;
  }
  if (!namesCondition(writtenInOf(reading.checker, reading.module), node)) {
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
    case 'OptionalType':
      // `X?` is `X | None`, each member read by its kind (Rule 5): `{ id: Int }?` a shape or `None`.
      return eitherOf(
        [
          bareCondition(reading, inner.inner),
          conditionOf([{ kind: 'within', type: noneType }], rules),
        ],
        rules,
      );
    default:
      return extendsCondition(reading, inner, written);
  }
}

/**
 * Where an operand read as `extends` reads one stands: after `extends`, or bare, or after `any`
 * (§8.3); `inUnion` where it is an alternative of a `|`, which a report names.
 */
interface OperandSite {
  readonly keyword: 'extends' | 'any';
  readonly inUnion: boolean;
}

const written: OperandSite = { keyword: 'extends', inUnion: false };

/**
 * `any`'s operand (§8.3), read as `extends` reads one: a trait, a shape, or a struct type's shape,
 * which `any` takes as the traits it converts to.
 */
export function resolveAnyOperand(reading: Reading, node: TypeNode): Condition {
  return extendsCondition(reading, node, { keyword: 'any', inUnion: false });
}

/**
 * `extends`'s operand (Rule 3): `&` joins its parts, `|` gives either; each part a trait, a shape,
 * or a struct type's shape; another type is reported, as its `site` says.
 */
function extendsCondition(reading: Reading, node: TypeNode, site: OperandSite): Condition {
  const rules = reading.checker.typeRules;
  const inner = unparenthesizedType(node);
  switch (inner.kind) {
    case 'MeetType':
      return joined(
        reading,
        inner.parts.map((part) => extendsCondition(reading, part, site)),
      );
    case 'UnionType':
      return eitherOf(
        inner.members.map((member) =>
          extendsCondition(reading, member, { ...site, inUnion: true }),
        ),
        rules,
      );
    default:
      return conditionOf(extendsPart(reading, inner, site), rules);
  }
}

function extendsPart(
  reading: Reading,
  node: TypeNode,
  site: OperandSite,
): readonly ConditionPart[] {
  switch (kindOf(reading, node)) {
    case 'trait':
      return traitBound(reading, node);
    case 'shape':
      return reading.stage === 'whole' ? [{ kind: 'shape', shape: shapeNamed(reading, node) }] : [];
    case 'type':
      return reading.stage === 'whole' ? structShapePart(reading, node, site) : [];
    default:
      // A name naming nothing was reported where it is written.
      return mistaken;
  }
}

/** The shape of the struct type `node` writes; another type reported. */
function structShapePart(
  reading: Reading,
  node: TypeNode,
  { keyword, inUnion }: OperandSite,
): readonly ConditionPart[] {
  const { checker, module } = reading;
  const type = reading.resolve(node);
  if (type.kind === 'error') {
    return mistaken;
  }
  const shape = structShapeOf(checker, module, type);
  if (typeof shape === 'object') {
    return [{ kind: 'shape', shape }];
  }
  const text = typeText(type);
  checker.report(
    module,
    shape === 'handle'
      ? checkerDiagnostics.fieldsOfHandle(node.span, keyword, text)
      : checkerDiagnostics.notExtendable(node.span, keyword, text, inUnion),
  );
  return mistaken;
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

function traitBound(reading: Reading, operand: TypeNode): readonly ConditionPart[] {
  const { checker, module, resolve } = reading;
  const bound = resolveConstraint(checker, module, operand, {
    selfOf: reading.selfOf,
    argumentType: resolve,
  });
  return bound === undefined ? mistaken : [{ kind: 'trait', bound }];
}

/** `conditions` joined by `and`. */
function joined(reading: Reading, conditions: readonly Condition[]): Condition {
  return conditionOf(
    conditions.map((condition) => ({ kind: 'condition', condition })),
    reading.checker.typeRules,
  );
}

/**
 * The shape `node` names, its declaration's with the type arguments `node` writes and its `Self`
 * the site's; the error type's fields where they don't fit.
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
  const rules = checker.typeRules;
  const applied =
    typeArguments === undefined
      ? declared
      : shapeConditionsMapped(
          declared,
          (condition) =>
            substituteCondition(
              condition,
              substitutionFor(declaration.typeParameters, typeArguments),
              rules,
            ),
          rules,
        );
  return shapeOnSubject(applied, reading.selfOf(declaration), rules);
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
    selfNamedIn(reading, node),
  );
}

/** The shape declaration whose body `node` is, where an entry names its `Self`; else undefined. */
function selfNamedIn({ checker, module }: Reading, node: FieldsNode): ShapeDeclaration | undefined {
  const tree = checker.inputs.treeOf(module);
  const declaration = parentOf(tree, node);
  const namesSelf = nodesUnder(tree, node).some(
    (each) =>
      each.kind === 'Identifier' && checker.bindings.entityOf(module, each)?.kind === 'self',
  );
  return declaration?.kind === 'ShapeDeclaration' && namesSelf ? declaration : undefined;
}
