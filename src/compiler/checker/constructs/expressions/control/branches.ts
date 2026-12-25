/**
 * The branches of a branching expression (§10.1): `if`, `match` and, with its slice, `select`. Every
 * branch must have the same type, and that is the expression's type; a branch that leaves
 * (`return`, `break`, `continue`, `panic`) has type `Never`, which fits any.
 *
 * The branches agree on a type as every producer of one value does (agreement.ts): the expected
 * type guides each tail. Without one, all live tails contribute to the same join. A construct
 * checks each condition or pattern before its branch body in source order.
 * Passed to a call that decides their type (§8.1), they take what their tails agree on.
 *
 * Each body runs from the facts its construct says reach it and nothing a sibling body left, and
 * the construct goes on from the join of where its branches end: this one home keeps every
 * branching construct from narrowing one body by another's assignments.
 */

import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { Block } from '../../../../syntax/statements/index.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { Facts } from '../../../contexts/narrowing-facts.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { neverType } from '../../../types/type/primitives.ts';
import { blockTail, type Produced, settleAgreement } from '../../agreement/agreement.ts';
import { openAgreement } from '../../agreement/open-agreement.ts';

export class Branches {
  readonly #context: BodyContext;
  readonly #node: Expression;
  readonly #expected: Type | undefined;
  readonly #produced: Produced[] = [];
  readonly #ends: Facts[] = [];

  /** The branches of `node`, expected to have `expected`. */
  constructor(context: BodyContext, node: Expression, expected: Type | undefined) {
    this.#context = context;
    this.#node = node;
    this.#expected = expected;
  }

  /** What each branch so far produced, reported at its tail. */
  get produced(): readonly Produced[] {
    return this.#produced;
  }

  /** Checks `body` from the facts `from`, keeping what it produces and where it ends. */
  add(body: Block, from: Facts): void {
    const context = this.#context;
    const { end } = context.narrowing.flow(from, () => {
      this.#produced.push(blockTail(context, body, context.block(body, this.#expected)));
    });
    this.#ends.push(end);
  }

  /** Runs `body` from the facts `from` for what it does, its value dropped, keeping where it ends. */
  run(body: Block, from: Facts): void {
    const { end } = this.#context.narrowing.flow(from, () => {
      this.#context.effectBlock(body);
    });
    this.#ends.push(end);
  }

  /** Keeps `facts` as a route past the construct that runs no body, as an `if`'s failing conditions. */
  passBy(facts: Facts): void {
    this.#ends.push(facts);
  }

  /** Goes on past the construct from the join of where its routes end. */
  join(): void {
    const { narrowing } = this.#context;
    narrowing.advance(narrowing.join(this.#ends));
  }

  /**
   * The type every branch agrees on, after reporting the branches that don't fit it; where one is
   * open in the constraint scope, what they agree on once it settles
   * (../../agreement/open-agreement.ts).
   */
  agreedType(): Type {
    const mismatch = (span: AnchoredSpan, agreed: Type, found: Type) =>
      checkerDiagnostics.branchTypes(span, typeText(agreed), typeText(found));
    const context = this.#context;
    return (
      openAgreement(context, {
        node: this.#node,
        produced: this.#produced,
        expected: this.#expected,
        mismatch,
      })?.type ??
      settleAgreement(context, this.#produced, this.#expected, mismatch) ??
      neverType
    );
  }
}
