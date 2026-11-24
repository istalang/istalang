/**
 * A loop label names one enclosing loop in the current function (§11.1). Checking records its
 * target once for break and continue; a label unused when its loop ends gets a warning.
 */

import type {
  Break,
  Continue,
  FieldLoop,
  For,
  Loop,
  While,
} from '../../../syntax/statements/index.ts';
import type { BodyContext, LabelRecord } from '../../contexts/body-context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { Type } from '../../types/type/index.ts';
import { boolType, neverType, unitType } from '../../types/type/primitives.ts';
import { checkedFieldPasses, inFieldPasses } from '../loops/field-passes.ts';
import { checkLoopOver } from '../loops/iteration.ts';

export function checkWhile(context: BodyContext, node: While): Type {
  context.expect(node.condition, boolType);
  checkScope(context, node);
  return unitType;
}

export function checkFor(context: BodyContext, node: For): Type {
  checkLoopOver(context, node);
  checkScope(context, node);
  return unitType;
}

/** `break` or `continue`: `Never`, leaving the innermost loop or the one its label names. */
export function checkLoopExit(context: BodyContext, node: Break | Continue): Type {
  const keyword = node.kind === 'Break' ? 'break' : 'continue';
  const { label } = node;
  const target =
    label === undefined ? context.enclosing.innermostLoop : context.enclosing.labelled(label);
  if (target !== undefined) {
    context.labels.recordExit(node, target);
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
  checkScope(context, node, () => {
    inFieldPasses(context, header, passes, () => context.effectBlock(node.body));
  });
  return unitType;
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
