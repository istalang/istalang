/**
 * The facts of one body as it is checked (../../contexts/narrowing.ts): the facts where checking
 * stands, and the outcomes of the condition checked last, which the construct composing it reads
 * at once.
 *
 * - A condition's outcomes pass from the node noting them to the construct that checked it, never
 *   further: `outcomes` forgets any noted before the check, so a node checked again in another pass
 *   or a node noting none never reads another check's.
 * - A condition is read as what checking checked for it (`checkedCondition`), as deciding it is.
 */

import type { VariableEntity } from '../../../binder/entities.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { Facts, Narrowing, Outcomes, Proof } from '../../contexts/narrowing.ts';
import type { CoreExpression } from '../../surface/checked-body.ts';
import type { AlgebraRules } from '../../types/algebra/algebra-rules.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import type { Type } from '../../types/type/index.ts';
import { assume, joinFacts, knownType, noFacts } from './facts.ts';
import type { NarrowedReads } from './narrowed-reads.ts';
import { type PathReads, pathOf, variablePath } from './paths.ts';

/** What the facts of a body read of it. */
export interface NarrowingReads extends PathReads {
  readonly rules: AlgebraRules;
  /** The core `node` was checked as, where it is a sugar. */
  readonly coreOf: (node: Expression) => CoreExpression | undefined;
}

export class BodyNarrowing implements Narrowing {
  readonly #reads: NarrowingReads;
  readonly #narrowed: NarrowedReads;
  #current: Facts = noFacts;
  #last: { readonly node: Expression; readonly outcomes: Outcomes } | undefined;

  /** The facts of a body read as `reads` says, recording the reads they narrow in `narrowed`. */
  constructor(reads: NarrowingReads, narrowed: NarrowedReads) {
    this.#reads = reads;
    this.#narrowed = narrowed;
  }

  get current(): Facts {
    return this.#current;
  }

  within<Result>(facts: Facts, work: () => Result): Result {
    const before = this.#current;
    this.#current = facts;
    try {
      return work();
    } finally {
      this.#current = before;
    }
  }

  readAs(read: Identifier, variable: VariableEntity, declared: Type): Type {
    const path = variablePath(this.#reads, variable);
    const known = path === undefined ? undefined : knownType(this.#current, path);
    // Routes joined back to every value declared narrow nothing, so flow projects nothing.
    if (known === undefined || sameNormalForm(known, declared)) {
      return declared;
    }
    this.#narrowed.record(read, declared);
    return known;
  }

  recordTest(test: Expression, subject: Expression, proof: Proof): void {
    const path = pathOf(this.#reads, subject);
    const facts = this.#current;
    this.recordOutcomes(test, {
      whenTrue: assume(facts, path, proof.whenTrue),
      whenFalse: assume(facts, path, proof.whenFalse),
    });
  }

  outcomes(condition: Expression, check: () => void): Outcomes {
    this.#last = undefined;
    check();
    const last = this.#noted();
    const facts = this.#current;
    return last?.node === checkedCondition(condition, this.#reads.coreOf)
      ? last.outcomes
      : { whenTrue: facts, whenFalse: facts };
  }

  recordOutcomes(condition: Expression, outcomes: Outcomes): void {
    this.#last = { node: condition, outcomes };
  }

  join(routes: readonly Facts[]): Facts {
    return joinFacts(routes, this.#reads.rules);
  }

  /** The outcomes noted last, read past `check`, which may have noted them (a field TS narrows). */
  #noted(): { readonly node: Expression; readonly outcomes: Outcomes } | undefined {
    return this.#last;
  }
}

/**
 * The node checking checked for `condition`, which decides and teaches what it does: through
 * parentheses, a sugar's core (`coreOf`), and a block expression's last value, its statements
 * checked first.
 */
export function checkedCondition(
  condition: Expression,
  coreOf: (node: Expression) => CoreExpression | undefined,
): Expression {
  switch (condition.kind) {
    case 'Parenthesized':
      return checkedCondition(condition.expression, coreOf);
    case 'BlockExpression': {
      const last = condition.block.statements.at(-1);
      return last?.kind === 'ExpressionStatement'
        ? checkedCondition(last.expression, coreOf)
        : condition;
    }
    default: {
      const core = coreOf(condition);
      return core === undefined ? condition : checkedCondition(core, coreOf);
    }
  }
}
