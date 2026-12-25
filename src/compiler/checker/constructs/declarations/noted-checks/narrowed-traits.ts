/**
 * The traits a narrowed type must still meet at an instantiation (§8.2). A generic function's code
 * is checked once (§8.1), where what a test leaves of a `T: C`, `T - None` or `T & Int` (§11.3), is
 * taken to meet `C` as `T` does. But a union may meet a trait only whole, through a function
 * declared for it (§8.2), which what is left of it doesn't: `Json` is `Encodable`, and the union of
 * its members but `none` isn't. Where an instantiation is written, each trait its code asks of such
 * a type is asked of what the type arguments make it, as lowering finds its witnesses
 * (surface/calls/witness-closing/index.ts), and one it doesn't meet is an error there (5157).
 *
 * - A function's needs are the traits its calls ask of such a type naming its own type parameters:
 *   a bound of the type parameter it is given for, and the trait a function called on it is
 *   required by. They are closed over the calls it makes (closed-over-calls.ts).
 * - A type computed from one (`T.Data`) needs no such check: its own bound is judged where `T` is
 *   given.
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { ResolvedCall } from '../../../surface/calls/resolved-call.ts';
import { callSubstitution } from '../../../surface/calls/witness-closing/index.ts';
import { guaranteedBy } from '../../../types/conditions/reading/guarantees.ts';
import { isKnown } from '../../../types/parts/knowing.ts';
import {
  type Substitution,
  substitute,
  substituteAny,
  substituteTraitBound,
  traitAsAny,
} from '../../../types/parts/substitution.ts';
import { mentionsAnyOf, mentionsError } from '../../../types/parts/type-parts.ts';
import type { OpenKey } from '../../../types/type/index.ts';
import {
  type AnyType,
  membersOf,
  soleTraitBound,
  type TraitBound,
  type Type,
} from '../../../types/type/index.ts';
import { closedOverCalls } from './closed-over-calls.ts';

/** A narrowed type, and the trait asked of it as `any` takes it. */
interface NarrowedNeed {
  readonly on: Type;
  readonly through: AnyType;
}

/** A trait a narrowed type no longer meets at an instantiation: the type there, and the trait. */
export interface NarrowedShortfall {
  readonly type: Type;
  readonly traitBound: TraitBound;
}

export class NarrowedTraits {
  readonly #checker: CheckerContext;
  readonly #needs: (declaration: FunctionDeclaration) => readonly NarrowedNeed[];

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    this.#needs = closedOverCalls<NarrowedNeed>(checker, {
      name: 'narrowed needs',
      own: (declaration, own) => ownNeeds(checker, declaration, own),
      typeOf: ({ on }) => on,
      mapped: ({ on, through }, { type, any }) => ({ on: type(on), through: any(through) }),
      keyedBy: ({ on, through }) => [on, through],
    });
  }

  /**
   * The first trait `declaration`, instantiated by `typeArguments`, needs of a narrowed type that
   * no longer meets it there (the banner); undefined for none.
   */
  shortfall(
    declaration: FunctionDeclaration,
    typeArguments: Substitution,
  ): NarrowedShortfall | undefined {
    const { typeRules, traitObjects } = this.#checker;
    const unmet = this.#needs(declaration)
      .map(({ on, through }) => ({
        type: substitute(on, typeArguments, typeRules),
        through: substituteAny(through, typeArguments, typeRules),
      }))
      .find(
        ({ type, through }) =>
          isKnown(type) &&
          !mentionsError(type) &&
          traitObjects.memberWitnesses(through, type) === undefined,
      );
    return unmet && { type: unmet.type, traitBound: soleTraitBound(unmet.through) };
  }
}

/** The needs of `declaration`'s own code (the banner). */
function ownNeeds(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
  own: ReadonlySet<OpenKey>,
): readonly NarrowedNeed[] {
  return checker
    .reachedCalls(declaration)
    .flatMap(({ call }) => needsOf(checker, call))
    .filter(({ on }) => isNarrowed(on) && mentionsAnyOf(on, own));
}

/** The traits `call` asks: of each type argument, by its parameter's bounds, and of what it is called on. */
function needsOf(checker: CheckerContext, call: ResolvedCall): readonly NarrowedNeed[] {
  const { typeRules } = checker;
  const given = callSubstitution(call);
  const asked = [...call.witnesses.keys()].flatMap((parameter) => {
    const on = given.get(parameter);
    return on === undefined || !isNarrowed(on)
      ? []
      : guaranteedBy(checker.conditionOf(parameter)).traits.map((traitBound) => ({
          on,
          through: traitAsAny(substituteTraitBound(traitBound, given, typeRules), on),
        }));
  });
  if (call.kind === 'function') {
    return asked;
  }
  const { requirement } = call;
  return requirement.kind === 'computed' || requirement.kind === 'members'
    ? [...asked, requirement]
    : asked;
}

/** Whether `type` is, or a member of it is, what a test leaves of another type. */
function isNarrowed(type: Type): boolean {
  return membersOf(type).some(({ kind }) => kind === 'difference' || kind === 'meet');
}
