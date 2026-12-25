/**
 * Places that change (§7.1, §7.3): what an assignment to a part, a `&` argument, or a method
 * taking `&self` may change, and the variables each change counts against.
 *
 * - A place is a variable, or a field, tuple element or indexed element of one, at any depth
 *   (syntax `isPlace`, by which the parser reports a target or `&` argument that is none). A field
 *   or item whose write its value's type, or the read reaching it, refuses is no place
 *   (resolution/calls/part-writes.ts), nor
 *   a getter, whose value is computed on each read (§5.2), nor a keyed read, a call of `op_index`
 *   (§10.2), but where an assignment ends at one a keyed `op_setIndex` writes. Its root decides: a
 *   `let` may change, and so may a reference parameter, which changes the caller's place. A
 *   by-value parameter is as if declared `const` (§6.1), and a `const`, top-level or local, is
 *   deeply immutable, so no part of either may change; neither may a pattern's or loop's binding
 *   or an extern constant (§17.2).
 * - A change counts as the root `let` being changed, so it isn't warned about as never reassigned.
 *   A reference marks its root as referenced, which lowering gives storage a reference can reach,
 *   and so does an element written, which is lent from there or written by an `op_setIndex` taking
 *   its container by `&`.
 * - An element of an `Array` or a `Map` is a place of its own (`elementSlotOf`; proposal 25B, rule
 *   7): `&m[k]` refers to it, and a write through it (`a[i].b = v`, `m[k] += 1`) writes it where
 *   it is. Which `&` arguments of a call may overlap, and what a call may do to a place it is lent,
 *   is the lend rule's (rules/lends/), which reads what the callee does.
 * - Any other indexed element (a user container's, a type parameter's, a slice) is computed by its
 *   `op_index` and has no place: it is no `&` argument nor `&self`, and no assignment opens an
 *   unbounded node through it (`g[k].items[0] = v`), whose `op_setIndex` would write a copy. An
 *   assignment through it opening none (`g[k].x = v`, `g[k] += 1`) reads it with the `op_index` its
 *   indexing resolved and writes it back with `op_setIndex(&container, key, element)`, found like an
 *   operator's function, so any type with an `op_setIndex` takes such writes (§6.2, §10.2).
 * - An assignment ending at an element (`xs[i] = v`) writes it with `op_setIndex` alone, a slot's
 *   too: a `Map` may not hold the key yet. Each `op_setIndex` a change makes is recorded, and both
 *   functions must run at once (collection-functions.ts). Which steps reach an element, and the
 *   calls writing them, are element-writes.ts's.
 * - An element whose `op_setIndex` takes its container by value changes what the container holds a
 *   handle to, not the container, so the place starts at that element, whatever its container is
 *   read from, whether the assignment ends there or at a part of it.
 * - A field a key reads, `s[k]` (§10.2), is a field path, as `s.name` is: no accessor. A key of one
 *   name is one field. A key that may name several is no place to pass by `&`, which would let the
 *   callee write another field's type; a value written to it must fit each field it may name
 *   (`severalKeyedFields`), each through its own conversion.
 * - The value behind a handle, `*x`, is a place too (§10.2): the place starts there, whatever the
 *   handle is read from, since changing it changes what is behind the handle, not the handle.
 *   Lowering reaches it through the handle's cell, so changing it needs no call.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { VariableOwner } from '../../../binder/entities/variables.ts';
import { chainStepOf } from '../../../syntax/expressions/access/chains.ts';
import { type PlaceStep, placePath } from '../../../syntax/expressions/access/places.ts';
import { type Expression, unparenthesized } from '../../../syntax/expressions/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { EndElement } from '../../contexts/body/unit-records.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { unionStoodFor } from '../../types/conditions/reading/open-bounds.ts';
import { typeText } from '../../types/text/type-text.ts';
import { keyMembers } from '../../types/traits/fields/struct-keys.ts';
import type { Type } from '../../types/type/index.ts';
import { keyName } from '../../types/type/literals.ts';
import { errorType } from '../../types/type/primitives.ts';
import {
  elementsOf,
  endElement,
  isElementStep,
  isSlot,
  isUndecided,
  takesContainerByValue,
  writesElement,
} from './element-writes.ts';
import { fieldWriteOf, itemWriteOf, type PartWrite } from './part-writes.ts';

/** Why a place is to change: assigned to, or passed by `&` (explicitly, or as `&self`). */
type PlaceUse = 'assigned' | 'referenced';

/**
 * Checks `node` as a place passed by `&`, which will change; its type, read as the place's value, so lowering
 * finds every part of it typed. A place has its own type, which nothing around it infers, so it is
 * read settled, and what its rules ask of its parts (a getter's read, an element's key) is known;
 * but for what a local's uses still decide of it, which the value written bounds (Rule 3).
 * A variable assigned as a whole is the assignment's own rule (constructs/statements/assignments.ts).
 */
export function checkChangedPlace(context: BodyContext, node: Expression): Type {
  const type = context.placeType(node);
  if (type.kind === 'error') {
    noteMeantChange(context, node);
    return type;
  }
  return changePlace(context, node, 'referenced') ? type : errorType;
}

/**
 * A place an assignment writes: one of a type its value must fit, or an element several
 * `op_setIndex` functions take, each its own type of value, which the value is to choose among.
 */
export type AssignedPlace =
  | { readonly kind: 'typed'; readonly type: Type }
  | { readonly kind: 'undecided'; readonly element: EndElement };

/** Checks `node`, a part of a variable an assignment writes, as `checkChangedPlace` does. */
export function checkAssignedPlace(context: BodyContext, node: Expression): AssignedPlace {
  const type = context.placeType(node);
  if (type.kind === 'error') {
    noteMeantChange(context, node);
    return { kind: 'typed', type };
  }
  const end = endElement(context, placePath(node).steps);
  if (!changePlace(context, node, 'assigned', end)) {
    return { kind: 'typed', type: errorType };
  }
  return end !== undefined && isUndecided(context, end)
    ? { kind: 'undecided', element: end }
    : { kind: 'typed', type };
}

/**
 * Notes that the variable at the root of `node`, a place whose mistake was reported, is changed
 * all the same, as the code means: so no warning follows that it never is.
 */
function noteMeantChange(context: BodyContext, node: Expression): void {
  const { root } = placePath(node);
  const entity = root.kind === 'Identifier' ? context.entityOf(root) : undefined;
  if (entity?.kind === 'variable' && context.variables.isChangeable(entity)) {
    context.variables.noteChanged(entity);
  }
}

/**
 * Checks that `node`, already checked as a value, may change as a place; false after a report, or
 * for no place, which the parser reported. The receiver of a method taking `&self` is checked this
 * way once the method is known.
 */
function changePlace(
  context: BodyContext,
  node: Expression,
  use: PlaceUse,
  end?: EndElement,
): boolean {
  const { root, steps: reached } = placePath(node);
  // The place starts at an element written into a container taken by value: that isn't changed.
  const start = reached.findLastIndex((step) => takesContainerByValue(context, step, end));
  const steps = start === -1 ? reached : reached.slice(start);
  const read = steps.find(
    (step) =>
      step.kind === 'MemberAccess' && context.calls.of(step) !== undefined && step !== end?.node,
  );
  if (read?.kind === 'MemberAccess') {
    const { span, text } = read.member;
    const isGetter = context.calls.of(read)?.function.isGetter === true;
    context.report(
      isGetter
        ? checkerDiagnostics.getterNotPlace(span, text)
        : checkerDiagnostics.keyedNotPlace(span, text),
    );
    return false;
  }
  const refused = refusedWrite(context, steps) ?? unplacedElement(context, steps, use);
  if (refused !== undefined) {
    context.report(refused);
    return false;
  }
  if (start !== -1 || root.kind === 'Dereference') {
    return writesElements(context, steps, { use, end }) && referencesOneField(context, steps, use);
  }
  if (root.kind !== 'Identifier') {
    return false;
  }
  const passedByReference = use === 'referenced' || elementsOf(context, steps).length > 0;
  return (
    requireChangeable(context, root, passedByReference) &&
    writesElements(context, steps, { use, end }) &&
    referencesOneField(context, steps, use)
  );
}

/**
 * The report for the first element of `steps` that is no place (the banner): passed by `&`, or one
 * an assignment opens an unbounded node through, reaching a further element past it; undefined
 * where each element is a slot or written back whole.
 */
function unplacedElement(
  context: BodyContext,
  steps: readonly PlaceStep[],
  use: PlaceUse,
): Diagnostic<AnchoredSpan> | undefined {
  const elements = elementsOf(context, steps);
  const at = elements.findIndex((element) => !isSlot(context, element));
  const unplaced = elements[at];
  if (unplaced === undefined || (use === 'assigned' && at === elements.length - 1)) {
    return undefined;
  }
  const container = typeText(context.typeOf(unplaced.target));
  return checkerDiagnostics.elementNoPlace(unplaced.span, container);
}

/**
 * Whether a place passed by `&` reaches one field wherever a key reads one: a key that may name
 * several is reported (§7.3). An element written past such a key passes its container by `&` to
 * `op_setIndex`, so it is passed by `&` too.
 */
function referencesOneField(
  context: BodyContext,
  steps: readonly PlaceStep[],
  use: PlaceUse,
): boolean {
  const at = steps.findIndex(
    (step) => step.kind === 'Index' && severalKeyedFields(context, step) !== undefined,
  );
  const several = steps[at];
  if (several?.kind !== 'Index') {
    return true;
  }
  const referenced =
    use === 'referenced' ||
    steps.slice(at + 1).some((step) => step.kind === 'Index' && isElementStep(context, step));
  if (referenced) {
    const key = typeText(context.typeOf(several.index));
    context.report(checkerDiagnostics.severalKeysReferenced(several.index.span, key));
    return false;
  }
  return true;
}

/**
 * The fields a value written to `node` must each fit, when a key that may name several reads it
 * (§10.2): the type of each field its key may name. Undefined for any other place, which a value
 * fits as its type says.
 */
export function severalKeyedFields(
  context: BodyContext,
  node: Expression,
): readonly Type[] | undefined {
  if (node.kind !== 'Index' || isElementStep(context, node)) {
    return undefined;
  }
  const { checker } = context;
  const key = context.typeOf(node.index);
  if (isSingleKey(checker, key)) {
    return undefined;
  }
  const container = context.typeOf(node.target);
  // A key naming no field is reported where the index is checked.
  return keyMembers(checker, key).flatMap(
    (each) => checker.typeRules.fieldType(container, each) ?? [],
  );
}

/**
 * Whether a key of type `key` names one field however the program runs: one literal, or a member
 * type parameter, one key per instantiation (§8.1, §10.2).
 */
function isSingleKey(checker: CheckerContext, key: Type): boolean {
  return keyName(key) !== undefined || unionStoodFor(key, checker.fitting) !== undefined;
}

/**
 * The report for the first field or tuple item of `steps` whose write is refused
 * (resolution/calls/part-writes.ts), a field a trait requires before the others; undefined where
 * each may change.
 */
function refusedWrite(
  context: BodyContext,
  steps: readonly PlaceStep[],
): Diagnostic<AnchoredSpan> | undefined {
  const refusals = steps.flatMap((step) => {
    // A keyed member is written by its container's `op_setIndex`, whatever holds its fields.
    if (step.kind === 'MemberAccess' && isElementStep(context, step)) {
      return [];
    }
    const written = partWritten(context, step);
    return written === undefined || written.write === 'allowed'
      ? []
      : [{ ...written, refused: written.write.refused }];
  });
  const first = refusals.find((each) => each.refused === 'required') ?? refusals[0];
  if (first === undefined) {
    return undefined;
  }
  const { span, part, target, refused } = first;
  return refused === 'required'
    ? checkerDiagnostics.requiredFieldChanged(span, part)
    : checkerDiagnostics.readOnlyPart(span, part, typeText(target), refused);
}

/**
 * The field or tuple item `step` reads, of a value of `target`, and whether it may be written;
 * undefined for any other step.
 */
function partWritten(
  context: BodyContext,
  step: PlaceStep,
): { span: AnchoredSpan; part: string; target: Type; write: PartWrite } | undefined {
  const { checker } = context;
  switch (step.kind) {
    case 'MemberAccess': {
      const target = context.typeOf(step.target);
      const read = context.fieldReads.of(step);
      const link = linkedHandleOf(context, step.target);
      const write = fieldWriteOf(checker, { given: target, name: step.member.text, read, link });
      return { span: step.member.span, part: step.member.text, target, write };
    }
    case 'TupleElement': {
      const target = context.typeOf(step.target);
      const write = itemWriteOf(target);
      return { span: step.span, part: String(step.element), target, write };
    }
    default:
      return undefined;
  }
}

/** The handle `target` reads behind as an `x->` link; undefined for another target. */
function linkedHandleOf(context: BodyContext, target: Expression): Type | undefined {
  const node = unparenthesized(target);
  return node.kind === 'Dereference' && chainStepOf(node) !== undefined
    ? context.typeOf(node.operand)
    : undefined;
}

/**
 * Makes the `op_setIndex` of each element the change writes through one (the banner): each element
 * no slot holds, which is written back, and the element an assignment ends at, but one the value
 * written is to choose; false after a report.
 */
function writesElements(
  context: BodyContext,
  steps: readonly PlaceStep[],
  { use, end }: { readonly use: PlaceUse; readonly end: EndElement | undefined },
): boolean {
  const elements = elementsOf(context, steps);
  const last = steps.at(-1);
  return elements.every((element) => {
    const isEnd = use === 'assigned' && element === last;
    return (
      (isSlot(context, element) && !isEnd) ||
      (isEnd && end !== undefined && isUndecided(context, end)) ||
      writesElement(context, element)
    );
  });
}

/**
 * Checks a method's receiver passed as `&self` (§7.3), already known to be a place (`isPlace` on
 * the call's callee, constructs/expressions/calls/calls.ts), against the rules of changing places.
 */
export function changeReceiver(context: BodyContext, receiver: Expression): void {
  changePlace(context, receiver, 'referenced');
}

/** How a message names a variable that may not change: a parameter, or a `const` (§6.1, §7.1). */
export function immutableKind(owner: VariableOwner): string {
  return owner.kind === 'Parameter' ? 'a parameter' : 'a const';
}

/**
 * Reports when the variable at the root of a place may not change, else notes the change, and
 * that the variable is passed by `&` when it is.
 */
function requireChangeable(
  context: BodyContext,
  root: Identifier,
  passedByReference: boolean,
): boolean {
  const entity = context.entityOf(root);
  if (entity?.kind !== 'variable') {
    return false;
  }
  if (!context.variables.isChangeable(entity)) {
    context.report(
      checkerDiagnostics.constantChanged(root.span, root.text, immutableKind(entity.owner)),
    );
    return false;
  }
  context.variables.noteChanged(entity);
  if (passedByReference) {
    context.variables.noteInCell(entity);
  }
  return true;
}
