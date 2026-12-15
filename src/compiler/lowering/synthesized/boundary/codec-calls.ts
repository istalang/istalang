/**
 * The codec of a type that code lowering writes calls (§17.4; docs/arch/boundary.md): the one the
 * checker finds, Encodable's or Decodable's witness, so a derived codec, a host extern's wrapper
 * and an instance's outcome encoder, a start's or an `Instance<T>` type entry's, call what checking
 * let through. A wrapper of a generic extern finds
 * its codecs for the declared types, and closes them within its instance, so a type parameter's
 * codec is the witness its caller gave.
 *
 * Which way a derived codec goes is which json module function it is (`derivedCodecDirection`),
 * so how one is recognized lives with the codecs, not with what asks
 * (tables/instances/own-entries.ts).
 */

import { derivedCodecs } from '../../../../foundation/language/well-known/codecs.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { FunctionInstance } from '../../../checker/surface/calls/witness-closing/index.ts';
import type { JsonDirection } from '../../../checker/surface/declared/json-form.ts';
import type { Type } from '../../../checker/types/type/index.ts';
import { type ClosedCall, closeCall } from '../../calls/closed-calls.ts';
import type { LoweringChecker } from '../../declared-types.ts';

/**
 * The codec writing or reading `type`, which checking let through, closed `within` the instance
 * calling it when it is generic.
 */
export function codecCall(
  checker: LoweringChecker,
  within: FunctionInstance | undefined,
  type: Type,
  direction: JsonDirection,
): ClosedCall {
  return (
    foundCodecCall(checker, within, type, direction) ??
    unreachable(`A type crossing has no codec to ${direction}; checking should have said so.`)
  );
}

/**
 * The codec writing an instance's outcome of type `outcome` for its host (§17.3), a start's or an
 * `Instance<T>` type entry's: the type is concrete, so its codec is closed in no instance.
 * Undefined when none writes it.
 */
export function outcomeCodecCall(checker: LoweringChecker, outcome: Type): ClosedCall | undefined {
  return foundCodecCall(checker, undefined, outcome, 'write');
}

/** The codec writing or reading `type` as `codecCall` gives it; undefined when none does. */
function foundCodecCall(
  checker: LoweringChecker,
  within: FunctionInstance | undefined,
  type: Type,
  direction: JsonDirection,
): ClosedCall | undefined {
  const codec = checker.json.codecOf(type, direction);
  return codec === undefined ? undefined : closeCall(codec, within, checker);
}

/**
 * Which way `instance` crosses as JSON when it is a derived codec, whose body the compiler
 * writes: `write` for `_toJson<T>`, `read` for `_fromJson<T>`; undefined for any other function.
 */
export function derivedCodecDirection(
  checker: LoweringChecker,
  instance: FunctionInstance,
): JsonDirection | undefined {
  const { declaration } = instance;
  const { json } = checker.program.roles;
  if (json === undefined || checker.moduleOf(declaration) !== json) {
    return undefined;
  }
  return (Object.keys(derivedCodecs) as JsonDirection[]).find(
    (direction) => derivedCodecs[direction] === declaration.name.text,
  );
}
