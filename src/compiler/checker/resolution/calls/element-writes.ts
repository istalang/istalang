/**
 * Elements an assignment writes (§7.3, §10.2): which steps of a place reach one, and the
 * `op_setIndex` each written back through one makes.
 *
 * - An element is what an index reads through its container's `op_index`, not a field a key names,
 *   and what a member names as a key: `x.k`, where `x`'s type has no member `k` and a keyed
 *   `op_setIndex` takes it. A member is one only where an assignment ends: read past it, a keyed
 *   read is no place.
 * - What an assignment ends at is found once and recorded (`EndElement`): as its target is typed,
 *   one written whole (constructs/expressions/access/indexing.ts), and as its place is checked, one a
 *   compound assignment read first. Whatever else asks reads that.
 * - Each element no slot holds is written back, and so is the one an assignment ends at. One whose
 *   `op_setIndex` functions take values of several types waits for the value to choose among them
 *   (`isUndecided`), as the assignment does (constructs/statements/undecided-elements.ts).
 */

import type { PlaceStep } from '../../../syntax/expressions/access/places.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { EndElement } from '../../contexts/body/unit-records.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { Type } from '../../types/type/index.ts';
import { literalType } from '../../types/type/literals.ts';
import { elementSlotOf } from '../../types/type/well-known.ts';
import { keyedWrites, servesName } from '../choosing/members/keyed-indexes.ts';
import {
  elementTaken,
  runsAtOnce,
  type WrittenElement,
  writeElement,
} from './collection-functions.ts';

/** A step reaching an element: an index, or a member naming its key. */
type ElementStep = EndElement['node'];

/** The elements `steps` reach, a member an assignment ends at as a key among them. */
export function elementsOf(
  context: BodyContext,
  steps: readonly PlaceStep[],
): readonly ElementStep[] {
  return steps.filter(
    (step): step is ElementStep => step.kind !== 'TupleElement' && isElementStep(context, step),
  );
}

/** Whether `step`, checked, reaches an element through its container's functions, not a field. */
export function isElementStep(context: BodyContext, step: ElementStep): boolean {
  return step.kind === 'Index'
    ? context.fieldReads.of(step) === undefined
    : context.calls.endOf(step) !== undefined;
}

/**
 * The element an assignment to `steps` ends at, where something writes it: as typing the target
 * recorded it, or one a compound assignment read, found and recorded here.
 */
export function endElement(
  context: BodyContext,
  steps: readonly PlaceStep[],
): EndElement | undefined {
  const last = steps.at(-1);
  if (last === undefined || last.kind === 'TupleElement') {
    return undefined;
  }
  const known = context.calls.endOf(last);
  if (known !== undefined || !isReadElement(context, last)) {
    return known;
  }
  const found = elementTaken(context, elementAt(context, last));
  if (found !== undefined) {
    context.calls.recordEnd(found);
  }
  return found;
}

/** Whether `step`, read by its container's `op_index`, is an element something may write back. */
function isReadElement(context: BodyContext, step: ElementStep): boolean {
  const { checker, module } = context;
  const read = context.calls.of(step);
  return (
    read !== undefined &&
    (step.kind === 'Index' ||
      (!read.function.isGetter &&
        keyedWrites(checker, module, context.typeOf(step.target)).some((each) =>
          servesName(checker, each, step.member.text),
        )))
  );
}

/** The element `step`, read before it is written, names: its key fitted by that read. */
function elementAt(context: BodyContext, step: ElementStep): WrittenElement {
  return {
    node: step,
    container: context.typeOf(step.target),
    key: step.kind === 'Index' ? context.typeOf(step.index) : literalType(step.member.text),
    keyNode: undefined,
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
export function isUndecided(context: BodyContext, { node, types }: EndElement): boolean {
  return types.length > 1 && context.calls.of(node) === undefined;
}

/**
 * Whether `step` reaches an element its container's `op_setIndex` functions write taking it by
 * value, so writing it leaves the container as it is; `end`, the element the assignment ends at.
 */
export function takesContainerByValue(
  context: BodyContext,
  step: PlaceStep,
  end: EndElement | undefined,
): boolean {
  if (step === end?.node) {
    return !end.byReference;
  }
  return (
    step.kind === 'Index' &&
    isElementStep(context, step) &&
    !isSlot(context, step) &&
    elementTaken(context, elementAt(context, step))?.byReference === false
  );
}

/** Makes the `op_setIndex` writing back the element `step` reads, changed; false after a report. */
export function writesElement(context: BodyContext, step: ElementStep): boolean {
  const written = context.calls.endOf(step) ?? elementAt(context, step);
  return (
    makesWrite(context, written, context.typeOf(step)) &&
    runsAtOnce(context, context.calls.of(step), step.span)
  );
}

/** Makes the `op_setIndex` writing an element of `type` into `written`; false after a report. */
export function makesWrite(context: BodyContext, written: WrittenElement, type: Type): boolean {
  const { node, container, key, keyNode } = written;
  return writeElement(context, {
    node,
    role: 'write',
    container,
    key,
    keyNode,
    element: type,
    failure: () =>
      checkerDiagnostics.notIndexAssignable(node.span, typeText(container), typeText(key)),
  });
}
