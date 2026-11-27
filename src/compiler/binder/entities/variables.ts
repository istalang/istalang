/**
 * Variable entities. A local function is a variable whose owner is its declaration: the spec
 * defines it as a `const` bound to a lambda. Each family keeps its interned map, so one node
 * stands for one entity however often a module is bound (index.ts).
 */

import { memo } from '../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type {
  ContextConstantDeclaration,
  ExternConstantDeclaration,
} from '../../syntax/declarations/index.ts';
import type { Lambda } from '../../syntax/expressions/closures/lambdas.ts';
import type { Parameter } from '../../syntax/expressions/closures/parameters.ts';
import type { Comprehension, FieldHeader } from '../../syntax/expressions/collections/index.ts';
import type { SelectCase } from '../../syntax/expressions/control/select.ts';
import type { AsPattern, NamePattern, RestPattern } from '../../syntax/patterns/index.ts';
import type { BindFieldPattern } from '../../syntax/patterns/structs.ts';
import type { VariableDeclaration } from '../../syntax/statements/index.ts';
import type { For } from '../../syntax/statements/loops.ts';
import type { Identifier } from '../../syntax/tree/node.ts';
import type { BlockParameter } from './implicit-parameters.ts';

/**
 * The call of an async function, which the function's name denotes before a `.` inside it (§16):
 * the owner of a hidden variable that the function's entry fills with its call's handle.
 */
interface OwnCall {
  readonly kind: 'OwnCall';
  readonly function: FunctionDeclaration | Lambda;
}

/**
 * What declares a variable's name, where the checker reads its type and mutability: a node, or an
 * async function's own call.
 */
export type VariableOwner =
  | OwnCall
  | BlockParameter
  | VariableDeclaration
  | ExternConstantDeclaration
  | ContextConstantDeclaration
  | Parameter
  | For
  | FieldHeader
  | Comprehension
  | SelectCase
  | NamePattern
  | BindFieldPattern
  | AsPattern
  | RestPattern
  | FunctionDeclaration
  | Lambda;

/** A named value: a variable, constant, parameter, binding, local function or named lambda. */
export interface VariableEntity {
  readonly kind: 'variable';
  /** The module whose bindings made it; none for a variable the checker synthesized. */
  readonly module: ModuleId | undefined;
  readonly name: Identifier;
  readonly owner: VariableOwner;
}

/**
 * The local `fn` or named lambda whose own name `variable` is; undefined for any other variable.
 */
export function localFunctionOf(
  variable: VariableEntity,
): FunctionDeclaration | Lambda | undefined {
  const { owner } = variable;
  return owner.kind === 'FunctionDeclaration' || owner.kind === 'Lambda' ? owner : undefined;
}

/** One name in a module that denotes an entity. */
const variables = new WeakMap<Identifier, VariableEntity>();
const synthesizedVariables = new WeakMap<Identifier, VariableEntity>();
const ownCalls = new WeakMap<FunctionDeclaration | Lambda, VariableEntity>();

/** The variable `name` declares in `module`, `owner` declaring it. */
export function variableEntity(
  module: ModuleId,
  name: Identifier,
  owner: VariableOwner,
): VariableEntity {
  return memo(variables, name, () => ({ kind: 'variable', module, name, owner }));
}

/** The variable a sugar's core declares, which no module's bindings make (checker/desugaring). */
export function synthesizedVariable(name: Identifier, owner: VariableOwner): VariableEntity {
  return memo(synthesizedVariables, name, () => ({
    kind: 'variable',
    module: undefined,
    name,
    owner,
  }));
}

/**
 * The variable an async function holds its own call in, named like the function where it declares
 * its name, so a name before a `.` in its body reads it (§16).
 */
export function ownCallEntity(
  module: ModuleId,
  node: FunctionDeclaration | Lambda,
  declared: Identifier,
): VariableEntity {
  return memo(ownCalls, node, () => {
    const name: Identifier = { kind: 'Identifier', span: declared.span, text: declared.text };
    return { kind: 'variable', module, name, owner: { kind: 'OwnCall', function: node } };
  });
}
