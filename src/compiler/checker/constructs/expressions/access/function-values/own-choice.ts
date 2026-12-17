/**
 * A function named as a value taken as its own type (§6.4): with no type arguments written, only a
 * non-generic one is; with them, the one they and its defaults instantiate whole, refused as a call
 * refuses type arguments it can't take (§8.1). Only an expected function type instantiates a
 * generic one further (named-functions.ts).
 */

import type { TypeBinder } from '../../../../../syntax/declarations/binders.ts';
import type { BodyContext } from '../../../../contexts/body/body-context.ts';
import {
  typeArgumentsInapplicability,
  writtenFor,
} from '../../../../resolution/choosing/binding/applicability.ts';
import type {
  CallArgument,
  SignatureSlot,
} from '../../../../resolution/choosing/binding/call-arguments.ts';
import type { Candidate } from '../../../../resolution/choosing/candidates.ts';
import { type Choice, chooseAsValue, signatureOf } from '../../../../resolution/choosing/choice.ts';
import { type Substitution, substitute } from '../../../../types/parts/substitution.ts';
import { tupleElements } from '../../../../types/type/tuples.ts';
import type { TypeRules } from '../../../../types/type/type-rules.ts';
import type { NamedFunctions } from './naming.ts';

/**
 * How `candidate` takes its own parameters given the type arguments written after `named`
 * (`ownArguments`): type arguments it can't take are refused as a call's are (§8.1); else it takes
 * them only when they and the defaults give every type parameter, a pack's included, since only
 * an expected type instantiates a generic function further; with none written, only a non-generic
 * one takes them.
 */
export function ownChoice(
  context: BodyContext,
  candidate: Candidate,
  { written }: NamedFunctions,
): Choice {
  const { checker } = context;
  const { declaration, requirement } = candidate;
  const signature = signatureOf(checker, declaration, requirement?.substitution);
  const counted = typeArgumentsInapplicability(signature, written);
  if (counted !== undefined) {
    return { kind: 'none', reasons: [counted] };
  }
  const given = writtenFor(signature, written);
  const isOpen = (parameter: TypeBinder) =>
    given === undefined || (!given.has(parameter) && parameter.defaultType === undefined);
  if (signature.typeParameters.some(isOpen)) {
    return { kind: 'none', reasons: [] };
  }
  const arguments_ = signature.parameters.flatMap((slot) =>
    ownArguments(slot, given, checker.typeRules),
  );
  return chooseAsValue(checker, [candidate], arguments_, { written });
}

/**
 * The arguments that pass `slot` its own type: as declared, with no type arguments `written`; with
 * them, an argument whose type the instantiation decides, which fits any type, as counting
 * parameters takes them (`takingCount`), but for a pack's rest, which they write: a tuple's items,
 * one by one, or another pack's value, spread (§8.1); none for its `__caller`, which only a name
 * gives, so a function named as a value never takes it.
 */
function ownArguments(
  slot: SignatureSlot,
  written: Substitution | undefined,
  rules: TypeRules,
): readonly CallArgument[] {
  const passing = slot.passing.kind;
  if (slot.namedOnly) {
    // A value's call gives arguments by position, which never reach it (§6.1): its default runs.
    return [];
  }
  if (written === undefined) {
    return [{ type: slot.type, passing }];
  }
  if (slot.rest?.kind !== 'pack') {
    return [{ type: undefined, passing }];
  }
  const pack = substitute(slot.type, written, rules);
  const items = tupleElements(pack);
  return items === undefined
    ? [{ type: pack, passing, isSpread: true }]
    : items.map((item) => ({ type: item, passing }));
}
