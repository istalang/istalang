/**
 * Places (§7.3, §10.2, §4.5): what `&` passes and an assignment writes, located once, in source
 * order.
 *
 * - A place is a variable or the value behind a handle (`*x`, `x->`), with fields, tuple elements,
 *   keyed fields and the elements of an `Array` or a `Map` (`elementSlotOf`) read off it: a `Place`
 *   of parts, an element's key computed where the place is entered. A call lends the place as it
 *   stands when the call runs, after its other arguments (proposal 25B, rule 7).
 * - Any other indexed element (a user container's, a type parameter's, a slice) is reached through
 *   its container's accessors instead: read with the container's `op_index` where the place is
 *   entered, the read part then the place's root, which a compound assignment reads. A change to it
 *   is made to it as it stands then: read anew, changed, and written back with
 *   `op_setIndex(&container, key, element)` (the implicit `write`), innermost first, so what changed
 *   another part meanwhile stays changed. It is no place to pass by `&`, which checking reports
 *   (resolution/calls/places.ts).
 * - An assignment ending at an element writes it with `op_setIndex` alone, never reading it: a
 *   `Map` may not hold the key yet. So does one ending at a keyed member, `x.k = v`, its key the
 *   member's name.
 * - An element whose `op_setIndex` takes its container by value is written into the container as
 *   read where the place is entered, since that changes what it holds a handle to.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Index, MemberAccess } from '../../../../syntax/expressions/access/index.ts';
import { type PlaceStep, placePath } from '../../../../syntax/expressions/access/places.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { ResolvedCall } from '../../../surface/calls/resolved-call.ts';
import type { FieldRead } from '../../../surface/fields/checked-field.ts';
import type { Argument, Part, Place, ValueId } from '../../../surface/flow/flow-ir.ts';
import { errorType, stringType } from '../../../types/type/primitives.ts';
import { elementSlotOf } from '../../../types/type/well-known.ts';
import type { FlowBuilder } from './builder/flow-builder.ts';
import { implicitCall, resolvedCall, valueAt } from './implicit-calls.ts';
import { narrowedStep, variantFieldStep } from './parts.ts';

/** Runs a change on a place as it stands now, given that place. */
type Changing = (change: (now: Place) => void) => void;

/**
 * A place entered: where it is, an element in it read where entered; and how it is changed as
 * its containers stand now, which a place with no element in it is, where it is.
 */
interface EnteredPlace {
  readonly place: Place;
  readonly changing: Changing | undefined;
}

/**
 * Enters the place `node` names, its root and keys computed now, to pass it by `&`. One through an
 * element that is no slot is no place (resolution/calls/places.ts): it is passed as it was read.
 */
export function enterPlace(builder: FlowBuilder, node: Expression): Place {
  return enteredAt(builder, node).place;
}

/**
 * The place `node` names, entered: with `whole`, the place itself as stored, whatever narrowing knew
 * of it, as an assignment writes it whole; what holds it, as narrowing narrowed it.
 */
function enteredAt(builder: FlowBuilder, node: Expression, whole = false): EnteredPlace {
  const { root, steps } = placePath(node);
  const place = rootPlace(builder, root, whole && steps.length === 0);
  let entered: EnteredPlace = { place, changing: undefined };
  for (const [index, step] of steps.entries()) {
    entered = stepInto(builder, entered, step, whole && index === steps.length - 1);
  }
  return { ...entered, place: { ...entered.place, site: node } };
}

/**
 * `entered` stepped into by `step`, the place it then names: a part of it, into the member it holds
 * where narrowing narrowed the part's read, unless entered `whole`; or an element no slot holds,
 * which its container's `op_index` reads, changed by reading it anew and writing it back.
 */
function stepInto(
  builder: FlowBuilder,
  entered: EnteredPlace,
  step: PlaceStep,
  whole: boolean,
): EnteredPlace {
  const { place, changing } = entered;
  if (
    step.kind !== 'Index' ||
    builder.body.fieldReadOf(step) !== undefined ||
    isSlot(builder, step)
  ) {
    const member = whole || step.kind === 'Index' ? undefined : narrowedStep(builder, step);
    const parts: readonly Part[] = [
      partAt(builder, step),
      ...(member === undefined ? [] : [{ kind: 'step', step: member } as const]),
    ];
    const into = (from: Place) =>
      parts.reduce((at, part) => within(builder, at, { part, site: step }), from);
    return {
      place: into(place),
      changing: changing && ((change) => changing((now) => change(into(now)))),
    };
  }
  const index = step;
  // Before the key, whose expression may assign what the container is read from.
  const holder = takesByValue(builder, builder.body.implicitCallOf(index, 'write'))
    ? valuePlace(valueAt(builder, place), index.target)
    : entered;
  const key = builder.expression(index.index);
  const element = (container: Place) => ({
    root: indexed(builder, index, container, key),
    path: [],
    site: index,
    name: undefined,
  });
  return {
    place: element(holder.place),
    changing: (change) =>
      changed(holder, (now) => {
        const fresh = element(now);
        change(fresh);
        writeElement(builder, index, { container: now, key, element: fresh.root });
      }),
  };
}

/** Whether `index` reaches an element of an `Array` or a `Map`, a place of its own. */
function isSlot(builder: FlowBuilder, index: Index): boolean {
  const { body } = builder;
  const container = body.typeOf(index.target);
  const key = body.typeOf(index.index);
  return (
    container !== undefined &&
    key !== undefined &&
    elementSlotOf(builder.inputs.checker, container, key) !== undefined
  );
}

/**
 * The part `step` reaches: a field, a tuple element, a keyed field, or an element of an `Array` or a
 * `Map`, its key computed now.
 */
function partAt(builder: FlowBuilder, step: PlaceStep): Part {
  if (step.kind === 'TupleElement') {
    return { kind: 'step', step: step.element };
  }
  const read = builder.body.fieldReadOf(step);
  if (step.kind === 'MemberAccess') {
    // A member checking found no field for names the field all the same.
    const of = builder.body.typeOf(step.target) ?? errorType;
    const named: Part = { kind: 'step', step: { kind: 'field', of, name: step.member.text } };
    return read === undefined ? named : partOfField(builder, read);
  }
  return read === undefined
    ? { kind: 'element', key: builder.expression(step.index) }
    : partOfField(builder, read, builder.expression(step.index));
}

/** Runs `change` on `entered` as it stands now: through its containers, or where it is. */
function changed({ place, changing }: EnteredPlace, change: (now: Place) => void): void {
  if (changing === undefined) {
    change(place);
  } else {
    changing(change);
  }
}

/** The element of `container` at `key`, read now with the `op_index` checking resolved at `node`. */
function indexed(
  builder: FlowBuilder,
  node: Index | MemberAccess,
  container: Place,
  key: ValueId,
): ValueId {
  return resolvedCall(builder, builder.body.resolved.get(node), {
    site: node,
    passed: [valueAt(builder, container), key],
    into: builder.temporaryOf(node),
  });
}

/** The place an assignment writes, entered: what it holds now, and writing it, which leaves it. */
interface AssignedPlace {
  readonly read: () => ValueId;
  readonly write: (value: ValueId) => void;
}

/**
 * Enters the place `target` names for an assignment: a variable assigned whole, a part of a place,
 * or an element its container's `op_setIndex` writes, never read unless asked to (a map may not hold
 * its key yet).
 */
export function enterAssigned(
  builder: FlowBuilder,
  target: Expression,
  chosen?: ResolvedCall,
): AssignedPlace {
  const last = placePath(target).steps.at(-1);
  if (
    last !== undefined &&
    last.kind !== 'TupleElement' &&
    (chosen !== undefined || isElement(builder, last))
  ) {
    const call = chosen ?? builder.body.implicitCallOf(last, 'write');
    const container = enteredContainer(builder, last, call);
    const key = last.kind === 'Index' ? builder.expression(last.index) : keyNamed(builder, last);
    return {
      read: () => indexed(builder, last, container.place, key),
      write: (element) =>
        changed(container, (now) =>
          writeElement(builder, last, { container: now, key, element }, chosen),
        ),
    };
  }
  const entered = enteredAt(builder, target, true);
  const { place } = entered;
  return {
    read: () => valueAt(builder, place),
    write: (value) => {
      const root = builder.valueOf(place.root);
      if (entered.changing === undefined && place.path.length === 0 && root.kind === 'variable') {
        const site = place.name ?? target;
        builder.emit({ op: 'copy', site, into: place.root, from: value, fit: undefined });
      } else {
        changed(entered, (now) => builder.emit({ op: 'write', site: target, place: now, value }));
      }
    },
  };
}

/** The key `access`'s name is, a String constant (§10.2). */
export function keyNamed(builder: FlowBuilder, access: MemberAccess): ValueId {
  const { member } = access;
  const key = builder.temporary(member, stringType);
  const form = { kind: 'primitive', value: member.text } as const;
  return builder.compute(key, member, { kind: 'constant', form });
}

/** Whether `step`, which an assignment ends at, names an element: an index, or a keyed member. */
function isElement(builder: FlowBuilder, step: Index | MemberAccess): boolean {
  return step.kind === 'Index'
    ? builder.body.fieldReadOf(step) === undefined
    : builder.body.implicitCallOf(step, 'write') !== undefined;
}

/** The container `element` is written into, entered as its `op_setIndex` takes it. */
function enteredContainer(
  builder: FlowBuilder,
  element: Index | MemberAccess,
  call: ResolvedCall | undefined,
): EnteredPlace {
  if (!takesByValue(builder, call)) {
    return enteredAt(builder, element.target);
  }
  return valuePlace(builder.expression(element.target), element.target);
}

/** `value`, read at `site`, as a container no write into it changes. */
function valuePlace(value: ValueId, site: Expression): EnteredPlace {
  return { place: { root: value, path: [], site, name: undefined }, changing: undefined };
}

/**
 * The place `root` names: a variable (or a global), what is behind a handle, or a value. A variable
 * narrowing narrowed is changed where its value holds the member it was read as (proposal 19,
 * Rule 2), unless it is entered `whole`.
 */
function rootPlace(builder: FlowBuilder, root: Expression, whole: boolean): Place {
  const entity = root.kind === 'Identifier' ? builder.entityOf(root) : undefined;
  if (root.kind === 'Identifier' && entity !== undefined) {
    const step = narrowedStep(builder, root);
    const type = builder.body.typeOf(root);
    if (step === undefined || whole) {
      const stored = builder.named(entity, step?.union ?? type);
      return { root: stored, path: [], site: root, name: root };
    }
    const named = builder.named(entity, step.union);
    const path = [placePart(builder, { kind: 'step', step }, root)];
    return { root: named, path, site: root, name: root };
  }
  if (root.kind === 'Dereference') {
    const handle = builder.expression(root.operand);
    const path = [placePart(builder, { kind: 'behind' }, root)];
    return { root: handle, path, site: root, name: undefined };
  }
  return { root: builder.expression(root), path: [], site: root, name: undefined };
}

/** `place` stepped into its `part`, the place `site` names. */
function within(
  builder: FlowBuilder,
  place: Place,
  { part, site }: { readonly part: Part; readonly site: Expression },
): Place {
  return { ...place, path: [...place.path, placePart(builder, part, site)], site };
}

/**
 * The `part` read at `site`, of the type it has there as stored: the member a step into a narrowed
 * value's member reaches, else the site's type before any narrowing.
 */
function placePart(builder: FlowBuilder, part: Part, site: Expression): Place['path'][number] {
  const type =
    part.kind === 'step' && typeof part.step === 'object' && part.step.kind === 'member'
      ? part.step.member
      : (builder.body.narrowedFrom(site) ?? builder.body.typeOf(site));
  return { part, site, type };
}

/**
 * The part a field read reaches: a field by name or position, the field of the variant tests left
 * (the case's comment), or the one `key`, a key of several names an index reads with, names.
 */
export function partOfField(builder: FlowBuilder, read: FieldRead, key?: ValueId): Part {
  switch (read.kind) {
    case 'position':
      return { kind: 'step', step: { kind: 'field', of: read.on, name: read.name } };
    case 'named':
      return { kind: 'step', step: { kind: 'field', of: read.on, name: read.name } };
    case 'variant': {
      // A field several variants share is read through the variant held (`memberValue`); as a
      // place it was refused (read-only, 5153), so its flow is never lowered: its first stands in.
      const [first] = read.at;
      return first === undefined
        ? unreachable('A variant field read reaches no variant.')
        : { kind: 'step', step: variantFieldStep(builder, read.on, first) };
    }
    case 'required':
      return { kind: 'required', on: read.on, required: read.required };
    case 'keyed':
      return key === undefined
        ? unreachable('A key of several names is read only by an index.')
        : { kind: 'keyed', key };
    default: {
      const unhandled: never = read;
      return unhandled;
    }
  }
}

/** An element of a container, by its key. */
interface Element {
  readonly container: Place;
  readonly key: ValueId;
  readonly element: ValueId;
}

/** The `op_setIndex` writing the element back into its container, by `&` or as it takes it. */
function writeElement(
  builder: FlowBuilder,
  node: Index | MemberAccess,
  { container, key, element }: Element,
  chosen?: ResolvedCall,
) {
  const call = chosen ?? builder.body.implicitCallOf(node, 'write');
  const place: Argument = { kind: 'place', place: container };
  const taken = takesByValue(builder, call) ? valueAt(builder, container) : place;
  const at = { site: node, passed: [taken, key, element] };
  if (chosen === undefined) {
    implicitCall(builder, 'write', at);
  } else {
    resolvedCall(builder, chosen, at);
  }
}

/** Whether `call`, an element's `op_setIndex`, takes its container by value. */
function takesByValue(builder: FlowBuilder, call: ResolvedCall | undefined): boolean {
  const { checker } = builder.inputs;
  return call !== undefined && checker.parametersOf(call.function)[0]?.passing.kind === 'value';
}
