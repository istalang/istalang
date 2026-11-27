/**
 * What a pattern refused where it stands binds (§11.3, §4.5): a call pattern naming no variant,
 * braces after a variant's name, a construct that could fail to match standing in a target. Each
 * is reported once, and its names bound at the error type (`bindAt`), so their uses resolve with
 * nothing more to report.
 */

import type { Pattern, PatternPart, RestPattern } from '../../../../syntax/patterns/index.ts';
import { targetNames } from '../../../../syntax/patterns/readings.ts';
import { lastName } from '../../../../syntax/tree/node.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { PartBinding } from '../../../surface/patterns/checked-pattern.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { namesOwnType } from '../../../types/written/patterns/pattern-types.ts';
import { anyShape, guardShape, type Shape } from '../exhaustiveness/shape-forms.ts';
import type { PatternHead } from './covers.ts';
import type { ItemTaking } from './kinds/arrays.ts';
import { takeVariantBraces, variantBraced } from './kinds/variant-calls.ts';
import type { ValuePart } from './parts.ts';
import { type Take, takenWhole } from './takes.ts';

/** What refusing needs of a pattern's walk (index.ts): whether it may fail, and the names bound. */
export interface Refusing extends ItemTaking {
  /** Whether the pattern may fail to match: a case's or an `is`'s, never a target's. */
  readonly refutable: boolean;
  readonly bindings: PartBinding[];
  /** Every spelling that binds a part or explicitly discards it uses the same ownership rule. */
  readonly bind: (target: RestPattern['target'], part: ValuePart) => void;
}

/** A refused pattern as walked: its shape for exhaustiveness, at the part it stands at. */
interface Refused {
  readonly shape: Shape;
  readonly part: ValuePart;
}

/**
 * `head`'s node, a call pattern naming no variant, reported; undefined for any other pattern. Its
 * arguments are each taken over the error type, so their names bind and what they compare with is
 * checked, in a target only bound, which must always match. Naming its value's own type, it meant
 * the value whole, so it covers it and nothing more is reported of its `match`; naming any other,
 * it covers nothing.
 */
export function refusedCall(
  walk: Refusing,
  { node, name }: PatternHead,
  part: ValuePart,
): Refused | undefined {
  const binding = name?.binding;
  const entity = binding?.entity;
  if (
    node.kind !== 'VariantCallPattern' ||
    entity?.kind === 'variant' ||
    entity?.kind === 'variants'
  ) {
    return undefined;
  }
  if (entity !== undefined) {
    walk.report(
      checkerDiagnostics.notVariantCalled(node.callee.span, lastName(node.callee.path).text),
    );
  }
  if (walk.refutable) {
    for (const argument of node.arguments) {
      walk.take(argument, { type: errorType, path: part.path });
    }
  } else {
    bindAt(walk, node, part, errorType);
  }
  const covers = binding !== undefined && namesOwnType(binding.type, part.type);
  return { shape: covers ? anyShape : guardShape, part };
}

/**
 * `head`'s node, braces after a variant's name, reported (§11.3), nothing selected of its part
 * first; undefined for any other pattern. A target's binds at the error type
 * (kinds/variant-calls.ts).
 */
export function refusedBraces(
  walk: Refusing,
  { node, name }: PatternHead,
  part: ValuePart,
): Refused | undefined {
  const braced = variantBraced(name?.binding?.entity, node);
  if (braced === undefined) {
    return undefined;
  }
  walk.report(checkerDiagnostics.variantInBracesPattern(node.span, braced.name));
  if (!walk.refutable) {
    bindAt(walk, node, part, errorType);
    return { shape: anyShape, part };
  }
  return { shape: takeVariantBraces(walk, braced, part), part };
}

/**
 * A construct that could fail to match, standing in a target, which must always match: reported
 * once, its names bound at the error type (`bindAt`). Nothing inside it is taken apart, so a
 * target's parts are fields and tuple elements only.
 */
export function refused(walk: Refusing, node: Pattern | PatternPart, part: ValuePart): Take {
  walk.report(checkerDiagnostics.refutableTarget(node.span));
  bindAt(walk, node, part, errorType);
  return takenWhole(part);
}

/**
 * Binds each name `node` binds at `type`, the error type or `Never`, to the part it stands at: what
 * a pattern that isn't taken apart, refused where it stands, naming nothing or never running,
 * binds, so each use of its names resolves with nothing more to report, and an or-pattern's
 * alternatives still agree on them. In a case, a bare name the binder didn't make a variable refers
 * to something, so it binds nothing.
 */
export function bindAt(
  walk: Refusing,
  node: Pattern | PatternPart,
  part: ValuePart,
  type: Type,
): void {
  const names = new Set(
    targetNames(node).flatMap((name) => {
      const entity = walk.context.entityOf(name);
      if (entity?.kind === 'variable') {
        return [entity.name];
      }
      return walk.refutable ? [] : [name];
    }),
  );
  for (const name of names) {
    walk.bind(name, { type, path: part.path });
  }
}
