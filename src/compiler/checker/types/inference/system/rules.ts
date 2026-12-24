/**
 * The rules a system's matching runs by (index.ts): how fitting relates a type holding the system's
 * variables where a value may fit without a conversion (relate.ts, equal.ts), and how its bound
 * store checks two bounds against each other (bounds/index.ts). Each is the system's own
 * operations, put together here so the system's surface stays its own.
 */

import { differenceOf, unionOf } from '../../algebra/index.ts';
import type { ConversionRules, Fitting } from '../../fitting/fit/index.ts';
import { matchConversion } from '../../fitting/fit/index.ts';
import type { Advise } from '../../fitting/fit/literal-advice.ts';
import { sameNormalForm } from '../../identity/identity.ts';
import type { UnfoldingPairs } from '../../identity/unfolding-pairs.ts';
import type { Answer } from '../../type/answers.ts';
import type { LiteralType, OpenKey, Type } from '../../type/index.ts';
import { baseOf } from '../../type/literals.ts';
import { anonymousStructTaking, takesAnonymousStruct } from '../anonymous-struct-expectations.ts';
import { expectedMatch, type Matching } from '../matching.ts';
import { isAdvice, strengthOf } from '../variable-bounds.ts';
import type { VariableBinding } from './bounding/binding.ts';
import type { BoundsRelating } from './bounding/bounds/bound-pairs.ts';
import type { BoundRules } from './bounding/bounds/bound-rules.ts';
import { equalTypes } from './relating/equal.ts';
import { convertsIntoAny, type Relating, relatedAsIs } from './relating/relate.ts';

/** What a system's rules run through: its own operations. */
export interface SystemOperations {
  readonly fitting: Fitting;
  readonly unfolding: UnfoldingPairs;
  readonly isUnknown: (key: OpenKey) => boolean;
  /** Whether `type` mentions one of the system's variables. */
  readonly isOpen: (type: Type) => boolean;
  readonly binding: () => VariableBinding;
  /** Runs `run` as the match `matching` says. */
  readonly under: <Result>(matching: Matching, run: () => Result) => Result;
  /** Runs `probe`, undoing what it bound where it fails. */
  readonly atomic: (probe: () => boolean) => boolean;
  /** Runs `probe`, undoing what it bound either way. */
  readonly trial: (probe: () => boolean) => boolean;
  readonly constrain: (found: Type, expected: Type) => boolean;
  readonly equal: (declared: Type, given: Type) => boolean;
  readonly meetError: (declared: Type) => void;
  readonly noteNever: (variable: OpenKey) => void;
  /** Whether a relation's answer holds for now, one not yet decided noted (`MatchNotes.held`). */
  readonly held: (answer: Answer) => boolean;
  /** The literals written open `variable` holds, fresh (bounds/index.ts). */
  readonly freshLiteralsOf: (variable: OpenKey) => readonly LiteralType[];
  /** The types each value `variable` is given is matched against (bounds/index.ts). */
  readonly matchedAgainst: (variable: OpenKey) => readonly Type[];
}

/** Match exact types under the same recursion, binding and budget rules as the system's conversions. */
export function equalityOf(ops: SystemOperations): SystemOperations['equal'] {
  const { fitting, unfolding, isUnknown, meetError, held } = ops;
  const bind = (key: OpenKey, type: Type) => ops.binding().equal(key, type);
  const equating = { fitting, unfolding, isUnknown, bind, meetError };
  return (declared, given) => held(equalTypes(declared, given, equating));
}

/**
 * How fitting meets a type holding the system's variables: related as it is where no conversion
 * applies, each relation waiting on a variable giving nothing now, for settling to fit again, and
 * one past its budget ruled out, for the choice it fails to report (Rule 2, `mayHold` with the
 * rules' budget reading).
 */
export function conversionRulesOf(ops: SystemOperations): ConversionRules {
  const { fitting, atomic, trial } = ops;
  // Only advises, as the expected type does: set aside where it disagrees (bounds/index.ts), and
  // only a literal written open takes it (types/fitting/fit/literal-advice.ts).
  const advise: Advise = (variable, takenOut) => {
    const literals = variable.kind === 'variable' ? ops.freshLiteralsOf(variable.variable) : [];
    if (literals.length > 0) {
      // Their bases less what is taken out, so a branch of literals of several bases is advised
      // whole.
      const hint = differenceOf(unionOf(literals.map(baseOf), fitting), takenOut, fitting);
      ops.under(expectedMatch, () => atomic(() => ops.constrain(variable, hint)));
    }
  };
  const relating: Relating = {
    fitting,
    unfolding: ops.unfolding,
    isUnknown: ops.isUnknown,
    bindLower: (variable, type) => ops.binding().lower(variable, type),
    bindUpper: (variable, type) => ops.binding().upper(variable, type),
    bindBetween: (lower, upper) => ops.binding().between(lower, upper),
    equal: (declared, given) => atomic(() => ops.equal(declared, given)),
    constrain: ops.constrain,
    trial,
    meetError: ops.meetError,
    noteNever: ops.noteNever,
    advise,
  };
  const { held } = ops;
  return {
    ...fitting,
    exact: (expected, found) => atomic(() => held(relatedAsIs(expected, found, relating))),
    same: (expected, found) => atomic(() => ops.equal(expected, found)),
    attempt: atomic,
    trial,
    holds: held,
    // Only advises, as the expected type does: set aside where it disagrees (bounds/index.ts).
    advise,
    entersAny: (found, target) =>
      atomic(() => {
        const converts = held(convertsIntoAny(target, found, relating));
        if (converts) {
          noteConverting(found, target, ops);
        }
        return converts;
      }),
  };
}

/**
 * Notes that `found`, where it is one of the system's variables, converts into `target`, made in
 * the conversion that held, so it goes with it where the match rolls back. Into an `any` type is
 * the one conversion a bare variable makes that leaves where it goes unbounded: a function's
 * (made async) and a struct literal's, by parts or by a literal's base need a value of that form,
 * and a one-element tuple's relates the variable to the element by an ordinary bound
 * (fitting/fit/conversions/conversion.ts `ownConvertedInto`).
 */
function noteConverting(found: Type, target: Type, ops: SystemOperations): void {
  if (found.kind === 'variable' && ops.isUnknown(found.variable)) {
    ops.binding().converting(found.variable, target);
  }
}

/** The rules the bound store checks bounds by, matching through the system. */
export function boundRulesOf(ops: SystemOperations): BoundRules {
  const { fitting, under, atomic } = ops;
  return {
    fits: (producer, expected) => matchConversion(producer, expected, fitting) !== undefined,
    takesAnonymousStruct: (target, anonymousStruct) =>
      takesAnonymousStruct(target, anonymousStruct, fitting),
    same: sameNormalForm,
    isOpen: ops.isOpen,
    notesRefused: (variable, use) => ops.binding().notesRefused(variable, use),
    handed: (variable, bound) => ops.binding().handed(variable, bound),
    matchedAgainst: ops.matchedAgainst,
    constrain: (found, expected, relating) =>
      under(relatingMatch(relating), () => atomic(() => ops.constrain(found, expected))),
    equate: (first, second, relating) =>
      under(relatingMatch(relating), () => atomic(() => ops.equal(first, second))),
    constrainAnonymousStruct: (target, anonymousStruct, relating) =>
      under(relatingMatch(relating), () => {
        const fields = anonymousStructTaking(target, anonymousStruct, fitting);
        return fields !== undefined && atomic(() => ops.constrain(anonymousStruct, fields));
      }),
  };
}

/**
 * The match relating two of a variable's bounds makes, as `relating` says
 * (system/bounding/bounds/bound-pairs.ts `relatingOf`): the expected type's where either advises,
 * else one made by the construct whose match made the bound above, at the strength of the weaker,
 * at the site of the use adding one of them.
 */
function relatingMatch(relating: BoundsRelating): Matching {
  if (isAdvice(relating)) {
    return expectedMatch;
  }
  const { by, site } = relating;
  return strengthOf(relating) === 'condition'
    ? { source: 'related', by, written: undefined, site }
    : { source: 'match', isReceiver: false, by, written: undefined, site };
}
