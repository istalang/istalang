/**
 * A loop label names one enclosing loop in the current function (§11.1). Checking records its
 * target once for break and continue; a label unused when its loop ends gets a warning.
 *
 * What a loop teaches (proposal 19, Rule 2): each turn starts from its head, where what holds
 * before it joins what its turns bring back, its body sees its condition hold, and what follows it
 * joins where the condition fails with each `break` leaving it; a `for` or field loop may run no
 * turn, so its head joins too. A loop nothing that runs leaves never completes: `while true` is
 * left only by its `break`s, so with none that runs it is `Never`.
 */

import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Break, Continue } from '../../../syntax/statements/index.ts';
import type { FieldLoop, For, Loop, While } from '../../../syntax/statements/loops.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { LabelRecord } from '../../contexts/body/unit-records.ts';
import type { LoopRoutes } from '../../contexts/narrowing.ts';
import type { Facts } from '../../contexts/narrowing-facts.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { Type } from '../../types/type/index.ts';
import { boolType, neverType, unitType } from '../../types/type/primitives.ts';
import { checkedFieldPasses, inFieldPasses } from '../loops/field-passes.ts';
import { checkLoopOver } from '../loops/iteration.ts';
import { checkedCondition } from '../narrowing/index.ts';

export function checkWhile(context: BodyContext, node: While): Type {
  const { narrowing } = context;
  return inLoop(context, node, () => {
    const outcomes = narrowing.outcomes(node.condition, () =>
      context.expect(node.condition, boolType),
    );
    const { end } = narrowing.flow(outcomes.whenTrue, () => checkScope(context, node));
    const leaving = isWrittenTrue(context, node.condition) ? [] : [outcomes.whenFalse];
    return { leaving, turning: [end] };
  });
}

/** Whether `condition`, as checking checked it, is the literal `true`. */
function isWrittenTrue(context: BodyContext, condition: Expression): boolean {
  const checked = checkedCondition(condition, (node) => context.sugars.coreOf(node));
  return checked.kind === 'BooleanLiteral' && checked.value;
}

export function checkFor(context: BodyContext, node: For): Type {
  checkLoopOver(context, node);
  return inLoop(context, node, () => {
    const { narrowing } = context;
    const head = narrowing.current;
    const { end } = narrowing.flow(head, () => checkScope(context, node));
    return { leaving: [head], turning: [end] };
  });
}

/**
 * Checks `loop` by `check` from its head, which gives the routes leaving it but by its `break`s;
 * what follows it holds where any of them leads. A loop no route that runs leaves never completes:
 * `Never`.
 */
function inLoop(context: BodyContext, loop: Loop, check: () => LoopRoutes): Type {
  const { narrowing } = context;
  const after = narrowing.join(narrowing.throughLoop(loop, check));
  narrowing.advance(after);
  return after.reachable ? unitType : neverType;
}

/** `break` or `continue`: `Never`, leaving the innermost loop or the one its label names. */
export function checkLoopExit(context: BodyContext, node: Break | Continue): Type {
  const keyword = node.kind === 'Break' ? 'break' : 'continue';
  const { label } = node;
  const target =
    label === undefined ? context.enclosing.innermostLoop : context.enclosing.labelled(label);
  if (target !== undefined) {
    context.labels.recordExit(node, target);
    context.narrowing.exitTo(target, keyword, context.narrowing.current);
  }
  if (label === undefined) {
    if (target === undefined) {
      context.report(checkerDiagnostics.outsideLoop(node.span, keyword));
    }
  } else if (target === undefined) {
    context.report(checkerDiagnostics.unknownLoopLabel(label.span, keyword, label.text));
  }
  return neverType;
}

/**
 * A field loop (§11.2): its body once per pass over its subject's fields
 * (constructs/loops/field-passes.ts).
 */
export function checkFieldLoop(context: BodyContext, node: FieldLoop): Type {
  const { header } = node;
  const passes = checkedFieldPasses(context, header);
  return inLoop(context, node, () => {
    const { narrowing } = context;
    const head = narrowing.current;
    const ends: Facts[] = [];
    checkScope(context, node, () => {
      inFieldPasses(context, header, passes, () => {
        context.effectBlock(node.body);
        ends.push(narrowing.current);
      });
    });
    return { leaving: [head, ...ends], turning: ends };
  });
}

/**
 * Checks `scope`'s label and its body (`checkBody`, once unless a field loop's passes run it
 * more), and warns when nothing in the body named the label.
 */
function checkScope(
  context: BodyContext,
  scope: Loop,
  checkBody = () => context.effectBlock(scope.body),
): void {
  const { label } = scope;
  if (label !== undefined && context.enclosing.labelled(label) !== undefined) {
    context.report(checkerDiagnostics.repeatedLabel(label.span, label.text));
  }
  context.enclosing.inside(scope, checkBody);
  if (label !== undefined && !context.labels.isNamed(scope)) {
    context.report(checkerDiagnostics.unusedLabel(label.span, label.text));
  }
}

/**
 * The loop exits of one body, recorded as they are resolved here; the flow model and
 * lowering read them by node, so no other walk finds a label again.
 */
export class LabelTargets implements LabelRecord {
  readonly #exits = new Map<Break | Continue, Loop>();
  readonly #named = new Set<Loop>();

  recordExit(exit: Break | Continue, target: Loop): void {
    this.#exits.set(exit, target);
    if (exit.label !== undefined) {
      this.#named.add(target);
    }
  }

  isNamed(scope: Loop): boolean {
    return this.#named.has(scope);
  }

  exitOf(exit: Break | Continue): Loop | undefined {
    return this.#exits.get(exit);
  }
}
