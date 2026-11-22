/**
 * A name that refers (§11.3): a variant, tested whatever its fields hold, and warned of where it has
 * any but `Unit` ones at the part's type arguments, which `V(...)` says it leaves; a type, a struct
 * without fields among them, which matches every value of the part's own type with no test, as `_`
 * does (types/written/pattern-types.ts); or a top-level constant (named qualified, since a bare
 * camelCase name binds), compared with `==` and acting as a guard for exhaustiveness.
 */

import type { Entity } from '../../../../../binder/entities.ts';
import type { NamePattern } from '../../../../../syntax/patterns.ts';
import { lastName } from '../../../../../syntax/tree/node.ts';
import type { BodyContext } from '../../../../contexts/body-context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { comparable } from '../../../../resolution/calls/equality.ts';
import type { PatternTest } from '../../../../surface/checked-pattern.ts';
import { typeMismatchOf } from '../../../../types/fitting/fit/index.ts';
import { sameNormalForm } from '../../../../types/identity/identity.ts';
import type { Type } from '../../../../types/type/index.ts';
import { unitType } from '../../../../types/type/primitives.ts';
import {
  namedSelection,
  namesOwnType,
  patternTypeOf,
  selectionRefused,
} from '../../../../types/written/pattern-types.ts';
import { anyShape, guardShape } from '../../exhaustiveness/shape-forms.ts';
import { judgedCoverOf } from '../covers.ts';
import { otherTypeNamed, type ValuePart } from '../parts.ts';
import type { Leaf } from '../pattern-tests.ts';
import { type HeadedPart, headedTake, shapedTake, typedTake } from '../takes.ts';
import { constructed, type Reporting } from '../taking.ts';
import { namedVariant, type VariantPart } from './named-variants.ts';

export function reference(
  walk: Reporting,
  node: NamePattern,
  { part, head }: HeadedPart,
): Leaf | 'refused' {
  const { context } = walk;
  const name = lastName(node.path);
  const entity = context.entityOf(name);
  if (entity?.kind === 'variant' || entity?.kind === 'variants') {
    const chosen = namedVariant(walk, node, entity, part);
    if (chosen !== undefined && !holdsNothing(chosen)) {
      walk.report(checkerDiagnostics.bareVariantPattern(node.span, name.text));
    }
    return chosen === undefined ? 'refused' : variantLeaf(context, chosen, head);
  }
  if (entity !== undefined && patternTypeOf(context.checker, entity).kind !== 'none') {
    return typeLeaf(walk, node, entity, { part, head });
  }
  const constant = context.checker.constantNamed(context.module, name);
  if (constant === undefined) {
    if (entity !== undefined) {
      walk.report(checkerDiagnostics.notPatternName(node.span, name.text));
    }
    return 'refused';
  }
  if (!comparable(constant.type, part.type)) {
    walk.report(typeMismatchOf(node.span, part.type, constant.type));
  }
  const test: PatternTest = {
    kind: 'equal',
    path: part.path,
    value: { kind: 'constant', name },
    negated: false,
  };
  return { tests: [test], take: shapedTake(guardShape) };
}

/**
 * A type pattern, the type `entity` named at `node`: it matches every value of its part, which
 * must be of that type, or of a type below it (proposal 21, Rule 9: `"a"` is a `String`), so
 * nothing is tested and it covers the type (§11.4). A generic type takes its type arguments from
 * the part; a generic alias stands for no one type, so it names none.
 */
function typeLeaf(
  walk: Reporting,
  node: NamePattern,
  entity: Entity,
  { part, head }: HeadedPart,
): Leaf | 'refused' {
  const { context } = walk;
  if (part.type.kind === 'error') {
    return 'refused';
  }
  // A generic type named bare names none a type parameter's value is of, as on a union (§11.3).
  const selection = namedSelection(context.checker, entity, undefined, part.type);
  if (selection !== undefined && selection.kind !== 'members') {
    const at = { span: node.span, name: lastName(node.path).text, given: 0 };
    walk.report(selectionRefused(selection, at));
    return 'refused';
  }
  if (namesOwnType(context.checker, entity, part.type) || isWhollyCovered(context, node, part)) {
    return { tests: [], take: typedTake(head) };
  }
  const named = { span: node.span, name: lastName(node.path) };
  walk.report(otherTypeNamed(context.checker, entity, named, part.type));
  return 'refused';
}

/**
 * Whether `variant` holds nothing to take apart at the part's type arguments: no field, or only
 * `Unit` ones, as `Ok` of a `Result<Unit>`, so its name alone matches it fully.
 */
function holdsNothing(variant: VariantPart): boolean {
  return variant.fields.every((field) => sameNormalForm(field.type, unitType));
}

/** A variant named alone, its head surely taking `head`: its test, and whatever its fields hold. */
function variantLeaf(context: BodyContext, { test, key, fields }: VariantPart, head: Type): Leaf {
  const shaped = () =>
    constructed(
      key,
      fields.map(() => anyShape),
    );
  return { tests: [test], take: headedTake(context.checker.typeRules, { head, shaped }) };
}

/** Whether the one judge says `node` covers every value of `part` (../covers.ts). */
function isWhollyCovered(context: BodyContext, node: NamePattern, part: ValuePart): boolean {
  const judged = judgedCoverOf(context, node, part.type)?.judged;
  return judged?.kind === 'met' && judged.whole;
}
