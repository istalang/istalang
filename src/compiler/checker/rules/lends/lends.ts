/**
 * The lend rule over one checker's program (§7.3; proposal 25B, rule 7): what each call does with
 * the places it is passed by `&` (call-lends.ts), read off the flows of a module's functions and
 * the closures they make, and what the functions they call do with theirs (lend-facts.ts).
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
import { codeFlowsOf, hasBody } from '../flow/function-code.ts';
import type { Lifetimes } from '../lifetimes/lifetimes.ts';
import { isUnboundedSize } from '../lifetimes/type-facts/externs.ts';
import { typeRelations } from '../lifetimes/type-facts/relations.ts';
import { callLendDiagnostics, type LendReader } from './call-lends.ts';
import { callsOf, LendFactsOf } from './lend-facts.ts';
import { nestedFlowsOf } from './traced-values.ts';

export class Lends {
  readonly #checker: CheckerContext;
  readonly #reader: LendReader;
  readonly #reports: EntryTable<CheckerNote, FunctionDeclaration, void, ModuleId>;

  constructor(checker: CheckerContext, lifetimes: Pick<Lifetimes, 'summaryAt' | 'groupOf'>) {
    this.#checker = checker;
    const facts = new LendFactsOf(checker, lifetimes);
    this.#reader = {
      checker,
      lifetimes,
      relations: typeRelations(checker, { isUnbounded: (type) => isUnboundedSize(checker, type) }),
      factsOf: (declaration) => facts.of(declaration),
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
    for (const own of codeFlowsOf(this.#checker, declaration)) {
      for (const flow of [own, ...nestedFlowsOf(own)]) {
        for (const call of callsOf(flow)) {
          for (const diagnostic of callLendDiagnostics(this.#reader, flow, call)) {
            this.#checker.report(module, diagnostic);
          }
        }
      }
    }
  }
}
