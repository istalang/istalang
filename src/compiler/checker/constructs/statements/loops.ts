/**
 * A loop label names one enclosing loop in the current function (§11.1). Checking records its
 * target once for break and continue; a label unused when its loop ends gets a warning.
 *
 * What a loop teaches (proposal 19, Rule 2): each turn starts knowing nothing of a `let` the loop
 * changes, its body sees its condition hold, and what follows it joins where the condition fails
 * with each `break` leaving it; a `for` or field loop may run no turn, so its start joins too. A
 * loop nothing leaves never completes: `while true` is left only by its `break`s, so with none it
 * is `Never`.
 */

import type { Expression } from '../../../syntax/expressions/index.ts';
import type {
  Break,
  Continue,
  FieldLoop,
  For,
  Loop,
  While,
} from '../../../syntax/statements/index.ts';
import type { BodyContext, LabelRecord } from '../../contexts/body-context.ts';
import type { Facts } from '../../contexts/narrowing.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { checkedCondition } from '../../rules/narrowing/index.ts';
import type { Type } from '../../types/type/index.ts';
import { boolType, neverType, unitType } from '../../types/type/primitives.ts';
import { checkedFieldPasses, inFieldPasses } from '../loops/field-passes.ts';
import { checkLoopOver } from '../loops/iteration.ts';

export function checkWhile(context: BodyContext, node: While): Type {
  const { narrowing } = context;
  return inLoop(context, node, () => {
    const outcomes = narrowing.outcomes(node.condition, () =>
      context.expect(node.condition, boolType),
    );
    const breaks = narrowing.within(outcomes.whenTrue, () => checkScope(context, node));
    // `while true` is left only by its `break`s (proposal 19, Rule 2).
    return isWrittenTrue(context, node.condition) ? breaks : [outcomes.whenFalse, ...breaks];
  });
}

/** Whether `condition`, as checking checked it, is the literal `true`. */
function isWrittenTrue(context: BodyContext, condition: Expression): boolean {
  const checked = checkedCondition(condition, (node) => context.sugars.coreOf(node));
  return checked.kind === 'BooleanLiteral' && checked.value;
}

export function checkFor(context: BodyContext, node: For): Type {
  checkLoopOver(context, node);
  return inLoop(context, node, () => [context.narrowing.current, ...checkScope(context, node)]);
}

/**
 * Checks `loop` by `check`, from where each of its turns starts, which gives the routes leaving it;
 * what follows it holds where any of them leads. A loop no route leaves never completes: `Never`.
 */
function inLoop(context: BodyContext, loop: Loop, check: () => readonly Facts[]): Type {
  const { narrowing } = context;
  const routes = narrowing.within(narrowing.loopStart(loop, narrowing.current), check);
  narrowing.advance(narrowing.join(routes));
  return routes.length === 0 ? neverType : unitType;
}

/** `break` or `continue`: `Never`, leaving the innermost loop or the one its label names. */
export function checkLoopExit(context: BodyContext, node: Break | Continue): Type {
  const keyword = node.kind === 'Break' ? 'break' : 'continue';
  const { label } = node;
  const target =
    label === undefined ? context.enclosing.innermostLoop : context.enclosing.labelled(label);
  if (target !== undefined) {
    context.labels.recordExit(node, target);
    if (node.kind === 'Break') {
      context.narrowing.exitTo(target, context.narrowing.current);
    }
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
    const start = narrowing.current;
    const ends = [start];
    const breaks = checkScope(context, node, () => {
      inFieldPasses(context, header, passes, () => {
        context.effectBlock(node.body);
        ends.push(narrowing.current);
      });
    });
    return [...ends, ...breaks];
  });
}

/**
 * Checks `scope`'s label and its body (`checkBody`, once unless a field loop's passes run it
 * more), and warns when nothing in the body named the label; gives the facts at each `break`
 * leaving it.
 */
function checkScope(
  context: BodyContext,
  scope: Loop,
  checkBody = () => context.effectBlock(scope.body),
): readonly Facts[] {
  const { label } = scope;
  if (label !== undefined && context.enclosing.labelled(label) !== undefined) {
    context.report(checkerDiagnostics.repeatedLabel(label.span, label.text));
  }
  const breaks = context.narrowing.exitsOf(scope, () => context.enclosing.inside(scope, checkBody));
  if (label !== undefined && !context.labels.isNamed(scope)) {
    context.report(checkerDiagnostics.unusedLabel(label.span, label.text));
  }
  return breaks;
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
