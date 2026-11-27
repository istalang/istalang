/**
 * What checking decides of which code of a body runs (§4.2, §11.1), recorded per pass as every record of
 * a node is (passes.ts): a branch or case a condition its operands' types decide rules out, the
 * operands an operation runs before one with no value stops it, and the value such a condition
 * always has. Lowering reads them, so nothing ruled out is lowered.
 */

import type { Propagate } from '../../../syntax/expressions/control/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Assignment, Block } from '../../../syntax/statements/index.ts';
import { mappedPropagation, type Propagation } from '../../contexts/body/propagation.ts';
import type { DecisionRecord } from '../../contexts/body/unit-records.ts';
import type { Pass, Passes, PassTable } from '../../contexts/passes/passes.ts';

/** What checking one body decided of the code that runs in it. */
export class FlowDecisions implements DecisionRecord {
  readonly #ruledOut: PassTable<Block, true>;
  readonly #propagated: PassTable<Propagate, Propagation>;
  readonly #stops: PassTable<Expression | Assignment, readonly Expression[]>;
  readonly #decided: PassTable<Expression, boolean>;

  constructor(passes: Passes) {
    this.#ruledOut = passes.table();
    this.#stops = passes.table();
    this.#propagated = passes.table((propagation, by) => mappedPropagation(propagation, by.type));
    this.#decided = passes.table();
  }

  recordPropagation(node: Propagate, propagation: Propagation): void {
    this.#propagated.set(node, propagation);
  }

  propagationOf(node: Propagate, pass?: Pass): Propagation | undefined {
    return this.#propagated.get(node, pass);
  }

  ruleOut(body: Block): void {
    this.#ruledOut.set(body, true);
  }

  isRuledOut(body: Block, pass?: Pass): boolean {
    return this.#ruledOut.has(body, pass);
  }

  stopAt(operation: Expression | Assignment, operands: readonly Expression[]): void {
    this.#stops.set(operation, operands);
  }

  stopsAt(operation: Expression | Assignment, pass?: Pass): readonly Expression[] | undefined {
    return this.#stops.get(operation, pass);
  }

  decide(condition: Expression, value: boolean): void {
    this.#decided.set(condition, value);
  }

  decidedAt(node: Expression, pass?: Pass): boolean | undefined {
    return this.#decided.get(node, pass);
  }
}
