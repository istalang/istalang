/**
 * An `implements` clause's check (§8.2): the type, at its own type parameters, judged against what
 * the clause names as a type argument is against its parameter's bound (`conditionWitnesses`), so a
 * type falling short is reported by that bound's own diagnostics, at the part of the clause it
 * fails. It runs once per clause, and nothing else reads the clause, so a type meets its traits
 * with or without one.
 *
 * - The syntax only cuts the clause into operands with spans: its parts (`partsOf`), and a bare or
 *   `extends` part's `&` operands, so each trait reports at its own name. What an operand may be is
 *   judged once, on its meaning (`refusalOf`): several alternatives (5955), a relation to a type
 *   (5956) or a shape on a type whose fields `.` doesn't read (5957) are the clause's own errors,
 *   and judge nothing. An `or` between parts, which no single operand holds, is the clause's (5955).
 * - Reading the clause returns what to report and what to judge (`clauseParts`); only
 *   `checkImplementsClause` reports.
 * - Each trait is judged apart; the shapes together, as one bound's shapes meet into one, at the one
 *   shape's span, or the clause's for several.
 * - A part whose resolution reported a mistake reads as within the error type, and judges nothing.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { AssociatingDeclaration } from '../../../../syntax/declarations/associated-types.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import {
  type ConditionNode,
  type ConditionPartNode,
  partsOf,
} from '../../../../syntax/types/conditions.ts';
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
import { ownInstanceOf } from '../../../types/type/index.ts';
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
  const parts = clauseParts(reading, declaration, clause);
  const judge = (condition: Condition, at: AnchoredSpan) =>
    conditionWitnesses(own, condition, rootGoalsAt(useSite(checker, module, at)), () =>
      unreachable('A clause asks no member union: `in` is refused before judging.'),
    );
  for (const part of parts) {
    if (part.kind === 'refused') {
      checker.report(module, part.diagnostic);
    } else if (part.kind === 'traits') {
      judge(part.condition, part.at);
    }
  }
  const shapes = parts.filter((part): part is JudgedPart => part.kind === 'shape');
  const [only, ...others] = shapes;
  if (only !== undefined) {
    const met = conditionOf(
      shapes.map((shape) => shape.condition),
      checker.typeRules,
    );
    judge(met, others.length === 0 ? only.at : clause.span);
  }
}

/**
 * A part of a clause as read: traits to judge alone, a shape the clause's shapes meet into, or the
 * clause's own error it makes.
 */
type ClausePart = JudgedPart | { readonly kind: 'refused'; readonly diagnostic: CheckerDiagnostic };

/** A part of a clause to judge: traits alone, or a shape the clause's shapes meet into. */
interface JudgedPart {
  readonly kind: 'traits' | 'shape';
  readonly condition: Condition;
  readonly at: AnchoredSpan;
}

/** What `clause`, `declaration`'s, asks, operand by operand (the banner). */
function clauseParts(
  reading: Reading,
  declaration: AssociatingDeclaration,
  clause: ConditionNode,
): readonly ClausePart[] {
  if (joinsAlternatives(clause)) {
    return [
      { kind: 'refused', diagnostic: checkerDiagnostics.implementsAlternatives(clause.span) },
    ];
  }
  return partsOf(clause).flatMap((part) =>
    operandsOf(part).flatMap(({ operand, at }): readonly ClausePart[] => {
      const condition = operandCondition(reading, part, operand);
      const [conjunction, ...others] = distributedOf(condition);
      if (conjunction === undefined || conjunction.within?.kind === 'error') {
        return [];
      }
      const refusal = refusalOf(declaration, conjunction, others.length > 0, at);
      if (refusal !== undefined) {
        return [{ kind: 'refused', diagnostic: refusal }];
      }
      return [{ kind: conjunction.shape === undefined ? 'traits' : 'shape', condition, at }];
    }),
  );
}

/** Whether `condition`, or a group in it, joins alternatives with `or`. */
function joinsAlternatives(condition: ConditionNode): boolean {
  return (
    condition.alternatives.length > 1 ||
    condition.alternatives
      .flat()
      .some((term) => term.kind === 'ConditionGroup' && joinsAlternatives(term.condition))
  );
}

/**
 * The operands `part` asks of, each where it is written: a bare or `extends` part's `&` operands,
 * parentheses dropped, each a trait or a shape of its own; another relation's whole part.
 */
function operandsOf(
  part: ConditionPartNode,
): readonly { readonly operand: TypeNode; readonly at: AnchoredSpan }[] {
  if (part.relation !== undefined && part.relation !== 'extends') {
    return [{ operand: part.operand, at: part.span }];
  }
  return meetOperandsOf(part.operand).map((operand) => ({ operand, at: operand.span }));
}

/** `node`'s operands through its `&`, parentheses dropped. */
function meetOperandsOf(node: TypeNode): readonly TypeNode[] {
  const inner = unparenthesizedType(node);
  return inner.kind === 'MeetType' ? inner.parts.flatMap(meetOperandsOf) : [inner];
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
