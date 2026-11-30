/**
 * Collection nodes: array and map literals, spreads and comprehensions, field comprehensions
 * included. Spread and MapEntry only appear inside a literal, so they are ExpressionParts.
 */

import type { TypeParameter } from '../declarations/type-parameters.ts';
import type { Pattern } from '../patterns/index.ts';
import type { Invalid, NodeOf } from '../tree/node.ts';
import type { Expression } from './index.ts';

/** `...xs` inside an array, map, call or struct literal. */
export interface Spread extends NodeOf<'Spread'> {
  readonly expression: Expression;
}

export interface ArrayLiteral extends NodeOf<'ArrayLiteral'> {
  readonly elements: readonly (Expression | Spread)[];
}

/** `[k: v]`, and `[:]` when empty. */
export interface MapLiteral extends NodeOf<'MapLiteral'> {
  readonly entries: readonly (MapEntry | Spread | Invalid)[];
}

export interface MapEntry extends NodeOf<'MapEntry'> {
  readonly key: Expression;
  readonly value: Expression;
}

/**
 * `[for k, v in xs if cond: body]`; several targets destructure a tuple (statements/targets.ts).
 */
export interface Comprehension extends NodeOf<'Comprehension'> {
  readonly targets: readonly Pattern[];
  readonly iterable: Expression;
  readonly condition: Expression | undefined;
  readonly body: Expression;
}

/**
 * `for key, value in ...x`: a field loop's header (§11.2), visiting each field of the struct
 * `subject` gives, in name order. `key` is a name or `_`, `value` a declaration's target (§4.5);
 * the `...` tells it from iterating an `Iterable`.
 */
export interface FieldHeader extends NodeOf<'FieldHeader'> {
  readonly key: Pattern;
  readonly value: Pattern;
  readonly subject: Expression;
}

/**
 * What a field loop and both comprehensions run over (§10.5): a value's fields (`FieldHeader`), or
 * a type's keys, `for K in keyof(S)`, whose header is the member parameter it declares (§8.1), its
 * union always `keyof` of a type.
 */
export type FieldLoopHeader = FieldHeader | TypeParameter;

/**
 * `[for k, v in ...x: e]`: an array of `e`'s value for each field of `x`, in name order (§10.5), as
 * the element written out once per field.
 */
export interface FieldComprehension extends NodeOf<'FieldComprehension'> {
  readonly header: FieldLoopHeader;
  readonly body: Expression;
}

/** What opens a spread, the token a parser and a completion of an item read alike. */
export const spreadOpener = '...';
