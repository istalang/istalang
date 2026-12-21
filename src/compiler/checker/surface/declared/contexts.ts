/**
 * A function's context (§6.1, proposal 24), the struct its hidden `__context` holds
 * (binder/entities/implicit-parameters.ts `contextEntity`), read two ways, each consumer assigned
 * one (docs/work/inferred-contexts/design.md, "One context, two readings"). Solved is built on
 * declared, never the other way, so declared stays readable while any body is checked.
 *
 * - **Declared** (`declaredOf`, kept by `FunctionContexts.declaredContextOf`): its head alone: a
 *   written clause's struct, or none, which leaves the context to be inferred and never reads as
 *   "takes none"; none at all for an extern, whose code is the host's.
 * - **Solved** (`solvedOf`, kept by `FunctionContexts.contextParameterOf`): the struct it takes, its
 *   declared one with `__caller: Caller?` beside it where a named function's body reads `__caller`
 *   (`holdsCaller`), the prelude's `Caller` given here rather than written, since a module may name
 *   another `Caller`. One writing no clause takes `__caller` alone where its body reads it, else
 *   none: its body's calls don't reach it yet.
 *
 * A clause naming a type parameter has fields only an instantiation decides, so nothing can be put
 * beside them: such a function reading `__caller` is reported, its context the error type.
 *
 * Choosing binds and fills a call by the solved context while no inferred one holds more than
 * `__caller` (resolution/choosing/choice.ts `signatureOf`): reading an inferred context as taking
 * one would bind a struct spread into a function taking none as filling it, a rule that waits for
 * the inferred context's solution.
 */

import { callerParameter, wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { contextEntity, holdsCaller } from '../../../binder/entities/implicit-parameters.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ContextTaker } from '../../../syntax/expressions/closures/unwritten-parameters.ts';
import type { ContextParameter } from '../../check.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { optionalOf } from '../../types/algebra/index.ts';
import { sameNormalFormSpelled } from '../../types/parts/spellings.ts';
import { anonymousStructType } from '../../types/type/fields/anonymous-structs.ts';
import { plainValue } from '../../types/type/functions/passing.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';
import { errorType } from '../../types/type/primitives.ts';
import { clauseContext } from '../../types/written/context-clauses.ts';

/** A function's context as its head declares it (the banner). */
export type DeclaredContext =
  | { readonly kind: 'written'; readonly type: Type }
  | { readonly kind: 'inferred' };

/** Each function's two readings of its context, each kept per declaration (the banner). */
export class FunctionContexts {
  readonly #declared: EntryTable<CheckerNote, FunctionDeclaration, DeclaredContext | undefined>;
  readonly #solved: EntryTable<CheckerNote, FunctionDeclaration, ContextParameter | undefined>;

  constructor(checker: CheckerContext) {
    const moduleOf = (declaration: FunctionDeclaration) => checker.moduleOf(declaration);
    // A clause reads only types, never a context, so no cycle reaches either table.
    const noCycle = { standIn: () => unreachable('A function context lies on a cycle.') };
    this.#declared = checker.entries.table({
      name: 'declared contexts',
      compute: (declaration) => declaredOf(checker, moduleOf(declaration), declaration),
      equal: sameDeclared,
      cyclic: noCycle,
    });
    // An answer alike to the one before, by its holder and its type as spelled, cuts an edit off.
    this.#solved = checker.entries.table({
      name: 'context parameters',
      compute: (declaration) =>
        solvedOf(checker, moduleOf(declaration), declaration, this.#declared.get(declaration)),
      equal: sameSolved,
      cyclic: noCycle,
    });
  }

  /** `declaration`'s declared context (the banner); none for an extern's. */
  declaredContextOf(declaration: FunctionDeclaration): DeclaredContext | undefined {
    return this.#declared.get(declaration);
  }

  /** `declaration`'s solved context (the banner); none for none. */
  contextParameterOf(declaration: FunctionDeclaration): ContextParameter | undefined {
    return this.#solved.get(declaration);
  }
}

/**
 * The `__context` of a lambda or a local function `taker`, in `module`, where its clause or its
 * reading `__caller` gives one, solved as a declared function's is; none where neither does, which
 * leaves a lambda's to the type it is expected as.
 */
export function contextOf(
  checker: CheckerContext,
  module: ModuleId,
  taker: ContextTaker,
): ContextParameter | undefined {
  return solvedOf(checker, module, taker, declaredOf(checker, module, taker));
}

/** `taker`'s declared context, in `module`, of its head alone (the banner). */
function declaredOf(
  checker: CheckerContext,
  module: ModuleId,
  taker: ContextTaker,
): DeclaredContext | undefined {
  if (taker.kind === 'FunctionDeclaration' && taker.isExtern) {
    return undefined;
  }
  const { using } = taker;
  return using === undefined
    ? { kind: 'inferred' }
    : {
        kind: 'written',
        type: clauseContext({ checker, module }, using, (shape) =>
          checker.resolveType(module, shape),
        ),
      };
}

/** `taker`'s solved context, in `module`, built on its `declared` one (the banner). */
function solvedOf(
  checker: CheckerContext,
  module: ModuleId,
  taker: ContextTaker,
  declared: DeclaredContext | undefined,
): ContextParameter | undefined {
  const holder = contextEntity(module, taker).owner;
  const caller: readonly FieldMember[] = holdsCaller(taker)
    ? [{ name: callerParameter, type: callerType(checker) }]
    : [];
  const parameter = (type: Type): ContextParameter => ({
    node: holder,
    type,
    passing: plainValue,
    rest: undefined,
  });
  if (declared?.kind !== 'written') {
    return caller.length === 0 ? undefined : parameter(anonymousStructType(holder, caller));
  }
  const written = declared.type;
  if (caller.length === 0 || written.kind === 'error') {
    return parameter(written);
  }
  if (written.kind !== 'anonymous') {
    // Reported once, the error type its `__caller` then reads.
    checker.report(
      module,
      checkerDiagnostics.callerBesideOpenContext(taker.using?.span ?? holder.span),
    );
    return parameter(errorType);
  }
  return parameter(anonymousStructType(holder, [...written.fields, ...caller]));
}

/** Whether two declared contexts say alike: both inferred, or written as alike types. */
function sameDeclared(
  first: DeclaredContext | undefined,
  second: DeclaredContext | undefined,
): boolean {
  if (first?.kind === 'written' && second?.kind === 'written') {
    return sameNormalFormSpelled(first.type, second.type);
  }
  return first?.kind === second?.kind;
}

/** Whether two solved contexts are the same holder, typed alike, or both none. */
function sameSolved(
  first: ContextParameter | undefined,
  second: ContextParameter | undefined,
): boolean {
  return first === undefined || second === undefined
    ? first === second
    : first.node === second.node && sameNormalFormSpelled(first.type, second.type);
}

/** `Caller?`, the prelude's `Caller` (§6.1). */
function callerType(checker: Pick<CheckerContext, 'wellKnownType' | 'typeRules'>): Type {
  return optionalOf(checker.wellKnownType(wellKnown.caller) ?? errorType, checker.typeRules);
}
