/**
 * What the registers of a flow's values are named by for a `park` keeping them
 * (../functions/code/keep-keys.ts): a temporary by its site, a global by its declaration's durable
 * key, and what an
 * operation allocated beside its value by the operation's site and their order there, and a
 * variable's register as it is declared (`declareRegister`).
 */

import type { Register } from '../../../definition/operands.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { KeyedDeclaration } from '../../checker/surface/durable-keys.ts';
import type { FlowValue } from '../../checker/surface/flow/flow-ir.ts';
import type { Identifier, NodeOf } from '../../syntax/tree/node.ts';
import type { CodeContext, FunctionContext } from '../context.ts';
import type { VariableAt } from './variables.ts';

/** Names `register`, `value`'s (the banner). */
export function nameValue(context: CodeContext, value: FlowValue, register: Register): void {
  const { code } = context;
  if (value.kind === 'temporary') {
    const { site, role } = value;
    code.keys.name(register, () =>
      context.keyOf({ at: site, ...(role === undefined ? {} : { role }) }),
    );
  } else if (value.kind === 'global') {
    code.keys.name(register, () =>
      context.keyOf({ role: `global.${context.checker.keys.declaration(globalOf(value))}` }),
    );
  }
}

/** The declaration a global value reads: a top-level, extern or context constant. */
function globalOf(value: Extract<FlowValue, { readonly kind: 'global' }>): KeyedDeclaration {
  const { owner } = value.entity;
  return owner.kind === 'VariableDeclaration' ||
    owner.kind === 'ExternConstantDeclaration' ||
    owner.kind === 'ContextConstantDeclaration'
    ? owner
    : unreachable(`A global is declared by a ${owner.kind}.`);
}

/** Names `extras`, what the operation at `site` allocated beside its value, by their order. */
export function nameExtras(
  context: CodeContext,
  site: NodeOf<string>,
  extras: readonly Register[],
): void {
  extras.forEach((extra, position) => {
    context.code.keys.name(extra, () =>
      context.keyOf({ at: site, role: `extra${String(position)}` }),
    );
  });
}

/**
 * Makes `register` the variable `name` declares, at `at`, named for a frame keeping it
 * (functions/code/keep-keys.ts): by its declaration, or one its code doesn't write (a capture,
 * declared outside the entry, or a parameter the parser added, as `__caller`), by its name; one declaration's further registers, at other types or passes, by their order too.
 */
export function declareRegister(
  context: Pick<FunctionContext, 'code' | 'variables' | 'keyOf'>,
  {
    name,
    at,
    declaredBy,
    captured = false,
  }: {
    readonly name: Identifier;
    readonly at: VariableAt;
    /** What declares it, which says whether text wrote the name: a parameter the parser added doesn't. */
    readonly declaredBy?: NodeOf<string>;
    /** Whether it is a capture, declared outside the entry. */
    readonly captured?: boolean;
  },
  register: Register,
): void {
  const unwritten = unwrittenBy(declaredBy, captured);
  const before = context.variables.declare(name, at, register);
  const further = before === 0 ? [] : [String(before)];
  const meaning =
    unwritten === undefined
      ? { at: name, ...(further.length === 0 ? {} : { role: further.join('') }) }
      : { role: [`${unwritten}.${name.text}`, ...further].join('.') };
  context.code.keys.name(register, () => context.keyOf(meaning));
}

/** What declares a name no text wrote: a capture, or a parameter the parser added; else none. */
function unwrittenBy(
  declaredBy: NodeOf<string> | undefined,
  captured: boolean,
): 'capture' | 'parameter' | undefined {
  if (captured) {
    return 'capture';
  }
  return declaredBy?.kind === 'UnwrittenParameter' ? 'parameter' : undefined;
}
