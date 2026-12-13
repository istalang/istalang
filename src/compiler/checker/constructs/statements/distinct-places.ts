/**
 * An assignment writes distinct places (§4.5): two of its places overlap when one is surely the
 * other or a part of it (surface/flow/place-overlap.ts), read by the variable each roots in and
 * the steps from it. A place reaching through an element, whose key is known only when running, is
 * never one written twice.
 *
 * It reads the places off the syntax, as the lend rule reads a call's off its flow (rules/lends/
 * place-paths.ts): the assignment is checked before its body's flow exists, and asks only whether
 * two places are surely one, which names decide. Both meet at `overlaps`, through its own path.
 */

import type { VariableEntity } from '../../../binder/entities/variables.ts';
import { type PlaceStep, placePath } from '../../../syntax/expressions/access/places.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { AssignedPart } from '../../surface/body/checked-fit.ts';
import { type OverlapPath, overlaps } from '../../surface/flow/place-overlap.ts';

/** Reports a place written twice, or written whole and in part, by one assignment (§4.5). */
export function checkDistinctPlaces(
  context: BodyContext,
  parts: readonly Pick<AssignedPart, 'target'>[],
): void {
  const written: PlaceIdentity[] = [];
  for (const { target } of parts) {
    const place = placeIdentity(context, target);
    const earlier =
      place === undefined
        ? undefined
        : written.find((other) => overlaps(other.path, place.path, apart) === 'must');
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
  const named = names.map((name) => ({ kind: 'named', name }) as const);
  if (root.kind === 'Identifier') {
    const variable = variableAt(context, root);
    return variable === undefined
      ? undefined
      : { path: { root: variable, steps: named }, text: [root.text, ...names].join('.') };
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
  return { path: { root: variable, steps: [{ kind: 'behind' }, ...named] }, text };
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

/** Two handles' identities, which an assignment never compares (§4.5). */
const apart = () => false;

/** A place's path from its root variable, and how it reads. */
interface PlaceIdentity {
  readonly path: OverlapPath<VariableEntity>;
  readonly text: string;
}

/** The variable `name` names, if it names one. */
function variableAt(context: BodyContext, name: Identifier): VariableEntity | undefined {
  const entity = context.entityOf(name);
  return entity?.kind === 'variable' ? entity : undefined;
}
