/**
 * Widening (§4.3): a type with its refinements dropped, at any depth.
 *
 * A refinement narrows a type to some of its values, which still fit wherever the wider type is
 * expected (fitting/assignable.ts, `isAssignable`). A type decided by one value but meant to hold
 * others is widened:
 * - a `let` without a written type holds its initializer's type widened, since a later assignment
 *   may give any value of the wider type (§7.1);
 * - producers of one value that disagree agree on the first one's type widened, when it fits them
 *   all (rules/agreement.ts).
 * A refined value is a value of the widened type as it is, at run time too, which is why a union of
 * literals, a tag, isn't widened here: agreement decides on its base and converts it. Every
 * refinement is dropped here, so a new one widens by adding its case. A sendable or inert function
 * type widens to the plain function type of the same signature wherever a value gives one, its
 * covariant parts (§6.4, Rule 11: a parameter keeps its sendability, B128), and a literal
 * type to its base (§4.3), but only as the whole type: a literal type inside another one is a value a
 * container holds, which no conversion reaches (../fitting/fit/index.ts), so `"a"` and `"b"` agree
 * on `String`.
 */

import { sameNormalForm } from '../identity/identity.ts';
import { argumentVariances, childVariances } from '../type/form-variance.ts';
import { functionType, plainSend } from '../type/function-types.ts';
import type { Type } from '../type/index.ts';
import { baseOf } from '../type/primitives.ts';
import { typeChildren, withTypeChildren } from '../type/type-children.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { mapChildren } from './type-parts.ts';

/**
 * `type` without its refinements, nor those of any type it is built from: `type` itself when it
 * has none, so it still reads as the alias it was written through; else a type no alias wrote.
 * A union it is built from is built again by the program's `rules`.
 */
export function widened(type: Type, rules: TypeRules): Type {
  return type.kind === 'literal' ? baseOf(type) : plainFunctionsWidened(type, rules);
}

/**
 * `type` with its function types made plain wherever a value of it gives one (§6.4): the whole, a
 * union's members, and its covariant parts (Rule 11), never a parameter or an invariant argument,
 * where a plain function would be taken in a sendable one's place. Its literal types are kept.
 */
export function plainFunctionsWidened(type: Type, rules: TypeRules): Type {
  const children = widenedParts(type, rules);
  const wider =
    children.kind === 'function' ? functionType({ ...children, send: plainSend }) : children;
  return sameNormalForm(wider, type) ? type : { ...wider, alias: undefined };
}

/** `type` with the parts a value of it gives widened (`plainFunctionsWidened`). */
function widenedParts(type: Type, rules: TypeRules): Type {
  switch (type.kind) {
    case 'union':
    case 'meet':
    case 'difference':
      return mapChildren(type, (child) => plainFunctionsWidened(child, rules), rules);
    case 'tuple':
    case 'anonymous':
    case 'function':
    case 'nominal': {
      const variances =
        type.kind === 'nominal'
          ? argumentVariances(type, rules.varianceOf(type.entity.declaration))
          : childVariances(type);
      return withTypeChildren(
        type,
        typeChildren(type).map((child, index) =>
          variances[index]?.kind === 'covariant' ? plainFunctionsWidened(child, rules) : child,
        ),
      );
    }
    default:
      return type;
  }
}
