/**
 * Bounding a system's variables by what a match finds (system/index.ts): a type a variable is given
 * is a lower bound, one where it gives an upper bound, one it must be exactly an equality, each of
 * the origin the match is of, and each as its variable is filled (../../settling/fillings.ts): a
 * pack only by what stands for one, a member variable only by a type of one member of its union. A
 * receiver's match binds exactly; a written literal's base bound gives its literal type, fresh; a
 * struct literal's anonymous struct builds what it settles to (§5.2). A bound that disagrees, or a
 * value of several members, tells the system, which notes it where the whole match fails; `Never`
 * and the error type are noted where they meet one.
 */

import { unionOf } from '../../../algebra/index.ts';
import { literalSetOf, unionStoodFor } from '../../../conditions/reading/open-bounds.ts';
import type { Fitting } from '../../../fitting/fit/index.ts';
import { type Joining, joinOf } from '../../../fitting/join.ts';
import { sameNormalForm } from '../../../identity/identity.ts';
import { type Substitution, substitute } from '../../../parts/substitution.ts';
import { openKeysIn } from '../../../parts/type-parts.ts';
import { fillsPack, isPack } from '../../../type/functions/function-types.ts';
import type { OpenKey, Type } from '../../../type/index.ts';
import { openKeyType } from '../../../type/index.ts';
import { baseOf } from '../../../type/literals.ts';
import { isPrimitive } from '../../../type/primitives.ts';
import { isReceiverMatch, type Matching } from '../../matching.ts';
import { fillingOf, loweredTypes, type Ranging, sameMember } from '../../settling/fillings.ts';
import type { Bound, BoundUse, LowerBound } from '../../variable-bounds.ts';
import type { CallVariables } from '../../variables.ts';
import type { BoundStore } from './bounds/index.ts';
import type { MatchNotes } from './notes.ts';

/** What bounding a system's variables reads and writes of it. */
interface BindingTarget {
  readonly store: BoundStore;
  readonly notes: MatchNotes;
  readonly fitting: Fitting;
  readonly joining: Joining;
  /** The call `variable` is one of the variables of, if it is one of the system's. */
  readonly callOf: (variable: OpenKey) => CallVariables | undefined;
  /** Whether a body's locals hold `variable` open for their uses (proposal 21, Rule 3). */
  readonly isHeldOpen: (variable: OpenKey) => boolean;
  /**
   * Whether a use a body's local refuses, its bound disagreeing with the earlier uses', is noted
   * rather than failing the match (../../infer.ts `notesConflictingUses`).
   */
  readonly notesConflictingUses: boolean;
  /** What has been found so far for `variables`, as a substitution of them. */
  readonly tentative: (variables: Iterable<OpenKey>) => Substitution;
  /** The match being made. */
  readonly match: () => Matching;
}

/** Bounds variables by what matches find, as the banner says. */
export class VariableBinding {
  readonly #target: BindingTarget;

  constructor(target: BindingTarget) {
    this.#target = target;
  }

  /** Bounds `variable` below by `given`; whether its bounds agree. `Never` bounds no member parameter. */
  lower(variable: OpenKey, given: Type): boolean {
    if (isPrimitive(given, 'Never') && this.#memberUnionOf(variable) !== undefined) {
      return true;
    }
    const filling = this.#filling(variable, given);
    if (filling === undefined) {
      return false;
    }
    const match = this.#target.match();
    const { written, numeric } = match;
    if (isReceiverMatch(match)) {
      const bound = this.#bound(filling);
      return this.#add(variable, { role: 'equal', bound });
    }
    const literal = written?.kind === 'literal' ? written.literal : undefined;
    // Given as itself or its base, a literal is fresh, but a member parameter's literal member is
    // the one member filling it (§8.1).
    const fresh =
      literal !== undefined &&
      (sameNormalForm(filling, baseOf(literal)) ||
        (sameNormalForm(filling, literal) && this.#memberUnionOf(variable) === undefined));
    const isAnonymousStruct = written?.kind === 'anonymousStruct' && filling.kind === 'anonymous';
    const bound: LowerBound = {
      ...this.#bound(literal !== undefined && fresh ? literal : filling),
      fresh,
      numeric,
      isAnonymousStruct,
      isApart: written?.kind === 'apart',
    };
    return this.#add(variable, { role: 'lower', bound });
  }

  /**
   * Bounds `variable` above by `expected`; whether its bounds agree. A receiver gives the callee's
   * own parameter what it meets as it is (`between`); a variable of the receiver's own, as a
   * literal it holds open, is bounded as an argument's is, so it settles as the `self` taking it
   * says. A member parameter under `Never` has no member left (proposal 23, Rule 7's converse).
   */
  upper(variable: OpenKey, expected: Type): boolean {
    if (isPack(openKeyType(variable)) && !fillsPack(expected)) {
      return false;
    }
    if (isPrimitive(expected, 'Never') && this.#memberUnionOf(variable) !== undefined) {
      return this.#added(variable, false);
    }
    const bound = this.#bound(expected);
    const match = this.#target.match();
    const own = match.by !== undefined && this.#target.callOf(variable) === match.by;
    const role = isReceiverMatch(match) && own ? 'equal' : 'upper';
    return this.#add(variable, { role, bound });
  }

  /**
   * Notes that `variable`'s values convert into `target` where its upper bound would be refused
   * (../../variable-bounds.ts): it refuses nothing, so it never fails the match.
   */
  converting(variable: OpenKey, target: Type): void {
    this.#target.store.convertsInto(variable, this.#bound(target));
  }

  /**
   * Bounds `upper` below by `lower`, both variables, each taking the other's bounds
   * (bounds/index.ts `relate`); whether their bounds agree. A receiver gives the callee's own
   * parameter what it meets as it is, and so does an argument a local's uses still decide, receiver
   * or not, so the call's other arguments bound it (Rule 3, §6.2: `xs.includes(a)` and
   * `includes(xs, a)` are one call).
   */
  between(lower: OpenKey, upper: OpenKey): boolean {
    const match = this.#target.match();
    const own = match.by !== undefined && this.#target.callOf(upper) === match.by;
    if (isReceiverMatch(match) || (own && this.#target.isHeldOpen(lower))) {
      return this.equal(upper, openKeyType(lower));
    }
    return this.#added(upper, this.#target.store.relate(lower, upper));
  }

  /** Bounds `variable` exactly by `given`; `Never` bounds nothing but is noted. */
  equal(variable: OpenKey, given: Type): boolean {
    if (isPrimitive(given, 'Never') && !isPack(openKeyType(variable))) {
      this.metNever(variable);
      return true;
    }
    const filling = this.#filling(variable, given);
    if (filling === undefined) {
      return false;
    }
    const bound = this.#bound(filling);
    return this.#add(variable, { role: 'equal', bound });
  }

  /**
   * Notes that `variable` met `Never`, which it falls back to where nothing bounds it; a member
   * parameter, which `Never` gives nothing (proposal 23, Rule 7), notes none.
   */
  metNever(variable: OpenKey): void {
    if (this.#memberUnionOf(variable) === undefined) {
      this.#target.notes.metNever(variable);
    }
  }

  /** The type `lower` bounds of `variable` join to (../../settling/fillings.ts). */
  join(variable: OpenKey, lower: readonly LowerBound[], upper: readonly Bound[]): Type | undefined {
    const { joining } = this.#target;
    const ranging = this.#rangingOf(variable);
    const types = loweredTypes(variable, { lower, upper }, joining, ranging);
    switch (ranging) {
      case 'oneMember':
        return sameMember(types.map(({ type }) => type));
      case 'someLiterals':
        return unionOf(
          types.map(({ type }) => type),
          joining.typeRules,
        );
      default:
        return joinOf(types, joining);
    }
  }

  /** What the type parameter `variable` stands for ranges over (../../settling/fillings.ts). */
  #rangingOf(variable: OpenKey): Ranging {
    if (this.#memberUnionOf(variable) !== undefined) {
      return 'oneMember';
    }
    return this.#parameterRead(variable, literalSetOf) === undefined ? 'anyType' : 'someLiterals';
  }

  /** A bound of `type` from the match being made, as its source and its construct give it. */
  #bound(type: Type): Bound {
    const { source, by, site } = this.#target.match();
    return { type, source, by, site };
  }

  #add(variable: OpenKey, use: BoundUse): boolean {
    return this.#added(variable, this.#target.store.add(variable, use), use);
  }

  /** `added`, noting `variable` as the last whose bounds disagreed when it is false. */
  #added(variable: OpenKey, added: boolean, use?: BoundUse): boolean {
    if (added || (use !== undefined && this.notesRefused(variable, use))) {
      return true;
    }
    this.#target.notes.disagreed(variable);
    return false;
  }

  /**
   * Whether `use`, which `variable` refused, is noted rather than failing: a use disagreeing with a
   * local's earlier ones is the error at that use once the local settles, naming the earlier
   * (Rule 3), where this system notes it, made on the local's variable or handed on to it; never a
   * reason to refuse it.
   */
  notesRefused(variable: OpenKey, use: BoundUse): boolean {
    const { notes, notesConflictingUses, isHeldOpen } = this.#target;
    if (use.bound.site === undefined || !notesConflictingUses || !isHeldOpen(variable)) {
      return false;
    }
    notes.refused(variable, use);
    return true;
  }

  /**
   * What `given` fills `variable` with (../../settling/fillings.ts), several members noted as such.
   */
  #filling(variable: OpenKey, given: Type): Type | undefined {
    const { fitting } = this.#target;
    const union = this.#memberUnionOf(variable);
    const filling = fillingOf(
      variable,
      given,
      union === undefined
        ? undefined
        : substitute(union, this.#target.tentative(openKeysIn(union)), fitting),
      fitting,
    );
    if (filling.kind === 'severalMembers') {
      this.#target.notes.severalGiven(variable, given);
    }
    return filling.kind === 'fills' ? filling.type : undefined;
  }

  /** The union a member parameter's variable stands for one member of, as the variable carries it. */
  #memberUnionOf(variable: OpenKey): Type | undefined {
    return this.#parameterRead(variable, unionStoodFor);
  }

  /** What `read` makes of the type parameter `variable` stands for, as the variable carries it. */
  #parameterRead(
    variable: OpenKey,
    read: (type: Type, rules: Fitting) => Type | undefined,
  ): Type | undefined {
    const call = this.#target.callOf(variable);
    const parameter = call?.parameterOf(variable);
    const type = parameter === undefined ? undefined : call?.typeOf(parameter);
    return type === undefined ? undefined : read(type, this.#target.fitting);
  }
}
