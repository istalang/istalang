/**
 * Arguments a call passes by `&` name distinct places (§7.3): two places one call passes overlap
 * when one is the other or a part of it, read by the variable each roots in and the steps from it.
 */

import type { VariableEntity } from '../../../binder/entities/variables.ts';
import { type PlaceStep, placePath } from '../../../syntax/expressions/access/places.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { variableAt } from '../../resolution/calls/places.ts';
import type { AssignedPart } from '../../surface/body/checked-fit.ts';

/** Reports a place written twice, or written whole and in part, by one assignment (§4.5). */
export function checkDistinctPlaces(
  context: BodyContext,
  parts: readonly Pick<AssignedPart, 'target'>[],
): void {
  const written: PlaceIdentity[] = [];
  for (const { target } of parts) {
    const place = placeIdentity(context, target);
    const earlier =
      place === undefined ? undefined : written.find((other) => placesOverlap(other, place));
    if (place !== undefined && earlier !== undefined) {
      context.report(checkerDiagnostics.assignedTwice(target.span, place.text, earlier.text));
    }
    if (place !== undefined) {
      written.push(place);
    }
  }
}

/**
 * The identity of a place on a variable (`p.first.0`) or behind the handle a variable holds
 * (`x->a` or `*x`); undefined when it reaches through an indexed element, whose key is known only
 * when running (§4.5), or starts at anything else.
 */
function placeIdentity(context: BodyContext, target: Expression): PlaceIdentity | undefined {
  const { root, steps } = placePath(target);
  const names: string[] = [];
  for (const step of steps) {
    const name = stepName(context, step);
    if (name === undefined) {
      return undefined;
    }
    names.push(name);
  }
  if (root.kind === 'Identifier') {
    const variable = variableAt(context, root);
    return variable === undefined
      ? undefined
      : { variable, dereferenced: false, steps: names, text: [root.text, ...names].join('.') };
  }
  if (root.kind !== 'Dereference' || root.operand.kind !== 'Identifier') {
    return undefined;
  }
  const variable = variableAt(context, root.operand);
  if (variable === undefined) {
    return undefined;
  }
  const handle = root.operand.text;
  const text = names.length === 0 ? `*${handle}` : `${handle}->${names.join('.')}`;
  return { variable, dereferenced: true, steps: names, text };
}

/**
 * The name of the field or element `step` reads, as a place's identity spells it; undefined for an
 * element, or a field a key not known yet names, known only when the program runs.
 */
function stepName(context: BodyContext, step: PlaceStep): string | undefined {
  switch (step.kind) {
    case 'MemberAccess':
      return step.member.text;
    case 'TupleElement':
      return String(step.element);
    default: {
      const key = context.typeOf(step.index);
      const isNamed =
        context.fieldReads.of(step) !== undefined &&
        key.kind === 'literal' &&
        typeof key.value === 'string';
      return isNamed ? String(key.value) : undefined;
    }
  }
}

/** Whether one of two places is the other or a part of it. */
function placesOverlap(first: PlaceIdentity, second: PlaceIdentity): boolean {
  if (first.variable !== second.variable || first.dereferenced !== second.dereferenced) {
    return false;
  }
  const shorter = first.steps.length <= second.steps.length ? first : second;
  const longer = shorter === first ? second : first;
  return shorter.steps.every((step, index) => longer.steps[index] === step);
}

/**
 * A place's root variable, whether dereferenced (`*x`), its field/tuple steps, and how it reads.
 */
interface PlaceIdentity {
  readonly variable: VariableEntity;
  readonly dereferenced: boolean;
  readonly steps: readonly string[];
  readonly text: string;
}
