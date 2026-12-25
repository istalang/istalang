/**
 * The inference of the calls and literals of one constraint scope (design.md §4,
 * wiring/body/scopes/constraint-scope/index.ts), as one system of their variables
 * (../variables.ts): the bounds matching gives them (bounding/bounds/index.ts, relating/relate.ts,
 * relating/equal.ts), the types given some outright, the notes a failed or partial match leaves,
 * and settling them (../settling/settle.ts). Inference (../infer.ts) speaks for one call in its
 * parameters' names; this class meets only the variables standing for them.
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

import { RevisionMemo } from '../../../../../foundation/structures/memo/revision-memo.ts';
import type { NumericSource } from '../../../../syntax/expressions/literals/numbers.ts';
import type { Admits } from '../../fitting/expected/member-taken.ts';
import { type ConversionRules, type Fitting, matchConversion } from '../../fitting/fit/index.ts';
import { joiningOf } from '../../fitting/join.ts';
import { UnfoldingPairs } from '../../identity/unfolding-pairs.ts';
import type { Substitution } from '../../parts/substitution.ts';
import { mentionsAnyOf, openKeysIn } from '../../parts/type-parts.ts';
import { budgetReadingOf } from '../../type/answers.ts';
import type { OpenKey, Type } from '../../type/index.ts';
import { errorType, isPrimitive } from '../../type/primitives.ts';
import { expectedMatch, type Matching } from '../matching.ts';
import { callConditionsOf } from '../settling/condition-bounds.ts';
import {
  type Settling,
  type SettlingOf,
  type SettlingView,
  settleAll,
  type UpperChoice,
} from '../settling/settle.ts';
import { type SystemReading, settlingViewOf } from '../system-reading.ts';
import {
  type BoundUse,
  fixedBound,
  freshLiteralsIn,
  type VariableBounds,
} from '../variable-bounds.ts';
import type { CallVariables } from '../variables.ts';
import { advisedApart } from './advised-apart.ts';
import { VariableBinding } from './bounding/binding.ts';
import { BoundStore } from './bounding/bounds/index.ts';
import { MatchNotes } from './bounding/notes.ts';
import { expectedChoiceIn, type Fixing } from './fixing.ts';
import {
  abandonedFrom,
  atTopOf,
  fixedByBounds,
  solvedIn,
  tentativeSubstitution,
} from './reading.ts';
import { boundRulesOf, conversionRulesOf, equalityOf, type SystemOperations } from './rules.ts';
import { Solution } from './solution.ts';
import { settlesOn } from './uses.ts';
import { VariableTable } from './variable-table.ts';

/**
 * What a system starts from: one it copies, lent to it where it owns those variables until it hands
 * them back (`handBack`), and whether it notes a use refused (binding.ts), as one lent does.
 */
interface Starting {
  readonly copying?: ConstraintSystem | undefined;
  readonly lent?: boolean | undefined;
  readonly notesConflictingUses?: boolean | undefined;
}

export class ConstraintSystem {
  /** The variables, their calls, the types given and how they stand (variable-table.ts). */
  readonly #variables = new VariableTable();
  readonly #store: BoundStore;
  readonly #binding: VariableBinding;
  /** What every variable settled to, once the system is solved (`solve`). */
  #solution: Solution | undefined;
  readonly #notes: MatchNotes;
  readonly #equal: SystemOperations['equal'];
  #matching: Matching = { source: 'match', isReceiver: false, by: undefined, written: undefined };
  readonly #rules: ConversionRules;
  readonly #fixed = new RevisionMemo<OpenKey, Type | undefined>();
  /** What reading the variables needs of this system (../system-reading.ts). */
  readonly reading: SystemReading;
  /** What settling reads of this system. */
  readonly #view: SettlingView;
  /** How choices made now read and fix this system (fixing.ts), which its inference runs. */
  readonly fixing: Fixing;

  /** Whether a use a body's local refuses is noted rather than failing (binding.ts). */
  readonly notesConflictingUses: boolean;
  /** The system lent to this one (`Starting.lent`), until this one hands back to it. */
  #lender: ConstraintSystem | undefined;

  /** A system holding no variables yet, but those of `copying`, as they are bound. */
  constructor(fitting: Fitting, { copying, lent = false, ...starting }: Starting = {}) {
    this.notesConflictingUses = (lent ? copying : starting)?.notesConflictingUses === true;
    this.reading = this.#readingOf(fitting);
    this.#view = settlingViewOf(this.reading, this.#variables.atTop);
    this.fixing = {
      reading: this.reading,
      view: this.#view,
      fixAs: (variable, type, site) =>
        this.#store.add(variable, {
          role: 'equal',
          bound: fixedBound(type, this.#variables.callOf(variable), site),
        }),
    };
    const ops: SystemOperations = {
      fitting,
      unfolding: new UnfoldingPairs(),
      isUnknown: (key) => this.#variables.has(key),
      isOpen: (type) => this.mentionsVariable(type),
      binding: () => this.#binding,
      under: (matching, run) => this.#as(matching, run),
      atomic: (probe) => this.#atomic(probe),
      trial: (probe) => this.#probe(probe),
      constrain: (found, expected) => this.#constrain(found, expected),
      equal: (declared, given) => this.#equal(declared, given),
      meetError: (declared) => this.#meetError(declared, errorType),
      noteNever: (variable) => this.#binding.metNever(variable),
      held: (answer) => this.#notes.held(answer, budgetReadingOf(fitting)),
      freshLiteralsOf: (variable) => freshLiteralsIn(this.#store.of(variable)),
      matchedAgainst: (variable) => {
        const call = this.#variables.callOf(variable);
        return call === undefined
          ? []
          : (callConditionsOf(call, fitting).matched.get(variable) ?? []);
      },
    };
    this.#equal = equalityOf(ops);
    this.#store = new BoundStore(boundRulesOf(ops));
    this.#notes = new MatchNotes((undo) => this.#store.logged(undo));
    this.#binding = new VariableBinding({
      store: this.#store,
      notes: this.#notes,
      fitting,
      joining: joiningOf(fitting),
      callOf: (variable) => this.#variables.callOf(variable),
      isHeldOpen: (variable) => this.#variables.isHeldOpen(variable),
      notesConflictingUses: this.notesConflictingUses,
      tentative: (variables) => tentativeSubstitution(this.reading, variables),
      match: () => this.#matching,
    });
    this.#rules = conversionRulesOf(ops);
    if (copying !== undefined) {
      this.adopt(copying);
      if (lent) {
        this.#lender = copying;
        this.#variables.borrowAll();
        copying.#store.lend();
      }
    }
  }

  /**
   * Adds a call's `variables`, those standing for its parameters `given` taken as given, related as
   * their conditions relate them, each value of a subject matched against what they match it
   * against (../settling/condition-bounds.ts).
   */
  add(variables: CallVariables, given: Substitution): void {
    this.#variables.add(variables, given);
    for (const [lower, upper] of callConditionsOf(variables, this.reading.fitting).relations) {
      this.#store.relate(lower, upper, 'related');
    }
  }

  /** Takes `type` as given for `variable` from here on, as a method's receiver gives it. */
  give(variable: OpenKey, type: Type): void {
    this.#variables.give(variable, type);
  }

  /** Lets `variable` stand only under what `admits` takes, as a placeholder does. */
  admit(variable: OpenKey, admits: Admits): void {
    this.#store.admit(variable, admits);
  }

  /** The type given for `variable`, if any. */
  givenOf(variable: OpenKey): Type | undefined {
    return this.#variables.given.get(variable);
  }

  /**
   * Matches a value of `given` where `declared`, holding variables, is taken, as `matching` says;
   * whether it fits.
   */
  match(declared: Type, given: Type, matching: Matching): boolean {
    return this.#as(matching, () => {
      this.#meetError(declared, given);
      if (
        isPrimitive(given, 'Never') &&
        declared.kind === 'variable' &&
        this.#variables.has(declared.variable)
      ) {
        this.#binding.metNever(declared.variable);
      }
      return this.#notes.made(() => this.#constrain(given, declared, matching.numeric));
    });
  }

  /** A rejected probe retains the reason its bounds conflicted for overload diagnostics. */
  matchExactly(declared: Type, given: Type, matching: Matching): boolean {
    return this.#as(matching, () =>
      this.#notes.made(() => this.#atomic(() => this.#equal(declared, given))),
    );
  }

  /** One candidate can use partial equalities to explain a rejection, isolated by its outer probe. */
  collectEqualities<Result>(
    read: (equal: (declared: Type, given: Type, matching: Matching) => boolean) => Result,
    accepted?: (result: Result) => boolean,
  ): Result {
    return this.#probe(
      () =>
        read((declared, given, matching) =>
          this.#as(matching, () => this.#notes.made(() => this.#equal(declared, given))),
        ),
      accepted,
    );
  }

  /**
   * Notes `result`, a construct's, holding its variables: those at its top; and bounds
   * it by the type it is `expected` to give, if any, which only advises: where the two disagree,
   * nothing is bounded, but apart at each type argument of a result of the declaration expected
   * (`advisedApart`). Expected to be of the error type, its cause reported, it is given the error
   * type, so what only the expectation would have bounded settles to it, reporting nothing more.
   */
  yields(result: Type, expected: Type | undefined): void {
    this.#variables.yieldsAtTop(atTopOf(result, this.reading));
    if (expected?.kind === 'error') {
      this.abandon(result);
    } else if (expected !== undefined) {
      this.#as(expectedMatch, () => {
        if (!this.#constrain(result, expected)) {
          for (const [apart, asked] of advisedApart(result, expected)) {
            this.#constrain(apart, asked);
          }
        }
      });
    }
  }

  /** What `variable` is bound by so far. */
  boundsOf(variable: OpenKey): VariableBounds {
    return this.#store.of(variable);
  }

  /** Rule 2 alone for `variable` (settle.ts): what the expected type chooses for it, if anything. */
  expectedChoiceFor(variable: OpenKey, settling: Settling): Type | undefined {
    return expectedChoiceIn(this.fixing, variable, settling);
  }

  /** What `variable` is taken as found as, given or fixed (../system-reading.ts). */
  fixedOf(variable: OpenKey): Type | undefined {
    // Met again while its own is found, a variable is on a cycle of equalities: none is fixed.
    const fixed = () => fixedByBounds(variable, this.reading);
    const revision = this.#variables.revision + this.#store.revision;
    return this.#fixed.get(revision, variable, fixed, undefined);
  }

  /** `variables` settled, one left out can't be inferred; once the system is solved, as it is. */
  settle(variables: readonly OpenKey[], settling: Settling): ReadonlyMap<OpenKey, Type> {
    return (
      this.#solution?.among(variables) ??
      settleAll(variables, this.#variables.given, this.#view, settling).settled
    );
  }

  /**
   * Settles every variable together, each as `settlingOf` says its call's (design.md §4), but those
   * of `open`, which stand for themselves: a body's open locals', which only their uses settle
   * (Rule 3; solution.ts).
   */
  solve(settlingOf: SettlingOf, open: ReadonlySet<OpenKey> = new Set()): void {
    const settling = { given: this.#variables.given, view: this.#view, settlingOf };
    // A local's variable that refused a use is that use's error, settling to nothing (Rule 3).
    const refused = this.#notes.refusedUses;
    const settles = [...this.#variables.keys()].filter((variable) => !refused.has(variable));
    this.#solution = new Solution(settles, settling, open);
  }

  /** The upper bound settling's rule 4 chose for each variable it settled so in solving (`solve`). */
  get upperChoices(): ReadonlyMap<OpenKey, UpperChoice> {
    return this.#solution?.upperChoices ?? new Map();
  }

  /** The variables solving couldn't settle (`solve`), neither left open nor settled. */
  get unsettled(): readonly OpenKey[] {
    return this.#solution?.unsettledOf(this.#variables.keys()) ?? [...this.#variables.keys()];
  }

  /** Whether `uses` agree as bounds of `variable` and settle it (uses.ts). */
  settlesOn(variable: OpenKey, uses: readonly BoundUse[], settling: Settling): boolean {
    return settlesOn({ store: this.#store, view: this.#view }, variable, uses, settling);
  }

  /** Whether the system is solved (`solve`). */
  get isSolved(): boolean {
    return this.#solution !== undefined;
  }

  /** The variables solving left open (`solve`), which stand for themselves. */
  get open(): ReadonlySet<OpenKey> {
    return this.#solution?.open ?? new Set();
  }

  /**
   * Hands `base`, the system this one began as a copy of, what it learned of `base`'s variables and
   * of those of its own it leaves `open` (Rule 3), which `base` then holds open: their bounds and
   * relations, the types given them and the notes made, mapped as solved unless the variables stay open in both systems;
   * the rest stays its own. Bounds are added as `base` adds any, so what it learned meanwhile stays.
   */
  handBack(
    base: ConstraintSystem,
    open: ReadonlySet<OpenKey>,
    asSolved = (type: Type) => this.solved(type),
  ): void {
    if (base === this.#lender) {
      base.#store.reclaim();
      this.#lender = undefined;
    }
    const held = this.#variables.handBack(base.#variables, open, asSolved);
    for (const variable of held) {
      if (!this.#store.handTo(base.#store, variable, held, asSolved)) {
        base.#notes.conflict(variable);
      }
    }
    base.#notes.adopt(this.#notes);
  }

  /** `type` with every variable as solved, the error type for one that couldn't be (`solve`). */
  solved(type: Type): Type {
    return this.#solution?.solved(type, this.reading) ?? solvedIn(type, undefined, this.reading);
  }

  /** What matching noted of the variables beside their bounds (bounding/notes.ts). */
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
  #readingOf(fitting: Fitting): SystemReading {
    return {
      fitting,
      isVariable: (key) => this.#variables.has(key),
      callOf: (variable) => this.#variables.callOf(variable),
      givenOf: (variable) => this.#variables.given.get(variable),
      fixedOf: (variable) => this.fixedOf(variable),
      boundsOf: (variable) => this.#store.of(variable),
      relatedOf: (variable) => this.#store.relatedOf(variable),
      rangesOverLiterals: (variable) => this.#binding.rangesOverLiterals(variable),
      join: (variable, lower, upper) => this.#binding.join(variable, lower, upper),
      fallbackOf: (variable) => this.#notes.fallbackOf(variable),
      refusedOf: (variable) => this.#notes.refusedUses.get(variable) ?? [],
      variables: () => this.#variables.keys(),
      settledElsewhere: (variable) => this.#variables.settledElsewhere(variable),
      isBorrowed: (variable) => this.#variables.isBorrowed(variable),
    };
  }

  /** Notes `variables` as a body's locals hold them open for their uses (proposal 21, Rule 3). */
  holdOpen(variables: Iterable<OpenKey>): void {
    this.#variables.holdOpen(variables);
  }

  /** Takes on `other`'s variables, the types given them, their bounds, and the notes made. */
  adopt(other: ConstraintSystem): void {
    this.#variables.adopt(other.#variables);
    this.#store.adopt(other.#store);
    this.#notes.adopt(other.#notes);
  }

  /** Restores every speculative change, including on an exception, unless its result commits it. */
  #probe<Result>(run: () => Result, commit: (result: Result) => boolean = () => false): Result {
    const mark = this.#store.mark();
    let kept = false;
    try {
      const result = run();
      kept = commit(result);
      return result;
    } finally {
      if (!kept) {
        this.#store.rollback(mark);
      }
    }
  }

  /** A successful relation commits the bounds it found. */
  #atomic(probe: () => boolean): boolean {
    return this.#probe(probe, (held) => held);
  }

  /** Whether a value of `found` fits `expected`, bounding the variables either mentions. */
  #constrain(found: Type, expected: Type, numeric?: NumericSource): boolean {
    return this.#atomic(
      () => matchConversion({ type: found, numeric }, expected, this.#rules) !== undefined,
    );
  }

  /** Notes the variables `declared` mentions when `given` is the error type. */
  #meetError(declared: Type, given: Type): void {
    const met = given.kind === 'error' ? openKeysIn(declared) : [];
    for (const key of met.filter((each) => this.#variables.has(each))) {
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
    return mentionsAnyOf(type, this.#variables);
  }
}
