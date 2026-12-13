/**
 * What a call gives a body, by position (design.md §5.3): its parameters, a closure's captures and
 * the cells of the captured `let`s, its own closure, the globals it names, the parts of those a
 * body reads (design.md §5.7), and what any handle watching values may give (`watched`, design.md
 * §6.3): any value of a type it watches, anywhere. Summaries name them; never nodes or spans, so
 * an edit that keeps a function's effects keeps its summary.
 */

import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { TraitBoundRequirement } from '../../surface/calls/call-requirements.ts';
import type { Part } from '../../surface/flow/flow-ir.ts';
import { boundKeyOf, typeKeys } from '../../types/identity/type-keys.ts';
import type { Type } from '../../types/type/index.ts';

/**
 * A requirement called on one of a generic function's own type parameters (`op_compare(a, b)`
 * under `T: Comparable`): an implicit function input, which each instantiation's witness stands
 * for, substituted at each call as a function parameter's argument is (proposal 25B, rule 5).
 */
export interface WitnessInput {
  readonly kind: 'witness';
  readonly requirement: TraitBoundRequirement & { readonly on: TypeBinder };
}

/** A function input a body may call: a function parameter, or a witness its instantiation gives. */
export type InvokedInput = { readonly kind: 'parameter'; readonly index: number } | WitnessInput;

/** The value produced by invoking a function input, with its result type in the declaring function. */
interface InvocationResult {
  readonly kind: 'invocation';
  readonly of: InvokedInput;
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
      return `invocation:${invokedKey(input.of)}`;
    case 'global':
      return `global:${typeKeys.identityOf(input.entity)}`;
    case 'path':
      return `${inputKey(input.of)}/${input.key}`;
    default:
      return `${input.kind}:${input.index}`;
  }
}

/** A key naming the function input `invoked`: a parameter by position, a witness by its requirement. */
export function invokedKey(invoked: InvokedInput): string {
  if (invoked.kind === 'parameter') {
    return String(invoked.index);
  }
  const { on, traitBound, member } = invoked.requirement;
  const bound = boundKeyOf(traitBound, typeKeys.identityOf, typeKeys.typeKey);
  return `witness:${typeKeys.identityOf(on)}:${bound}:${member}`;
}

/** Whether `input` lies behind a handle: a handle's state, which the flow doesn't own. */
export function isBehind(input: Input): boolean {
  return (
    input.kind === 'path' &&
    (input.part.kind === 'behind' || input.part.kind === 'given' || isBehind(input.of))
  );
}

/** The parameter whose own value `input` is, or a part inside its value, never behind a handle. */
export function ownParameterOf(input: Input): number | undefined {
  if (input.kind === 'parameter') {
    return input.index;
  }
  if (input.kind !== 'path' || input.part.kind === 'behind' || input.part.kind === 'given') {
    return undefined;
  }
  return ownParameterOf(input.of);
}
