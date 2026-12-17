/**
 * What a pattern selects of a value before taking it apart (§8.3, §11.3): against an `any` value,
 * the type a downcast names (walk/selecting/downcasts.ts); against a union's, the members it
 * matches (members.ts). Either is a test, then the rest of the pattern against the value it
 * selected, so the walk takes both alike (walk/index.ts).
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
 * - What is selected is a constructor of the part for exhaustiveness (walk/taking/takes.ts), a
 *   union's member and a type inside an `any` value alike, so a case selecting what an earlier one
 *   took is never reached; the types inside an `any` type are an open set, so only a case taking
 *   anything covers it.
 */

import type { Pattern, PatternPart } from '../../../../../syntax/patterns/index.ts';
import { isTakingApart, patternHead } from '../../../../../syntax/patterns/readings.ts';
import type { StructPattern, VariantCallPattern } from '../../../../../syntax/patterns/structs.ts';
import { lastName } from '../../../../../syntax/tree/node.ts';
import { spanAcross } from '../../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import type { AlgebraRules } from '../../../../types/algebra/algebra-rules.ts';
import { meetOf } from '../../../../types/algebra/index.ts';
import type { CoverJudged } from '../../../../types/algebra/patterns/coverage.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { outerLayoutOf } from '../../../../types/type/computed-types.ts';
import type { AnyType, Type, UnionType } from '../../../../types/type/index.ts';
import { isPrimitive } from '../../../../types/type/primitives.ts';
import { literalMembers, namesOwnType } from '../../../../types/written/patterns/pattern-types.ts';
import type { Selection } from '../outcomes/pattern-tests.ts';
import type { HeadName, JudgedCover, PatternHead } from '../taking/covers.ts';
import { narrowedTo, ownTypeOf, type ValuePart } from '../taking/parts.ts';
import type { Reporting } from '../taking/taking.ts';
import { downcastType } from './downcasts.ts';
import { memberTaken, partWithin } from './members.ts';

/**
 * Where a walk judges type arguments: the struct pattern naming its value's own type, if any
 * (`walkTargets`), and its subject's type before narrowing (proposal 19).
 */
interface Judging extends Reporting {
  readonly typed: StructPattern | undefined;
  readonly declared?: Type | undefined;
}

/**
 * Refuses type arguments `node` gives, unless they write its value's own type (`typed`) or the
 * union its subject was declared as (`declaredUnionAt`).
 */
export function refuseUnwritten(walk: Judging, node: Pattern | PatternPart, part: ValuePart): void {
  if (node !== walk.typed && declaredUnionAt(walk.declared, part) === undefined) {
    refuseTypeArguments(walk, node);
  }
}

/**
 * Whether `head`'s type arguments, written on a subject narrowing narrowed out of its declared
 * union, select a member of it other than one the subject holds (`part`), so it matches none of
 * its values: `case Box<String>{v}` on a subject known to hold a `Box<Int>`.
 */
export function writesAnotherMember(walk: Judging, head: PatternHead, part: ValuePart): boolean {
  const declared = declaredUnionAt(walk.declared, part);
  if (declared === undefined || (patternHead(head.node)?.typeArguments.length ?? 0) === 0) {
    return false;
  }
  const selection = selectionOf(walk, head, { type: declared, path: [] });
  if (selection === undefined || selection === 'refused') {
    return false;
  }
  const rules = walk.context.checker.typeRules;
  return (
    selection === 'ruledOut' ||
    isPrimitive(meetOf(selection.selects, ownTypeOf(part), rules), 'Never')
  );
}

/** The union the subject narrowing narrowed was declared as, where `part` is that subject. */
function declaredUnionAt(declared: Type | undefined, part: ValuePart): UnionType | undefined {
  return part.path.length === 0 && declared?.kind === 'union' ? declared : undefined;
}

/**
 * What `node`, a pattern that may fail and doesn't bind, selects of `part`: a selection, `refused`
 * after a report, or undefined when it selects nothing, so it is taken as it is.
 */
export function selectionOf(
  walk: Reporting,
  head: PatternHead,
  part: ValuePart,
): Selection | 'ruledOut' | 'refused' | undefined {
  const { node } = head;
  const own = ownTypeOf(part);
  if (refusesBareAlias(walk, head.name, own)) {
    return 'refused';
  }
  const cover = head.at(own);
  if (cover?.problem !== undefined) {
    walk.report(cover.problem);
    return 'refused';
  }
  // An `any(…)` whose traits don't resolve was reported where they are written.
  if (node.kind === 'AnyPattern' && cover === undefined) {
    return 'refused';
  }
  const decided = cover === undefined ? undefined : judgedSelection(walk, node, part, cover);
  if (decided !== undefined) {
    return decided;
  }
  // The rest of an `any` type is laid out as the `any` type, which a downcast tests (Rule 6).
  const laidOut = outerLayoutOf(own);
  if (laidOut.kind === 'any') {
    return selectionThroughAny(walk, head, { part, cover }, laidOut);
  }
  return own.kind === 'union' ? memberTaken(walk, head, part, own) : undefined;
}

/** What `head` selects of `part`, laid out as the `any` type `from`, its `cover` judged undecided. */
function selectionThroughAny(
  walk: Reporting,
  head: PatternHead,
  { part, cover }: { readonly part: ValuePart; readonly cover: JudgedCover | undefined },
  from: AnyType,
): Selection | 'ruledOut' | 'refused' | undefined {
  const { context } = walk;
  const { node } = head;
  if (node.kind === 'LiteralPattern') {
    return literalThroughAny(context, cover?.covers, part, from);
  }
  const judged = node.kind === 'AnyPattern' ? cover?.judged() : undefined;
  if (judged?.kind === 'met') {
    return traitsWithin(part, from, judged, context.checker.typeRules);
  }
  return isDowncasting(head, from) ? downcastSelection(walk, head, part, from) : undefined;
}

/**
 * What the one judge (taking/covers.ts) says of `node`'s `cover` against `part`, where it decides
 * the selection: ruled out where it covers none of its values; `refused`, after a report, where a
 * question it asks runs past its budget (Rule 2); where only an instantiation could tell and a type
 * is tested, not a value compared, the test of its meet, which each instantiation decides
 * (`undecidedTest`), but `refused`, after a report, where the pattern takes the value apart, a
 * value an instantiation may rule out having no parts. Undefined where it covers some.
 */
function judgedSelection(
  walk: Reporting,
  node: Pattern | PatternPart,
  part: ValuePart,
  cover: JudgedCover,
): Selection | 'ruledOut' | 'refused' | undefined {
  const { context } = walk;
  const judged = cover.judged();
  switch (judged.kind) {
    case 'none':
      return 'ruledOut';
    case 'budget':
      walk.report(checkerDiagnostics.questionTooLarge(node.span, 'Whether this pattern matches'));
      return 'refused';
    case 'undecided':
      if (node.kind === 'LiteralPattern') {
        return undefined;
      }
      return isTakingApart(node)
        ? refusedApart(walk, node, { own: ownTypeOf(part), covered: cover.covers })
        : undecidedTest(context, part, { met: judged.type, tested: cover.covers });
    default:
      return undefined;
  }
}

/**
 * The test of `part` against a pattern whose meet `met` with the part's own type only an
 * instantiation decides (§11.3): `x is String` with `x: T` tests for `T & String`, a member test
 * each instantiation makes concrete, as it does a union's it collapses (§8.1), so `T = String`
 * passes it, `T = Int` fails it, and `T = Int | String` tests the member. It says all there is to
 * match, and selects the `tested` type, as a difference of the part leaves it out.
 */
function undecidedTest(
  context: BodyContext,
  part: ValuePart,
  { met, tested }: { readonly met: Type; readonly tested: Type },
): Selection {
  const own = ownTypeOf(part);
  const step = { kind: 'member', union: own, member: met } as const;
  return {
    test: { kind: 'member', path: part.path, union: own, members: [met] },
    part: partWithin(part, met, [...part.path, step], context.checker.typeRules),
    selects: tested,
    decided: true,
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
function isDowncasting({ node, name }: PatternHead, type: AnyType): boolean {
  if (node.kind !== 'NamePattern') {
    return node.kind === 'StructPattern' || node.kind === 'VariantCallPattern';
  }
  const binding = name?.binding;
  // A qualified constant compares with the boxed value. It names no type to downcast to.
  return (
    binding === undefined ||
    (binding.entity.kind !== 'variable' && !namesOwnType(binding.type, type))
  );
}

/**
 * A downcast of `part`, whose own type is the `any` type `from`, then the rest of the pattern
 * against the value of the type it names.
 */
function downcastSelection(
  walk: Reporting,
  head: PatternHead,
  part: ValuePart,
  from: AnyType,
): Selection | 'ruledOut' | 'refused' {
  const to = downcastType(walk, head, ownTypeOf(part));
  if (to === 'ruledOut') {
    return 'ruledOut';
  }
  if (to === undefined) {
    return 'refused';
  }
  return castWithin(part, { from, to, decided: false }, walk.context.checker.typeRules);
}

/** What the one judge says of a pattern covering some of its part's values. */
type MetCover = Extract<CoverJudged, { readonly kind: 'met' }>;

/**
 * An `any(X)` pattern against `part`, whose own type is laid out as the `any` type `from` (§11.3),
 * as the one judge `met` it: nothing to test where every value of the part meets `X`, else a
 * downcast to the values that do, their meet laid out as the `any` type a downcast tests
 * (`any(A) & any(X)` is `any(A & X)`), which picks out the variants of a type meeting `X`.
 */
function traitsWithin(
  part: ValuePart,
  from: AnyType,
  met: MetCover,
  rules: AlgebraRules,
): Selection | undefined {
  if (met.whole) {
    return undefined;
  }
  return castWithin(part, { from, to: outerLayoutOf(met.type), decided: true }, rules);
}

/** A checked downcast changes the path and the value seen by any remaining tests. */
function castWithin(
  part: ValuePart,
  cast: { readonly from: AnyType; readonly to: Type; readonly decided: boolean },
  rules: AlgebraRules,
): Selection {
  const { from, to, decided } = cast;
  return {
    test: { kind: 'downcast', path: part.path, from, to },
    part: partWithin(part, to, [...part.path, { kind: 'downcast', to }], rules),
    selects: to,
    decided,
  };
}

/**
 * A literal against `part`, whose own type is the `any` type `from` that took the literal whole
 * (§4.2): the literal selected through it as a union's member is (`literalMembers`), the value
 * inside being the literal's own. Undefined where the `any` type holds no such value, so the
 * literal is compared as written.
 */
function literalThroughAny(
  context: BodyContext,
  literal: Type | undefined,
  part: ValuePart,
  from: AnyType,
): Selection | undefined {
  const rules = context.checker.typeRules;
  const [member] = literal === undefined ? [] : literalMembers([from], literal, rules);
  return member === undefined
    ? undefined
    : {
        test: { kind: 'member', path: part.path, union: from, members: [member] },
        part: narrowedTo(part, member, rules),
        selects: member,
        decided: true,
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

/**
 * Reports a generic alias `name` names bare, which names no one type to select (§11.3), whatever
 * members the part of type `own` holds; an `any` value's downcast refuses it as any generic type
 * (5154). Whether it reported.
 */
function refusesBareAlias(walk: Reporting, name: HeadName | undefined, own: Type): boolean {
  if (name === undefined || outerLayoutOf(own).kind === 'any') {
    return false;
  }
  const { binding, written, identifier } = name;
  if (binding?.type.kind !== 'genericAlias' || written.typeArguments.length > 0) {
    return false;
  }
  walk.report(checkerDiagnostics.genericAliasPattern(written.span, identifier.text));
  return true;
}
