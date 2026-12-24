/**
 * Elements an assignment writes (§7.3, §10.2): which steps of a place reach one, and the
 * `op_setIndex` each written back through one makes.
 *
 * - An element is what an index reads through its container's `op_index`, not a field a key names,
 *   and what a member names as a key: `x.k`, where `x`'s type has no member `k` and a keyed
 *   `op_setIndex` takes it. A member is one only where an assignment ends: read past it, a keyed
 *   read is no place.
 * - Each element no slot holds is written back, and so is the one an assignment ends at. One whose
 *   `op_setIndex` functions take values of several types waits for the value to choose among them
 *   (`undecided`), as the assignment does once it is typed (constructs/statements/assignments.ts).
 */

import { operatorFunctions } from '../../../../foundation/language/well-known/implicit-calls.ts';
import type { Index, MemberAccess } from '../../../syntax/expressions/access/index.ts';
import type { PlaceStep } from '../../../syntax/expressions/access/places.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { Type } from '../../types/type/index.ts';
import { literalType } from '../../types/type/literals.ts';
import { errorType } from '../../types/type/primitives.ts';
import { elementSlotOf } from '../../types/type/well-known.ts';
import { keyedWrites, servesName } from '../choosing/members/keyed-indexes.ts';
import {
  elementTaken,
  elementTakenFor,
  runsAtOnce,
  type TakenElement,
  type WrittenElement,
  writeElement,
} from './collection-functions.ts';

/** A step reaching an element: an index, or a member naming its key. */
export type ElementStep = Index | MemberAccess;

/** An element an assignment ends at, and what its `op_setIndex` functions take. */
export interface EndElement {
  readonly step: ElementStep;
  readonly written: WrittenElement;
  readonly taken: TakenElement;
}

/** The elements `steps` reach, the member an `assigned` place ends at among them. */
export function elementsOf(
  context: BodyContext,
  steps: readonly PlaceStep[],
  assigned: boolean,
): readonly ElementStep[] {
  const last = steps.at(-1);
  return steps.filter(
    (step): step is ElementStep =>
      isElementStep(context, step) && (step.kind === 'Index' || (assigned && step === last)),
  );
}

/**
 * Whether `step`, checked, reaches an element through its container's functions, not a field: any
 * index but by a field's key, or a member a keyed `op_setIndex` takes as its key.
 */
export function isElementStep(context: BodyContext, step: PlaceStep): boolean {
  if (step.kind === 'TupleElement' || context.fieldReads.of(step) !== undefined) {
    return false;
  }
  const { checker, module } = context;
  return (
    step.kind === 'Index' ||
    (context.calls.of(step)?.function.isGetter !== true &&
      keyedWrites(checker, module, context.typeOf(step.target)).some((each) =>
        servesName(checker, each, step.member.text),
      ))
  );
}

/** The element an assignment to `steps` ends at, where it ends at one something writes. */
export function endElement(
  context: BodyContext,
  steps: readonly PlaceStep[],
): EndElement | undefined {
  const last = steps.at(-1);
  if (last === undefined || last.kind === 'TupleElement' || !isElementStep(context, last)) {
    return undefined;
  }
  const written = writtenAt(context, last);
  const taken = elementTaken(context, written);
  return taken === undefined ? undefined : { step: last, written, taken };
}

/**
 * The element `step` reaches, as it is written: its key as written too, but where a compound
 * assignment read it already, which fitted the key for both.
 */
function writtenAt(context: BodyContext, step: ElementStep): WrittenElement {
  const isRead = context.calls.of(step) !== undefined;
  const [key, keyNode] =
    step.kind === 'Index'
      ? [context.typeOf(step.index), step.index]
      : [literalType(step.member.text), step.member];
  return {
    node: step,
    container: context.typeOf(step.target),
    key,
    keyNode: isRead ? undefined : keyNode,
  };
}

/** Whether `element` is a slot of an `Array` or a `Map`, a place of its own (places.ts). */
export function isSlot(context: BodyContext, element: ElementStep): boolean {
  return (
    element.kind === 'Index' &&
    elementSlotOf(
      context.checker,
      context.typeOf(element.target),
      context.typeOf(element.index),
    ) !== undefined
  );
}

/**
 * Whether the value written to `end` must choose its `op_setIndex`: several take it, each its own
 * type of value. One a compound assignment reads is written as it reads.
 */
export function isUndecided(context: BodyContext, { step, taken }: EndElement): boolean {
  return taken.types.length > 1 && context.calls.of(step) === undefined;
}

/** Makes the `op_setIndex` writing back the element `step` reads, changed; false after a report. */
export function writesElement(context: BodyContext, step: ElementStep): boolean {
  const written = writtenAt(context, step);
  return (
    makesWrite(context, written, context.typeOf(step)) &&
    runsAtOnce(context, context.calls.of(step), step.span)
  );
}

/** A value written to an element: its type, the expression giving it, if one does, and where. */
export interface WrittenValue {
  readonly type: Type;
  readonly node: Expression | undefined;
  readonly at: AnchoredSpan;
}

/**
 * The type `written`, an element several `op_setIndex` functions take, takes `value` as, the call
 * made: what the one it chooses takes; `either`, what any takes, for a value of no such type, which
 * its fit then reports; the error type after a report.
 */
export function elementPlace(
  context: BodyContext,
  written: WrittenElement,
  either: Type,
  value: WrittenValue,
): Type {
  const type = elementTakenFor(context, written, value);
  if (type !== undefined) {
    return makesWrite(context, written, type) ? type : errorType;
  }
  if (context.checker.fitOf(value.type, either) === undefined) {
    return either;
  }
  const given = [written.container, written.key, value.type].map(typeText).join(', ');
  context.report(
    checkerDiagnostics.noMatchingOverload(value.at, operatorFunctions.setIndex, given),
  );
  return errorType;
}

/** Makes the `op_setIndex` writing an element of `type` into `written`; false after a report. */
function makesWrite(context: BodyContext, written: WrittenElement, type: Type): boolean {
  const { node, container, key } = written;
  return writeElement(context, {
    ...written,
    role: 'write',
    element: type,
    failure: () =>
      checkerDiagnostics.notIndexAssignable(node.span, typeText(container), typeText(key)),
  });
}
