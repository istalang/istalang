/**
 * The lend rule over one checker's program (§7.3; proposal 25B, rule 7): what each call does with
 * the places it is passed by `&` (call-lends.ts), read off the flows of a module's functions and
 * the closures they make, and what the functions they call do with theirs (their summaries).
 *
 * - **After the items' checks:** it reads the flows checking built and the summaries static
 *   lifetimes sums up (`summaryAt`), so a module's check runs it beside lifetimes.
 * - **Reported per function,** an entry each, so an edit inside one body reports that body anew.
 */

import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { functionsOf } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import type { FlowFunction } from '../../surface/flow/flow-ir.ts';
import { codeFlowsOf, hasBody } from '../flow/function-code.ts';
import type { Lifetimes } from '../lifetimes/lifetimes.ts';
import { isUnboundedSize } from '../lifetimes/type-facts/externs.ts';
import { typeRelations } from '../lifetimes/type-facts/relations.ts';
import { callLendDiagnostics, type FlowCall, type LendReader } from './call-lends.ts';
import { nestedFlowsOf } from './closure-writes.ts';

export class Lends {
  readonly #checker: CheckerContext;
  readonly #reader: Omit<LendReader, 'closureSummaryOf'>;
  readonly #lifetimes: Pick<Lifetimes, 'summaryAt' | 'closureSummaryOf'>;
  readonly #reports: EntryTable<CheckerNote, FunctionDeclaration, void, ModuleId>;

  constructor(
    checker: CheckerContext,
    lifetimes: Pick<Lifetimes, 'summaryAt' | 'closureSummaryOf'>,
  ) {
    this.#checker = checker;
    this.#lifetimes = lifetimes;
    this.#reader = {
      checker,
      lifetimes,
      relations: typeRelations(checker, { isUnbounded: (type) => isUnboundedSize(checker, type) }),
    };
    this.#reports = checker.entries.table({
      name: 'lend reports',
      compute: (declaration: FunctionDeclaration, module: ModuleId) =>
        this.#report(declaration, module),
    });
  }

  /** Reports what the rule finds in `module`'s functions. */
  check(module: ModuleId): void {
    const items = this.#checker.inputs.itemsOf(module);
    for (const declaration of functionsOf({ items }).filter(hasBody)) {
      this.#reports.get(declaration, module);
    }
  }

  /** Reports each call of `declaration`'s code, and of the closures it makes, that breaks a lend. */
  #report(declaration: FunctionDeclaration, module: ModuleId): void {
    const reader: LendReader = {
      ...this.#reader,
      closureSummaryOf: (closure) => this.#lifetimes.closureSummaryOf(declaration, closure),
    };
    for (const own of codeFlowsOf(this.#checker, declaration)) {
      for (const flow of [own, ...nestedFlowsOf(own)]) {
        for (const call of callsOf(flow)) {
          for (const diagnostic of callLendDiagnostics(reader, flow, call)) {
            this.#checker.report(module, diagnostic);
          }
        }
      }
    }
  }
}

/** The calls `flow` makes, each a call of a function or of a function value. */
function callsOf(flow: FlowFunction): readonly FlowCall[] {
  return flow.blocks.flatMap(({ operations }) =>
    operations.filter(
      (operation): operation is FlowCall => operation.op === 'call' || operation.op === 'callValue',
    ),
  );
}
