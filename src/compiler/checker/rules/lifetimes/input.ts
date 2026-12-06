/**
 * What a call gives a body, by position (design.md §5.3): its parameters, a closure's captures and
 * the cells of the captured `let`s, its own closure, the globals it names, the parts of those a
 * body reads (design.md §5.7), and what any handle watching values may give (`watched`, design.md
 * §6.3): any value of a type it watches, anywhere. Summaries name them; never nodes or spans, so
 * an edit that keeps a function's effects keeps its summary.
 */

import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { Part } from '../../surface/flow/flow-ir.ts';
import { typeKeys } from '../../types/identity/type-keys.ts';
import type { Type } from '../../types/type/index.ts';

/** The value produced by invoking a parameter, with its result type in the declaring function. */
export interface InvocationResult {
  readonly kind: 'invocation';
  readonly parameter: number;
  readonly type: Type;
}

/** What a call gives a body, by position. */
export type Input =
  | { readonly kind: 'parameter' | 'capture' | 'cell'; readonly index: number }
  | { readonly kind: 'self' }
  | { readonly kind: 'watched' }
  | { readonly kind: 'global'; readonly entity: VariableEntity; readonly type: Type }
  | InvocationResult
  | InputPath;

/**
 * A part of an input as given (design.md §5.7): `of`'s part `part`, named by `key` alike in every
 * function, read through a handle or inside a value (`read`), of type `type`. Requirements and
 * effects name them, so a caller checks and relates the parts of what it gave.
 */
interface InputPath {
  readonly kind: 'path';
  readonly of: Input;
  readonly part: Part;
  readonly key: string;
  readonly type: Type;
}

/** The input `input` is or is a part of. */
export function rootInput(input: Input): Input {
  return input.kind === 'path' ? rootInput(input.of) : input;
}

/** Whether two inputs are one, alike in the types a global, an invocation or a part carries. */
export function sameInput(first: Input, second: Input): boolean {
  return exactInputKey(first) === exactInputKey(second);
}

/** A key naming `input` with the types it carries spelled: equal exactly for inputs `sameInput`. */
export function exactInputKey(input: Input): string {
  switch (input.kind) {
    case 'path':
      return `${exactInputKey(input.of)}/${input.key}:${typeKeys.spelledKey(input.type)}`;
    case 'global':
    case 'invocation':
      return `${inputKey(input)}:${typeKeys.spelledKey(input.type)}`;
    default:
      return inputKey(input);
  }
}

/** A key naming `input`, for sets of inputs. */
export function inputKey(input: Input): string {
  switch (input.kind) {
    case 'self':
    case 'watched':
      return input.kind;
    case 'invocation':
      return `invocation:${input.parameter}`;
    case 'global':
      return `global:${typeKeys.identityOf(input.entity)}`;
    case 'path':
      return `${inputKey(input.of)}/${input.key}`;
    default:
      return `${input.kind}:${input.index}`;
  }
}
