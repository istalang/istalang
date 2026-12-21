/**
 * A function nested in a body as checked (§6.4): a lambda or a local `fn`, its type, parameters and
 * captures, which lowering makes a function-table entry of its own (checked-body.ts `functionOf`).
 */

import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Lambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { NestedParameter } from '../../check.ts';
import type { FunctionType, Type } from '../../types/type/index.ts';
import type { ContextParameter } from '../declared/parameters.ts';

/**
 * A lambda or local function as checked (§6.4): its type, what its body gives, its parameters as
 * checked, in order, a rest one a pack's (§8.1), and what it captures in the order first used.
 * Lowering makes it a function-table entry of its own.
 */
export interface CheckedFunction {
  readonly type: FunctionType;
  /** What its body gives: its type's result, or the value of the future an async one's call gives. */
  readonly result: Type;
  readonly parameters: readonly NestedParameter[];
  /** Its `__context` (§6.1), apart from its written parameters; none for none. */
  readonly context: ContextParameter | undefined;
  readonly captures: readonly Capture[];
}

/** A function nested in a body: a lambda, or a local `fn` (a `const` bound to one, §6.4). */
export type NestedFunction = Lambda | FunctionDeclaration;

/** A variable a closure captures, with its type, at where the function first uses it (§6.4). */
export interface Capture {
  readonly entity: VariableEntity;
  readonly type: Type;
  readonly site: Identifier;
}
