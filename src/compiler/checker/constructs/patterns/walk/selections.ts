/**
 * What a pattern selects of a value before taking it apart (§8.3, §11.3): against an `any` value,
 * the type a downcast names (walk/kinds/downcasts.ts); against a union's, the members it matches
 * (members.ts). Either is a test, then the rest of the pattern against the value it selected, so
 * the walk takes both alike (walk/index.ts).
 *
 * - A test is membership (proposal 21, Rule 9): a pattern naming a type or writing a literal covers
 *   that type's values, and what it selects of a part is the part's values it covers, their meet.
 *   Judged against the part's own type (`ownTypeOf`), not what earlier cases left, a pattern that
 *   covers none of its values never matches (§11.3): a `never` test (checked-pattern.ts), and its
 *   case never runs. `x is String` with `x: "a"` covers all of `x`, and with `x: Int` none.
 * - A name that binds selects nothing, nor does a name naming the part's own type, which matches
 *   every value of it: an `any` type's, or a union's through its alias.
 * - A literal against an `any` type that took it whole selects it as a union's member is, as a
 *   downcast does its type.
 * - A literal leaves its literal type to what binds it, and type arguments are written only where a
 *   union's member is selected (§11.3).
 * - The types inside an `any` type are an open set, so a downcast acts as a guard for
 *   exhaustiveness; a union's members are a closed set, each a constructor
 *   (exhaustiveness/shapes.ts).
 */

import {
  type AnyPattern,
  isTakingApart,
  type LiteralPattern,
  type NamePattern,
  type Pattern,
  type PatternPart,
  patternHead,
  type StructPattern,
  type VariantCallPattern,
} from '../../../../syntax/patterns.ts';
import { lastName } from '../../../../syntax/tree/node.ts';
import { spanAcross } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { meetOf } from '../../../types/algebra/index.ts';
import { isBelow } from '../../../types/algebra/questions.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { isYes } from '../../../types/type/answers.ts';
import { outerLayoutOf } from '../../../types/type/computed-types.ts';
import type { AnyType, Type } from '../../../types/type/index.ts';
import { coverJudged, literalMembers, namesOwnType } from '../../../types/written/pattern-types.ts';
import { coverOf, literalCover } from './covers.ts';
import { downcastOf } from './kinds/downcasts.ts';
import { memberTaken, selectsMember } from './members.ts';
import { narrowedTo, ownTypeOf, partWithin, type ValuePart } from './parts.ts';
import { ruledOutSelection, type Selection } from './pattern-tests.ts';
import type { Reporting } from './taking.ts';

/**
 * What `node`, a pattern that may fail and doesn't bind, selects of `part`: a selection, `refused`
 * after a report, or undefined when it selects nothing, so it is taken as it is.
 */
export function selectionOf(
  walk: Reporting,
  node: Pattern | PatternPart,
  part: ValuePart,
): Selection | 'refused' | undefined {
  const { context } = walk;
  // An `any(…)` whose traits don't resolve was reported where they are written.
  if (node.kind === 'AnyPattern' && coverOf(context, node, ownTypeOf(part)) === undefined) {
    return 'refused';
  }
  const judged = judgedCover(walk, node, part);
  if (judged !== undefined) {
    return judged;
  }
  const own = ownTypeOf(part);
  // The rest of an `any` type is laid out as the `any` type, which a downcast tests (Rule 6).
  const laidOut = outerLayoutOf(own);
  if (laidOut.kind === 'any' && node.kind === 'LiteralPattern') {
    return literalThroughAny(context, node, part, laidOut);
  }
  if (laidOut.kind === 'any' && node.kind === 'AnyPattern') {
    return traitsWithin(context, node, part, laidOut);
  }
  if (laidOut.kind === 'any') {
    return isDowncasting(context, node, laidOut)
      ? downcastSelection(walk, node, part, laidOut)
      : undefined;
  }
  if (own.kind === 'union') {
    return selectsMember(context, node, part)
      ? (memberTaken(walk, node, part, own) ?? 'refused')
      : undefined;
  }
  return undefined;
}

/**
 * What the one judge (covers.ts) says of `node` against `part`, where it decides the selection:
 * ruled out where it covers none of its values; `refused`, after a report, where a question it
 * asks runs past its budget (Rule 2); where only an instantiation could tell and a type is tested,
 * not a value compared, the test of its meet, which each instantiation decides (`undecidedTest`),
 * but `refused`, after a report, where the pattern takes the value apart, a value an instantiation
 * may rule out having no parts. Undefined where it covers some, or no type is covered.
 */
function judgedCover(
  walk: Reporting,
  node: Pattern | PatternPart,
  part: ValuePart,
): Selection | 'refused' | undefined {
  const { context } = walk;
  const own = ownTypeOf(part);
  const cover = coverOf(context, node, own);
  if (cover === undefined) {
    return undefined;
  }
  const judged = coverJudged(own, cover.covers, context.checker.typeRules);
  switch (judged.kind) {
    case 'none':
      return ruledOutSelection(part);
    case 'budget':
      walk.report(checkerDiagnostics.questionTooLarge(node.span, 'Whether this pattern matches'));
      return 'refused';
    case 'undecided':
      if (node.kind === 'LiteralPattern') {
        return undefined;
      }
      return isTakingApart(node)
        ? refusedApart(walk, node, { own, covered: cover.covers })
        : undecidedTest(context, part, judged.type);
    default:
      return undefined;
  }
}

/**
 * The test of `part` against a pattern whose meet `met` with the part's own type only an
 * instantiation decides (§11.3): `x is String` with `x: T` tests for `T & String`, a member test
 * each instantiation makes concrete, as it does a union's it collapses (§8.1), so `T = String`
 * passes it, `T = Int` fails it, and `T = Int | String` tests the member. It says all there is to
 * match, and covers nothing for exhaustiveness, a guard.
 */
function undecidedTest(context: BodyContext, part: ValuePart, met: Type): Selection {
  const own = ownTypeOf(part);
  const step = { kind: 'member', union: own, member: met } as const;
  return {
    test: { kind: 'member', path: part.path, union: own, members: [met] },
    part: partWithin(part, met, [...part.path, step], context.checker.typeRules),
    decided: true,
    shapeOf: () => undefined,
  };
}

/**
 * `refused`, after reporting that `node` takes apart a value of `own` only an instantiation decides
 * as a value of `covered`, which an instantiation may leave none of (§11.3).
 */
function refusedApart(
  walk: Pick<Reporting, 'report'>,
  node: StructPattern | VariantCallPattern,
  { own, covered }: { readonly own: Type; readonly covered: Type },
): 'refused' {
  walk.report(checkerDiagnostics.takenApartUndecided(node.span, typeText(own), typeText(covered)));
  return 'refused';
}

/**
 * Whether `node`, against a part of the `any` type `type`, names a type to downcast to: a struct
 * or call pattern, or a name not naming `type` itself.
 */
function isDowncasting(
  context: BodyContext,
  node: Pattern | PatternPart,
  type: AnyType,
): node is StructPattern | VariantCallPattern | NamePattern {
  if (node.kind !== 'NamePattern') {
    return node.kind === 'StructPattern' || node.kind === 'VariantCallPattern';
  }
  const entity = context.entityOf(lastName(node.path));
  return entity === undefined || !namesOwnType(context.checker, entity, type);
}

/**
 * A downcast of `part`, whose own type is the `any` type `from`, then the rest of the pattern
 * against the value of the type it names; a guard for exhaustiveness, since the types inside an
 * `any` type are an open set.
 */
function downcastSelection(
  walk: Reporting,
  node: StructPattern | VariantCallPattern | NamePattern,
  part: ValuePart,
  from: AnyType,
): Selection | 'refused' {
  const downcast = downcastOf(walk, node, { type: from, path: part.path });
  if (downcast === 'ruledOut') {
    return ruledOutSelection(part);
  }
  if (downcast === undefined) {
    return 'refused';
  }
  const { test, to } = downcast;
  const inside = partWithin(
    part,
    to,
    [...part.path, { kind: 'downcast', to }],
    walk.context.checker.typeRules,
  );
  return { test, part: inside, decided: false, shapeOf: () => undefined };
}

/**
 * An `any(X)` pattern against `part`, whose own type is laid out as the `any` type `from` (§11.3):
 * nothing to test where every value of `from` meets `X`, else a downcast to the values that do,
 * their meet (`any(A) & any(X)` is `any(A & X)`), which picks out the variants of a type meeting
 * `X`; a guard for exhaustiveness, since the types inside an `any` type are an open set.
 */
function traitsWithin(
  context: BodyContext,
  node: AnyPattern,
  part: ValuePart,
  from: AnyType,
): Selection | undefined {
  const rules = context.checker.typeRules;
  const covered = coverOf(context, node, from)?.covers;
  if (covered === undefined || isYes(isBelow(from, covered, rules))) {
    return undefined;
  }
  const to = meetOf(from, covered, rules);
  return {
    test: { kind: 'downcast', path: part.path, from, to },
    part: partWithin(part, to, [...part.path, { kind: 'downcast', to }], rules),
    decided: true,
    shapeOf: () => undefined,
  };
}

/**
 * A literal against `part`, whose own type is the `any` type `from` that took the literal whole
 * (§4.2): the literal selected through it as a union's member is (`literalMembers`), the value
 * inside being the literal's own; a guard for exhaustiveness, since the types inside are an open
 * set. Undefined where the `any` type holds no such value, so the literal is compared as written.
 */
function literalThroughAny(
  context: BodyContext,
  node: LiteralPattern,
  part: ValuePart,
  from: AnyType,
): Selection | undefined {
  const rules = context.checker.typeRules;
  const literal = literalCover(node)?.covers;
  const [member] = literal === undefined ? [] : literalMembers([from], literal, rules);
  return member === undefined
    ? undefined
    : {
        test: { kind: 'member', path: part.path, union: from, members: [member] },
        part: narrowedTo(part, member, rules),
        decided: true,
        shapeOf: () => undefined,
      };
}

/**
 * Reports type arguments written in a pattern that selects no member of a union: only that one
 * gives them, to tell apart the members instantiating one generic type (§11.3).
 */
export function refuseTypeArguments(
  walk: Pick<Reporting, 'report'>,
  node: Pattern | PatternPart,
): void {
  const named = patternHead(node);
  if (named === undefined) {
    return;
  }
  const [first] = named.typeArguments;
  const last = named.typeArguments.at(-1);
  if (first !== undefined && last !== undefined) {
    walk.report(
      checkerDiagnostics.typeArgumentsOutsideUnion(
        spanAcross(first.span, last.span),
        lastName(named.path).text,
      ),
    );
  }
}
