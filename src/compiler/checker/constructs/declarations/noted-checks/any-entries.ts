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
 *   functions it calls, read through each call's type arguments where they name its own. Any other
 *   entry is the same in every instantiation and was fitted where it is written.
 * - A function reached again while its entries are found adds none: the cycle's own entries are
 *   among the others'.
 * - Only `any` entries are fitted again: they are what a union meeting a trait through its own
 *   function breaks, which the body's check can't see.
 */

import { sameItems } from '../../../../../foundation/structures/equality.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import { typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext, CheckerNote, Instantiable } from '../../../contexts/context.ts';
import { codeBodiesOf } from '../../../rules/flow/function-code.ts';
import { ownParametersOf } from '../../../rules/reach/index.ts';
import {
  type InstantiatedConversion,
  instantiatedPairs,
} from '../../../surface/body/instantiated-conversions.ts';
import { functionCallsWithin } from '../../../surface/calls/call-walks.ts';
import { isKnown } from '../../../types/parts/knowing.ts';
import { sameNormalFormSpelled } from '../../../types/parts/spellings.ts';
import {
  type Substitution,
  substitute,
  substitutionFor,
} from '../../../types/parts/substitution.ts';
import { anyTypesIn, mentionsAnyOf } from '../../../types/parts/type-parts.ts';
import type { Type } from '../../../types/type/index.ts';

/** A conversion into an `any` type that no longer fits at an instantiation: its two types there. */
export interface AnyMisfit {
  readonly from: Type;
  readonly to: Type;
}

export class AnyEntries {
  readonly #checker: CheckerContext;
  readonly #entries: EntryTable<
    CheckerNote,
    FunctionDeclaration,
    readonly InstantiatedConversion[]
  >;

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    this.#entries = checker.entries.table({
      name: 'any entries',
      compute: (declaration) => this.#found(declaration),
      equal: sameItems(sameEntry),
      cyclic: { standIn: () => [] },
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
    return this.#entries
      .get(declaration)
      .flatMap((entry) => instantiatedPairs(entry, concrete))
      .find(({ from, to }) => isKnown(from) && isKnown(to) && fitOf(from, to) === undefined);
  }

  #found(declaration: FunctionDeclaration): readonly InstantiatedConversion[] {
    const checker = this.#checker;
    const own = ownParametersOf(declaration);
    const bodies = codeBodiesOf(checker, declaration);
    const made = bodies
      .flatMap((body) => body.madeFits())
      .filter(({ to }) => anyTypesIn(to).length > 0)
      .map(({ from, to, fit }) => ({ from, to, member: fit.into?.member }));
    const called = bodies
      .flatMap((body) => body.madeCalls())
      .flatMap(({ call }) => functionCallsWithin(call))
      .flatMap((call) => {
        const parameters = typeParametersOf(call.function.typeParameters);
        if (parameters.length === 0 || call.function === declaration) {
          return [];
        }
        const through = substitutionFor(parameters, call.typeArguments);
        return this.#entries
          .get(call.function)
          .map((entry) =>
            substitutedEntry(entry, (type) => substitute(type, through, checker.typeRules)),
          );
      });
    return [...made, ...called].filter(({ from }) => mentionsAnyOf(from, own));
  }
}

/** `entry` with `substitute` applied to each of its types. */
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

/** Whether two entries are alike, their types spelled alike. */
function sameEntry(first: InstantiatedConversion, second: InstantiatedConversion): boolean {
  return (
    sameNormalFormSpelled(first.from, second.from) &&
    sameNormalFormSpelled(first.to, second.to) &&
    (first.member === undefined
      ? second.member === undefined
      : second.member !== undefined && sameNormalFormSpelled(first.member, second.member))
  );
}
