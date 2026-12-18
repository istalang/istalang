/**
 * Reading a written condition (proposal 22, Rules 2 and 3): a `ConditionNode` to a `Condition`,
 * wherever it is written, the site's own reading given by its `Reading` (resolve.ts).
 *
 * - Each keyword takes its kind of operand: `in U` one member of `U`; `within` and `exactly` a
 *   type, a trait or a shape reported; `extends` a trait, a shape, named or braces, or a struct
 *   type's shape (shapes/struct-shapes.ts), its `&` joining and its `|` giving either, another type
 *   reported.
 * - A bare part where a condition stands reads by what it names (`operandOf`): a trait or a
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

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { ShapeDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import { isMissingName } from '../../../../syntax/tree/node.ts';
import { nodesUnder, parentOf } from '../../../../syntax/tree/traversal.ts';
import {
  bareReadingOf,
  type ConditionNode,
  type ConditionPartNode,
  type ConditionTerm,
  type FieldsNode,
  partsOf,
} from '../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import { readsAsUnnamed } from '../../../../syntax/types/nested-positions.ts';
import { namedTypeText, unparenthesizedType } from '../../../../syntax/types/readings.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import {
  conditionOf,
  eitherOf,
  mostAlternatives,
  shapeOf,
  unconstrained,
} from '../../../types/conditions/condition/index.ts';
import { distributedOf } from '../../../types/conditions/reading/distributed.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { resolveTraitBound } from '../../../types/traits/trait-bounds/index.ts';
import type { Condition, ConditionPart, Shape } from '../../../types/type/conditions/conditions.ts';
import { parameterType } from '../../../types/type/index.ts';
import { errorType, noneType } from '../../../types/type/primitives.ts';
import { namesCondition } from '../../../types/written/names/nested-conditions.ts';
import {
  type NamedShape,
  type Operand,
  operandOf,
} from '../../../types/written/names/operand-kinds.ts';
import { writtenInOf } from '../../../types/written/names/written-in.ts';
import { type ResolvedParts, refuseDividedOneTypes } from './checks/divided-parts.ts';
import { isUninhabited } from './checks/emptiness.ts';
import { withExtendedTraits } from './head-clauses/extended-traits.ts';
import { nestedConditionsIn } from './nested-ownership.ts';
import { namedShape } from './shapes/named-shapes.ts';
import { structShapeOf } from './shapes/struct-shapes.ts';
import { noVariables, type Reading } from './site-reading.ts';

/**
 * What a part reported as a mistake reads as: within the error type, which carries it, as a written
 * type naming nothing is the error type; so what reads the condition knows it is one, and reports
 * nothing more of it.
 */
export const mistaken: readonly ConditionPart[] = [{ within: errorType }];

/** A shape entry's condition, resolved in `module`: each trait's `Self` its own. */
function resolveEntryCondition(reading: Reading, node: ConditionNode): Condition {
  return resolveCondition({ ...reading, selfOf: parameterType, variablesOf: noVariables }, node);
}

/** Whether `condition`, as written, has more alternatives than `mostAlternatives` (§8.5). */
export function isTooLarge(condition: Condition): boolean {
  return condition.tooLarge === true || distributedOf(condition).length > mostAlternatives;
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
  if (isTooLarge(condition)) {
    // Reported here, at the condition written, it reads as any mistake from here on, so no
    // condition holding it reports it again.
    if (reading.stage === 'whole') {
      checker.report(module, checkerDiagnostics.conditionTooLarge(node.span, mostAlternatives));
    }
    return conditionOf(mistaken, rules);
  }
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
  const variables = nodes
    .flatMap((node) => nestedConditionsIn(written, node))
    .map((key) => ({ variable: key, name: undefined, condition: checker.nestedConditionOf(key) }));
  return [{ variables }];
}

function resolveTerm(
  reading: Reading,
  term: ConditionTerm,
  parts: ResolvedParts,
): readonly ConditionPart[] {
  return term.kind === 'ConditionGroup'
    ? [alternativesOf(reading, term.condition, parts)]
    : (parts.get(term) ?? unreachable(`condition part read before ${term.kind}`));
}

function resolvePart(reading: Reading, part: ConditionPartNode): readonly ConditionPart[] {
  return operandParts(reading, part, part.operand);
}

/**
 * `operand`, `part`'s or one of its `&` operands, read as `part`'s relation reads it (Rule 3), apart
 * from the condition holding it: what an `implements` clause judges part by part (§8.2).
 */
export function operandCondition(
  reading: Reading,
  part: ConditionPartNode,
  operand: TypeNode,
): Condition {
  return conditionOf(operandParts(reading, part, operand), reading.checker.typeRules);
}

/** `operand` read as `part`'s relation reads it: the one reader of every relation's operand. */
function operandParts(
  reading: Reading,
  part: ConditionPartNode,
  operand: TypeNode,
): readonly ConditionPart[] {
  const { resolve } = reading;
  switch (part.relation) {
    case 'in':
      return [{ memberOf: reading.memberUnion(operand) }];
    case 'within':
    case 'exactly':
      if (!takesType(reading, part.relation, operand)) {
        return mistaken;
      }
      return [
        part.relation === 'within' ? { within: resolve(operand) } : { exactly: resolve(operand) },
      ];
    case 'extends':
      return [extendsCondition(reading, operand, written)];
    default:
      return bareReadingOf(reading.checker.inputs.treeOf(reading.module), part) === 'type'
        ? [{ exactly: resolve(operand) }]
        : [bareCondition(reading, operand)];
  }
}

/**
 * A bare operand where a condition stands, read by what it names (Rule 3): a trait or a shape as
 * `extends` reads it, a type as `within`, `_` as no condition (the unnamed type, Rule 2). `&`, `|`
 * and `?` read part by part, but a join of types alone is one type, the subject within it.
 */
export function bareCondition(reading: Reading, node: TypeNode): Condition {
  const rules = reading.checker.typeRules;
  if (readsAsUnnamed(reading.checker.inputs.treeOf(reading.module), node)) {
    return unconstrained;
  }
  if (!namesCondition(writtenInOf(reading.checker, reading.module), node)) {
    return conditionOf([{ within: reading.resolve(node) }], rules);
  }
  const inner = unparenthesizedType(node);
  if (inner.kind === 'OptionalType') {
    // `X?` is `X | None`, each member read by its kind (Rule 5): `{ id: Int }?` a shape or `None`.
    return eitherOf(
      [bareCondition(reading, inner.inner), conditionOf([{ within: noneType }], rules)],
      rules,
    );
  }
  return readJoins(reading, inner, {
    part: (part) => bareCondition(reading, part),
    other: (other) => extendsCondition(reading, other, written),
  });
}

/**
 * How `readJoins` reads a node: each part of its `&` or `|` by `part`, told whether it is a `|`'s
 * alternative; a node joining nothing by `other`.
 */
interface JoinReading {
  readonly part: (part: TypeNode, inUnion: boolean) => Condition;
  readonly other: (node: TypeNode) => Condition;
}

/** `node` read through its `&` or `|`, part by part (Rule 2): a meet of its parts, or either. */
function readJoins(reading: Reading, node: TypeNode, { part, other }: JoinReading): Condition {
  const inner = unparenthesizedType(node);
  switch (inner.kind) {
    case 'MeetType':
      return conditionOf(
        inner.parts.map((each) => part(each, false)),
        reading.checker.typeRules,
      );
    case 'UnionType':
      return eitherOf(
        inner.members.map((member) => part(member, true)),
        reading.checker.typeRules,
      );
    default:
      return other(inner);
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
  return readJoins(reading, node, {
    part: (part, inUnion) => extendsCondition(reading, part, inUnion ? { ...site, inUnion } : site),
    other: (other) => conditionOf(extendsPart(reading, other, site), reading.checker.typeRules),
  });
}

function extendsPart(
  reading: Reading,
  node: TypeNode,
  site: OperandSite,
): readonly ConditionPart[] {
  const operand = operandIn(reading, node);
  switch (operand?.kind) {
    case 'trait':
      return traitBound(reading, operand);
    case 'shape':
      return reading.stage === 'whole' ? [{ shape: shapeNamed(reading, operand.written) }] : [];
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
    return [{ shape }];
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
  const kind = operandIn(reading, operand)?.kind;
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

/** What `node`, written where `reading` reads, names as an operand (`operandOf`). */
function operandIn(reading: Reading, node: TypeNode): Operand | undefined {
  return operandOf(writtenInOf(reading.checker, reading.module), node);
}

function traitBound(
  reading: Reading,
  operand: Extract<Operand, { kind: 'trait' }>,
): readonly ConditionPart[] {
  const { checker, module, resolve } = reading;
  const bound = resolveTraitBound(checker, module, operand, {
    selfOf: reading.selfOf,
    argumentType: resolve,
  });
  return bound === undefined
    ? mistaken
    : [{ traits: withExtendedTraits(checker, bound, reading.selfOf) }];
}

/** The shape `source` names: braces' own, or a shape declaration's (`namedShape`). */
function shapeNamed(reading: Reading, source: NamedShape | FieldsNode): Shape {
  return 'declaration' in source ? namedShape(reading, source) : resolveShape(reading, source);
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
      ? [
          {
            field: entry.field.text,
            condition: resolveEntryCondition(reading, entry.condition),
            declared: { node: entry, module },
          },
        ]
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
