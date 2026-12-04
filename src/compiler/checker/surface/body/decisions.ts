/**
 * What checking decided of a test, or of a branch or case body, that the flow reads (§4.2, §11.1):
 * the value checking fixed, where it fixed one, and the types a test leaves what it tests (and the
 * parts it tested) on the route where it holds and on the one where it fails.
 *
 * - The value is checking's, by its types and by what narrowing knew, and the flow reads it alone.
 * - The types are what an instantiation reads concrete (wiring/body/facts/instantiation.ts), so a
 *   test its instantiation decides, as `s is Account` with `S = Device`, is decided there by the
 *   rule narrowing decides one by: a route on which what is learned holds no value (an empty type,
 *   Rule 1: `Never`, or a tuple or struct with a part of none) never runs, and a test running on
 *   one route alone is decided (`decidedByRoutes`; wiring/body/facts/instantiated-decisions.ts).
 *   `not`, `and` and `or` compose their sides' routes. The flow then reaches no part of a dead
 *   route, so nothing of it is lowered. As checked, the types decide nothing more: checking
 *   decided by them already, and what settling a local makes of them later (a case left nothing)
 *   runs as checked.
 */

import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Block } from '../../../syntax/statements/index.ts';
import type { Type } from '../../types/type/index.ts';
import type { NestedFunction } from './checked-function.ts';
import type { Iteration } from './checked-iteration.ts';

/**
 * What a decision is recorded of, each kind its own node: a test or condition (`is`, `==`, `not`,
 * `and`, ...); an optional operand, of its test for `none` (`?.`, `??`, `?`); an iterating
 * construct, of its test for a next item; a branch or case body; a function's body block, or a
 * nested function, of its being run, which takes a value for each parameter, so an instantiation
 * making one `Never` (`(Int, Int) & T` with `T = String`) leaves it run on no path.
 */
export type DecidedNode = Expression | Block | Iteration | NestedFunction;

/** The types a test leaves what it tests where it holds and where it fails; empty for none. */
export interface TestRoutes {
  readonly holding: readonly Type[];
  readonly failing: readonly Type[];
}

/** What checking decided of a test or a body: the value it fixed, if any, and the test's routes. */
export interface Decision extends TestRoutes {
  readonly value: boolean | undefined;
}

/**
 * The value a test always has by which of its routes may run: true where only its holding one
 * may, false where only its failing one may; undefined where both may, or neither.
 */
export function decidedByRoutes(holds: boolean, fails: boolean): boolean | undefined {
  return holds === fails ? undefined : holds;
}

/** `decision` with each type it learned read through `map`, as a pass or settling reads it. */
export function mappedDecision(decision: Decision, map: (type: Type) => Type): Decision {
  return {
    value: decision.value,
    holding: decision.holding.map(map),
    failing: decision.failing.map(map),
  };
}
