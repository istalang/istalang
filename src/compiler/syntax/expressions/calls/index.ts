/**
 * Call nodes (spec §6.1, §6.2, §6.4, §6.5): what calls a function, with its arguments as written
 * and the trailing lambda written after them, `g(a) { … }`, `g fn(x): …` or `g f(x)`.
 *
 * A trailing lambda is read from the text alone, so parsing never depends on what a name means:
 * whether the function takes one, and which parameter it fills, is the checker's to say.
 */

import type { Identifier, NodeOf } from '../../tree/node.ts';
import type { TypeNode } from '../../types/index.ts';
import type { MemberAccess } from '../access/index.ts';
import type { Lambda } from '../closures/lambdas.ts';
import type { Spread } from '../collections.ts';
import type { Expression } from '../index.ts';

/**
 * `f(…)`, or `f?.(…)` when `isOptional`, calling the function inside an optional (§10.4). Type
 * arguments written after the callee's name make it a `TypeApplication`: `f<Int>(x)`.
 */
export interface Call extends NodeOf<'Call'> {
  readonly callee: Expression;
  readonly isOptional: boolean;
  readonly arguments: readonly CallArgument[];
  /**
   * The lambda written after the call's head and arguments (§6.5): the argument for the function's
   * last parameter, which `writtenArgumentsOf` reads after the others.
   */
  readonly trailing: Lambda | undefined;
}

/**
 * `f<Int>`, `Result.Ok<Int, String>`, `make().typed<Int>`: type arguments written after a name or a
 * member of anything (§8.1), the one place an expression takes them, called or named as a value (§6.4).
 */
export interface TypeApplication extends NodeOf<'TypeApplication'> {
  readonly target: Identifier | MemberAccess;
  readonly typeArguments: readonly TypeNode[];
}

/** `name: value` among a call's arguments, naming the parameter it gives (§6.1). */
export interface NamedArgument extends NodeOf<'NamedArgument'> {
  readonly name: Identifier;
  readonly value: Expression;
}

/** What a call's parentheses hold: values by position, spreads, and values by name. */
export type CallArgument = Expression | Spread | NamedArgument;

/** `&x`: a call argument passed by reference. */
export interface Reference extends NodeOf<'Reference'> {
  readonly expression: Expression;
}
