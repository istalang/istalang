/**
 * Widening (§4.3): a type with its refinements dropped wherever a value of it gives them.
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
 * type widens to the plain function type of the same signature, and a literal type to its base
 * (§4.3), wherever a value gives one: the whole and its covariant parts (Rule 11), never a part a
 * value takes in (a parameter keeps its sendability, B128).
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
 * `type` without its refinements wherever a value of it gives one (Rule 11): a literal type as its
 * base, the whole or at a covariant part (`Array<"a">` is `Array<String>`), and a function type made
 * plain; never a union's literal members, a tag laid out apart from its base, nor a part a value
 * takes in. `type` itself when it has none, so it still reads as the alias it was written through.
 */
export function widened(type: Type, rules: TypeRules): Type {
  return type.kind === 'literal' ? baseOf(type) : partsWidened(type, rules, widened);
}

/**
 * `type` with its function types made plain wherever a value of it gives one (§6.4): the whole, a
 * union's members, and its covariant parts (Rule 11), never a parameter or an invariant argument,
 * where a plain function would be taken in a sendable one's place. Its literal types are kept: an
 * expected type, widened only where producers of plain functions fail it, keeps what it names.
 */
export function plainFunctionsWidened(type: Type, rules: TypeRules): Type {
  return partsWidened(type, rules, plainFunctionsWidened);
}

/**
 * `type` made plain if a function type, with the parts a value of it gives each widened by `widen`:
 * a union's members but its literals, and the covariant parts of a tuple, shape, function type or
 * nominal type.
 */
function partsWidened(
  type: Type,
  rules: TypeRules,
  widen: (part: Type, rules: TypeRules) => Type,
): Type {
  const children = widenedChildren(type, rules, widen);
  const wider =
    children.kind === 'function' ? functionType({ ...children, send: plainSend }) : children;
  return sameNormalForm(wider, type) ? type : { ...wider, alias: undefined };
}

function widenedChildren(
  type: Type,
  rules: TypeRules,
  widen: (part: Type, rules: TypeRules) => Type,
): Type {
  switch (type.kind) {
    case 'union':
    case 'meet':
    case 'difference':
      return mapChildren(
        type,
        (child) => (child.kind === 'literal' ? child : widen(child, rules)),
        rules,
      );
    case 'tuple':
    case 'anonymous':
    case 'function':
    case 'nominal': {
      const variances =
        type.kind === 'nominal' ? argumentVariances(type, rules) : childVariances(type);
      return withTypeChildren(
        type,
        typeChildren(type).map((child, index) =>
          variances[index]?.kind === 'covariant' ? widen(child, rules) : child,
        ),
      );
    }
    default:
      return type;
  }
}
