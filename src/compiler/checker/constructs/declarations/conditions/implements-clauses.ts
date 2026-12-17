/**
 * An `implements` clause's check (§8.2): the type, at its own type parameters, judged against what
 * the clause names as a type argument is against its parameter's bound (`conditionWitnesses`), so a
 * type falling short is reported by that bound's own diagnostics, at the part of the clause it
 * fails. It runs once per clause, and nothing else reads the clause, so a type meets its traits
 * with or without one.
 *
 * - The clause names traits and shapes joined by `&` or `and`, read part by part, through groups
 *   and `&` operands alike. An `or` or a `|` (5955), another relation or a type (5956), and a shape
 *   on a type whose fields `.` doesn't read (5957) are the clause's own errors, and judge nothing.
 * - Each trait is judged apart, at its own span; the shapes together, as one bound's shapes meet
 *   into one, at the one shape's span, or the clause's for several.
 * - A part whose resolution reported a mistake reads as within the error type, and judges nothing.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { AssociatingDeclaration } from '../../../../syntax/declarations/associated-types.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { ConditionNode, ConditionPartNode } from '../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import { unparenthesizedType } from '../../../../syntax/types/readings.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { CheckerDiagnostic } from '../../../contexts/diagnostic-about.ts';
import { useSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { conditionWitnesses } from '../../../resolution/conformance/parameter-bounds.ts';
import { rootGoalsAt } from '../../../resolution/conformance/witnesses/root-goals.ts';
import { conditionOf } from '../../../types/conditions/condition/index.ts';
import { distributedOf } from '../../../types/conditions/reading/distributed.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Condition, Conjunction } from '../../../types/type/conditions/conditions.ts';
import { ownInstanceOf, type Type } from '../../../types/type/index.ts';
import { boundNominalEntityOf } from '../../../types/written/names/named-types.ts';
import { operandCondition } from './reading.ts';
import { type Reading, readingIn } from './site-reading.ts';

/** Checks `declaration`'s `implements` clause, if it has one (the banner). */
export function checkImplementsClause(
  checker: CheckerContext,
  module: ModuleId,
  declaration: AssociatingDeclaration,
): void {
  const clause = declaration.implements;
  const entity = boundNominalEntityOf(checker, declaration);
  if (clause === undefined || entity === undefined) {
    return;
  }
  const own = ownInstanceOf(entity);
  const reading = readingIn(checker, module, { selfOf: () => own });
  const check: ClauseCheck = { checker, module, declaration, own, reading };
  const judged = partsAsserted(checker, module, clause).flatMap((part) => judgedPart(check, part));
  for (const trait of judged.filter((part) => part.kind === 'traits')) {
    judge(check, trait.condition, trait.at);
  }
  const shapes = judged.filter((part) => part.kind === 'shape');
  const [only, ...others] = shapes;
  if (only !== undefined) {
    const met = conditionOf(
      shapes.map((shape) => shape.condition),
      checker.typeRules,
    );
    judge(check, met, others.length === 0 ? only.at : clause.span);
  }
}

/**
 * What checking one clause reads: its declaration, the type it declares at its own parameters, and
 * the clause's reading, that type its traits' `Self`.
 */
interface ClauseCheck {
  readonly checker: CheckerContext;
  readonly module: ModuleId;
  readonly declaration: AssociatingDeclaration;
  readonly own: Type;
  readonly reading: Reading;
}

/** A part of the clause to judge: traits alone, or a shape, which the clause's shapes meet into. */
interface JudgedPart {
  readonly kind: 'traits' | 'shape';
  readonly condition: Condition;
  readonly at: AnchoredSpan;
}

/** What `part` asks, to judge; none where it reports its own error, or read as a mistake. */
function judgedPart(
  { checker, module, declaration, reading }: ClauseCheck,
  { relation, operand }: AssertedPart,
): readonly JudgedPart[] {
  const condition = operandCondition(reading, relation, operand);
  const [conjunction, ...others] = distributedOf(condition);
  if (conjunction === undefined || conjunction.within?.kind === 'error') {
    return [];
  }
  const refusal = refusalOf(declaration, conjunction, others.length > 0, operand.span);
  if (refusal !== undefined) {
    checker.report(module, refusal);
    return [];
  }
  return [
    { kind: conjunction.shape === undefined ? 'traits' : 'shape', condition, at: operand.span },
  ];
}

/** The clause's own error a part's one alternative, or several, makes; none where it may be judged. */
function refusalOf(
  declaration: AssociatingDeclaration,
  conjunction: Conjunction,
  several: boolean,
  at: AnchoredSpan,
): CheckerDiagnostic | undefined {
  if (several) {
    return checkerDiagnostics.implementsAlternatives(at);
  }
  const asked = conjunction.within ?? conjunction.exactly ?? conjunction.memberOf;
  if (asked !== undefined) {
    return checkerDiagnostics.implementsNoCondition(at, typeText(asked));
  }
  const unstored = unstoredKinds[declaration.kind];
  return conjunction.shape !== undefined && unstored !== undefined
    ? checkerDiagnostics.implementsShapeOnUnstored(at, unstored)
    : undefined;
}

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
/** The declarations whose fields `.` doesn't read, which meet no shape (§8.6), as a message names each. */
const unstoredKinds: Partial<
  Record<AssociatingDeclaration['kind'], 'an enum' | 'a shared struct' | 'an extern struct'>
> = {
  EnumDeclaration: 'an enum',
  SharedStructDeclaration: 'a shared struct',
  ExternStructDeclaration: 'an extern struct',
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/** The clause's type judged against `condition` as a bound is, what it lacks reported at `at`. */
function judge(
  { checker, module, own }: ClauseCheck,
  condition: Condition,
  at: AnchoredSpan,
): void {
  conditionWitnesses(own, condition, rootGoalsAt(useSite(checker, module, at)), () =>
    unreachable('A clause asks no member union: `in` is refused before judging.'),
  );
}

/** A part of a clause as the check reads it: one operand, after `extends` or bare. */
interface AssertedPart {
  readonly relation: 'extends' | undefined;
  readonly operand: TypeNode;
}

/**
 * The parts `condition` asserts, through groups and `&` operands; an `or` or `|` reported, and a
 * relation besides `extends`, each leaving out what it holds.
 */
function partsAsserted(
  checker: CheckerContext,
  module: ModuleId,
  condition: ConditionNode,
): readonly AssertedPart[] {
  const [terms, ...others] = condition.alternatives;
  if (terms === undefined || others.length > 0) {
    checker.report(module, checkerDiagnostics.implementsAlternatives(condition.span));
    return [];
  }
  return terms.flatMap((term) =>
    term.kind === 'ConditionGroup'
      ? partsAsserted(checker, module, term.condition)
      : partOperands(checker, module, term),
  );
}

function partOperands(
  checker: CheckerContext,
  module: ModuleId,
  part: ConditionPartNode,
): readonly AssertedPart[] {
  const { relation } = part;
  if (relation !== undefined && relation !== 'extends') {
    const written = `${relation} ${typeText(checker.resolveType(module, part.operand))}`;
    checker.report(module, checkerDiagnostics.implementsNoCondition(part.span, written));
    return [];
  }
  return operandsJoined(checker, module, part.operand).map((operand) => ({ relation, operand }));
}

/** `node`'s operands through its `&`, parentheses dropped; a `|` or `?` reported, giving none. */
function operandsJoined(
  checker: CheckerContext,
  module: ModuleId,
  node: TypeNode,
): readonly TypeNode[] {
  const inner = unparenthesizedType(node);
  switch (inner.kind) {
    case 'MeetType':
      return inner.parts.flatMap((part) => operandsJoined(checker, module, part));
    case 'UnionType':
    case 'OptionalType':
      checker.report(module, checkerDiagnostics.implementsAlternatives(inner.span));
      return [];
    default:
      return [inner];
  }
}
