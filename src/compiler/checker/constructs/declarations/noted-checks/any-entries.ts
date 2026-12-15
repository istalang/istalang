/**
 * The entries into `any` types an instantiation reaches, each of which must still hold (§8.3). A
 * generic function's code is checked once (§8.1): a value of its type parameter goes into an `any`
 * type its condition's traits allow. But a union meets a trait through a function declared for it
 * (§8.2) without each member meeting it, while a value enters an `any` type as the member it is, so
 * `none` of a `String?` meeting `Describe` through `describe<T>(self: T?)` would sit in an
 * `any(Describe)` that `None` doesn't meet. Where an instantiation is written, each such entry is
 * fitted again at its type arguments, as lowering fits it, and one that no longer fits is an error
 * there (5156).
 *
 * - A function's entries are the conversions its code records into a type holding an `any` type
 *   (`CheckedBody.madeFits`), from a type naming its own type parameters, and those of the generic
 *   functions it calls, its witnesses' and waits' among them, read through each call's type
 *   arguments where they name its own. Any other entry is the same in every instantiation and was
 *   fitted where it is written.
 * - A cycle of calls is closed together, as every set a generic function leaves its instantiation
 *   is (rules/reach/callee-closure.ts).
 * - Only `any` entries are fitted again: they are what a union meeting a trait through its own
 *   function breaks, which the body's check can't see.
 */

import { declaredFunctionName } from '../../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext, Instantiable } from '../../../contexts/context.ts';
import { codeBodiesOf } from '../../../rules/flow/function-code.ts';
import { calleeClosure } from '../../../rules/reach/callee-closure.ts';
import { ownParametersOf, passesOn, writtenCallsOf } from '../../../rules/reach/index.ts';
import {
  type InstantiatedConversion,
  instantiatedPairs,
} from '../../../surface/body/instantiated-conversions.ts';
import { isKnown } from '../../../types/parts/knowing.ts';
import {
  type Substitution,
  substitute,
  substitutionFor,
} from '../../../types/parts/substitution.ts';
import { anyTypesIn, mentionsAnyOf } from '../../../types/parts/type-parts.ts';
import type { Type } from '../../../types/type/index.ts';

/**
 * A conversion into an `any` type that no longer fits at an instantiation: the function
 * instantiated, as named, and the conversion's two types there.
 */
export interface AnyMisfit {
  readonly function: string;
  readonly from: Type;
  readonly to: Type;
}

export class AnyEntries {
  readonly #checker: CheckerContext;
  readonly #entries: (declaration: FunctionDeclaration) => readonly InstantiatedConversion[];

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    const substituted = (entry: InstantiatedConversion, through: Substitution) =>
      substitutedEntry(entry, (type) => substitute(type, through, checker.typeRules));
    this.#entries = calleeClosure<InstantiatedConversion>(checker, {
      name: 'any entries',
      own: (declaration) => ownEntries(checker, declaration),
      calls: (declaration) =>
        writtenCallsOf(checker, declaration).flatMap(({ call }) =>
          passesOn(call, ownParametersOf(declaration)) ? [call] : [],
        ),
      through: (caller, call, entries) => {
        const through = substitutionFor(call.function.typeParameters, call.typeArguments);
        const own = ownParametersOf(caller);
        return entries
          .map((entry) => substituted(entry, through))
          .filter(({ from }) => mentionsAnyOf(from, own));
      },
      keyOf: ({ from, to, member }) =>
        [from, to, ...(member === undefined ? [] : [member])]
          .map((type) => checker.typeKeys.spelledKey(type))
          .join(' '),
    });
  }

  /**
   * The first entry into an `any` type `declaration`, instantiated by `typeArguments`, reaches that
   * no longer fits there (the banner); undefined for none.
   */
  misfit(declaration: Instantiable, typeArguments: Substitution): AnyMisfit | undefined {
    if (declaration.kind !== 'FunctionDeclaration' || ownParametersOf(declaration).size === 0) {
      return undefined;
    }
    const { typeRules, fitOf } = this.#checker;
    const concrete = (type: Type) => substitute(type, typeArguments, typeRules);
    const unfitting = this.#entries(declaration)
      .flatMap((entry) => {
        const { intoMember, into } = instantiatedPairs(entry, concrete);
        return intoMember === undefined ? [into] : [intoMember, into];
      })
      .find(({ from, to }) => isKnown(from) && isKnown(to) && fitOf(from, to) === undefined);
    return unfitting && { function: declaredFunctionName(declaration), ...unfitting };
  }
}

/** The entries `declaration`'s own code makes from a type naming its type parameters (the banner). */
function ownEntries(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
): readonly InstantiatedConversion[] {
  const own = ownParametersOf(declaration);
  return codeBodiesOf(checker, declaration)
    .flatMap((body) => body.madeFits())
    .filter(({ from, to }) => anyTypesIn(to).length > 0 && mentionsAnyOf(from, own))
    .map(({ from, to, fit }) => ({ from, to, member: fit.into?.member }));
}

/** `entry` with `substituted` applied to each of its types. */
function substitutedEntry(
  entry: InstantiatedConversion,
  substituted: (type: Type) => Type,
): InstantiatedConversion {
  return {
    from: substituted(entry.from),
    to: substituted(entry.to),
    member: entry.member === undefined ? undefined : substituted(entry.member),
  };
}
