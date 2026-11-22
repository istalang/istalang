/**
 * The inference of the calls and literals of one constraint scope (design.md §4,
 * wiring/body/constraint-scope.ts), as one system of their variables (../variables.ts): the bounds
 * matching gives them (../bounds.ts, ../relate.ts, ../equal.ts), the types given some outright, the
 * notes a failed or partial match leaves, and settling them (../settle.ts). Inference (../infer.ts)
 * speaks for one call in its parameters' names; this class meets only the variables standing for
 * them.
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

import { RevisionMemo } from '../../../../../foundation/structures/revision-memo.ts';
import type { Admits } from '../../fitting/expected.ts';
import { type ConversionRules, type Fitting, matchConversion } from '../../fitting/fit/index.ts';
import { joiningOf } from '../../fitting/join.ts';
import { UnfoldingPairs } from '../../identity/unfolding-pairs.ts';
import type { Substitution } from '../../parts/substitution.ts';
import { openKeysIn } from '../../parts/type-parts.ts';
import { budgetReadingOf } from '../../type/answers.ts';
import type { OpenKey, Type } from '../../type/index.ts';
import { errorType, isPrimitive } from '../../type/primitives.ts';
import { VariableBinding } from '../binding.ts';
import { BoundStore } from '../bounds.ts';
import { equalTypes } from '../equal.ts';
import { expectedMatch, type Matching } from '../matching.ts';
import { MatchNotes } from '../notes.ts';
import { type Settling, type SettlingOf, type SettlingView, settleAll } from '../settle.ts';
import {
  abandonedFrom,
  atTopOf,
  fixedByBounds,
  type SystemReading,
  settlingViewOf,
  solvedIn,
  tentativeSubstitution,
} from '../system-reading.ts';
import { type BoundUse, fixedBound, type VariableBounds } from '../variable-bounds.ts';
import type { CallVariables } from '../variables.ts';
import {
  expectedChoiceIn,
  type Fixing,
  fixDefaultsIn,
  fixTowardIn,
  fixVariable,
  guidedThrough,
} from './fixing.ts';
import { boundRulesOf, conversionRulesOf, type SystemOperations } from './rules.ts';
import { Solution } from './solution.ts';
import { settlesOn } from './uses.ts';

/** What a system starts from: one it copies, and whether it notes a use refused (binding.ts). */
interface Starting {
  readonly copying?: ConstraintSystem | undefined;
  readonly notesConflictingUses?: boolean | undefined;
}

export class ConstraintSystem {
  /** Each variable's call: the variables it is one of. */
  readonly #calls = new Map<OpenKey, CallVariables>();
  readonly #fitting: Fitting;
  readonly #store: BoundStore;
  readonly #binding: VariableBinding;
  /** The types given, by variable: written type arguments, and what a receiver gave. */
  readonly #given = new Map<OpenKey, Type>();
  /** What every variable settled to, once the system is solved (`solve`). */
  #solution: Solution | undefined;
  /** The variables a body's locals hold open for their uses (`holdOpen`), as systems copy them. */
  readonly #heldOpen = new Set<OpenKey>();
  /** The variables atop their own construct's result (`yields`), which rule 2 doesn't choose. */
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
  /** What reading the variables needs of this system (../system-reading.ts). */
  readonly reading: SystemReading;
  /** What settling reads of this system. */
  readonly #view: SettlingView;
  /** How choices made now read and fix this system (fixing.ts). */
  readonly #fixing: Fixing;

  /** A system holding no variables yet, but those of `copying`, as they are bound. */
  constructor(fitting: Fitting, { copying, notesConflictingUses = false }: Starting = {}) {
    this.#fitting = fitting;
    this.reading = this.#readingOf();
    this.#view = settlingViewOf(this.reading, this.#atTop);
    this.#fixing = {
      reading: this.reading,
      view: this.#view,
      fixAs: (variable, type, site) =>
        this.#store.addEqual(variable, fixedBound(type, this.#calls.get(variable), site)),
    };
    const ops: SystemOperations = {
      fitting,
      unfolding: this.#unfolding,
      isUnknown: (key) => this.#calls.has(key),
      isOpen: (type) => this.mentionsVariable(type),
      binding: () => this.#binding,
      under: (matching, run) => this.#as(matching, run),
      atomic: (probe) => this.#atomic(probe),
      trial: (probe) => this.#trial(probe),
      constrain: (found, expected) => this.#constrain(found, expected),
      equal: (declared, given) => this.#equal(declared, given),
      meetError: (declared) => this.#meetError(declared, errorType),
      noteNever: (variable) => this.#notes.metNever(variable),
      held: (answer) => this.#notes.held(answer, budgetReadingOf(fitting)),
      holdsFresh: (variable) => this.#store.of(variable).lower.some(({ fresh }) => fresh),
    };
    this.#store = new BoundStore(boundRulesOf(ops));
    this.#notes = new MatchNotes((undo) => this.#store.logged(undo));
    this.#binding = new VariableBinding({
      store: this.#store,
      notes: this.#notes,
      fitting,
      joining: joiningOf(fitting),
      callOf: (variable) => this.#calls.get(variable),
      isHeldOpen: (variable) => this.#heldOpen.has(variable),
      notesConflictingUses,
      tentative: (variables) => tentativeSubstitution(this.reading, variables),
      match: () => this.#matching,
    });
    this.#rules = conversionRulesOf(ops);
    if (copying !== undefined) {
      this.adopt(copying);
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
      this.advise(result, expected);
    }
  }

  /**
   * Bounds `found`, holding variables, by `expected`, which only advises, as an expected type does:
   * where the two disagree, nothing is bounded (bounds.ts).
   */
  advise(found: Type, expected: Type): void {
    this.#as(expectedMatch, () => this.#atomic(() => this.#constrain(found, expected)));
  }

  /** What `variable` is bound by so far. */
  boundsOf(variable: OpenKey): VariableBounds {
    return this.#store.of(variable);
  }

  /** Rule 2 alone for `variable` (settle.ts): what the expected type chooses for it, if anything. */
  expectedChoiceFor(variable: OpenKey, settling: Settling): Type | undefined {
    return expectedChoiceIn(this.#fixing, variable, settling);
  }

  /** Settles `variable` now and takes it as found from here on (fixing.ts `fixVariable`). */
  fix(variable: OpenKey, settlingOf: SettlingOf, site?: Matching['site']): void {
    fixVariable(this.#fixing, variable, settlingOf, { site });
  }

  /** Fixes what only a default decides of `types` to it (fixing.ts); whether it fixed any. */
  fixDefaults(types: readonly Type[], settlingOf: SettlingOf): boolean {
    return fixDefaultsIn(this.#fixing, types, settlingOf);
  }

  /** Fixes what the placeholders `waiting` wait on (fixing.ts); whether anything was. */
  fixToward(waiting: readonly Type[], settlingOf: SettlingOf): boolean {
    return fixTowardIn(this.#fixing, waiting, settlingOf);
  }

  /** `type` with what is fixed in place, the expected type's choice guiding the rest (fixing.ts). */
  guidedIn(type: Type, settlingOf: SettlingOf): Type {
    return guidedThrough(this.#fixing, type, settlingOf);
  }

  /** What `variable` is taken as found as, given or fixed (../system-reading.ts). */
  fixedOf(variable: OpenKey): Type | undefined {
    // Met again while its own is found, a variable is on a cycle of equalities: none is fixed.
    const fixed = () => fixedByBounds(variable, this.reading);
    return this.#fixed.get(this.#changes + this.#store.revision, variable, fixed, undefined);
  }

  /** `variables` settled, one left out can't be inferred; once the system is solved, as it is. */
  settle(variables: readonly OpenKey[], settling: Settling): ReadonlyMap<OpenKey, Type> {
    return (
      this.#solution?.among(variables) ?? settleAll(variables, this.#given, this.#view, settling)
    );
  }

  /**
   * Settles every variable together, each as `settlingOf` says its call's (design.md §4), but those
   * of `open`, which stand for themselves: a body's open locals', which only their uses settle
   * (Rule 3; solution.ts).
   */
  solve(settlingOf: SettlingOf, open: ReadonlySet<OpenKey> = new Set()): void {
    const settling = { given: this.#given, view: this.#view, settlingOf };
    // A local's variable that refused a use is that use's error, settling to nothing (Rule 3).
    const refused = this.#notes.refusedUses;
    const settles = [...this.#calls.keys()].filter((variable) => !refused.has(variable));
    this.#solution = new Solution(settles, settling, open);
  }

  /** The variables solving couldn't settle (`solve`), neither left open nor settled. */
  get unsettled(): readonly OpenKey[] {
    return this.#solution?.unsettledOf(this.#calls.keys()) ?? [...this.#calls.keys()];
  }

  /** Whether `uses` agree as bounds of `variable` and settle it (uses.ts). */
  settlesOn(variable: OpenKey, uses: readonly BoundUse[], settling: Settling): boolean {
    return settlesOn({ store: this.#store, view: this.#view }, variable, uses, settling);
  }

  /** The variables solving left open (`solve`), which stand for themselves. */
  get open(): ReadonlySet<OpenKey> {
    return this.#solution?.open ?? new Set();
  }

  /**
   * Hands `base`, the system this one began as a copy of, what it learned of `base`'s variables and
   * of those of its own it leaves `open` (Rule 3), which `base` then holds open: their bounds and
   * relations, the types given them and the notes made, each with what this system solved in place;
   * the rest stays its own. Bounds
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
    const held = new Set(base.#calls.keys());
    for (const variable of held) {
      const given = this.#given.get(variable);
      if (given !== undefined && !base.#given.has(variable)) {
        base.give(variable, this.solved(given));
      }
      this.#store.handTo(base.#store, variable, held, (type) => this.solved(type));
    }
    base.#notes.adopt(this.#notes);
    base.holdOpen(open);
  }

  /** `type` with every variable as solved, the error type for one that couldn't be (`solve`). */
  solved(type: Type): Type {
    return this.#solution?.solved(type, this.reading) ?? solvedIn(type, undefined, this.reading);
  }

  /** What matching noted of the variables beside their bounds (../notes.ts). */
  get notes(): Pick<MatchNotes, 'conflicts' | 'severalMembers' | 'waits'> {
    return this.#notes;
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
      refusedOf: (variable) => this.#notes.refusedUses.get(variable) ?? [],
      variables: () => this.#calls.keys(),
    };
  }

  /** Notes `variables` as a body's locals hold them open for their uses (proposal 21, Rule 3). */
  holdOpen(variables: Iterable<OpenKey>): void {
    for (const variable of variables) {
      this.#heldOpen.add(variable);
    }
  }

  /** Takes on `other`'s variables, the types given them, their bounds, and the notes made. */
  adopt(other: ConstraintSystem): void {
    this.holdOpen(other.#heldOpen);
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
    return this.#notes.held(
      equalTypes(declared, given, {
        fitting: this.#fitting,
        unfolding: this.#unfolding,
        isUnknown: (key) => this.#calls.has(key),
        bind: (parameter, type) => this.#binding.equal(parameter, type),
        meetError: (inDeclared) => this.#meetError(inDeclared, errorType),
      }),
      budgetReadingOf(this.#fitting),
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
