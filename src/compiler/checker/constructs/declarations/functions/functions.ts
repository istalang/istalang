/**
 * Functions as checked (§4.4): what each declares its body produces, what calling it yields, and its
 * checked body, each an entry of its own, so a body checked again to the same result cuts off at
 * the result (incremental-checking.md §1).
 *
 * A function with no declared result gets the one its body produces; a fields function, the value
 * its fields make (signatures.ts `declaredResultOf`). Inferring it checks the body; a call reached
 * while that body is being checked is the function calling itself, directly or through others,
 * which needs a declared result: every result on the cycle stands for the error type, whichever
 * was asked first.
 *
 * A body is checked in two passes (../body-passes.ts): an inferred result is the provisional
 * pass's, whose records solving its context reads; the final pass is the checked body.
 */

import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { FrameRecords } from '../../../contexts/body/context-records.ts';
import type { ContextReading } from '../../../contexts/body/pass-records.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { functionBodyOn } from '../../../contexts/passes/holding-body.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { CheckedBody } from '../../../surface/body/checked-body.ts';
import { markOfFunction } from '../../../types/marks/function-marks.ts';
import { sameNormalFormSpelled, sameOptionalType } from '../../../types/parts/spellings.ts';
import { headResult } from '../../../types/type/functions/function-types.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType, unitType } from '../../../types/type/primitives.ts';
import { BodyPasses, type Provisional, type ReadBody } from '../body-passes.ts';
import { functionAliases } from './function-aliases.ts';
import { declaredResultOf } from './signatures.ts';

/** What ProgramChecker gives the unit: how to check a body against its declared result. */
interface FunctionSeams {
  readonly checker: CheckerContext;
  /**
   * Checks the body of `declaration`, a function with one, in `module`, where it must produce
   * `declaredResult` if given, reading contexts as `reading` says.
   */
  readonly checkBody: (
    module: ModuleId,
    declaration: FunctionDeclaration,
    declaredResult: Type | undefined,
    reading: ContextReading,
  ) => ReadBody;
}

export class FunctionChecks {
  readonly functionAliasOf: CheckerContext['functionAliasOf'];
  readonly #checker: CheckerContext;
  readonly #checkBody: FunctionSeams['checkBody'];
  readonly #declaredResults: EntryTable<CheckerNote, FunctionDeclaration, Type | undefined>;
  readonly #results: EntryTable<CheckerNote, FunctionDeclaration, Type>;
  readonly #bodies: BodyPasses<FunctionDeclaration>;

  constructor({ checker, checkBody }: FunctionSeams) {
    this.#checker = checker;
    this.#checkBody = checkBody;
    this.functionAliasOf = functionAliases(checker);
    const { entries } = checker;
    this.#declaredResults = entries.table({
      name: 'declared results',
      compute: (declaration) =>
        declaredResultOf(checker, checker.moduleOf(declaration), declaration),
      equal: sameOptionalType,
    });
    this.#results = entries.table({
      name: 'results',
      compute: (declaration) => {
        const declared = this.#declaredResults.get(declaration);
        const inferred = declared === undefined ? this.#typedBody(declaration)?.result : undefined;
        return headResult(
          checker.fitting,
          declaration.qualifiers,
          // Read only for an async head, whose future takes it: a fields function's mark is what
          // its result holds.
          () => markOfFunction(checker, declaration),
          declared ?? inferred ?? unitType,
        );
      },
      equal: sameNormalFormSpelled,
      cyclic: {
        standIn: () => errorType,
        reportMember: (member) =>
          checker.report(
            checker.moduleOf(member),
            checkerDiagnostics.recursiveReturnType(member.name.span, member.name.text),
          ),
      },
    });
    this.#bodies = new BodyPasses(checker, {
      name: 'bodies',
      check: (declaration, _, reading) => this.#check(declaration, reading),
    });
  }

  /** `declaration`'s body, checked reading contexts as `reading` says. */
  #check(declaration: FunctionDeclaration, reading: ContextReading): ReadBody {
    const module = this.#checker.moduleOf(declaration);
    return this.#checkBody(module, declaration, this.#declaredResults.get(declaration), reading);
  }

  /** What calling the function yields: `Future<T>` for an async one. */
  resultOf(declaration: FunctionDeclaration): Type {
    return this.#results.get(declaration);
  }

  /**
   * The checked body of a function with one; undefined for an extern. A body its result is inferred
   * from is reached through that result, so a cycle through it always reaches the result first.
   */
  bodyOf(declaration: FunctionDeclaration): CheckedBody | undefined {
    if (this.#declaredResults.get(declaration) === undefined) {
      this.resultOf(declaration);
    }
    return this.#hasBody(declaration) ? this.#bodies.final(declaration) : undefined;
  }

  /**
   * What `declaration`'s frame recorded in the provisional pass checking it (the banner): its own
   * pass's, or for a local function inferring its own context, the pass of the function it is
   * written in; none for one without a body.
   */
  contextRecordsOf(declaration: FunctionDeclaration): FrameRecords | undefined {
    if (!declaration.isLocal) {
      return this.#provisionalOf(declaration)?.records;
    }
    const module = this.#checker.moduleOf(declaration);
    const around = functionBodyOn(this.#checker.inputs.holdersOf(module, declaration));
    return around && this.#provisionalOf(around)?.records.locals.get(declaration);
  }

  /** The provisional pass of a function with one; a function without, such as an extern, has none. */
  #provisionalOf(declaration: FunctionDeclaration): Provisional | undefined {
    return this.#hasBody(declaration) ? this.#bodies.provisional(declaration) : undefined;
  }

  /** The body a function's result is read off (../body-passes.ts `typed`); none without one. */
  #typedBody(declaration: FunctionDeclaration): CheckedBody | undefined {
    return this.#hasBody(declaration) ? this.#bodies.typed(declaration) : undefined;
  }

  #hasBody(declaration: FunctionDeclaration): boolean {
    const module = this.#checker.moduleOf(declaration);
    return this.#checker.inputs.bodyOf(module, declaration) !== undefined;
  }
}
