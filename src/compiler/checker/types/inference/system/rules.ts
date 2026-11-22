/**
 * The rules a system's matching runs by (index.ts): how fitting relates a type holding the system's
 * variables where a value may fit without a conversion (relate.ts, equal.ts), and how its bound
 * store checks two bounds against each other (bounds.ts). Each is the system's own operations, put
 * together here so the system's surface stays its own.
 */

import type { ConversionRules, Fitting } from '../../fitting/fit/index.ts';
import { fitOf } from '../../fitting/fit/index.ts';
import { sameNormalForm } from '../../identity/identity.ts';
import type { UnfoldingPairs } from '../../identity/unfolding-pairs.ts';
import { type Answer, budgetReadingOf, mayHold } from '../../type/answers.ts';
import type { OpenKey, Type } from '../../type/index.ts';
import type { VariableBinding } from '../binding.ts';
import type { BoundRules } from '../bounds.ts';
import { type Matching, relatingMatch } from '../matching.ts';
import { convertsIntoAny, orderedAsIs, type Relating, relatedAsIs } from '../relate.ts';
import { shapeTaking, takesShape } from '../system-reading.ts';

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
  /** Notes a relation taken as not yet decided (`MatchNotes.waited`). */
  readonly noteWaited: () => void;
}

/**
 * How fitting meets a type holding the system's variables: related as it is where no conversion
 * applies, each relation waiting on a variable giving nothing now, for settling to fit again, and
 * one past its budget ruled out, for the choice it fails to report (Rule 2, `mayHold` with the
 * rules' budget reading).
 */
export function conversionRulesOf(ops: SystemOperations): ConversionRules {
  const { fitting, atomic, trial } = ops;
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
  };
  // A relation not yet decided holds for now, noted so choosing can tell it from one decided.
  const held = (answer: Answer) => {
    if (answer.kind === 'notYet' && answer.cause === 'pending') {
      ops.noteWaited();
    }
    return mayHold(answer, budgetReadingOf(fitting));
  };
  return {
    ...fitting,
    exact: (expected, found) => atomic(() => held(relatedAsIs(expected, found, relating))),
    same: (expected, found) => atomic(() => ops.equal(expected, found)),
    ordered: (order, low, high) => atomic(() => orderedAsIs(order, low, high, relating)),
    attempt: atomic,
    trial,
    entersAny: (found, target) => atomic(() => held(convertsIntoAny(target, found, relating))),
  };
}

/** The rules the bound store checks bounds by, matching through the system. */
export function boundRulesOf(ops: SystemOperations): BoundRules {
  const { fitting, under, atomic } = ops;
  return {
    fits: (found, expected) => fitOf(found, expected, fitting) !== undefined,
    orderOf: (parameter) => fitting.qualifierOf(parameter)?.order,
    takesShape: (target, shape) => takesShape(target, shape, fitting),
    same: sameNormalForm,
    isOpen: ops.isOpen,
    constrain: (found, expected, relating) =>
      under(relatingMatch(relating), () => ops.constrain(found, expected)),
    equate: (first, second, relating) =>
      under(relatingMatch(relating), () => atomic(() => ops.equal(first, second))),
    constrainShape: (target, shape, relating) =>
      under(relatingMatch(relating), () => {
        const fields = shapeTaking(target, shape, fitting);
        return fields !== undefined && atomic(() => ops.constrain(shape, fields));
      }),
  };
}
