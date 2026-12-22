/**
 * What choosing asks of the candidates a call takes, to break a tie between them (§6.1, §8.1): the
 * one keeping more numeric bases, one taking an argument only reshaped, and why one takes an
 * argument it fits only as a relation not yet decided. Each reads how an argument fits its
 * parameter as the call instantiates it so far.
 *
 * Whether a fit changes a value's own form (§6.2) lives here, apart from fitting itself, since only
 * choosing among overloads asks it (§6.3): one taking every argument as it is beats one reshaping.
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import type { Fit } from '../../../types/fitting/fit/index.ts';
import { tentativeIn } from '../../../types/inference/system-reading.ts';
import type { LowerBound } from '../../../types/inference/variable-bounds.ts';
import { widened } from '../../../types/parts/widening.ts';
import type { Type } from '../../../types/type/index.ts';
import type { Taken } from '../binding/applicability.ts';
import {
  type CallArgument,
  type Inapplicability,
  type Misfit,
  unfoundIn,
} from '../binding/call-arguments.ts';
import { numericLeaves } from './numeric-preferences.ts';

/** Prefer an applicable signature that keeps all the same numeric bases and at least one more. */
export function preferringNumericBases<T extends Taken>(
  checker: Pick<CheckerContext, 'fitOf' | 'fitValue'>,
  choices: T[],
  args: readonly CallArgument[],
): T[] {
  if (choices.length < 2) {
    return choices;
  }
  const ranked = choices.map((choice) => {
    const argumentsBuilt = new Set<number>();
    const leavesBuilt = new Set<LowerBound>();
    for (const [index, argument] of args.entries()) {
      if (argument.type !== undefined) {
        for (const leaf of numericLeaves(argument.type, choice.inference.reading).converted) {
          leavesBuilt.add(leaf);
        }
      }
      if (
        argument.type !== undefined &&
        instantiatedFitOf(checker, choice, args, index)?.fit?.conversion.kind === 'numeric'
      ) {
        argumentsBuilt.add(index);
      }
    }
    return { choice, argumentsBuilt, leavesBuilt };
  });
  return ranked
    .filter(
      (ours) =>
        !ranked.some(
          (other) =>
            (other.argumentsBuilt.size < ours.argumentsBuilt.size ||
              other.leavesBuilt.size < ours.leavesBuilt.size) &&
            subsetOf(other.argumentsBuilt, ours.argumentsBuilt) &&
            subsetOf(other.leavesBuilt, ours.leavesBuilt),
        ),
    )
    .map(({ choice }) => choice);
}

/**
 * Whether `taken` takes an argument only reshaped: a plain function made async (§6.4), a lambda the
 * call decides by the type its written parameters make it among them, converted between a
 * one-element tuple and its element (§4.5) or part by part (§8.1), or a `struct{…}` built as a
 * struct rather than its own anonymous struct (§5.2). Choosing asks it only to break a tie, so it
 * isn't part of `Taken`.
 */
export function reshapesArguments(
  checker: Pick<CheckerContext, 'fitOf' | 'fitValue' | 'typeRules'>,
  taken: Taken,
  callArguments: readonly CallArgument[],
): boolean {
  return callArguments.some((argument, index) => {
    if (
      argument.type !== undefined &&
      numericLeaves(argument.type, taken.inference.reading).converted.length > 0
    ) {
      return true;
    }
    const instantiated = instantiatedFitOf(checker, taken, callArguments, index);
    if (instantiated === undefined) {
      return false;
    }
    // Its literals read as their bases, as a written literal argument's type is (§4.3): taking them
    // as the literals they are reshapes nothing at run time, where a literal is its base's value.
    if (instantiated.fit?.conversion.kind === 'numeric') {
      return true;
    }
    const base = widened(instantiated.type, 'built', checker.typeRules);
    const fit =
      base === instantiated.type ? instantiated.fit : checker.fitOf(base, instantiated.expected);
    // A `struct{…}`'s anonymous struct fitting no parameter builds the struct it is passed as
    // (§5.2).
    return fit === undefined ? base.kind === 'anonymous' : reshapes(fit);
  });
}

/**
 * Why `taken` takes an argument it fits only as a relation not yet decided (`Taken.waiting`): one
 * not fitting its parameter as the call instantiates it so far, a type parameter left unknown held
 * as it is. Undefined where each fits.
 */
export function unsettledMisfit(
  checker: Pick<CheckerContext, 'fitOf' | 'fitValue'>,
  taken: Taken,
  callArguments: readonly CallArgument[],
): Inapplicability | undefined {
  const misfits = [...taken.waiting].flatMap((index) => {
    const instantiated = instantiatedFitOf(checker, taken, callArguments, index);
    return instantiated === undefined || instantiated.fit !== undefined
      ? []
      : [{ index, expected: instantiated.expected, unfound: instantiated.unfound() }];
  });
  return misfits.length === 0 ? undefined : { kind: 'arguments', misfits };
}

function subsetOf<Position>(some: ReadonlySet<Position>, all: ReadonlySet<Position>): boolean {
  return some.size <= all.size && [...some].every((position) => all.has(position));
}

/** An argument against its parameter as `instantiatedFitOf` reads them. */
interface InstantiatedFit {
  readonly type: Type;
  readonly expected: Type;
  /** `Misfit.unfound`, asked of a misfit alone. */
  readonly unfound: () => Misfit['unfound'];
  readonly fit: Fit | undefined;
}

/**
 * How the `index`-th argument fits its parameter as the call instantiates it so far: its type as
 * its value keeps it, a written literal's its literal (§4.3), and what the scope still infers as
 * its bounds tell, as a lambda's written parameters; the parameter's type, read alike; and the fit,
 * if any. Undefined for an argument of no type yet.
 */
function instantiatedFitOf(
  checker: Pick<CheckerContext, 'fitOf' | 'fitValue'>,
  { inference, slots }: Taken,
  callArguments: readonly CallArgument[],
  index: number,
): InstantiatedFit | undefined {
  const argument = callArguments[index];
  const given = argument?.literal ?? argument?.type;
  const type = given === undefined ? undefined : tentativeIn(given, inference.reading);
  const slot = slots.get(index);
  if (type === undefined || slot === undefined) {
    return undefined;
  }
  const declared = inference.substituted(slot.type);
  const expected = tentativeIn(declared, inference.reading) ?? declared;
  const fit = checker.fitValue({ type, numeric: argument?.numeric }, expected);
  return { type, expected, unfound: () => unfoundIn(inference, slot.type), fit };
}

/**
 * Whether `fit` changes a value's own form, as a call taking it as it is wouldn't (§6.2): made
 * async, a one-element tuple and its element, a nominal struct's value as its anonymous struct, its
 * parts converted (§8.1), or a product split by its union part.
 */
function reshapes(fit: Fit): boolean {
  return reshapingKinds.has(fit.conversion.kind);
}

const reshapingKinds: ReadonlySet<Fit['conversion']['kind']> = new Set([
  'numeric',
  'async',
  'tupled',
  'untupled',
  'anonymousStruct',
  'parts',
  'split',
  // An instance decides how the value converts, so it may reshape it.
  'undecided',
]);
