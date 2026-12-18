/**
 * Whether a function takes a value as its receiver (§6.2, §8.2), whatever else its call is given:
 * its `self` takes the value as a call's receiver (binding/applicability.ts), and the type
 * parameters that decides meet their constraints. What a member's name means asks it of a type's
 * methods and getters (member-meaning.ts), and indexing whether a struct declares an `op_index` of
 * its own, which its keys then give way to (§10.2), and which keys an `op_index` serves as members
 * (keyed-indexes.ts).
 *
 * A probe: it chooses nothing and reports nothing, so asking leaves no trace.
 */

import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import { isMethod } from '../../../../syntax/declarations/function-roles.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { laidOutElementsOf } from '../../../types/algebra/layout.ts';
import { tupledFor } from '../../../types/fitting/fit/conversions/one-element-tuples.ts';
import type { WrittenProducer } from '../../../types/fitting/producer.ts';
import type { Inference } from '../../../types/inference/infer.ts';
import type { Type } from '../../../types/type/index.ts';
import { tupleType } from '../../../types/type/tuples.ts';
import { takenBy } from '../binding/applicability.ts';
import { bindArguments } from '../binding/binding.ts';
import type { Candidate } from '../candidates.ts';
import { signatureOf } from '../choice.ts';
import { foundMeetBounds } from '../found-bounds.ts';

/**
 * A value a method is looked up through (§6.2). One written as a tuple of literals alone keeps them
 * (`writtenTuple`): a `self` by value takes it as written, built through its type as its plain
 * call's argument is (§4.3, §4.5), and `&self` takes its type, the value they build.
 */
export interface LookedUpReceiver extends WrittenProducer {
  readonly writtenTuple?: Type | undefined;
}

/**
 * Whether `candidate` is a method a call through a value of `type` may choose, its other arguments
 * aside: its `self` takes the value as the call's receiver, and the type parameters that decides
 * meet their constraints.
 */
export function takesAsSelf(checker: CheckerContext, candidate: Candidate, type: Type): boolean {
  return selfTaking(checker, candidate, { type }) === 'met';
}

/**
 * How `candidate`'s `self` takes a value of `type` as a call's receiver, its other arguments aside:
 * with the type parameters that decides meeting their constraints (`met`), or not (`unmet`);
 * undefined where it takes none.
 */
export function selfTaking(
  checker: CheckerContext,
  candidate: Candidate,
  receiver: LookedUpReceiver,
): 'met' | 'unmet' | undefined {
  const taken = selfInference(checker, candidate, receiver);
  if (taken === undefined) {
    return undefined;
  }
  return foundMeetBounds(checker, taken.typeParameters, taken.inference) ? 'met' : 'unmet';
}

/**
 * What `candidate`'s type parameters are where its `self` takes a value of `type` as a call's
 * receiver with their constraints met; undefined where it takes none so.
 */
export function metSelfInference(
  checker: CheckerContext,
  candidate: Candidate,
  type: Type,
): Inference | undefined {
  const taken = selfInference(checker, candidate, { type });
  return taken !== undefined && foundMeetBounds(checker, taken.typeParameters, taken.inference)
    ? taken.inference
    : undefined;
}

/**
 * What `candidate`'s type parameters are where its `self` takes a value of `type` as a call's
 * receiver, whatever their constraints; undefined when it takes none.
 */
export function selfInference(
  checker: CheckerContext,
  candidate: Candidate,
  receiver: LookedUpReceiver,
): { readonly typeParameters: readonly TypeBinder[]; readonly inference: Inference } | undefined {
  const { declaration, requirement } = candidate;
  if (!isMethod(declaration)) {
    return undefined;
  }
  const { typeParameters, parameters } = signatureOf(
    checker,
    declaration,
    requirement?.substitution,
  );
  const self = parameters.slice(0, 1);
  const { writtenTuple, ...given } = receiver;
  const [selfParameter] = self;
  const taking =
    writtenTuple === undefined ||
    selfParameter === undefined ||
    selfParameter.passing.kind === 'reference'
      ? given
      : { type: builtThrough(checker, writtenTuple, selfParameter.type) };
  const taken = takenBy(
    checker,
    { typeParameters, parameters: self },
    {
      callArguments: [{ ...taking, passing: 'receiver' }],
      written: undefined,
      binder: bindArguments,
    },
  );
  return 'inference' in taken ? { typeParameters, inference: taken.inference } : undefined;
}

/**
 * A tuple written of literals as it is built where `guide` is expected (§4.5): each element as the
 * element `guide` lays out there builds it (`tupledFor`), nested tuples alike, so `(1, 0)` is a
 * `((1,), 0)` where a `((Int,), Int) - ((0,), 0)` is.
 */
function builtThrough(checker: CheckerContext, written: Type, guide: Type): Type {
  const guides = written.kind === 'tuple' ? laidOutElementsOf(guide, checker.typeRules) : undefined;
  if (written.kind !== 'tuple' || guides?.length !== written.elements.length) {
    return written;
  }
  const fits = (value: Type, expected: Type) =>
    checker.fitValue({ type: value }, expected) !== undefined;
  return tupleType(
    written.elements.map((element, index) => {
      const at = guides[index] as Type;
      return tupledFor(element, at, fits) ?? builtThrough(checker, element, at);
    }),
  );
}
