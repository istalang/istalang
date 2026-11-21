/**
 * What a pattern covers (proposal 21 design 7, Rule 9): the values it may match, and those every one
 * of which it matches, so a case taking them leaves the rest to later ones (Rule 14.4). Its one
 * judge is the meet with the part's own type (types/written/pattern-types.ts `coverJudged`).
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
 *   of its kind (members.ts), and a referring constant, a range and a comparison test values.
 */

import type { Entity } from '../../../../binder/entities.ts';
import { signedNumberOf } from '../../../../syntax/expressions/literals/numbers.ts';
import {
  type LiteralPattern,
  type Pattern,
  type PatternPart,
  patternHead,
} from '../../../../syntax/patterns.ts';
import { lastName } from '../../../../syntax/tree/node.ts';
import type { BodyContext } from '../../../contexts/body-context.ts';
import { constructorsOf } from '../../../types/algebra/constructors-of.ts';
import type { NominalType, Type } from '../../../types/type/index.ts';
import { floatType, neverType, noneType } from '../../../types/type/primitives.ts';
import {
  type CoverJudged,
  coverJudged,
  namesOwnType,
  patternTypeOf,
  variantOwners,
} from '../../../types/written/pattern-types.ts';
import { writtenLiteral } from '../../../types/written/written-literals.ts';

/**
 * What a pattern covers (the banner): the values it may match, and those its head surely does,
 * which all of it does where the rest of it tests nothing; `tests` where the head makes a test of
 * its own, a literal's comparison or a variant's tag.
 */
export interface Cover {
  readonly covers: Type;
  readonly surely: Type;
  readonly tests: boolean;
}

/** A pattern's cover, with what its one judge says of it against the part's own type. */
export interface JudgedCover extends Cover {
  readonly judged: CoverJudged;
}

/**
 * What `node` covers of a part whose own type is `own`, judged by the one judge (`coverJudged`);
 * undefined where it covers no type (`coverOf`).
 */
export function judgedCoverOf(
  context: BodyContext,
  node: Pattern | PatternPart,
  own: Type,
): JudgedCover | undefined {
  const cover = coverOf(context, node, own);
  return cover === undefined
    ? undefined
    : { ...cover, judged: coverJudged(own, cover.covers, context.checker.typeRules) };
}

/** What a literal pattern covers (the banner); undefined for a literal written wrong. */
export function literalCover(node: LiteralPattern): Cover | undefined {
  const { value } = node;
  if (value.kind === 'NoneLiteral') {
    return { covers: noneType, surely: noneType, tests: true };
  }
  const literal = writtenLiteral(value);
  if (literal !== undefined) {
    return { covers: literal, surely: literal, tests: true };
  }
  return signedNumberOf(value) === undefined
    ? undefined
    : { covers: floatType, surely: neverType, tests: true };
}

/**
 * What `node` covers of a part whose own type is `own` (the banner); undefined where it covers no
 * type: a pattern of no such kind, a name naming nothing a value has, or a variant or a generic
 * type named bare against a part of no nominal type, whose members selection reads instead.
 */
export function coverOf(
  context: BodyContext,
  node: Pattern | PatternPart,
  own: Type,
): Cover | undefined {
  if (node.kind === 'LiteralPattern') {
    return literalCover(node);
  }
  if (node.kind === 'AnyPattern') {
    const type = context.resolveType(node.type);
    return type.kind === 'any' ? { covers: type, surely: type, tests: false } : undefined;
  }
  const named = patternHead(node);
  const entity = named === undefined ? undefined : context.entityOf(lastName(named.path));
  if (entity === undefined) {
    return undefined;
  }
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
      return typeCover(context, entity, nominal);
    default:
      return undefined;
  }
}

/**
 * What a pattern naming the type `entity` covers: that type, or a generic one named bare the own
 * type `nominal` of the part where that is an instance of it; undefined where it names no type a
 * value has, or a generic one against a part of no nominal type.
 */
function typeCover(
  context: BodyContext,
  entity: Entity,
  nominal: NominalType | undefined,
): Cover | undefined {
  const naming = patternTypeOf(context.checker, entity);
  if (naming.kind === 'type') {
    return { covers: naming.type, surely: naming.type, tests: false };
  }
  if (naming.kind !== 'generic' || nominal === undefined) {
    return undefined;
  }
  const covered = namesOwnType(context.checker, entity, nominal) ? nominal : neverType;
  return { covers: covered, surely: covered, tests: false };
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
    tests: true,
  };
}
