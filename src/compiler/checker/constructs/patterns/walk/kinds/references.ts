/**
 * A name that refers (§11.3): a variant, tested whatever its fields hold, and warned of where it has
 * any but `Unit` ones at the part's type arguments, which `V(...)` says it leaves; a type, a struct
 * without fields among them, which matches every value of the part's own type with no test, as `_`
 * does (types/written/pattern-types.ts); or a top-level constant (named qualified, since a bare
 * camelCase name binds), compared with `==` and acting as a guard for exhaustiveness.
 */

import type { NamePattern } from '../../../../../syntax/patterns.ts';
import { lastName } from '../../../../../syntax/tree/node.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { comparable } from '../../../../resolution/calls/equality.ts';
import type { PatternTest } from '../../../../surface/checked-pattern.ts';
import { typeMismatchOf } from '../../../../types/fitting/fit/index.ts';
import { sameNormalForm } from '../../../../types/identity/identity.ts';
import { unitType } from '../../../../types/type/primitives.ts';
import { needsInstance, selectionRefused } from '../../../../types/written/named-selection.ts';
import { namesOwnType, type PatternName } from '../../../../types/written/pattern-types.ts';
import { anyShape, guardShape } from '../../exhaustiveness/shape-forms.ts';
import type { JudgedCover, PatternHead } from '../covers.ts';
import { otherTypeNamed, type ValuePart } from '../parts.ts';
import type { Leaf } from '../pattern-tests.ts';
import { byHead, shapedTake } from '../takes.ts';
import { constructed, type Reporting } from '../taking.ts';
import { namedVariant, type VariantPart } from './named-variants.ts';

export function reference(
  walk: Reporting,
  node: NamePattern,
  part: ValuePart,
  head: PatternHead,
): Leaf | 'refused' {
  const { context } = walk;
  const name = lastName(node.path);
  const resolved = head.name?.binding;
  const entity = resolved?.entity;
  if (entity?.kind === 'variant' || entity?.kind === 'variants') {
    const chosen = namedVariant(walk, node, entity, part);
    if (chosen !== undefined && !holdsNothing(chosen)) {
      walk.report(checkerDiagnostics.bareVariantPattern(node.span, name.text));
    }
    return chosen === undefined ? 'refused' : variantLeaf(chosen);
  }
  if (resolved !== undefined && resolved.type.kind !== 'none') {
    return typeLeaf(walk, { span: node.span, name }, resolved, {
      type: part.type,
      cover: head.at(part.type),
    });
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
  at: { readonly span: NamePattern['span']; readonly name: NamePattern['path'][number] },
  name: PatternName,
  part: { readonly type: ValuePart['type']; readonly cover: JudgedCover | undefined },
): Leaf | 'refused' {
  if (part.type.kind === 'error') {
    return 'refused';
  }
  // A generic type named bare names none a type parameter's value is of, as on a union (§11.3).
  if (needsInstance(name, part.type)) {
    walk.report(
      selectionRefused({ kind: 'open' }, { span: at.span, name: at.name.text, given: 0 }),
    );
    return 'refused';
  }
  const judged = part.cover?.judged;
  if (namesOwnType(name.type, part.type) || (judged?.kind === 'met' && judged.whole)) {
    return { tests: [], take: byHead(() => anyShape) };
  }
  walk.report(otherTypeNamed(name.type, at, part.type));
  return 'refused';
}

/**
 * Whether `variant` holds nothing to take apart at the part's type arguments: no field, or only
 * `Unit` ones, as `Ok` of a `Result<Unit>`, so its name alone matches it fully.
 */
function holdsNothing(variant: VariantPart): boolean {
  return variant.fields.every((field) => sameNormalForm(field.type, unitType));
}

/** A variant named alone: its test, and whatever its fields hold. */
function variantLeaf({ test, key, fields }: VariantPart): Leaf {
  const shaped = () =>
    constructed(
      key,
      fields.map(() => anyShape),
    );
  return { tests: [test], take: byHead(shaped) };
}
