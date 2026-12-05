/**
 * The bounds an inference has found for each type parameter it is finding (§8.1): types its
 * argument must be at least (lower), at most (upper), or exactly (equal). Matching adds them
 * (../../../infer.ts); settling reads them in a fixed order (../../../settling/settle.ts).
 *
 * - A bound comes from the call's arguments, or from the type the call is expected to give, which
 *   only advises: a bound from the arguments is checked against the arguments' bounds alone, so an
 *   expected type never makes a call inapplicable, while one from the expected type is checked
 *   against every bound, so matching it fails where it disagrees and leaves nothing behind.
 * - Bounds disagreeing is a conflict: a lower bound no equality or upper bound takes, or an
 *   equality another differs from. Lower bounds with no join are no conflict yet: an upper bound
 *   may take them all, as a `Json` one does `1` and `"a"` (../../../settling/settle.ts). Two bounds
 *   of which either mentions a parameter still to be found, as those a joined call's type gives
 *   (design.md §4), agree by bounding what they mention, so `Ok(5)` passed for a `T` expected to be
 *   a `Result<Int?, String>` bounds `Ok`'s own `T` by `Int?`; one that is the parameter it bounds
 *   is checked once settling has substituted it.
 * - A bound holding the parameter it bounds inside it disagrees (occurs check): no finite type is
 *   what it is inside of, so `xs.push(xs)` bounds no `T` by `Array<T>`.
 * - A literal written as an argument gives its literal type, fresh: settling widens it to its base,
 *   for a placeholder unless an upper bound holds a literal type of that base
 *   (../../../settling/fillings.ts).
 * - Two variables related, one bounding the other (`relate`), hand each other their bounds: the
 *   lower one's lower bounds are the upper one's, and the upper one's upper bounds the lower one's,
 *   an equality each way as both, now and as they are added (design.md §4), so a placeholder under
 *   an invariant parameter (`Item{value: Small}`) is told what the parameter is.
 * - A value a variable is given is matched against each type a condition matches it against
 *   (`matchEach`, proposal 22 decision 36), now and as it is added: what that binds it keeps, and
 *   one that doesn't match binds nothing and refuses nothing, its condition judged once settled.
 * - A variable standing for a mark or a sendability (`M in Mark`, `S in Sendability`) has bounds
 *   that agree by its order (types/type/mark-orders.ts), not by fitting: `"simple"` below `"live"`.
 * - A variable may refuse a bound it can't stand under (`admit`): a placeholder's expression can't
 *   be a value of every type (i2-scope.md §3), as a lambda of one parameter can't be a function of
 *   two.
 * - Matching probes: every change is undone past a mark when a probe fails (`rollback`), so a probe
 *   that fails leaves no bound behind, nor a note matching made beside them (`logged`).
 */

import { sameNumberSource } from '../../../../../../syntax/expressions/literals/numbers.ts';
import type { Admits } from '../../../../fitting/expected.ts';
import type { TypedProducer } from '../../../../fitting/producer.ts';
import { openKeysIn } from '../../../../parts/type-parts.ts';
import type { OpenKey, Type } from '../../../../type/index.ts';
import type { QualifierOrder } from '../../../../type/mark-orders.ts';
import {
  asLower,
  atLeast,
  type Bound,
  type BoundRole,
  type BoundSource,
  type BoundUse,
  givenFromBelow,
  handedAcross,
  isAdvice,
  isAnonymousStruct,
  joining,
  type LowerBound,
  noBounds,
  type Related,
  strengthOf,
  type VariableBounds,
} from '../../../variable-bounds.ts';
import { holdsItself, relatingOf, weakerOf } from './bound-pairs.ts';

/** What checking bounds against each other needs. */
export interface BoundRules {
  /** Whether a value of `found` fits where `expected` is. */
  readonly fits: (producer: TypedProducer, expected: Type) => boolean;
  /**
   * The order a variable standing for a mark or a sendability is of, by which its bounds agree
   * instead of by fitting (types/type/mark-orders.ts).
   */
  readonly orderOf: (parameter: OpenKey) => QualifierOrder | undefined;
  /**
   * Whether `target`, a struct its fields give, takes a struct literal of `anonymousStruct` (§5.2).
   */
  readonly takesAnonymousStruct: (target: Type, anonymousStruct: Type) => boolean;
  /** Whether `first` and `second` are the same type. */
  readonly same: (first: Type, second: Type) => boolean;
  /** Whether `type` mentions a parameter still to be found. */
  readonly isOpen: (type: Type) => boolean;
  /**
   * Whether a value of `found` fits `expected`, either mentioning a parameter still to be found,
   * bounding what they mention as a match of `relating`'s role would; undoing what it bound when
   * not.
   */
  readonly constrain: (found: Type, expected: Type, relating: BoundRole) => boolean;
  /** Whether `first` and `second` are the same type, equating what either mentions likewise. */
  readonly equate: (first: Type, second: Type, relating: BoundRole) => boolean;
  /**
   * Whether a struct literal of `anonymousStruct` builds `target`, a struct (§5.2), its fields
   * bounding what either mentions as `constrain` does.
   */
  readonly constrainAnonymousStruct: (
    target: Type,
    anonymousStruct: Type,
    relating: BoundRole,
  ) => boolean;
}

/** How deep relating bounds that mention parameters goes before it leaves them to settling. */
const maximumDepth = 16;

/** What a variable related to no other is related to. */
const unrelated: Related = { below: [], above: [], byCondition: [] };

export class BoundStore {
  readonly #rules: BoundRules;
  readonly #bounds = new Map<OpenKey, VariableBounds>();
  /** For each variable, those it is related to (`relate`), each relation kept at both its ends. */
  readonly #related = new Map<OpenKey, Related>();
  /** For each variable, the types its values are matched against (`matchEach`). */
  readonly #matched = new Map<OpenKey, readonly Type[]>();
  /** What each variable that refuses some bounds may stand under (`admit`). */
  readonly #admitting = new Map<OpenKey, Admits>();
  /** How to undo each change, newest last. */
  readonly #undo: (() => void)[] = [];
  /** Counts every change, undoing included, so what is read of the store is memoized by it. */
  #revision = 0;
  /** How many bounds deep the check being made relates bounds mentioning parameters (`#agree`). */
  #depth = 0;

  constructor(rules: BoundRules) {
    this.#rules = rules;
  }

  /**
   * Takes on `other`'s bounds and relations, as a system does those of the calls joining it
   * (system/index.ts); their variables are apart from this store's own.
   */
  adopt(other: BoundStore): void {
    copyInto(other.#bounds, this.#bounds);
    copyInto(other.#related, this.#related);
    copyInto(other.#matched, this.#matched);
    copyInto(other.#admitting, this.#admitting);
    this.#revision += 1;
  }

  /** Lets `parameter` stand only under what `admits` takes, as a placeholder does. */
  admit(parameter: OpenKey, admits: Admits): void {
    this.#admitting.set(parameter, admits);
    this.#revision += 1;
  }

  /** Whether `parameter` may stand under `bound`, as an upper bound or an equality. */
  #admits(parameter: OpenKey, bound: Type): boolean {
    return this.#admitting.get(parameter)?.(bound, this.#rules.isOpen) ?? true;
  }

  /** What `parameter` is bound by so far. */
  of(parameter: OpenKey): VariableBounds {
    return this.#bounds.get(parameter) ?? noBounds;
  }

  /** The variables `parameter` is related to (`relate`): those below it, and those above it. */
  relatedOf(parameter: OpenKey): Related {
    return this.#related.get(parameter) ?? unrelated;
  }

  /** The store's state as a key: a new one after every change (`logged`), rollbacks included. */
  get revision(): number {
    return this.#revision;
  }

  /** A point to roll back to. */
  mark(): number {
    return this.#undo.length;
  }

  /** Undoes every change made since `mark`. */
  rollback(mark: number): void {
    while (this.#undo.length > mark) {
      this.#undo.pop()?.();
      this.#revision += 1;
    }
  }

  /**
   * Bounds `upper` below by `lower`, both variables: each lower bound of `lower`, now and later,
   * is one of `upper` too, and each upper bound of `upper` one of `lower`, so an expected type
   * reaches a variable through another; false when their requirements disagree. A relation a
   * condition makes (`source` `related`, proposal 22 Rule 4) hands bounds on as `related`, which never
   * refuse, as advice never does; a pair a match relates too hands them on as the match does,
   * whichever came first.
   */
  relate(lower: OpenKey, upper: OpenKey, source: BoundSource = 'match'): boolean {
    if (lower === upper) {
      return true;
    }
    const byCondition = source === 'related';
    const { above, byCondition: conditioned } = this.relatedOf(lower);
    if (above.includes(upper) && (byCondition || !conditioned.includes(upper))) {
      return true;
    }
    this.#link(lower, 'above', upper, byCondition);
    this.#link(upper, 'below', lower, byCondition);
    const { upper: uppers, equal } = this.of(upper);
    return (
      givenFromBelow(this.of(lower)).every((bound) =>
        this.#hand(lower, upper, { role: 'lower', bound }),
      ) &&
      [...uppers, ...(equal === undefined ? [] : [equal])].every((bound) =>
        this.#hand(lower, upper, { role: 'upper', bound }),
      )
    );
  }

  /** Relates `variable` to `other` on its `side`, made by a condition or not (`relate`). */
  #link(variable: OpenKey, side: 'below' | 'above', other: OpenKey, byCondition: boolean): void {
    const related = this.relatedOf(variable);
    const others = related.byCondition.filter((key) => key !== other);
    this.#put(this.#related, variable, {
      ...related,
      [side]: related[side].includes(other) ? related[side] : [...related[side], other],
      byCondition: byCondition ? [...others, other] : others,
    });
  }

  /**
   * Matches each value `variable` is given, now and later, against `type`, holding variables, as
   * a value of it is matched where `type` is taken: binding what it mentions where it matches, and
   * nothing, refusing nothing, where it doesn't (the banner).
   */
  matchEach(variable: OpenKey, type: Type): void {
    this.#put(this.#matched, variable, [...(this.#matched.get(variable) ?? []), type]);
    for (const bound of givenFromBelow(this.of(variable))) {
      this.#matchGiven(variable, bound, type);
    }
  }

  /** Matches `given`, a value `variable` is given, against `type` (`matchEach`). */
  #matchGiven(variable: OpenKey, given: Bound, type: Type): void {
    this.#agree(variable, given, { type, source: 'entry', by: undefined });
  }

  /**
   * Hands `use` across the relation of `lower` below `upper`, to `upper` for a lower bound and to
   * `lower` otherwise, as a condition's relation hands it where one made it (`relate`): false
   * where it disagrees with requirements there, which a bound weaker than one never makes it.
   */
  #hand(lower: OpenKey, upper: OpenKey, use: BoundUse): boolean {
    const from = this.relatedOf(lower);
    const handed: BoundUse =
      use.role === 'lower'
        ? { role: 'lower', bound: handedAcross(use.bound, upper, from) }
        : { role: use.role, bound: handedAcross(use.bound, upper, from) };
    return (
      this.add(use.role === 'lower' ? upper : lower, handed) ||
      strengthOf(handed.bound) !== 'requirement'
    );
  }

  /**
   * Adds `variable`'s bounds here, and its relations to others of `held`, to `into`, each type as
   * `mapped` makes it, as `into` adds any (system/index.ts `handBack`): those it has already stay
   * one.
   */
  handTo(
    into: BoundStore,
    variable: OpenKey,
    held: ReadonlySet<OpenKey>,
    mapped: (type: Type) => Type,
  ): void {
    const mine = this.of(variable);
    const theirs = into.of(variable);
    const { above: related, byCondition } = this.relatedOf(variable);
    if (mine === theirs && related === into.relatedOf(variable).above) {
      return;
    }
    // A store copied from `into` shares its bounds as objects: only those added since go back.
    const known = new Set<Bound | LowerBound>([...theirs.lower, ...theirs.upper]);
    for (const bound of mine.lower.filter((each) => !known.has(each))) {
      into.add(variable, { role: 'lower', bound: { ...bound, type: mapped(bound.type) } });
    }
    for (const bound of mine.upper.filter((each) => !known.has(each))) {
      into.add(variable, { role: 'upper', bound: { ...bound, type: mapped(bound.type) } });
    }
    if (mine.equal !== undefined && mine.equal !== theirs.equal) {
      into.add(variable, {
        role: 'equal',
        bound: { ...mine.equal, type: mapped(mine.equal.type) },
      });
    }
    for (const above of related) {
      if (held.has(above)) {
        into.relate(variable, above, byCondition.includes(above) ? 'related' : 'match');
      }
    }
  }

  /** Checks a bound in its direction, then propagates it in the order of its variable links. */
  add(parameter: OpenKey, use: BoundUse): boolean {
    const { role, bound } = use;
    if (holdsItself(parameter, bound.type)) {
      return false;
    }
    const bounds = this.of(parameter);
    if (role !== 'equal' && bounds[role].some((each) => this.#isSame(each, bound))) {
      return true;
    }
    // Advice is checked against every bound, yielding where it disagrees; a requirement against
    // the requirements alone, since advice never refuses one.
    const checked = atLeast(bounds, strengthOf(bound));
    if (role === 'equal' && checked.equal !== undefined) {
      return this.#equate(parameter, checked.equal, bound);
    }
    if (role !== 'lower' && !this.#admits(parameter, bound.type)) {
      return false;
    }
    const apart = role === 'lower' && bound.isApart === true;
    if (!(apart || this.#compatible(parameter, use, checked))) {
      return false;
    }
    const next = role === 'equal' ? bound : [...bounds[role], bound];
    this.#put(this.#bounds, parameter, { ...bounds, [role]: next });
    this.#advised(parameter, bounds, bound, role);
    return apart || this.#propagate(parameter, use);
  }

  /** Equalities travel down as upper bounds first, then up as ordinary lower bounds. */
  #propagate(parameter: OpenKey, { role, bound }: BoundUse): boolean {
    if (
      role !== 'lower' &&
      !this.relatedOf(parameter).below.every((neighbor) =>
        this.#hand(neighbor, parameter, { role: 'upper', bound }),
      )
    ) {
      return false;
    }
    if (role === 'upper') {
      return true;
    }
    const lower = role === 'lower' ? bound : asLower(bound);
    for (const type of this.#matched.get(parameter) ?? []) {
      this.#matchGiven(parameter, lower, type);
    }
    return this.relatedOf(parameter).above.every((upper) =>
      this.#hand(parameter, upper, { role: 'lower', bound: lower }),
    );
  }

  /** A lower bound must fit the equality and upper bounds, an upper must take the converse. */
  #compatible(parameter: OpenKey, { role, bound }: BoundUse, checked: VariableBounds): boolean {
    const takes = (lower: Bound) => this.#agree(parameter, lower, bound);
    const fits = (upper: Bound) => this.#agree(parameter, bound, upper);
    const { equal } = checked;
    return (
      (role === 'lower' ||
        ((equal === undefined || takes(equal)) && joining(checked.lower).every(takes))) &&
      (role === 'upper' || ((equal === undefined || fits(equal)) && checked.upper.every(fits)))
    );
  }

  /** Whether two bounds are the same: of one type and one role. */
  #isSame(first: Bound, second: Bound): boolean {
    return (
      first.source === second.source &&
      first.by === second.by &&
      sameNumberSource(first.numeric, second.numeric) &&
      this.#rules.same(first.type, second.type)
    );
  }

  /**
   * Relates `added`, a requirement `parameter` was just given as one of its bounds of kind `as`, to
   * the advice it held before (`before`), so what the expected type says reaches what the
   * requirement mentions, whichever came first. Advice the requirement disagrees with stays apart,
   * for settling to set aside (../../../settling/settle.ts); it never refuses the requirement.
   */
  #advised(
    parameter: OpenKey,
    before: VariableBounds,
    added: Bound,
    as: 'lower' | 'upper' | 'equal',
  ): void {
    if (isAdvice(added)) {
      return;
    }
    const equal = before.equal !== undefined && isAdvice(before.equal) ? before.equal : undefined;
    if (as === 'equal' && equal !== undefined) {
      this.#equate(parameter, equal, added);
    }
    const otherEqual = as === 'equal' || equal === undefined ? [] : [equal];
    if (as !== 'upper') {
      for (const above of [...before.upper.filter(isAdvice), ...otherEqual]) {
        this.#agree(parameter, added, above);
      }
    }
    if (as !== 'lower') {
      for (const below of [...joining(before.lower).filter(isAdvice), ...otherEqual]) {
        this.#agree(parameter, below, added);
      }
    }
  }

  /**
   * Whether `parameter`'s bound `below` fits its bound `above`: as they are, or, where either
   * mentions a parameter still to be found, by bounding what it mentions (design.md §4), as Kotlin
   * incorporates a variable's bounds; a bound that is `parameter` itself is checked once settling
   * has substituted it, as is one met past `maximumDepth` bounds deep.
   */
  #agree(parameter: OpenKey, below: Bound | LowerBound, above: Bound): boolean {
    const { isOpen, fits, takesAnonymousStruct, constrain, orderOf, same } = this.#rules;
    if (!(isOpen(below.type) || isOpen(above.type))) {
      const order = orderOf(parameter);
      if (order !== undefined) {
        return order.below(below.type, above.type, same);
      }
      return (
        fits(below, above.type) ||
        (isAnonymousStruct(below) && takesAnonymousStruct(above.type, below.type))
      );
    }
    const relating = relatingOf(below, above);
    return this.#deeper(
      parameter,
      [below.type, above.type],
      () =>
        constrain(below.type, above.type, relating) ||
        (isAnonymousStruct(below) &&
          this.#rules.constrainAnonymousStruct(above.type, below.type, relating)),
    );
  }

  /**
   * Whether `parameter`'s equalities `first` and `second` agree: the same type, or, where either
   * mentions a parameter still to be found, by equating what it mentions, as `#agree` relates.
   */
  #equate(parameter: OpenKey, first: Bound, second: Bound): boolean {
    const { isOpen, same, equate } = this.#rules;
    if (!(isOpen(first.type) || isOpen(second.type))) {
      return same(first.type, second.type);
    }
    return this.#deeper(parameter, [first.type, second.type], () =>
      equate(first.type, second.type, {
        source: weakerOf(first, second),
        by: undefined,
      }),
    );
  }

  /**
   * Whether `relate` holds, a step deeper into relating bounds that mention parameters. Where
   * `types` mention `parameter` itself, or past `maximumDepth`, it is not yet decided (Rule 2): the
   * pair stays pending, agreeing for now, for settling to check once it has substituted them.
   */
  #deeper(parameter: OpenKey, types: readonly Type[], relate: () => boolean): boolean {
    const mentionsItself = types.some((type) => openKeysIn(type).includes(parameter));
    if (mentionsItself || this.#depth >= maximumDepth) {
      return true;
    }
    this.#depth += 1;
    try {
      return relate();
    } finally {
      this.#depth -= 1;
    }
  }

  /**
   * Every relation or stored bound is replaced as a whole, with its previous value on the undo log.
   */
  #put<Value>(map: Map<OpenKey, Value>, key: OpenKey, value: Value): void {
    const before = map.get(key);
    map.set(key, value);
    this.logged(() => {
      if (before === undefined) {
        map.delete(key);
      } else {
        map.set(key, before);
      }
    });
  }

  /**
   * Records a change made beside the bounds, by how to undo it, so a rollback undoes it with them
   * (../notes.ts).
   */
  logged(undo: () => void): void {
    this.#undo.push(undo);
    this.#revision += 1;
  }
}

/** Copies each of `from`'s entries into `to`. */
function copyInto<Value>(from: ReadonlyMap<OpenKey, Value>, to: Map<OpenKey, Value>): void {
  for (const [variable, value] of from) {
    to.set(variable, value);
  }
}
