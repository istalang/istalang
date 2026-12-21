/**
 * A function's context (§6.1, proposal 24), the struct its hidden `__context` holds
 * (binder/entities/implicit-parameters.ts `contextEntity`), read two ways, each consumer assigned
 * one (docs/work/inferred-contexts/design.md, "One context, two readings"). Solved is built on
 * declared and on what bodies record as declared, never the other way, so declared stays readable
 * while any body is checked.
 *
 * - **Declared** (`declaredOf`, kept by `FunctionContexts.declaredContextOf`): its head alone: a
 *   written clause's struct, or `inferred` for a function with a body writing none, which never
 *   reads as "takes none"; none for one without a body, an extern or a requirement writing none.
 * - **Solved** (`FunctionContexts.contextParameterOf`): the struct it takes. A written clause's,
 *   with `__caller: Caller?` beside it where the body reads `__caller`, the prelude's `Caller`
 *   given here rather than written, since a module may name another `Caller`. An inferred one's, the
 *   fields its body needs (context-needs.ts), a cycle of functions closed together; none where it
 *   needs nothing.
 *
 * A clause naming a type parameter has fields only an instantiation decides, so nothing can be put
 * beside them: such a function reading `__caller` is reported, its context the error type. Fields
 * one inferred context needs as two types are reported at its function, that field the error type.
 * A solved context needed while it is solved, such as a function used as a value by a function it
 * calls, has no answer: reported, it is the error type.
 */

import { callerParameter, wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { contextEntity } from '../../../binder/entities/implicit-parameters.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { isMain } from '../../../syntax/declarations/function-roles.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ContextTaker } from '../../../syntax/expressions/closures/unwritten-parameters.ts';
import type { ContextParameter } from '../../check.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { optionalOf } from '../../types/algebra/index.ts';
import { sameNormalFormSpelled } from '../../types/parts/spellings.ts';
import { typeText } from '../../types/text/type-text.ts';
import { anonymousStructType } from '../../types/type/fields/anonymous-structs.ts';
import { plainValue } from '../../types/type/functions/passing.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';
import { errorType, noneType } from '../../types/type/primitives.ts';
import { clauseContext } from '../../types/written/context-clauses.ts';
import type { ContextNeed, ContextRecords } from '../body/context-records.ts';
import { contextNeeds } from './context-needs.ts';

/** A function's context as its head declares it (the banner). */
export type DeclaredContext =
  | { readonly kind: 'written'; readonly type: Type }
  | { readonly kind: 'inferred' };

/** What solving reads of bodies: the records of a function's provisional pass, if it has a body. */
export type ContextRecordsOf = (declaration: FunctionDeclaration) => ContextRecords | undefined;

/** Each function's two readings of its context, each kept per declaration (the banner). */
export class FunctionContexts {
  readonly #declared: EntryTable<CheckerNote, FunctionDeclaration, DeclaredContext | undefined>;
  readonly #solved: EntryTable<CheckerNote, FunctionDeclaration, ContextParameter | undefined>;

  constructor(checker: CheckerContext, recordsOf: ContextRecordsOf) {
    const moduleOf = (declaration: FunctionDeclaration) => checker.moduleOf(declaration);
    this.#declared = checker.entries.table({
      name: 'declared contexts',
      compute: (declaration) => declaredOf(checker, moduleOf(declaration), declaration),
      equal: sameDeclared,
      // A clause reads only types, never a context.
      cyclic: { standIn: () => unreachable('A declared context lies on a cycle.') },
    });
    const needed = contextNeeds(checker, {
      recordsOf,
      inferred: (declaration) => this.#declared.get(declaration)?.kind === 'inferred',
    });
    // An answer alike to the one before, by its holder and its type as spelled, cuts an edit off.
    this.#solved = checker.entries.table({
      name: 'context parameters',
      compute: (declaration) =>
        solvedOf(checker, declaration, this.#declared.get(declaration), {
          own: recordsOf(declaration)?.needs ?? [],
          closed: () => needed(declaration),
        }),
      equal: sameSolved,
      cyclic: {
        standIn: (declaration) =>
          parameterOf(contextEntity(moduleOf(declaration), declaration).owner, errorType),
        reportMember: (declaration) =>
          checker.report(
            moduleOf(declaration),
            checkerDiagnostics.contextInferredInCycle(declaration.name.span, declaration.name.text),
          ),
      },
    });
  }

  /** `declaration`'s declared context (the banner); none for one without a body writing none. */
  declaredContextOf(declaration: FunctionDeclaration): DeclaredContext | undefined {
    return this.#declared.get(declaration);
  }

  /** `declaration`'s solved context (the banner); none for none. */
  contextParameterOf(declaration: FunctionDeclaration): ContextParameter | undefined {
    return this.#solved.get(declaration);
  }
}

/**
 * The `__context` of a lambda or a local function `taker`, in `module`, where its clause writes
 * one; none where none does, which leaves a lambda's to the type it is expected as, and a local
 * function's calls to what encloses it.
 */
export function contextOf(
  checker: CheckerContext,
  module: ModuleId,
  taker: ContextTaker,
): ContextParameter | undefined {
  const { using } = taker;
  return using === undefined
    ? undefined
    : parameterOf(contextEntity(module, taker).owner, writtenContext(checker, module, taker));
}

/** `declaration`'s declared context, in `module`, of its head alone (the banner). */
function declaredOf(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): DeclaredContext | undefined {
  if (declaration.using !== undefined) {
    return { kind: 'written', type: writtenContext(checker, module, declaration) };
  }
  return declaration.isExtern || checker.inputs.bodyOf(module, declaration) === undefined
    ? undefined
    : { kind: 'inferred' };
}

/** The struct `taker`'s written clause names, in `module`. */
function writtenContext(checker: CheckerContext, module: ModuleId, taker: ContextTaker): Type {
  const using = taker.using ?? unreachable('A context taker writing no clause has none written.');
  return clauseContext({ checker, module }, using, (shape) => checker.resolveType(module, shape));
}

/** What solving `declaration`'s context reads: its body's own needs, and them closed over calls. */
interface Needs {
  readonly own: readonly ContextNeed[];
  readonly closed: () => readonly ContextNeed[];
}

/** `declaration`'s solved context, built on its `declared` one (the banner). */
function solvedOf(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
  declared: DeclaredContext | undefined,
  needs: Needs,
): ContextParameter | undefined {
  const module = checker.moduleOf(declaration);
  const holder = contextEntity(module, declaration).owner;
  if (declared === undefined) {
    return undefined;
  }
  if (declared.kind === 'inferred') {
    const entered = enteredByHost(checker, module, declaration);
    const closed = entered ? hostGiven(checker, module, needs.closed()) : needs.closed();
    if (closed === undefined) {
      return parameterOf(holder, errorType);
    }
    const fields = inferredFields(checker, declaration, closed);
    return fields.length === 0
      ? undefined
      : parameterOf(holder, anonymousStructType(holder, fields));
  }
  const written = declared.type;
  if (!needs.own.some(({ name }) => name === callerParameter) || written.kind === 'error') {
    return parameterOf(holder, written);
  }
  if (written.kind !== 'anonymous') {
    // Reported once, the error type its `__caller` then reads.
    checker.report(
      module,
      checkerDiagnostics.callerBesideOpenContext(declaration.using?.span ?? holder.span),
    );
    return parameterOf(holder, errorType);
  }
  const caller = { name: callerParameter, type: callerType(checker) };
  return parameterOf(holder, anonymousStructType(holder, [...written.fields, caller]));
}

/**
 * The fields `needs` make, each name once, in the order first needed; a name needed as two types
 * reported at `declaration`, naming both calls, and the error type.
 */
function inferredFields(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
  needs: readonly ContextNeed[],
): readonly FieldMember[] {
  const first = new Map<string, ContextNeed>();
  const conflicting = new Set<string>();
  for (const need of needs) {
    const found = first.get(need.name);
    if (found === undefined) {
      first.set(need.name, need);
    } else if (!(conflicting.has(need.name) || sameNormalFormSpelled(found.type, need.type))) {
      conflicting.add(need.name);
      const naming = ({ origin, type }: ContextNeed) => ({
        callee: origin.callee,
        type: `'${typeText(type)}'`,
      });
      checker.report(
        checker.moduleOf(declaration),
        checkerDiagnostics.contextConflict(
          declaration.name.span,
          declaration.name.text,
          need.name,
          naming(found),
          naming(need),
        ),
      );
    }
  }
  return [...first.values()].map(({ name, type }) => ({
    name,
    type: conflicting.has(name) ? errorType : type,
  }));
}

/**
 * Whether a host calls `declaration`, giving no context (§6.1): a program's `main`, or a test
 * module's suite (§18).
 */
function enteredByHost(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): boolean {
  const bodyOf = (each: FunctionDeclaration) => checker.inputs.bodyOf(module, each);
  return (
    (!checker.isStd(module) && isMain(declaration, bodyOf)) ||
    checker.annotations.suiteTitleOf(module, declaration) !== undefined
  );
}

/**
 * What the context of a function a host calls takes of `needs`: `__caller`, `none` there, the
 * host giving `none` for each optional field; undefined after reporting a field it can't be
 * `none` for, at the call bringing it in (5552).
 */
function hostGiven(
  checker: CheckerContext,
  module: ModuleId,
  needs: readonly ContextNeed[],
): readonly ContextNeed[] | undefined {
  const isNone = (type: Type) => checker.fitOf(noneType, type) !== undefined;
  const required = needs.find(({ name, type }) => name !== callerParameter && !isNone(type));
  if (required !== undefined) {
    checker.report(module, checkerDiagnostics.contextOnBoundary(required.origin.span, 'start'));
    return undefined;
  }
  return needs.filter(({ name }) => name === callerParameter);
}

/** A `__context` held by `holder`, of `type`. */
function parameterOf(holder: ContextParameter['node'], type: Type): ContextParameter {
  return { node: holder, type, passing: plainValue, rest: undefined };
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

/** `Caller?`, the prelude's `Caller`, the type a read of `__caller` takes (§6.1). */
export function callerType(checker: Pick<CheckerContext, 'wellKnownType' | 'typeRules'>): Type {
  return optionalOf(checker.wellKnownType(wellKnown.caller) ?? errorType, checker.typeRules);
}
