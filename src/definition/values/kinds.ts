/**
 * Narrowing a value to one kind: the elements of an array, a map's value, a closure, a handle's
 * target. Building one is builders.ts's.
 */

import type { MapOf } from '../../foundation/language/values/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { type ClosureOf, isComposite, type Value } from './values.ts';

/** The elements of an array value; anything else is a bug in lowering or loading. */
export function elementsOf(candidate: Value | undefined): readonly Value[] {
  if (candidate === undefined || !isComposite(candidate) || candidate.kind !== 'array') {
    unreachable('Expected an array.');
  }
  return candidate.elements;
}

/** The map `candidate` is; anything else is a bug in lowering or loading. */
export function mapValueOf(candidate: Value | undefined): MapOf<Value> {
  if (candidate === undefined || !isComposite(candidate) || candidate.kind !== 'map') {
    unreachable('Expected a map.');
  }
  return candidate;
}

/** The heap object a handle names; undefined for any other value. */
export function handleTarget(candidate: Value | undefined): number | undefined {
  return candidate !== undefined && isComposite(candidate) && candidate.kind === 'handle'
    ? candidate.object
    : undefined;
}

/** The closure `candidate` is; undefined for any other value. */
export function closureOf(candidate: Value | undefined): ClosureOf<Value> | undefined {
  return candidate !== undefined && isComposite(candidate) && candidate.kind === 'closure'
    ? candidate
    : undefined;
}
