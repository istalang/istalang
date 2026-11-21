/**
 * What a body produces (§4.2, §10.1): its tail's value, or the value of a `return`.
 *
 * - With a declared result, the tail and every `return` must fit it, or, where a future of it may
 *   be produced instead, as a plain lambda forwarding a call where a future is expected may (§6.4),
 *   each fit that future.
 * - Without one, the body produces the type its tail and its `return`s agree on, as every set of
 *   producers of one value does (rules/agreement.ts); `Never` (a `return`, `break` or `continue`)
 *   agrees with anything. A lambda whose result a call is still inferring has its body guided by
 *   what is known of it (`guide`), its `return`s too, each checked in the constraint scope the
 *   lambda stands in however deep in statements it sits, so what it gives joins the call's; while
 *   one is open there, they agree once the scope settles (../../rules/open-agreement.ts).
 * - `e?` returns an `Err` early (§12), so the function must produce a `Result` whose error type
 *   is the same type as `e`'s. Its `Ok` type is the function's own business, so a `?` doesn't
 *   decide the result: it is checked against the declared result at once, or against the agreed
 *   one at the end. Only a function returns, so a `return` or a `?` in any other value, such as
 *   a default or a constant's, is refused.
 */

import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Return } from '../../../syntax/statements/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext, Returns } from '../../contexts/body-context.ts';
import type { InScope } from '../../contexts/scopes.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import {
  agreedType,
  fitProduced,
  type Produced,
  producedBy,
  settleProduced,
} from '../../rules/agreement.ts';
import { openAgreement } from '../../rules/open-agreement.ts';
import { misfitOf } from '../../types/fitting/fit/index.ts';
import { Inference } from '../../types/inference/infer.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { Type } from '../../types/type/index.ts';
import { unitType } from '../../types/type/primitives.ts';
import { wellKnownArguments } from '../../types/type/well-known.ts';

/** A `?` in the body: the error type it would return, and where. */
interface Propagation {
  readonly error: Type;
  readonly span: AnchoredSpan;
}

/**
 * Where a lambda's result stands when a call is still inferring it: the lambda, what is known of its
 * result so far, and the constraint scope it lives in.
 */
export interface GuidedResult {
  readonly node: Expression;
  readonly guide: Type;
  readonly inScope: InScope;
}

/** The result of one body: declared, or gathered from its `return`s as they are checked. */
export class ReturnScope implements Returns {
  readonly declared: Type | undefined;
  readonly #isFunction: boolean;
  readonly #guided: GuidedResult | undefined;
  readonly #orFuture: Type | undefined;
  readonly #returned: Produced[] = [];
  readonly #propagated: Propagation[] = [];

  /**
   * A function's body returns; a value of its own, such as a constant's, doesn't. One declared to
   * produce a value may produce a future of it instead (`orFuture`), as a plain lambda forwarding a
   * call may where a future is expected (§6.4).
   */
  constructor(
    declared: Type | undefined,
    isFunction: boolean,
    guided?: GuidedResult,
    orFuture?: Type,
  ) {
    this.declared = declared;
    this.#isFunction = isFunction;
    this.#guided = guided;
    this.#orFuture = orFuture;
  }

  check(context: BodyContext, node: Return): void {
    const expected = this.declared;
    const { value } = node;
    if (!this.#isFunction) {
      context.report(checkerDiagnostics.returnOutsideFunction(node.span));
      if (value !== undefined) {
        context.expression(value);
      }
      return;
    }
    if (value === undefined) {
      if (expected !== undefined && this.#orFuture === undefined) {
        context.fit(unitType, expected, node);
      }
      this.#returned.push({ type: unitType, span: node.span, site: node });
      return;
    }
    this.#returned.push(producedBy(value, this.#checked(context, value)));
  }

  /**
   * The type of `value`, returned: checked against what is declared, or as guided; where it may be
   * a future of what is declared, fitted only once every producer is known (`#settled`).
   */
  #checked(context: BodyContext, value: Expression): Type {
    const guided = this.#guided;
    if (this.#orFuture !== undefined) {
      return context.part(value, this.declared);
    }
    if (guided === undefined || this.declared !== undefined) {
      return context.expect(value, this.declared);
    }
    return guided.inScope(() => context.part(value, guided.guide));
  }

  propagate(context: BodyContext, error: Type, span: AnchoredSpan): void {
    if (!this.#isFunction) {
      context.report(checkerDiagnostics.propagateOutsideFunction(span));
    } else if (this.declared === undefined) {
      this.#propagated.push({ error, span });
    } else {
      checkPropagation(context, this.declared, { error, span });
    }
  }

  /** What the body produces, given its `tail`, once every `return` in it has been checked. */
  result(context: BodyContext, tail: Produced): Type {
    if (this.declared !== undefined) {
      return this.#settled(context, tail, this.declared);
    }
    const inferred = this.#inferred(context, tail);
    // An inferred result is where a local's open type flows out of its function (Rule 3).
    context.scopes.escapes(inferred);
    return inferred;
  }

  /** What a body declared to produce nothing in particular produces, `tail` its last producer. */
  #inferred(context: BodyContext, tail: Produced): Type {
    const produced = [...this.#returned, tail];
    const mismatch = (span: AnchoredSpan, agreed: Type, found: Type) =>
      misfitOf(context.checker.fitting, span, found, agreed);
    // A lambda guided while its result is open agrees where its call infers that result (§4.2).
    const isOpen =
      this.#guided !== undefined || produced.some(({ type }) => context.scopes.holds(type));
    if (isOpen) {
      const node = this.#guided?.node;
      const open =
        node === undefined || this.#returned.length === 0
          ? tail.type
          : (openAgreement(context, { node, produced, expected: undefined, mismatch }) ??
            tail.type);
      context.scopes.whenSolved((solved) => {
        for (const propagation of this.#propagated) {
          checkPropagation(context, solved(open), propagation);
        }
      });
      return open;
    }
    const { decided, disagreeing } = agreedType(produced, context.checker);
    if (decided === undefined) {
      return tail.type;
    }
    for (const each of disagreeing) {
      settleProduced(context, each, { decided, expected: undefined, mismatch });
    }
    for (const propagation of this.#propagated) {
      checkPropagation(context, decided, propagation);
    }
    return decided;
  }

  /**
   * What a body declared to produce `declared` produces, `tail` its last producer: `declared`, or
   * the future of it it may produce instead where every producer gives that future and not every
   * one a value (§6.4). Each producer is fitted to it, so one that fits neither is reported
   * against `declared`.
   */
  #settled(context: BodyContext, tail: Produced, declared: Type): Type {
    const produced = this.#orFuture === undefined ? [tail] : [...this.#returned, tail];
    const result = this.#futureProduced(context, produced, declared) ?? declared;
    for (const each of produced) {
      fitProduced(context, each, result);
    }
    return result;
  }

  /**
   * The future of `declared` that `produced` give instead (§6.4), where every one fits it and not
   * every one fits `declared`, what that fit binds kept; undefined where they give `declared`.
   */
  #futureProduced(
    context: BodyContext,
    produced: readonly Produced[],
    declared: Type,
  ): Type | undefined {
    const future = this.#orFuture;
    if (future === undefined || fitOfEach(context, produced, declared) !== undefined) {
      return undefined;
    }
    const intoFuture = fitOfEach(context, produced, future);
    intoFuture?.keep();
    return intoFuture === undefined ? undefined : future;
  }
}

/**
 * How every one of `produced` fits `type`, to keep once chosen; undefined where one doesn't. Where
 * the constraint scope still holds one (a call whose mark it infers), it fits as the scope's system
 * may bind it: probed in a copy of that system, which keeping commits to the scope, so what the
 * scope settles agrees with the choice. The scope is left as it was until then.
 */
function fitOfEach(
  context: BodyContext,
  produced: readonly Produced[],
  type: Type,
): { readonly keep: () => void } | undefined {
  const { checker, scopes } = context;
  const scope = scopes.root;
  if (scope === undefined || !produced.some((each) => scopes.holds(each.type))) {
    const fits = produced.every((each) => checker.fitOf(each.type, type) !== undefined);
    return fits ? { keep: () => undefined } : undefined;
  }
  const probe = new Inference([], checker.fitting, undefined, { copying: scope });
  const fits = produced.every((each) => probe.match(type, each.type));
  return fits ? { keep: () => probe.commitTo(scope) } : undefined;
}

/**
 * Reports a `?` whose `Err`'s error doesn't convert into the error of the `result` produced
 * (§12).
 */
function checkPropagation(context: BodyContext, result: Type, { error, span }: Propagation): void {
  if (result.kind === 'error') {
    return;
  }
  const [, returned] = wellKnownArguments(context.checker, wellKnown.result, result) ?? [];
  if (returned === undefined) {
    context.report(checkerDiagnostics.propagateOutsideResult(span, typeText(result)));
  } else if (context.checker.fitOf(error, returned) === undefined) {
    context.report(
      checkerDiagnostics.propagateErrorType(span, typeText(returned), typeText(error)),
    );
  }
}
