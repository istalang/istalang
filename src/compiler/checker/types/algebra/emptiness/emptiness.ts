/**
 * Emptiness, the algebra's one primitive (proposal 21, Rule 1): whether no value is a value of
 * every positive type and of no negative one, for every instantiation of the type parameters they
 * hold. Every other question is one of these (../index.ts).
 *
 * - The positives are read as their descriptors (descriptors.ts), the negatives split only as far
 *   as a clause needs: a union into its members, a meet into one branch per part, a difference
 *   `A - P` into the branch without `A` and the one with `P`.
 * - A clause of atoms is decided per component: atoms of two components hold no value together,
 *   and a component decides its own (basic-sets.ts, components.ts). An `any` type holds a concrete
 *   atom where the atom's values meet its traits, as the seam says (`meets`), and is never covered
 *   by concrete types, its set staying open (Rule 13).
 * - A type parameter is below only what every instantiation is: itself, and what its bounds
 *   bound it by. So a positive one reads as its bound and a negative one as `Never`, the
 *   instantiation leaving the most values, and one both positive and negative empties the clause.
 *   A computed type not reduced yet reads alike, by its bound. A variable reads alike, but where
 *   that decides nothing its question isn't decided yet (`pendingAnswer`).
 * - Recursion has one guard, this question's: a clause asked again inside itself is assumed empty,
 *   which, for types meaning their finite values, is exact. What is decided under an assumption
 *   still open isn't kept: only a whole question's answer is (../questions.ts).
 * - Input size gates a question before search (measures.ts). Admitted types can still expand
 *   past the descriptor limit (descriptors.ts), or their search can run out of reads or nesting
 *   depth. Each limit can leave a question undecided with `budgetAnswer` (Rule 2).
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import {
  openTypeBoundOf,
  openUpperBoundOf,
  unionStoodFor,
} from '../../conditions/reading/open-bounds.ts';
import { typeKeys } from '../../identity/type-keys/index.ts';
import {
  type Answer,
  budgetAnswer,
  everyAnswer,
  mustHold,
  negatedAnswer,
  noAnswer,
  pendingAnswer,
  someAnswer,
  someAsked,
  yesAnswer,
} from '../../type/answers.ts';
import { isOpaque } from '../../type/computed/computed-types.ts';
import type { AnyType, Type } from '../../type/index.ts';
import { literalType } from '../../type/literals.ts';
import { unfoldRecursive } from '../../type/recursive-types.ts';
import type { AlgebraRules } from '../algebra-rules.ts';
import { canonical, clauseKey } from '../keys.ts';
import { basicEmpty } from './basic-sets.ts';
import { functionEmpty, nominalEmpty, productEmpty } from './components.ts';
import { type Component, componentOf, descriptorOf, productOf } from './descriptors.ts';
import { withinBudget } from './measures.ts';

/** Read allowance shared by every branch, including repeated visits to the same types. */
const mostRead = 2_000_000;

/** How deep one question's parts may nest: a stop for a pathological walk only, as `mostRead`. */
const mostDepth = 1000;

/** Whether no value is of every type of `pos` and of no type of `neg`: a question of its own. */
export function emptinessQuestion(
  pos: readonly Type[],
  neg: readonly Type[],
  rules: AlgebraRules,
): Answer {
  return withinBudget([...pos, ...neg])
    ? new EmptinessQuestion(rules).nested(pos, neg)
    : budgetAnswer;
}

class EmptinessQuestion implements Question {
  readonly rules: AlgebraRules;
  /** What this question may still read. */
  #left = mostRead;
  #depth = 0;
  /** The clauses asked inside themselves, assumed empty while asked (the banner). */
  readonly #assumed = new Set<string>();

  constructor(rules: AlgebraRules) {
    this.rules = rules;
  }

  readonly spent = (): boolean => this.#left < 0;

  readonly nested = (pos: readonly Type[], neg: readonly Type[]): Answer => {
    if (this.spent()) {
      return budgetAnswer;
    }
    const key = clauseKey(pos, neg);
    if (this.#assumed.has(key)) {
      return yesAnswer;
    }
    if (this.#depth >= mostDepth) {
      return budgetAnswer;
    }
    this.#assumed.add(key);
    this.#depth += 1;
    try {
      return this.#decided(canonical(pos), canonical(neg));
    } finally {
      this.#assumed.delete(key);
      this.#depth -= 1;
    }
  };

  /** Whether `amount` more may be read; false, and nothing more, once past the budget. */
  #read(amount: number): boolean {
    this.#left -= amount;
    return this.#left >= 0;
  }

  /** `nested`'s answer, with no guard of its own. */
  #decided(pos: readonly Type[], neg: readonly Type[]): Answer {
    const descriptors = pos.map(descriptorOf);
    // A positive holding no value empties the question whatever the others' size.
    if (descriptors.some((descriptor) => descriptor?.length === 0)) {
      return yesAnswer;
    }
    const clauses = descriptors.reduce(productOf, [{ pos: [], neg: [] }]);
    if (clauses === undefined || !this.#read(clauses.length)) {
      return budgetAnswer;
    }
    return everyAnswer(clauses, (clause) => this.#clauseEmpty(clause.pos, [...clause.neg, ...neg]));
  }

  /** Whether the atoms `pos` hold no value of none of `neg`, the negatives split (the banner). */
  #clauseEmpty(pos: readonly Type[], given: readonly Type[]): Answer {
    const neg = canonical(given);
    const index = neg.findIndex((type) => !isAtom(type));
    if (index === -1) {
      return this.#read(pos.length + neg.length) ? this.#atomsEmpty(pos, neg) : budgetAnswer;
    }
    if (!this.#read(1)) {
      return budgetAnswer;
    }
    const split = neg[index] as Type;
    const rest = neg.filter((_, at) => at !== index);
    // A branching split doubles the work per negative split so: where the negatives already atoms
    // empty the clause, every branch is empty, and none is walked.
    const branches = split.kind === 'meet' || split.kind === 'difference';
    if (branches && mustHold(this.#atomsEmpty(pos, neg.filter(isAtom)), 'fails')) {
      return yesAnswer;
    }
    switch (split.kind) {
      case 'union':
        return this.#clauseEmpty(pos, [...rest, ...split.members]);
      case 'meet':
        return everyAnswer(canonical(split.parts), (part) =>
          this.#clauseEmpty(pos, [...rest, part]),
        );
      case 'difference':
        return everyAnswer([false, true], (inMinus) =>
          inMinus
            ? this.#decided([...pos, split.minus], rest)
            : this.#clauseEmpty(pos, [...rest, split.of]),
        );
      case 'recursive':
        return this.#clauseEmpty(pos, [...rest, unfoldRecursive(split)]);
      default:
        return this.#clauseEmpty(
          pos,
          split.kind === 'primitive' && split.name === 'Bool'
            ? [...rest, literalType(true), literalType(false)]
            : rest,
        );
    }
  }

  /** Whether a clause of atoms is empty: errors, then open atoms, then the concrete ones. */
  #atomsEmpty(givenPos: readonly Type[], neg: readonly Type[]): Answer {
    const pos = canonical(givenPos);
    if ([...pos, ...neg].some((atom) => atom.kind === 'error')) {
      return noAnswer;
    }
    const negatedOpen = new Set(neg.filter(isOpaque).map((type) => typeKeys.typeKey(type)));
    if (pos.some((atom) => isOpaque(atom) && negatedOpen.has(typeKeys.typeKey(atom)))) {
      return yesAnswer;
    }
    if (this.#openWithin(pos, neg)) {
      return yesAnswer;
    }
    const concretePos = pos.filter((atom) => !isOpaque(atom));
    const concreteNeg = neg.filter((atom) => !isOpaque(atom));
    // Traits bound an open set (Rule 13), below no concrete type: they decide beside a member
    // parameter's union, and an open atom other than a type parameter's against an `any` type.
    // Never a type parameter's alone: a union meets a trait through a function of its own (§8.2),
    // so a `T: Default` may be a `String?`, holding `none`, which meets no `Default` itself, and a
    // `T: C` is inside no `any(C)`, which holds a value only as a member meeting C (§8.3;
    // noted-checks/any-entries.ts refuses an instantiation putting one there). Unions merging
    // `T | None` while `T`'s bounds are resolved never ask them.
    const traitsDecide = pos.some(
      (atom) => atom.kind === 'parameter' && unionStoodFor(atom, this.rules) !== undefined,
    );
    // What every instantiation of an open atom is below, its bounds only where they decide.
    const negativeAny = neg.some((atom) => atom.kind === 'any');
    const boundOf = (atom: Type) =>
      traitsDecide || (negativeAny && atom.kind !== 'parameter')
        ? openUpperBoundOf
        : openTypeBoundOf;
    const bounds = pos.filter(isOpaque).map((atom) => boundOf(atom)(atom, this.rules));
    const answer = bounds.some((bound) => bound !== undefined)
      ? this.#decided([...concretePos, ...bounds.filter((bound) => bound !== undefined)], neg)
      : this.#concreteEmpty(concretePos, concreteNeg);
    const unknown = [...pos, ...neg].some((atom) => atom.kind === 'variable');
    // Kept open: a no over a variable not found yet waits for it.
    return unknown && answer.kind === 'no' ? pendingAnswer : answer;
  }

  /**
   * Whether some open atom of `pos` has every value inside a negative `any` type, as the program
   * says (`meets`): through a witness for every type its bounds allow, or the trait's variance,
   * which its bounds alone don't tell. A type parameter is, only as a member parameter, whose union
   * says its members: a bare `T: C` may be a union meeting C through a function of its own.
   */
  #openWithin(pos: readonly Type[], neg: readonly Type[]): boolean {
    const targets = neg.filter((atom): atom is AnyType => atom.kind === 'any');
    return pos.some(
      (atom) =>
        isOpaque(atom) &&
        (atom.kind !== 'parameter' || unionStoodFor(atom, this.rules) !== undefined) &&
        targets.some(
          (target) => this.#read(1) && mustHold(this.rules.meets(atom, target), 'fails'),
        ),
    );
  }

  /** Whether a clause of concrete and `any` atoms is empty (the banner). */
  #concreteEmpty(pos: readonly Type[], neg: readonly Type[]): Answer {
    if (pos.length === 0) {
      return noAnswer;
    }
    const anys = pos.filter((atom): atom is AnyType => atom.kind === 'any');
    const negativeAnys = neg.filter((atom): atom is AnyType => atom.kind === 'any');
    const concrete = pos.filter((atom) => atom.kind !== 'any');
    const [first] = concrete;
    if (first === undefined) {
      return this.#anysEmpty(anys, negativeAnys);
    }
    const component = componentOf(first);
    if (concrete.some((atom) => componentOf(atom) !== component)) {
      return yesAnswer;
    }
    const meets = (atom: Type, target: AnyType) =>
      this.#read(1) ? this.rules.meets(atom, target) : budgetAnswer;
    return someAsked([
      // An `any` type holding no value of some atom holds none of the clause.
      () =>
        someAnswer(anys, (target) =>
          someAnswer(concrete, (atom) => negatedAnswer(meets(atom, target))),
        ),
      // A negative `any` type holding the values of some atom holds the whole clause.
      () =>
        someAnswer(negativeAnys, (target) => someAnswer(concrete, (atom) => meets(atom, target))),
      () => this.#componentEmpty(concrete, sameComponent(neg, component)),
    ]);
  }

  /** Whether `any` types alone hold no value but those of `neg`: never, but under one of them. */
  #anysEmpty(pos: readonly AnyType[], neg: readonly AnyType[]): Answer {
    const given = pos.flatMap((atom) => atom.traitBounds);
    return someAnswer(neg, (target) =>
      everyAnswer(target.traitBounds, (needed) => this.rules.traitImplies(given, needed)),
    );
  }

  /** Whether atoms of one component, but those of `neg`, hold no value. */
  #componentEmpty(pos: readonly Type[], neg: readonly Type[]): Answer {
    switch (pos[0]?.kind) {
      case 'tuple':
      case 'anonymous':
        return productEmpty(this, pos, neg);
      case 'nominal':
        return nominalEmpty(this, pos, neg);
      case 'function':
        return functionEmpty(this, pos, neg);
      case 'primitive':
      case 'literal':
        return basicEmpty(pos, neg) ? yesAnswer : noAnswer;
      default:
        return unreachable(`A ${pos[0]?.kind ?? 'missing'} atom has no component.`);
    }
  }
}

/** The atoms of `atoms` of `component`. */
function sameComponent(atoms: readonly Type[], component: Component | undefined): readonly Type[] {
  return atoms.filter((atom) => componentOf(atom) === component);
}

/** Whether `type` is an atom (descriptors.ts), which a negative splits no further. */
function isAtom(type: Type): boolean {
  switch (type.kind) {
    case 'union':
    case 'meet':
    case 'difference':
    case 'recursive':
      return false;
    case 'primitive':
      return type.name !== 'Never' && type.name !== 'Bool';
    default:
      return true;
  }
}

/**
 * A question of emptiness while it runs. It carries its own coinductive guard and budget, so what a
 * part asks of a type's parts (a tuple's items, a nominal type's arguments, a function's
 * parameters) is asked under both, never as a question of its own.
 */
export interface Question {
  readonly rules: AlgebraRules;
  /**
   * Whether no value is a value of every type of `pos` and of no type of `neg`, for every
   * instantiation of the type parameters they hold; asked inside this question.
   */
  readonly nested: (pos: readonly Type[], neg: readonly Type[]) => Answer;
  /**
   * Whether this question is past its budget, so every part it asks now answers `budgetAnswer`:
   * a split asking many stops instead of asking each.
   */
  readonly spent: () => boolean;
}
