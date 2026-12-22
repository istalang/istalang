/**
 * A function's context (§6.1, proposal 24), the struct its hidden `__context` holds
 * (binder/entities/implicit-parameters.ts `contextEntity`), read two ways, each consumer assigned
 * one (docs/work/done/inferred-contexts/design.md, "One context, two readings"). Solved is built on
 * declared and on what bodies record as declared, never the other way, so declared stays readable
 * while any body is checked.
 *
 * - **Declared** (`declaredOf`, kept by `FunctionContexts.declaredContextOf`): its head alone: a
 *   written clause's struct, or `inferred` for a function with a body of its own writing none, a
 *   module's or a local one alike, which never reads as "takes none"; none for one without, an
 *   extern or a requirement.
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

import { hostGives } from '../../../../../../foundation/language/starts.ts';
import { callerParameter } from '../../../../../../foundation/language/well-known/index.ts';
import type { EntryTable } from '../../../../../../foundation/structures/memo/entries/index.ts';
import { unreachable } from '../../../../../../foundation/structures/unreachable.ts';
import { contextEntity } from '../../../../../binder/entities/implicit-parameters.ts';
import type { ModuleId } from '../../../../../program/module-ids.ts';
import { isMain } from '../../../../../syntax/declarations/function-roles.ts';
import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import type { ContextNeed, FrameRecords } from '../../../../contexts/body/context-records.ts';
import type { ContextRecords } from '../../../../contexts/body/pass-records.ts';
import type { CheckerContext, CheckerNote } from '../../../../contexts/context.ts';
import { type HeldBodies, keptOfBodyOn } from '../../../../contexts/passes/holding-body.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import type { ContextParameter } from '../../../../surface/declared/parameters.ts';
import {
  callerType,
  contextParameter,
  type DeclaredContext,
  writtenClauseContext,
} from '../../../../surface/declared/parameters.ts';
import { sameNormalFormSpelled } from '../../../../types/parts/spellings.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { aliasedAs } from '../../../../types/type/alias-uses.ts';
import { anonymousStructType } from '../../../../types/type/fields/anonymous-structs.ts';
import type { FieldMember, Type } from '../../../../types/type/index.ts';
import { errorType, noneType } from '../../../../types/type/primitives.ts';
import { contextNeeds } from './context-needs.ts';

/** Each function's two readings of its context, each kept per declaration (the banner). */
export class FunctionContexts {
  readonly #declared: EntryTable<CheckerNote, FunctionDeclaration, DeclaredContext | undefined>;
  readonly #solved: EntryTable<CheckerNote, FunctionDeclaration, ContextParameter | undefined>;

  /** The contexts solved from what each body's provisional pass recorded, `records`. */
  constructor(checker: CheckerContext, records: HeldBodies<ContextRecords>) {
    const moduleOf = (declaration: FunctionDeclaration) => checker.moduleOf(declaration);
    const recordsOf = (declaration: FunctionDeclaration) =>
      recordsOfFrame(checker, records, declaration);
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
          contextParameter(contextEntity(moduleOf(declaration), declaration).owner, errorType),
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
 * What `declaration`'s frame recorded in the provisional pass checking it, of `records`: its own
 * body's, or for a local function, that of the body it is written in; none for one no such pass
 * checks, bodiless or in an annotation's value, which is checked once, every context solved.
 */
function recordsOfFrame(
  { inputs, moduleOf }: Pick<CheckerContext, 'inputs' | 'moduleOf'>,
  records: HeldBodies<ContextRecords>,
  declaration: FunctionDeclaration,
): FrameRecords | undefined {
  if (!declaration.isLocal) {
    return records.functionBody(declaration);
  }
  const module = moduleOf(declaration);
  const holders = inputs.holdersOf(module, declaration);
  return keptOfBodyOn(records, module, holders)?.locals.get(declaration);
}

/** `declaration`'s declared context, in `module`, of its head alone (the banner). */
function declaredOf(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): DeclaredContext | undefined {
  if (declaration.using !== undefined) {
    return { kind: 'written', type: writtenClauseContext(checker, module, declaration.using) };
  }
  const ownBody = checker.inputs.bodyOf(module, declaration) !== undefined;
  return declaration.isExtern || !ownBody ? undefined : { kind: 'inferred' };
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
      return contextParameter(holder, errorType);
    }
    const fields = inferredFields(checker, declaration, closed);
    return fields.length === 0
      ? undefined
      : contextParameter(holder, anonymousStructType(holder, fields));
  }
  const written = declared.type;
  if (!needs.own.some(({ name }) => name === callerParameter) || written.kind === 'error') {
    return contextParameter(holder, written);
  }
  if (written.kind !== 'anonymous') {
    // Reported once, the error type its `__caller` then reads.
    checker.report(
      module,
      checkerDiagnostics.callerBesideOpenContext(declaration.using?.span ?? holder.span),
    );
    return contextParameter(holder, errorType);
  }
  const caller = { name: callerParameter, type: callerType(checker) };
  // A clause written as a shape stays spelled by it: `__caller` is a hidden entry no text writes.
  const withCaller = anonymousStructType(holder, [...written.fields, caller]);
  return contextParameter(holder, aliasedAs(withCaller, written.alias));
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
export function enteredByHost(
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
  const fitsNone = (type: Type) => checker.fitOf(noneType, type) !== undefined;
  const required = needs.find((need) => !hostGives(need, fitsNone));
  if (required !== undefined) {
    checker.report(module, checkerDiagnostics.contextOnBoundary(required.origin.span, 'start'));
    return undefined;
  }
  return needs.filter(({ name }) => name === callerParameter);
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
