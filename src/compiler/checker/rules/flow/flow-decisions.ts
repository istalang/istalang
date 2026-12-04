/**
 * What checking decides of which code of a body runs (§4.2, §11.1), recorded per pass as every record of
 * a node is (passes.ts): a branch or case a condition its operands' types decide rules out, the
 * operands an operation runs before one with no value stops it, and of each test and condition the
 * value it always has and the types its routes learn (surface/body/decisions.ts), which an
 * instantiation decides it by. Lowering reads them, so nothing ruled out is lowered.
 */

import type { Propagate } from '../../../syntax/expressions/control/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Assignment, Block } from '../../../syntax/statements/index.ts';
import type { DecisionRecord } from '../../contexts/body/unit-records.ts';
import type { Pass, Passes, PassTable } from '../../contexts/passes/passes.ts';
import type { NestedFunction } from '../../surface/body/checked-function.ts';
import {
  type DecidedNode,
  type Decision,
  mappedDecision,
  type TestRoutes,
} from '../../surface/body/decisions.ts';
import { mappedPropagation, type Propagation } from '../../surface/body/propagation.ts';
import type { Type } from '../../types/type/index.ts';

/** No decision: nothing fixed, nothing learned. */
const undecided: Decision = { value: undefined, holding: [], failing: [] };

/** What checking one body decided of the code that runs in it. */
export class FlowDecisions implements DecisionRecord {
  readonly #propagated: PassTable<Propagate, Propagation>;
  readonly #stops: PassTable<Expression | Assignment, readonly Expression[]>;
  readonly #decisions: PassTable<DecidedNode, Decision>;

  constructor(passes: Passes) {
    this.#stops = passes.table();
    this.#propagated = passes.table((propagation, by) => mappedPropagation(propagation, by.type));
    this.#decisions = passes.table((decision, by) => mappedDecision(decision, by.type));
  }

  recordPropagation(node: Propagate, propagation: Propagation): void {
    this.#propagated.set(node, propagation);
  }

  propagationOf(node: Propagate, pass?: Pass): Propagation | undefined {
    return this.#propagated.get(node, pass);
  }

  ruleOut(body: Block): void {
    this.#record(body, { value: false });
  }

  stopAt(operation: Expression | Assignment, operands: readonly Expression[]): void {
    this.#stops.set(operation, operands);
  }

  stopsAt(operation: Expression | Assignment, pass?: Pass): readonly Expression[] | undefined {
    return this.#stops.get(operation, pass);
  }

  decide(condition: Expression, value: boolean): void {
    this.#record(condition, { value });
  }

  decidedAt(node: Expression): boolean | undefined {
    return this.#decisions.get(node)?.value;
  }

  test(node: DecidedNode, routes: TestRoutes): void {
    this.#record(node, routes);
  }

  testAs(node: Expression, tested: Expression, negated: boolean): void {
    const routes = this.#decisions.get(tested);
    if (routes !== undefined) {
      const { holding, failing } = routes;
      this.test(node, negated ? { holding: failing, failing: holding } : { holding, failing });
    }
  }

  testJoined(node: Expression, sides: readonly Expression[], all: boolean): void {
    const learned = (side: Expression) => this.#decisions.get(side) ?? undecided;
    const types = sides.flatMap((side) => (all ? learned(side).holding : learned(side).failing));
    this.test(node, all ? { holding: types, failing: [] } : { holding: [], failing: types });
  }

  enteredWith(run: Block | NestedFunction, parameters: readonly { readonly type: Type }[]): void {
    this.test(run, { holding: parameters.map(({ type }) => type), failing: [] });
  }

  decisionOf(node: DecidedNode, pass?: Pass): Decision | undefined {
    return this.#decisions.get(node, pass);
  }

  /** Records `part` of what is decided of `node`, keeping what was recorded of it before. */
  #record(node: DecidedNode, part: Partial<Decision>): void {
    this.#decisions.set(node, { ...undecided, ...this.#decisions.get(node), ...part });
  }
}
