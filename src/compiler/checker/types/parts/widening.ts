/**
 * Widening (proposal 21, Rule 11; §4.3, §7.1): a type with its refinements dropped wherever a value
 * of it gives them, the one widening every caller applies.
 *
 * A refinement narrows a type to some of its values: a literal type its base's, a sendable or inert
 * function type the plain one's. What a difference takes out is no part a value holds, so it stays.
 * Widening drops it in each part as the part's variance allows
 * (../type/form-variance.ts): a covariant part widens (items, fields, results), a contravariant one
 * never (a parameter keeps its sendability, B128), and an invariant one only in a value just built
 * from literals, which no alias can still see at the old type. How far it reaches beyond that is the
 * value's origin, since that decides whether the value converts into the wider type:
 * - **kept**, a value held as it is, as a `let` holds its initializer (§7.1). A union's literal
 *   members, a tag, stay: a tag is laid out apart from its base, so widening it would convert the
 *   value.
 * - **joined**, a value converted into what several agree on (Rule 5, §4.3): a tag, and a member
 *   parameter standing for one (a field loop's key, §11.2), widen to their base too, and an
 *   optional's inner type widens, kept optional.
 * - **built**, a value just built from literals of items, which converts as its items do (§4.3):
 *   joined, at invariant parts too.
 * - **inferred**, a stored producer contributing to an inferred type: singleton parts widen, while
 *   a function retains its qualifiers and a meet or difference its declared constraints.
 * - **expected**, a type expected of values rather than a value's: its function types are made plain
 *   where values of plain ones fail it, while its literal types name what is expected and stay.
 */

import { differenceOf, optionalOf } from '../algebra/index.ts';
import { unionStoodFor } from '../conditions/reading/open-bounds.ts';
import { optionalInner, sameNormalForm, sharedLiteralBase } from '../identity/identity.ts';
import { argumentVariances, childVariances, type FormVariance } from '../type/form-variance.ts';
import { sendType } from '../type/functions/function-qualifiers.ts';
import { functionType } from '../type/functions/function-types.ts';
import type { Type } from '../type/index.ts';
import { baseOf } from '../type/literals.ts';
import { typeChildren, withTypeChildren } from '../type/type-children.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { mapChildren } from './type-parts.ts';

/** Where a widened type's value comes from, which decides how far widening reaches (the banner). */
export type WideningOrigin = 'kept' | 'joined' | 'built' | 'expected' | 'inferred';

/**
 * `type` without its refinements wherever a value of `origin` gives one (the banner); `type` itself
 * when it has none, so it still reads as the alias it was written through.
 */
export function widened(type: Type, origin: WideningOrigin, rules: TypeRules): Type {
  const converted =
    origin === 'joined' || origin === 'built' ? convertedBase(type, origin, rules) : undefined;
  if (converted !== undefined) {
    return converted;
  }
  if (type.kind === 'literal') {
    return origin === 'expected' ? type : baseOf(type);
  }
  const held = spelledAs(type, widenedChildren(type, origin, rules));
  return held.kind === 'function' && origin !== 'inferred'
    ? spelledAs(type, functionType({ ...held, send: sendType(rules, 'plain') }))
    : held;
}

/**
 * What a converted value of `type` widens to as a whole: an optional's inner type widened, kept
 * optional; the base of a tag or of a member parameter standing for one; undefined for any other
 * type.
 */
function convertedBase(type: Type, origin: WideningOrigin, rules: TypeRules): Type | undefined {
  const inner = optionalInner(type);
  if (inner !== undefined) {
    const wide = widened(inner, origin, rules);
    return wide === inner ? type : optionalOf(wide, rules);
  }
  const union = unionStoodFor(type, rules);
  return sharedLiteralBase(type) ?? (union === undefined ? undefined : sharedLiteralBase(union));
}

function widenedChildren(type: Type, origin: WideningOrigin, rules: TypeRules): Type {
  if (origin === 'inferred' && (type.kind === 'meet' || type.kind === 'difference')) {
    return type;
  }
  const widen = (part: Type) => widened(part, origin, rules);
  switch (type.kind) {
    case 'union':
    case 'meet':
      return mapChildren(type, (child) => (child.kind === 'literal' ? child : widen(child)), rules);
    case 'difference':
      // What it takes out stays: widened, `(Int, Int) - (0, 0)` would take out every pair.
      return differenceOf(type.of.kind === 'literal' ? type.of : widen(type.of), type.minus, rules);
    case 'tuple':
    case 'anonymous':
    case 'function':
    case 'nominal': {
      const variances =
        type.kind === 'nominal' ? argumentVariances(type, rules) : childVariances(type);
      return withTypeChildren(
        type,
        typeChildren(type).map((child, index) =>
          widensAt(variances[index], origin) ? widen(child) : child,
        ),
      );
    }
    default:
      return type;
  }
}

/** Whether a part related by `variance` widens in a value of `origin` (Rule 11). */
function widensAt(variance: FormVariance | undefined, origin: WideningOrigin): boolean {
  switch (variance?.kind) {
    case 'covariant':
      return true;
    case 'same':
      return origin === 'built';
    default:
      return false;
  }
}

/** `wider`, or `type` as it is spelled where widening changed nothing. */
function spelledAs(type: Type, wider: Type): Type {
  return sameNormalForm(wider, type) ? type : { ...wider, alias: undefined };
}
