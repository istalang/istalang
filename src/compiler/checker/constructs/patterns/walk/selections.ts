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
import type { AlgebraRules } from '../../../types/algebra/algebra-rules.ts';
import { meetOf } from '../../../types/algebra/index.ts';
import { isEmpty } from '../../../types/algebra/questions.ts';
import { isYes } from '../../../types/type/answers.ts';
import type { AnyType, Type } from '../../../types/type/index.ts';
import { neverType, noneType } from '../../../types/type/primitives.ts';
import {
  literalMembers,
  namesOwnType,
  patternTypeOf,
  variantOwners,
} from '../../../types/written/pattern-types.ts';
import { writtenLiteral } from '../../../types/written/written-literals.ts';
import { downcastOf } from './kinds/downcasts.ts';
import { literalTypeOf, memberTaken, selectsMember } from './members.ts';
import { narrowedTo, ownTypeOf, partWithin, type ValuePart } from './parts.ts';
import { ruledOutSelection, type Selection } from './pattern-tests.ts';

/**
 * What `node`, a pattern that may fail and doesn't bind, selects of `part`: a selection, `refused`
 * after a report, or undefined when it selects nothing, so it is taken as it is.
 */
export function selectionOf(
  context: BodyContext,
  node: Pattern | PatternPart,
  part: ValuePart,
): Selection | 'refused' | undefined {
  const own = ownTypeOf(part);
  if (own.kind === 'any' && node.kind === 'LiteralPattern') {
    return literalThroughAny(context, node, part, own);
  }
  if (own.kind === 'any') {
    return isDowncasting(context, node, own)
      ? downcastSelection(context, node, part, own)
      : undefined;
  }
  if (own.kind === 'union') {
    return selectsMember(context, node, part)
      ? (memberTaken(context, node, part, own) ?? 'refused')
      : undefined;
  }
  const covered = coverOf(context, node, own);
  const rules = context.checker.typeRules;
  return covered !== undefined && isYes(isEmpty(meetOf(own, covered, rules), rules))
    ? ruledOutSelection(part)
    : undefined;
}

/**
 * The values of `own`, a part's type of no union, that `node` covers where it names a type or a
 * variant, or writes a literal (proposal 21, Rule 9): the literal's type, the type named, `own`
 * itself where it is an instance of the generic type or the enum of the variant named, else none.
 * Undefined where it covers no type a part's own can be judged by: a constant, a Float, a name
 * naming nothing a value has (reported where it stands), and a variant against a type not nominal.
 */
function coverOf(context: BodyContext, node: Pattern | PatternPart, own: Type): Type | undefined {
  if (node.kind === 'LiteralPattern') {
    return literalCoverOf(node);
  }
  const named = patternHead(node);
  const entity = named === undefined ? undefined : context.entityOf(lastName(named.path));
  switch (entity?.kind) {
    case 'variant':
      return own.kind === 'nominal'
        ? whetherOwn(own, own.entity.declaration === entity.enum)
        : undefined;
    case 'variants':
      return own.kind === 'nominal'
        ? whetherOwn(own, variantOwners(context.checker, [own], entity.name).length > 0)
        : undefined;
    case 'type':
    case 'primitive': {
      const naming = patternTypeOf(context.checker, entity);
      if (naming.kind === 'type') {
        return naming.type;
      }
      return naming.kind === 'generic'
        ? whetherOwn(own, namesOwnType(context.checker, entity, own))
        : undefined;
    }
    default:
      return undefined;
  }
}

/** `own` where `covered` says a pattern covers it, else no value. */
function whetherOwn(own: Type, covered: boolean): Type {
  return covered ? own : neverType;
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
  context: BodyContext,
  node: StructPattern | VariantCallPattern | NamePattern,
  part: ValuePart,
  from: AnyType,
): Selection | 'refused' {
  const downcast = downcastOf(context, node, { type: from, path: part.path });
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
    context.checker.typeRules,
  );
  return { test, part: inside, decided: false, shapeOf: () => undefined };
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
  const literal = literalTypeOf(node.value);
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
 * The type a literal pattern covers (Rule 9): its literal's, `None` for `none`; undefined for one
 * with no literal type (a Float, §4.3), which compares as written, and for any other pattern.
 */
export function literalCoverOf(node: Pattern | PatternPart): Type | undefined {
  if (node.kind !== 'LiteralPattern') {
    return undefined;
  }
  return node.value.kind === 'NoneLiteral' ? noneType : writtenLiteral(node.value);
}

/**
 * The part a pattern leaves to what binds it: a literal's narrowed to the literal's type
 * (`case "draft" as d` against a `String`), as only that value matched; any other's as it is.
 */
export function partLeft(
  node: Pattern | PatternPart,
  part: ValuePart,
  rules: AlgebraRules,
): ValuePart {
  const covered = literalCoverOf(node);
  return covered === undefined ? part : narrowedTo(part, covered, rules);
}

/**
 * Reports type arguments written in a pattern that selects no member of a union: only that one
 * gives them, to tell apart the members instantiating one generic type (§11.3).
 */
export function refuseTypeArguments(
  context: Pick<BodyContext, 'report'>,
  node: Pattern | PatternPart,
): void {
  const named = patternHead(node);
  if (named === undefined) {
    return;
  }
  const [first] = named.typeArguments;
  const last = named.typeArguments.at(-1);
  if (first !== undefined && last !== undefined) {
    context.report(
      checkerDiagnostics.typeArgumentsOutsideUnion(
        spanAcross(first.span, last.span),
        lastName(named.path).text,
      ),
    );
  }
}
