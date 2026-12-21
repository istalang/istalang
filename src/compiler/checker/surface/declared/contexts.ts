/**
 * A function's context (§6.1, proposal 24), the struct its hidden `__context` holds
 * (binder/entities/implicit-parameters.ts `contextEntity`), read two ways, each consumer assigned
 * one (docs/work/inferred-contexts/design.md, "One context, two readings"):
 *
 * - **Declared** (`declaredContextOf`): what its head says, safe while any body is checked: a
 *   written clause, or none, which leaves the context to be inferred and never reads as "takes
 *   none"; none at all for an extern, whose code is the host's.
 * - **Solved** (`contextOf`, kept by the checker's `contextParameterOf` table): the struct it takes.
 *   A written clause's is what it writes, with `__caller: Caller?` beside its fields where a named
 *   function's body reads `__caller`, the prelude's `Caller` given here rather than written, since a
 *   module may name another `Caller`. One writing no clause takes `__caller` alone where its body
 *   reads it, else none: its body's calls don't reach it yet.
 *
 * A clause naming a type parameter has fields only an instantiation decides, so nothing can be put
 * beside them: such a function reading `__caller` is reported, its context the error type.
 */

import { callerParameter, wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { contextEntity } from '../../../binder/entities/implicit-parameters.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ContextTaker } from '../../../syntax/expressions/closures/unwritten-parameters.ts';
import type { ContextParameter } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { optionalOf } from '../../types/algebra/index.ts';
import { anonymousStructType } from '../../types/type/fields/anonymous-structs.ts';
import { plainValue } from '../../types/type/functions/passing.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';
import { errorType } from '../../types/type/primitives.ts';
import { clauseContext } from '../../types/written/context-clauses.ts';

/** A function's context as its head declares it (the banner). */
export type DeclaredContext =
  | { readonly kind: 'written'; readonly type: Type }
  | { readonly kind: 'inferred' };

/** `declaration`'s declared context (the banner); none for an extern's. */
export function declaredContextOf(
  checker: Pick<CheckerContext, 'contextParameterOf'>,
  declaration: FunctionDeclaration,
): DeclaredContext | undefined {
  if (declaration.isExtern) {
    return undefined;
  }
  const solved = checker.contextParameterOf(declaration);
  return declaration.using === undefined || solved === undefined
    ? { kind: 'inferred' }
    : { kind: 'written', type: solved.type };
}

/**
 * The context a call to `declaration` takes, as choosing binds and fills it: its solved one, which
 * no body decides while every clause not written holds `__caller` alone.
 */
export function calledContextOf(
  checker: Pick<CheckerContext, 'contextParameterOf'>,
  declaration: FunctionDeclaration,
): Type | undefined {
  return checker.contextParameterOf(declaration)?.type;
}

/**
 * The `__context` of `taker`, in `module`, held by its `contextEntity`, where its clause or its
 * reading `__caller` gives one: a declared function's solved context (the banner); none where
 * neither does, which leaves a lambda's to the type it is expected as.
 */
export function contextOf(
  checker: CheckerContext,
  module: ModuleId,
  taker: ContextTaker,
): ContextParameter | undefined {
  const holder = contextEntity(module, taker).owner;
  const { using } = taker;
  const caller: readonly FieldMember[] =
    taker.kind === 'FunctionDeclaration' && taker.readsCaller
      ? [{ name: callerParameter, type: callerType(checker) }]
      : [];
  if (using === undefined && caller.length === 0) {
    return undefined;
  }
  const written =
    using === undefined
      ? undefined
      : clauseContext({ checker, module }, using, (shape) => checker.resolveType(module, shape));
  const parameter = (type: Type): ContextParameter => ({
    node: holder,
    type,
    passing: plainValue,
    rest: undefined,
  });
  if (written === undefined) {
    return parameter(anonymousStructType(holder, caller));
  }
  if (caller.length === 0 || written.kind === 'error') {
    return parameter(written);
  }
  if (written.kind !== 'anonymous') {
    // Reported once, the error type its `__caller` then reads.
    checker.report(module, checkerDiagnostics.callerBesideOpenContext(using?.span ?? holder.span));
    return parameter(errorType);
  }
  return parameter(anonymousStructType(holder, [...written.fields, ...caller]));
}

/** `Caller?`, the prelude's `Caller` (§6.1). */
function callerType(checker: Pick<CheckerContext, 'wellKnownType' | 'typeRules'>): Type {
  return optionalOf(checker.wellKnownType(wellKnown.caller) ?? errorType, checker.typeRules);
}
