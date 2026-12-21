/**
 * What a pattern covers (proposal 21 design 7, Rule 9): the values it may match, and those every
 * one of which it matches, so a case taking them leaves the rest to later ones (Rule 14.4). Its one
 * judge is the meet with the part's own type (types/written/patterns/pattern-types.ts
 * `coverJudged`).
 *
 * - A literal covers its literal type, surely; `none` covers `None`. A Float literal has no literal
 *   type (§4.3), so it covers every `Float`, surely none of them.
 * - A type pattern covers its type, surely, an alias the type it stands for; a generic type named
 *   bare, the part's own type where that is an instance of it.
 * - A variant covers its enum's values against a part of that enum where it holds a value (Rule 8),
 *   surely all of them only where no other variant holds one, since the values of one variant are
 *   no type.
 * - An `any(X)` pattern covers its `any` type, surely: every value of a type meeting `X` (§11.3).
 * - A tuple, array or `struct{…}` pattern covers no type: what it selects of a union is the members
 *   of its kind (../selecting/members.ts), and a referring constant, a range and a comparison test
 *   values.
 *
 * A head is resolved once per node walked (`resolveHead`), and every part of the walk reads that one
 * head. Its name is read then, in walk order. What it covers is read when a selection, a member
 * choice or the take of its contents asks, once per own type (`at`), and judged when asked
 * (`judged()`). The laziness is part of what a check depends on: covering and judging read the
 * declarations an enum or alias names, which a pattern's replayed reads record, so a `Never` part
 * and a call or braces refused before selection depend on none of them. Copying a head or cover
 * reads nothing.
 */

import type { Diagnostic } from '../../../../../../foundation/diagnostics/diagnostic.ts';
import { memo } from '../../../../../../foundation/structures/memo/index.ts';
import { signedNumberOf } from '../../../../../syntax/expressions/literals/numbers.ts';
import type {
  LiteralPattern,
  NamePattern,
  Pattern,
  PatternPart,
} from '../../../../../syntax/patterns/index.ts';
import { patternHead } from '../../../../../syntax/patterns/readings.ts';
import { type Identifier, lastName } from '../../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../../syntax/tree/positions.ts';
import type { NamedType } from '../../../../../syntax/types/index.ts';
import type { BodyContext } from '../../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { comparisonOf } from '../../../../surface/body/equality-fit.ts';
import { numericType } from '../../../../surface/declared/constants/literal-forms.ts';
import { type CoverJudged, coverJudged } from '../../../../types/algebra/patterns/coverage.ts';
import { numericDiagnostic } from '../../../../types/fitting/fit/numeric/diagnostics.ts';
import type { NominalType, Type } from '../../../../types/type/index.ts';
import { floatType, neverType, noneType } from '../../../../types/type/primitives.ts';
import {
  namesOwnType,
  type PatternName,
  patternName,
  variantOwners,
} from '../../../../types/written/patterns/pattern-types.ts';
import { writtenLiteral } from '../../../../types/written/written-literals.ts';
import { constructorsOf } from '../../exhaustiveness/constructors-of.ts';

/**
 * What a pattern covers (the banner): the values it may match, and those its head surely does,
 * which all of it does where every part it takes apart takes all of its own (takes.ts).
 */
interface Cover {
  readonly problem?: Diagnostic<AnchoredSpan> | undefined;
  readonly covers: Type;
  readonly surely: Type;
}

/** A pattern's cover, with what its one judge says of it against the part's own type. */
export interface JudgedCover extends Cover {
  /** What the one judge says, judged on the first call (the banner). */
  readonly judged: () => CoverJudged;
}

/** What a head reads: its name, and what it covers of a part's own type (the banner). */
export interface HeadReading {
  readonly name: HeadName | undefined;
  readonly at: (own: Type) => JudgedCover | undefined;
}

/** A pattern node with its head, resolved once for the whole walk of the node. */
export interface PatternHead extends HeadReading {
  readonly node: Pattern | PatternPart;
}

/** A written head may be unbound while its file is being edited. */
export interface HeadName {
  readonly written: NamePattern | NamedType;
  readonly identifier: Identifier;
  readonly binding: PatternName | undefined;
}

/** Reads the binding of a pattern's head name or of the type a destructuring target names. */
export function nameOfHead(
  context: BodyContext,
  written: HeadName['written'] | undefined,
): HeadName | undefined {
  if (written === undefined) {
    return undefined;
  }
  const identifier = lastName(written.path);
  const entity = context.entityOf(identifier);
  return {
    written,
    identifier,
    binding: entity === undefined ? undefined : patternName(context.checker, entity),
  };
}

/**
 * Why `name` names no type a pattern can test, wherever it stands: a generic alias named bare
 * stands for no one type without its type arguments (§11.3); undefined for any other name.
 */
export function bareAliasProblem(name: HeadName | undefined): Diagnostic<AnchoredSpan> | undefined {
  return name?.binding?.type.kind === 'genericAlias' && name.written.typeArguments.length === 0
    ? checkerDiagnostics.genericAliasPattern(name.written.span, name.identifier.text)
    : undefined;
}

/** The head of `node`: its name read now, what it covers read when asked (the banner). */
export function resolveHead(context: BodyContext, node: Pattern | PatternPart): PatternHead {
  const name = nameOfHead(context, patternHead(node));
  const readings = new Map<Type, JudgedCover | undefined>();
  const rules = context.checker.typeRules;
  return {
    node,
    name,
    at: (own) =>
      memo(readings, own, () => {
        const cover =
          fixedCover(context, node, own) ??
          (name?.binding === undefined ? undefined : namedCover(context, name.binding, own));
        if (cover === undefined) {
          return;
        }
        let result: CoverJudged | undefined;
        return {
          ...cover,
          judged: () => {
            result ??= coverJudged(own, cover.covers, rules);
            return result;
          },
        };
      }),
  };
}

/** What a literal pattern covers (the banner); undefined for a literal written wrong. */
function literalCover(context: BodyContext, node: LiteralPattern, own: Type): Cover | undefined {
  const { value } = node;
  if (value.kind === 'NoneLiteral') {
    return { covers: noneType, surely: noneType };
  }
  const literal = writtenLiteral(value);
  const number = signedNumberOf(value);
  if (number !== undefined) {
    const producer = { type: literal ?? floatType, numeric: number };
    const match = comparisonOf(context.checker, { type: own }, producer);
    if (match !== undefined && 'problem' in match) {
      return {
        covers: own,
        surely: neverType,
        problem: numericDiagnostic(match.problem, value.span, match.producer.type, match.target),
      };
    }
    if (match?.fit.conversion.kind === 'numeric') {
      return {
        covers: match.side === 'right' ? numericType(match.fit.conversion.value) : own,
        surely: neverType,
      };
    }
  }
  if (literal !== undefined) {
    return { covers: literal, surely: literal };
  }
  return number === undefined ? undefined : { covers: floatType, surely: neverType };
}

/**
 * What `node` covers of a part whose own type is `own` (the banner); undefined where it covers no
 * type: a pattern of no such kind, a name naming nothing a value has, or a variant or a generic
 * type named bare against a part of no nominal type, whose members selection reads instead.
 */
function fixedCover(
  context: BodyContext,
  node: Pattern | PatternPart,
  own: Type,
): Cover | undefined {
  if (node.kind === 'LiteralPattern') {
    return literalCover(context, node, own);
  }
  if (node.kind === 'AnyPattern') {
    const type = context.resolveType(node.type);
    return type.kind === 'any' ? { covers: type, surely: type } : undefined;
  }
  return undefined;
}

function namedCover(context: BodyContext, name: PatternName, own: Type): Cover | undefined {
  const { entity } = name;
  const nominal = own.kind === 'nominal' ? own : undefined;
  switch (entity.kind) {
    case 'variant':
      return nominal === undefined
        ? undefined
        : variantCover(context, nominal, {
            name: entity.variant.name.text,
            declared: nominal.entity.declaration === entity.enum,
          });
    case 'variants':
      return nominal === undefined
        ? undefined
        : variantCover(context, nominal, {
            name: entity.name,
            declared: variantOwners(context.checker, [nominal], entity.name).length > 0,
          });
    case 'type':
    case 'primitive':
      return typeCover(name, nominal);
    default:
      return undefined;
  }
}

/**
 * What a pattern naming the type `entity` covers: that type, or a generic one named bare the own
 * type `nominal` of the part where that is an instance of it; undefined where it names no type a
 * value has, or a generic one against a part of no nominal type.
 */
function typeCover(name: PatternName, nominal: NominalType | undefined): Cover | undefined {
  const naming = name.type;
  if (naming.kind === 'type') {
    return { covers: naming.type, surely: naming.type };
  }
  if (naming.kind !== 'generic' || nominal === undefined) {
    return undefined;
  }
  const covered = namesOwnType(naming, nominal) ? nominal : neverType;
  return { covers: covered, surely: covered };
}

/**
 * What the variant `name` covers of a part of the enum `own`, which `declared` it: the enum's
 * values where the variant holds one (Rule 8: a payload with no value empties it), surely all of
 * them where no other variant holds one.
 */
function variantCover(
  context: BodyContext,
  own: NominalType,
  { name, declared }: { readonly name: string; readonly declared: boolean },
): Cover {
  const split = constructorsOf(own, context.checker.typeRules);
  const holding = split.kind === 'variants' ? split.variants.map((variant) => variant.name) : [];
  const holds = declared && holding.includes(name);
  return {
    covers: holds ? own : neverType,
    surely: holds && holding.length === 1 ? own : neverType,
  };
}
