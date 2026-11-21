/**
 * The inference of the calls and literals of one constraint scope (design.md §4,
 * wiring/body/constraint-scope.ts), as one system of their variables (variables.ts): the bounds
 * matching gives them (bounds.ts, relate.ts, equal.ts), the types given some outright, the notes a
 * failed or partial match leaves, and settling them (settle.ts). Inference (infer.ts) speaks for
 * one call in its parameters' names; this class meets only the variables standing for them.
 *
 * - A candidate's system starts as a copy of its scope's (`joining`), so each candidate a call
 *   chooses among matches in a system of its own and leaves the scope untouched; the chosen one's
 *   is taken on by the scope's (`adopt`).
 * - What a match bounds depends on what it is: an argument's bounds are its own construct's, or,
 *   on the variables of a construct it consumes, the consumer's (`Matching`); the expected type's
 *   advise (`yields`); and a receiver's are equalities its caller then gives. Which
 *   variables stand at the top of their construct's result is each construct's own (`yields`),
 *   kept as systems join.
 * - Matching probes: a failed match leaves no bound behind (`BoundStore.rollback`). Bounds that
 *   disagree make a conflict, noted for the variable, which then can't be inferred.
 * - The error type bounds nothing, noted for each variable it met; `Never` likewise where a
 *   variable is given it.
 */

import { RevisionMemo } from '../../../../foundation/structures/revision-memo.ts';
import type { Admits } from '../fitting/expected.ts';
import type { ConversionRules, Fitting } from '../fitting/fit/index.ts';
import { fitOf, matchConversion } from '../fitting/fit/index.ts';
import type { Joining } from '../fitting/join.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { UnfoldingPairs } from '../identity/unfolding-pairs.ts';
import type { Substitution } from '../parts/substitution.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import { isNo } from '../type/answers.ts';
import { type OpenKey, openKeyType, type Type } from '../type/index.ts';
import { errorType, isPrimitive } from '../type/primitives.ts';
import { VariableBinding } from './binding.ts';
import { type BoundRules, BoundStore } from './bounds.ts';
import { equalTypes } from './equal.ts';
import { expectedMatch, type Matching, relatingMatch } from './matching.ts';
import { MatchNotes } from './notes.ts';
import { convertsIntoAny, orderedAsIs, type Relating, relatedAsIs } from './relate.ts';
import { type Settling, type SettlingOf, type SettlingView, settleAll } from './settle.ts';
import {
  abandonedFrom,
  atTopOf,
  fixedByBounds,
  type SystemReading,
  settledAmong,
  settlingViewOf,
  shapeTaking,
  solvedIn,
  takesShape,
  tentativeSubstitution,
} from './system-reading.ts';
import type { VariableBounds } from './variable-bounds.ts';
import type { CallVariables } from './variables.ts';

export class ConstraintSystem {
  /** Each variable's call: the variables it is one of. */
  readonly #calls = new Map<OpenKey, CallVariables>();
  readonly #fitting: Fitting;
  readonly #joining: Joining;
  readonly #store: BoundStore;
  readonly #binding: VariableBinding;
  /** The types given, by variable: written type arguments, and what a receiver gave. */
  readonly #given = new Map<OpenKey, Type>();
  /** What every variable settled to, once the system is solved (`solve`). */
  #solved: ReadonlyMap<OpenKey, Type> | undefined;
  /** The variables solving left open (`solve`). */
  #open: ReadonlySet<OpenKey> = new Set();
  /**
   * The variables standing at the top of their own construct's result (`yields`), where rule 2
   * doesn't choose (settle.ts).
   */
  readonly #atTop = new Set<OpenKey>();
  readonly #notes: MatchNotes;
  /** The pairs of recursive types being related as they unfold (§4.6). */
  readonly #unfolding = new UnfoldingPairs();
  #matching: Matching = { kind: 'argument', by: undefined, written: undefined };
  readonly #rules: ConversionRules;
  /**
   * Counts calls added, types given and systems adopted; the store counts its own changes. Both
   * only grow, so their sum names the system's state, which `fixedOf` is memoized by.
   */
  #changes = 0;
  readonly #fixed = new RevisionMemo<OpenKey, Type | undefined>();
  /** What reading the variables needs of this system (system-reading.ts). */
  readonly reading: SystemReading;
  /** What settling reads of this system. */
  readonly view: SettlingView;

  /** A system holding no variables yet, but those of each of `joining`, as they are bound. */
  constructor(fitting: Fitting, joining: readonly ConstraintSystem[] = []) {
    this.#fitting = fitting;
    this.reading = this.#readingOf();
    this.view = settlingViewOf(this.reading, this.#atTop);
    this.#joining = {
      fitOf: (found, expected) => fitOf(found, expected, fitting),
      typeRules: fitting,
      fitting,
    };
    this.#store = new BoundStore(this.#boundRules());
    this.#notes = new MatchNotes((undo) => this.#store.logged(undo));
    this.#binding = new VariableBinding({
      store: this.#store,
      notes: this.#notes,
      fitting,
      joining: this.#joining,
      callOf: (variable) => this.#calls.get(variable),
      tentative: (variables) => tentativeSubstitution(this.reading, variables),
      match: () => this.#matching,
    });
    const relating: Relating = {
      fitting,
      unfolding: this.#unfolding,
      isUnknown: (key) => this.#calls.has(key),
      bindLower: (variable, type) => this.#binding.lower(variable, type),
      bindUpper: (variable, type) => this.#binding.upper(variable, type),
      bindBetween: (lower, upper) => {
        // A receiver gives the callee's own parameter what it meets as it is, an open variable
        // included, so the call's other arguments bound that variable (Rule 3).
        if (this.#matching.kind === 'receiver') {
          return this.#binding.equal(upper, openKeyType(lower));
        }
        const related = this.#store.relate(lower, upper);
        if (!related) {
          this.#notes.disagreed(upper);
        }
        return related;
      },
      equal: (declared, given) => this.#atomic(() => this.#equal(declared, given)),
      constrain: (found, expected) => this.#constrain(found, expected),
      trial: (probe) => this.#trial(probe),
      meetError: (declared) => this.#meetError(declared, errorType),
      noteNever: (variable) => this.#notes.metNever(variable),
    };
    this.#rules = {
      ...fitting,
      // A relation not decided yet gives nothing now; settling fits it again (Rule 2).
      exact: (expected, found) => this.#atomic(() => !isNo(relatedAsIs(expected, found, relating))),
      same: (expected, found) => this.#atomic(() => this.#equal(expected, found)),
      ordered: (order, low, high) => this.#atomic(() => orderedAsIs(order, low, high, relating)),
      attempt: (probe) => this.#atomic(probe),
      trial: (probe) => this.#trial(probe),
      entersAny: (found, target) =>
        this.#atomic(() => !isNo(convertsIntoAny(target, found, relating))),
    };
    for (const other of joining) {
      this.adopt(other);
    }
  }

  /** Adds a call's `variables`, those standing for its parameters `given` taken as given. */
  add(variables: CallVariables, given: Substitution): void {
    for (const variable of variables.variables) {
      this.#calls.set(variable, variables);
    }
    for (const [variable, type] of variables.byVariable(given)) {
      this.#given.set(variable, type);
    }
    this.#changes += 1;
  }

  /** Takes `type` as given for `variable` from here on, as a method's receiver gives it. */
  give(variable: OpenKey, type: Type): void {
    this.#given.set(variable, type);
    this.#changes += 1;
  }

  /** Lets `variable` stand only under what `admits` takes, as a placeholder does. */
  admit(variable: OpenKey, admits: Admits): void {
    this.#store.admit(variable, admits);
  }

  /** The type given for `variable`, if any. */
  givenOf(variable: OpenKey): Type | undefined {
    return this.#given.get(variable);
  }

  /**
   * Matches a value of `given` where `declared`, holding variables, is taken, as `matching` says;
   * whether it fits.
   */
  match(declared: Type, given: Type, matching: Matching): boolean {
    return this.#as(matching, () => {
      this.#meetError(declared, given);
      if (isPrimitive(given, 'Never') && declared.kind === 'variable') {
        this.#noteNeverAt(declared);
      }
      return this.#notes.made(() => this.#constrain(given, declared));
    });
  }

  /** Matches `declared` against a type `given` must be exactly, as `matching` says. */
  matchExactly(declared: Type, given: Type, matching: Matching): boolean {
    return this.#as(matching, () => {
      this.#meetError(declared, given);
      return this.#notes.made(() => this.#equal(declared, given));
    });
  }

  /**
   * Notes `result`, a construct's, holding its variables: those at its top (`#atTop`); and bounds
   * it by the type it is `expected` to give, if any, which only advises: where the two disagree,
   * nothing is bounded.
   */
  yields(result: Type, expected: Type | undefined): void {
    for (const variable of atTopOf(result, this.reading)) {
      this.#atTop.add(variable);
    }
    if (expected !== undefined) {
      this.#as(expectedMatch, () => this.#atomic(() => this.#constrain(result, expected)));
    }
  }

  /** What `variable` is bound by so far. */
  boundsOf(variable: OpenKey): VariableBounds {
    return this.#store.of(variable);
  }

  /** Takes `variable` as `type` from here on, as an equality its own call requires. */
  fixAs(variable: OpenKey, type: Type): void {
    this.#store.addEqual(variable, { type, advice: false, by: this.#calls.get(variable) });
  }

  /** What `variable` is taken as found as, given or fixed (system-reading.ts). */
  fixedOf(variable: OpenKey): Type | undefined {
    // Met again while its own is found, a variable is on a cycle of equalities: none is fixed.
    const fixed = () => fixedByBounds(variable, this.reading);
    return this.#fixed.get(this.#changes + this.#store.revision, variable, fixed, undefined);
  }

  /** `variables` settled, one left out can't be inferred; once the system is solved, as it is. */
  settle(variables: readonly OpenKey[], settling: Settling): ReadonlyMap<OpenKey, Type> {
    const solved = this.#solved;
    if (solved === undefined) {
      return settleAll(variables, this.#given, this.view, settling);
    }
    return settledAmong(solved, variables);
  }

  /**
   * Settles every variable together, each as `settlingOf` says its call's (design.md §4), but those
   * of `open`, which stand for themselves: a body's open locals', which only their uses settle, as
   * the body does (Rule 3).
   */
  solve(settlingOf: SettlingOf, open: ReadonlySet<OpenKey> = new Set()): void {
    const own = [...this.#calls.keys()].filter((variable) => !open.has(variable));
    const solved = settleAll(own, this.#given, this.view, {
      admits: (variable, type) => settlingOf(variable).admits(variable, type),
      defaultOf: (variable, settled) => settlingOf(variable).defaultOf(variable, settled),
    });
    for (const variable of open) {
      solved.set(variable, openKeyType(variable));
    }
    this.#solved = solved;
    this.#open = open;
  }

  /** The variables solving left open (`solve`), which stand for themselves. */
  get open(): ReadonlySet<OpenKey> {
    return this.#open;
  }

  /**
   * Hands `base`, the system this one began as a copy of, what it learned of `base`'s variables and
   * of those of its own it leaves `open` (Rule 3): their bounds and relations, the types given them
   * and the notes made, each with what this system solved in place; the rest stays its own. Bounds
   * are added as `base` adds any, so what `base` learned meanwhile is kept, and joins them.
   */
  handBack(base: ConstraintSystem, open: ReadonlySet<OpenKey>): void {
    for (const variable of open) {
      const call = this.#calls.get(variable);
      if (call !== undefined) {
        base.#calls.set(variable, call);
      }
    }
    base.#changes += 1;
    const held = [...base.#calls.keys()];
    for (const variable of held) {
      const given = this.#given.get(variable);
      if (given !== undefined && !base.#given.has(variable)) {
        base.give(variable, this.solved(given));
      }
      this.#store.handTo(base.#store, variable, held, (type) => this.solved(type));
    }
    base.#notes.adopt(this.#notes);
  }

  /** `type` with every variable as solved, the error type for one that couldn't be (`solve`). */
  solved(type: Type): Type {
    return solvedIn(type, this.#solved, this.reading);
  }

  /** The variables whose bounds disagreed. */
  get conflicts(): ReadonlySet<OpenKey> {
    return this.#notes.conflicts;
  }

  /** The member variables given a value of several members of their union, by what was given. */
  get severalMembers(): ReadonlyMap<OpenKey, Type> {
    return this.#notes.severalMembers;
  }

  /** Runs `match` as the match `matching` says. */
  #as<Result>(matching: Matching, match: () => Result): Result {
    const before = this.#matching;
    this.#matching = matching;
    try {
      return match();
    } finally {
      this.#matching = before;
    }
  }

  /** What reading the variables needs of this system, each read as the system then stands. */
  #readingOf(): SystemReading {
    return {
      fitting: this.#fitting,
      isVariable: (key) => this.#calls.has(key),
      callOf: (variable) => this.#calls.get(variable),
      givenOf: (variable) => this.#given.get(variable),
      fixedOf: (variable) => this.fixedOf(variable),
      boundsOf: (variable) => this.#store.of(variable),
      relatedOf: (variable) => this.#store.relatedOf(variable),
      join: (variable, lower, upper) => this.#binding.join(variable, lower, upper),
      fallbackOf: (variable) => this.#notes.fallbackOf(variable),
      variables: () => this.#calls.keys(),
    };
  }

  /** The rules the bound store checks bounds by, matching through this system. */
  #boundRules(): BoundRules {
    const fitting = this.#fitting;
    return {
      fits: (found, expected) => fitOf(found, expected, fitting) !== undefined,
      orderOf: (parameter) => fitting.qualifierOf(parameter)?.order,
      takesShape: (target, shape) => takesShape(target, shape, fitting),
      same: sameNormalForm,
      isOpen: (type) => this.mentionsVariable(type),
      constrain: (found, expected, relating) =>
        this.#as(relatingMatch(relating), () => this.#constrain(found, expected)),
      equate: (first, second, relating) =>
        this.#as(relatingMatch(relating), () => this.#atomic(() => this.#equal(first, second))),
      constrainShape: (target, shape, relating) =>
        this.#as(relatingMatch(relating), () => {
          const fields = shapeTaking(target, shape, fitting);
          return fields !== undefined && this.#atomic(() => this.#constrain(shape, fields));
        }),
    };
  }

  /** Takes on `other`'s variables, the types given them, their bounds, and the notes made. */
  adopt(other: ConstraintSystem): void {
    for (const [variable, call] of other.#calls) {
      this.#calls.set(variable, call);
    }
    for (const [variable, type] of other.#given) {
      this.#given.set(variable, type);
    }
    for (const variable of other.#atTop) {
      this.#atTop.add(variable);
    }
    this.#store.adopt(other.#store);
    this.#notes.adopt(other.#notes);
    this.#changes += 1;
  }

  /** Runs `probe` and undoes every bound it added, whether or not it held. */
  #trial(probe: () => boolean): boolean {
    const mark = this.#store.mark();
    const held = probe();
    this.#store.rollback(mark);
    return held;
  }

  /** Runs `probe`, undoing every bound it added when it fails. */
  #atomic(probe: () => boolean): boolean {
    const mark = this.#store.mark();
    const held = probe();
    if (!held) {
      this.#store.rollback(mark);
    }
    return held;
  }

  /** Whether a value of `found` fits `expected`, bounding the variables either mentions. */
  #constrain(found: Type, expected: Type): boolean {
    return this.#atomic(() => matchConversion(found, expected, this.#rules) !== undefined);
  }

  /** Whether `declared` and `given` are the very same type, a variable either holds equal. */
  #equal(declared: Type, given: Type): boolean {
    return !isNo(
      equalTypes(declared, given, {
        fitting: this.#fitting,
        unfolding: this.#unfolding,
        isUnknown: (key) => this.#calls.has(key),
        bind: (parameter, type) => this.#binding.equal(parameter, type),
        meetError: (inDeclared) => this.#meetError(inDeclared, errorType),
      }),
    );
  }

  /** Notes `Never` given as `type`, when it is a variable. */
  #noteNeverAt(type: Type): void {
    if (type.kind === 'variable' && this.#calls.has(type.variable)) {
      this.#notes.metNever(type.variable);
    }
  }

  /** Notes the variables `declared` mentions when `given` is the error type. */
  #meetError(declared: Type, given: Type): void {
    const met = given.kind === 'error' ? openKeysIn(declared) : [];
    for (const key of met.filter((each) => this.#calls.has(each))) {
      this.#notes.metError(key);
    }
  }

  /**
   * Gives the error type where `type`, holding variables, goes, as a call that can't be made gives
   * its arguments: each variable it reaches notes it met it, so one nothing else bounds settles to it.
   */
  abandon(type: Type): void {
    for (const variable of abandonedFrom(type, this.reading)) {
      this.#notes.metError(variable);
    }
  }

  /** Whether `type` mentions one of the variables this system holds. */
  mentionsVariable(type: Type): boolean {
    return openKeysIn(type).some((key) => this.#calls.has(key));
  }
}
