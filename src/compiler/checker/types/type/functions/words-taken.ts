/**
 * Which parameter words a type takes (§6.1; proposal 25B, rule 4): a word says whether a callee
 * changes or keeps an argument's own value, which matters only where keeping or sharing it can
 * copy. So a primitive, a handle (a future among them), and an optional or a union of them take
 * neither, nor do a struct's keys (`keyof(S)`), a function value takes `esc` alone (called after the call), and every other value type
 * takes both: structs, tuples, enums, arrays, maps, type parameters, `any`, and a union with a
 * member of one of these. A word on a struct's parameter stays right when the struct gains a field.
 * Whatever words it takes, a value that may be a function may be called after the call, so it is
 * kept wherever it is given in the result (`mayBeFunction`): `Int | Thunk<Int>` and `T | Thunk<T>`
 * alike.
 */

import { isHandleDeclaration } from '../handle-declarations.ts';
import { membersOf, type Type } from '../index.ts';

/** The words a parameter of some type may write: none, `esc` alone, or both. */
export type WordsTaken = 'none' | 'esc' | 'both';

/** The words a parameter of `type` may write (the banner). */
export function wordsTakenBy(type: Type): WordsTaken {
  const valued = membersOf(type).filter((member) => !isWordless(member));
  if (valued.length === 0) {
    return 'none';
  }
  return valued.every((member) => member.kind === 'function') ? 'esc' : 'both';
}

function isWordless(type: Type): boolean {
  // A struct's keys not known yet (`keyof(S)`) are String literals all the same.
  return (
    type.kind === 'primitive' ||
    type.kind === 'literal' ||
    type.kind === 'keys' ||
    (type.kind === 'nominal' && isHandleDeclaration(type.entity.declaration))
  );
}

/** Whether a value of `type` may be a function value, called after the call (the banner). */
export function mayBeFunction(type: Type): boolean {
  return membersOf(type).some((member) => member.kind === 'function');
}
