/**
 * The branches of a branching expression (§10.1): `if`, `match` and, with its slice, `select`. Every
 * branch must have the same type, and that is the expression's type; a branch that leaves
 * (`return`, `break`, `continue`, `panic`) has type `Never`, which fits any.
 *
 * The branches agree on a type as every producer of one value does (agreement.ts): the expected
 * type guides each tail. Without one, all live tails contribute to the same join. A construct
 * checks each condition or pattern before its branch body in source order.
 * Passed to a call that decides their type (§8.1), they take what their tails agree on.
 */

import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { Block } from '../../../../syntax/statements/index.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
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

  /** Checks conditions and branch bodies in order, leaving their joint result open. */
  add(body: Block): void {
    const context = this.#context;
    this.#produced.push(blockTail(context, body, context.block(body, this.#expected)));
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
