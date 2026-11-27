/**
 * Building and narrowing one kind of value: the elements of an array, a map's value, a closure, a
 * handle and its target, an extern value.
 */

import type { MapOf } from '../../foundation/language/values/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { type ClosureOf, type ExternValue, isComposite, type Value } from './values.ts';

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

/** A value of extern type entry `type`, holding `payload`. */
export function externValue(type: number, payload: unknown): ExternValue {
  return { kind: 'extern', type, payload };
}

/** A handle to heap object `object`. */
export function handleTo(object: number): Value {
  return { kind: 'handle', object };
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
