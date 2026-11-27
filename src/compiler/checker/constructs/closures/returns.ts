/**
 * What a body produces (§4.2, §10.1): its tail's value, or the value of a `return`.
 *
 * - With a declared result, the tail and every `return` must fit it, or, where a future of it may
 *   be produced instead, as a plain lambda forwarding a call where a future is expected may (§6.4),
 *   each fit that future.
 * - Without one, the body produces the type its tail and its `return`s agree on, as every set of
 *   producers of one value does (constructs/agreement/agreement.ts); `Never` (a `return`, `break`
 *   or `continue`) agrees with anything. A lambda whose result a call is still inferring has its
 *   body guided by what is known of it (`guide`), its `return`s too, each checked in the constraint
 *   scope the lambda stands in however deep in statements it sits, so what it gives joins the
 *   call's; while one is open there, they agree once the scope settles
 *   (../agreement/open-agreement.ts).
 * - A postfix `?` returns an Err or none early (§12). Its operand determines that exit; the
 *   function's ordinary returns and tail determine its result. Validate the exit once that result
 *   is known. Defaults and constants have no enclosing return target.
 */

import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Return } from '../../../syntax/statements/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { Returns } from '../../contexts/body/function-frames.ts';
import { mappedExit, type PropagationExit } from '../../contexts/body/propagation.ts';
import type { InScope } from '../../contexts/body/scopes.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { isValueExpression } from '../../surface/body/checked-fit.ts';
import { admitsNone } from '../../types/algebra/index.ts';
import { misfitOf } from '../../types/fitting/fit/index.ts';
import { Inference } from '../../types/inference/infer.ts';
import { typeText } from '../../types/text/type-text.ts';
import { budgetReadingOf, mustHold } from '../../types/type/answers.ts';
import type { Type } from '../../types/type/index.ts';
import { unitType } from '../../types/type/primitives.ts';
import { resultPartsOf } from '../../types/type/well-known.ts';
import {
  agreedType,
  fitProduced,
  type Produced,
  producedBy,
  settleProduced,
} from '../agreement/agreement.ts';
import { openAgreement } from '../agreement/open-agreement.ts';

/** A `?` in the body: the early exit it would take, and where. */
interface Propagation {
  readonly exit: PropagationExit;
  readonly span: AnchoredSpan;
}

/**
 * What a body's `return` and `?` leave: a function's body, which both return from; a block lambda's
 * (§6.5), which `?` returns from and `return` doesn't, so nothing written in a block reads as
 * leaving the code around it; or a value of its own, such as a constant's or a default's, which
 * neither may.
 */
export type ReturnTarget = 'function' | 'block' | 'value';

/** The result of one body: declared, or gathered from its `return`s as they are checked. */
export class ReturnScope implements Returns {
  readonly declared: Type | undefined;
  readonly #target: ReturnTarget;
  readonly #guide: Type | undefined;
  #inScope: InScope | undefined;
  readonly #orFuture: Type | undefined;
  readonly #returned: Produced[] = [];
  readonly #propagated: Propagation[] = [];

  /**
   * One declared to produce a value may produce a future of it instead (`orFuture`), as a plain
   * lambda forwarding a call may where a future is expected (§6.4).
   */
  constructor(declared: Type | undefined, target: ReturnTarget, guide?: Type, orFuture?: Type) {
    this.declared = declared;
    this.#target = target;
    this.#guide = guide;
    this.#orFuture = orFuture;
  }

  check(context: BodyContext, node: Return): void {
    const expected = this.declared;
    const { value } = node;
    if (this.#target !== 'function') {
      context.report(
        this.#target === 'block'
          ? checkerDiagnostics.returnInBlock(node.span)
          : checkerDiagnostics.returnOutsideFunction(node.span),
      );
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
    this.#returned.push(producedBy(context, value, this.#checked(context, value)));
  }

  /**
   * The type of `value`, returned: checked against what is declared, or as guided; where it may be
   * a future of what is declared, fitted only once every producer is known (`#settled`).
   */
  #checked(context: BodyContext, value: Expression): Type {
    if (this.#orFuture !== undefined) {
      return context.part(value, this.declared);
    }
    if (this.#inScope === undefined || this.declared !== undefined) {
      return context.expect(value, this.declared);
    }
    return this.#inScope(() => context.part(value, this.#guide));
  }

  propagate(context: BodyContext, exit: PropagationExit, span: AnchoredSpan): void {
    if (this.#target === 'value') {
      context.report(checkerDiagnostics.propagateOutsideFunction(span));
    } else {
      this.#propagated.push({ exit, span });
    }
  }

  /** All inferred exits share a result scope while the body is checked. Its callbacks end with the body. */
  result(context: BodyContext, checkBody: () => Produced): Type {
    if (this.declared !== undefined) {
      return this.#result(context, checkBody());
    }
    const gather = () => {
      this.#inScope = context.scopes.here();
      try {
        return this.#result(context, checkBody());
      } finally {
        this.#inScope = undefined;
      }
    };
    return context.scopes.inOpenScope(gather);
  }

  #result(context: BodyContext, tail: Produced): Type {
    const result =
      this.declared === undefined
        ? this.#inferred(context, tail)
        : this.#settled(context, tail, this.declared);
    for (const propagation of this.#propagated) {
      checkSettledExit(context, result, propagation);
    }
    if (this.declared === undefined) {
      // An inferred result is where a local's open type flows out of its function (Rule 3).
      context.locals.escapes(result);
    }
    return result;
  }

  /** What a body declared to produce nothing in particular produces, `tail` its last producer. */
  #inferred(context: BodyContext, tail: Produced): Type {
    const produced = [...this.#returned, tail];
    const mismatch = (span: AnchoredSpan, agreed: Type, found: Type) =>
      misfitOf(context.checker.fitting, span, { type: found }, agreed);
    if (produced.some(({ type }) => context.scopes.holds(type))) {
      if (this.#returned.length === 0) {
        return tail.type;
      }
      const node = produced.map(({ site }) => site).find(isValueExpression);
      if (node !== undefined) {
        return (
          openAgreement(context, { node, produced, expected: undefined, mismatch }) ?? tail.type
        );
      }
    }
    const { decided, disagreeing } = agreedType(produced, context.checker);
    if (decided === undefined) {
      return tail.type;
    }
    for (const each of disagreeing) {
      settleProduced(context, each, { decided, expected: undefined, mismatch });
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
    const fits = produced.every((each) => checker.fitValue(each, type) !== undefined);
    return fits ? { keep: () => undefined } : undefined;
  }
  const probe = new Inference([], checker.fitting, undefined, { copying: scope });
  const fits = produced.every((each) => probe.matchArgument(type, each));
  return fits ? { keep: () => probe.commitTo(scope) } : undefined;
}

/**
 * Call inference may settle before the body's captured locals do. A check waits for both
 * the return type and the exit's payload so that it sees the types the body actually produces.
 */
function checkSettledExit(context: BodyContext, result: Type, { exit, span }: Propagation): void {
  context.scopes.whenSolved((solve) => {
    const returned = solve(result);
    const callSolved = mappedExit(exit, solve);
    const types = callSolved.kind === 'err' ? [returned, callSolved.error] : [returned];
    context.locals.settledFor(types, (local) =>
      checkPropagation(context, local(returned), mappedExit(callSolved, local), span),
    );
  });
}

/** Validates the exit selected by the operand against the actual function result (§12). */
function checkPropagation(
  context: BodyContext,
  result: Type,
  exit: PropagationExit,
  span: AnchoredSpan,
): void {
  if (result.kind === 'error') {
    return;
  }
  const { checker } = context;
  if (exit.kind === 'none') {
    if (!mustHold(admitsNone(result, checker.typeRules), budgetReadingOf(checker.typeRules))) {
      context.report(checkerDiagnostics.propagateOutsideOptional(span, typeText(result)));
    }
    return;
  }
  const target = resultPartsOf(checker, result);
  if (target === undefined) {
    context.report(checkerDiagnostics.propagateOutsideResult(span, typeText(result)));
  } else if (checker.fitOf(exit.error, target.err) === undefined) {
    context.report(
      checkerDiagnostics.propagateErrorType(span, typeText(target.err), typeText(exit.error)),
    );
  }
}
