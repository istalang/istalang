/**
 * Inferring type arguments (§8.1): each type parameter a call or literal leaves to inference is a
 * variable of its own (variables.ts), so a generic function's own call inside its body tells its
 * variables from its rigid parameters, and matching the types it is given against the types its
 * declaration takes bounds them (system/bounding/bounds/index.ts), which settling then decides
 * (settling/settle.ts). This class speaks in the parameters' names; the system of variables it
 * speaks for is system/index.ts.
 *
 * - A given type fits a declared one as any value fits (types/fitting/fit/): exactly, converted, or
 *   into a union, a type built of others part by part as its variance says. Where a variable
 *   stands, what fits there bounds it: a type it is given is a lower bound, a type where it gives
 *   (a function type's parameter) an upper bound, and a type where it must be the very type
 *   (invariant, `&`, a spread's items, a pack, a witness) an equality. A union given where its
 *   members may go apart puts each into its place, and one with variables puts each member, so
 *   `V?` expected to be a `Json` bounds `V` by `Json`.
 * - The expected type bounds the call's result likewise, but only advises
 *   (system/bounding/bounds/index.ts); rule 2 knows which variables stand at the result's top
 *   (`expect`), and chooses among what consumes the call's value: an expected type, or an enclosing
 *   call's parameter (`Matching`).
 * - A type argument written is taken as given: what is matched has it in place before matching, so
 *   `f<Int?>(o)` for `fn f<T>(x: T?)` matches `Int?` against `Int?`. A method's receiver gives its
 *   variables the same way, as Swift and Rust bind a method's `Self` (`matchReceiver`): matched
 *   exactly at every position, then given, so `xs.includes(none)` for an `Array<Int>` is a
 *   mismatch, never a reason to widen what `xs` is.
 * - A literal written as an argument gives a variable its literal type, fresh
 *   (settling/fillings.ts), as it is where its parameter expects a literal of its base
 *   (`literalType`), else as its base.
 * - A pack binds only what can stand for one, a tuple, `Unit` or a pack; a member parameter (`T in
 *   U`) only a type of one member of `U`, a literal of a member's base as that base, a value of
 *   several members noted as such (`severalMembers`), for the caller to narrow.
 * - The error type fits anything and bounds nothing while matching, so one mistake is reported
 *   once: a variable it met and nothing else bounds settles to it. `Never` bounds nothing either; a
 *   variable only it met where a type is given settles to `Never`.
 * - Matching probes: a failed match leaves no bound behind (`BoundStore.rollback`). Bounds that
 *   disagree make a conflict, noted for the variable, which then can't be inferred.
 * - What is settled (`settledIn`) is apart from what is found so far (`substitution`): a type
 *   parameter bounded only loosely may still grow, so what waits on it (a postponed argument, an
 *   argument the chosen function decides) reads it as open.
 */

import type { NodeOf } from '../../../syntax/tree/node.ts';
import { unionStoodFor } from '../conditions/reading/open-bounds.ts';
import type { Admits } from '../fitting/expected/member-taken.ts';
import type { Fitting } from '../fitting/fit/index.ts';
import type { WrittenProducer } from '../fitting/producer.ts';
import { literalTypeWhileInferring } from '../parts/literal-types.ts';
import { noSubstitution, type Substitution, substitute } from '../parts/substitution.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import type { LiteralValue, OpenKey, Type } from '../type/index.ts';
import type { InferenceSite, Matching, Written } from './matching.ts';
import { type Settling, type SettlingOf, settlesFreely } from './settling/settle.ts';
import {
  type FixingAt,
  fixDefaultsIn,
  fixJointlyIn,
  fixTowardIn,
  fixVariable,
  guidedThrough,
  type JointFixing,
  type JointlyLeft,
} from './system/fixing.ts';
import { ConstraintSystem } from './system/index.ts';
import { openIn, type SystemReading, tentativeOf } from './system-reading.ts';
import { type BoundUse, hasBounds } from './variable-bounds.ts';
import { CallVariables, unsited } from './variables.ts';

/** One equality contributing evidence to the current candidate's argument checks. */
export type ExactMatch = (declared: Type, given: Type) => boolean;

/** A call or literal inferring, with how its type parameters settle where it stands. */
interface InferringCall {
  readonly inference: Inference;
  readonly settling: Settling;
}

export class Inference {
  readonly #variables: CallVariables;
  readonly #fitting: Fitting;
  #system: ConstraintSystem;
  /** Whether the match being made is a receiver's, which matches as an argument's does otherwise. */
  #isReceiver = false;

  /**
   * `written` gives the type arguments written for some of `parameters`, taken as given (§8.1).
   * Each parameter is inferred as a variable of its own (variables.ts), in a system of its own, a
   * copy of `at.copying`'s where given.
   */
  constructor(
    parameters: Iterable<OpenKey>,
    fitting: Fitting,
    written?: Substitution,
    at: InferenceSite = {},
  ) {
    this.#variables = new CallVariables(parameters, fitting, at.site ?? unsited);
    this.#fitting = fitting;
    const copying = at.copying === undefined ? undefined : at.copying.#system;
    this.#system = new ConstraintSystem(fitting, { ...at, copying });
    this.#system.add(this.#variables, written ?? noSubstitution);
  }

  /**
   * A system lent to a scope opened while this one is open: a copy of this one's, owning its
   * variables until it hands them back, so this one takes no bound meanwhile, noting a use a body's
   * local refuses as this one does (wiring/body/scopes/constraint-scope/index.ts).
   */
  lent(): Inference {
    return new Inference([], this.#fitting, undefined, { copying: this, lent: true });
  }

  /**
   * Moves this inference into `scope`'s system, which takes on everything matching found in its
   * own: a chosen candidate's, whose system started as a copy of the scope's
   * (wiring/body/scopes/constraint-scope/index.ts).
   */
  commitTo(scope: Inference): void {
    if (scope.#system !== this.#system) {
      scope.#system.adopt(this.#system);
      this.#system = scope.#system;
    }
  }

  /**
   * Matches a value of `given` where `declared` is taken, bounding what it can, the bounds made by
   * the use at `site` where it isn't the call's own; whether it fits.
   */
  match(declared: Type, given: Type, site?: NodeOf<string>): boolean {
    return this.#system.match(this.open(declared), given, this.#matching(undefined, site));
  }

  /** Written literals and exact numbers keep their producer evidence on a candidate's lower bounds. */
  matchArgument(declared: Type, { type, literal, numeric }: WrittenProducer): boolean {
    const given = literal === undefined ? type : this.literalType(literal.value, declared);
    const match = this.#matching(literal === undefined ? undefined : { kind: 'literal', literal });
    return this.#system.match(this.open(declared), given, { ...match, numeric });
  }

  /**
   * Matches a struct literal of items where `declared` is taken, as its `anonymousStruct`, which
   * may build a struct a variable settles to, as a literal where a struct is expected builds it
   * (§5.2).
   */
  matchAnonymousStruct(declared: Type, anonymousStruct: Type): boolean {
    return this.#system.match(
      this.open(declared),
      anonymousStruct,
      this.#matching({ kind: 'anonymousStruct' }),
    );
  }

  /**
   * Matches an item of a collection literal whose items agree on no one type, bounding only the
   * variable `declared` is, never one related to it (design.md §4).
   */
  matchApart(declared: Type, given: Type): boolean {
    return this.#system.match(this.open(declared), given, this.#matching({ kind: 'apart' }));
  }

  /** Matches `declared` against a type `given` must be exactly, as a reference or a spread's. */
  matchExactly(declared: Type, given: Type): boolean {
    return this.#system.matchExactly(this.open(declared), given, this.#matching());
  }

  /** Reads all evidence a tentative equality produces, then restores the prior bounds. */
  withTentativeEquality<Result>(declared: Type, given: Type, read: () => Result): Result {
    return this.collectEqualities((equal) => {
      equal(declared, given);
      return read();
    });
  }

  /** Collects related equalities in one attempt. Only an accepted candidate commits the bounds. */
  collectEqualities<Result>(
    read: (equal: ExactMatch) => Result,
    accepted?: (result: Result) => boolean,
  ): Result {
    return this.#system.collectEqualities(
      (equal) => read((declared, given) => equal(this.open(declared), given, this.#matching())),
      accepted,
    );
  }

  /**
   * Matches a method's `self`, fixing the variables it meets. A reference or an exact argument
   * (such as the signature demanded of a named function) also requires the whole type to agree.
   */
  matchReceiver(
    declared: Type,
    given: Type,
    exactType: boolean,
    matchExact: ExactMatch = (one, other) => this.matchExactly(one, other),
  ): boolean {
    this.#isReceiver = true;
    try {
      const matched = exactType ? matchExact(declared, given) : this.match(declared, given);
      if (matched) {
        for (const parameter of openKeysIn(declared)) {
          const variable = this.#variables.variableOf(parameter);
          const equal = variable === undefined ? undefined : this.#system.boundsOf(variable).equal;
          if (variable !== undefined && equal !== undefined) {
            this.#system.give(variable, equal.type);
          }
        }
      }
      return matched;
    } finally {
      this.#isReceiver = false;
    }
  }

  /**
   * Notes the call's `result`, so its variables at the top of it stand there (settling/settle.ts
   * rule 2), and bounds it by the type it is `expected` to give, which only advises: where the two
   * disagree, nothing is bounded (system/bounding/bounds/index.ts).
   */
  expect(result: Type, expected: Type | undefined): void {
    this.#system.yields(this.open(result), expected);
  }

  /** Gives the error type where `type`, open in this system, goes: every variable it reaches. */
  abandon(type: Type): void {
    this.#system.abandon(this.open(type));
  }

  /** `declared` as it stands open: the types given in place, and each parameter left its variable. */
  open(declared: Type): Type {
    return this.#variables.freshened(declared, this.#givenTypes());
  }

  /** Whether `type`, as it stands open, mentions a variable this inference's system holds. */
  mentionsVariables(type: Type): boolean {
    return this.#system.mentionsVariable(type);
  }

  /**
   * The system's state, which system-reading.ts reads open types against (`tentativeIn`,
   * `fixedIn`, `expectationIn`, …). Read it afresh at each use: `commitTo` moves to another system.
   */
  get reading(): SystemReading {
    return this.#system.reading;
  }

  /** Whether `parameter` is one this inference is finding. */
  isUnknown(parameter: OpenKey): boolean {
    return this.#variables.variableOf(parameter) !== undefined;
  }

  /** The type found for `parameter` so far: given, equal, or what its bounds tell (`tentative`). */
  boundOf(parameter: OpenKey): Type | undefined {
    const variable = this.#variables.variableOf(parameter);
    const given = variable === undefined ? undefined : this.#system.givenOf(variable);
    if (given !== undefined || variable === undefined) {
      return given;
    }
    const found = tentativeOf(variable, this.#system.reading);
    return found === undefined ? undefined : this.#variables.restored(found);
  }

  /**
   * `type` with what is settled, and for the rest the expected type's choice where settling rule 2
   * would take it (settling/settle.ts), else the variable: what a postponed argument's result is
   * expected to be, open in the system's variables, so what checks against it joins this system.
   */
  guided(type: Type, settling: Settling): Type {
    const settled = this.settledIn(type);
    const guide = new Map<OpenKey, Type>();
    for (const parameter of openKeysIn(settled)) {
      const variable = this.#variables.variableOf(parameter);
      const open = this.#variables.typeOf(parameter);
      const choice =
        variable === undefined
          ? undefined
          : this.#system.expectedChoiceFor(variable, this.#variables.settlingFor(settling));
      const guiding = choice ?? open;
      if (guiding !== undefined) {
        guide.set(parameter, guiding);
      }
    }
    return substitute(settled, guide, this.#fitting);
  }

  /**
   * How each variable of `calls`' inferences settles, as the call it stands for settles its
   * parameter; any other freely.
   */
  static settlingsOf(calls: readonly InferringCall[]): SettlingOf {
    const settlings = new Map<OpenKey, Settling>();
    for (const { inference, settling } of calls) {
      const forVariables = inference.#variables.settlingFor(settling);
      for (const variable of inference.#variables.variables) {
        settlings.set(variable, forVariables);
      }
    }
    return (variable) => settlings.get(variable) ?? settlesFreely;
  }

  /**
   * Settles every variable of this inference's system at once, each as the call of `calls` it
   * stands for settles it (design.md §4), but those of `open`, each read as itself
   * (`ConstraintSystem.solve`); each call then settles to what this chose (`settle`).
   */
  solveJointly(settlingOf: SettlingOf, open?: ReadonlySet<OpenKey>): void {
    this.#system.solve(settlingOf, open);
  }

  /**
   * Hands `base`, whose system this one's began as a copy of (`copying`), what it learned of
   * its variables and the `open` ones, as solved by default or as `mapped` supplies them.
   */
  handBackTo(base: Inference, open: ReadonlySet<OpenKey>, mapped?: (type: Type) => Type): void {
    this.#system.handBack(base.#system, open, mapped);
  }

  /** Whether `uses`, as bounds of `parameter`, agree and settle it as `settling` says. */
  settlesOn(parameter: OpenKey, uses: readonly BoundUse[], settling: Settling): boolean {
    const variable = this.#variables.variableOf(parameter);
    const own = this.#variables.settlingFor(settling);
    return variable !== undefined && this.#system.settlesOn(variable, uses, own);
  }

  /** Whether this inference's system is solved (`solveJointly`). */
  get isSolved(): boolean {
    return this.#system.isSolved;
  }

  /** The variables solving couldn't settle. */
  unsettled(): readonly OpenKey[] {
    return this.#system.unsettled;
  }

  /**
   * Fixes what the placeholders `waiting`, open, wait on, as `settlingOf` says (system/fixing.ts
   * `fixTowardIn`).
   */
  fixToward(waiting: readonly Type[], settlingOf: SettlingOf): boolean {
    return fixTowardIn(this.#system.fixing, waiting, settlingOf);
  }

  /** Lets the variable `open` is, a placeholder (i2-scope.md §3), stand where `admits` says. */
  admitOpen(open: Type, admits: Admits): void {
    if (open.kind === 'variable' && this.#system.mentionsVariable(open)) {
      this.#system.admit(open.variable, admits);
    }
  }

  /**
   * Takes the variable `open` is as `type` from here on, as a placeholder is once its expression
   * is checked; what is related to it is bounded by `type` as a value of it bounds it.
   */
  settleAs(open: Type, type: Type): void {
    if (open.kind === 'variable' && this.#system.mentionsVariable(open)) {
      this.#system.match(open, type, this.#matching());
      this.#system.give(open.variable, type);
    }
  }

  /**
   * Fixes what only a default decides of `types`, open, to it, as `settlingOf` says
   * (system/fixing.ts `fixDefaultsIn`).
   */
  fixDefaults(types: readonly Type[], settlingOf: SettlingOf): boolean {
    return fixDefaultsIn(this.#system.fixing, types, settlingOf);
  }

  /**
   * Whether every variable `type`, open, mentions is bounded already, so settling it needs no
   * default: what a call's arguments gave it, not what may still reach it.
   */
  isBoundedIn(type: Type): boolean {
    return [...openIn(type, this.#system.reading)].every((variable) =>
      hasBounds(this.#system.boundsOf(variable)),
    );
  }

  /**
   * Settles and fixes each variable `type`, open, mentions, as `settlingOf` says
   * (settling/settle.ts), at `site` if given; one another system settles stands for itself.
   */
  fixIn(type: Type, settlingOf: SettlingOf, at: FixingAt = {}): void {
    for (const variable of openIn(type, this.#system.reading)) {
      fixVariable(this.#system.fixing, variable, settlingOf, at);
    }
  }

  /**
   * Fixes what `type`, open, needs settled to what solving every variable together gives it, as
   * `settlingOf` says (system/fixing.ts `fixJointlyIn`), at `site` if given, or only its heads
   * (`headsOnly`); what `standing` holds and `type` doesn't need stays open, another system's to
   * settle. The trial solve, a probe,
   * runs through `probing`, so what it asks commits nothing. What it leaves open is returned, and
   * which of it solving couldn't settle.
   */
  fixJointly(
    type: Type,
    settlingOf: SettlingOf,
    at: FixingAt,
    { standing, probing }: JointFixing,
  ): JointlyLeft {
    const solving = (settled: ReadonlySet<OpenKey>, held: ReadonlySet<OpenKey>) => {
      const trial = new Inference([], this.#fitting, undefined, { copying: this });
      const open = new Set([...standing, ...held].filter((each) => !settled.has(each)));
      probing(() => trial.solveJointly(settlingOf, open));
      return { solved: (each: Type) => trial.solved(each), unsettled: new Set(trial.unsettled()) };
    };
    return fixJointlyIn(this.#system.fixing, type, solving, at);
  }

  /**
   * `type`, open, with what is taken as found in place, and for the rest the expected type's
   * choice where settling's rule 2 would take it (settling/settle.ts), else the variable itself.
   */
  guidedIn(type: Type, settlingOf: SettlingOf): Type {
    return guidedThrough(this.#system.fixing, type, settlingOf);
  }

  /** `type`, as it stands open, with what the system solved (`solveJointly`). */
  solved(type: Type): Type {
    return this.#system.solved(type);
  }

  /** `parameters` settled; one left out can't be inferred (settling/settle.ts). */
  settle(parameters: readonly OpenKey[], settling: Settling): ReadonlyMap<OpenKey, Type> {
    const variables = parameters.flatMap(
      (parameter) => this.#variables.variableOf(parameter) ?? [],
    );
    const settled = this.#system.settle(variables, this.#variables.settlingFor(settling));
    return this.#variables.byParameter(settled, (type) =>
      this.#variables.restored(type, this.#system.open),
    );
  }

  /** The parameters whose bounds disagreed. */
  get conflicts(): ReadonlySet<OpenKey> {
    return this.#variables.parametersOf(this.#system.notes.conflicts);
  }

  /** The member parameters given a value of several members of their union, by what was given. */
  get severalMembers(): ReadonlyMap<OpenKey, Type> {
    return this.#variables.byParameter(this.#system.notes.severalMembers);
  }

  /** The upper bound settling's rule 4 chose for each parameter it settled so (`solveJointly`). */
  get upperChoices() {
    return this.#variables.byParameter(this.#system.upperChoices);
  }

  /**
   * How many relations matching took as not yet decided (Rule 2), each fitted again once the
   * variables settle: a match that raised it fits only maybe.
   */
  get waits(): number {
    return this.#system.notes.waits;
  }

  /** The type a literal of `value` has where `declared` is expected (`literalTypeWhileInferring`). */
  literalType(value: LiteralValue, declared: Type): Type {
    const asFound = (type: Type) => this.substituted(type);
    return literalTypeWhileInferring(value, asFound(declared), asFound, this.#fitting);
  }

  /**
   * What the system solved each parameter to, by parameter, the error type for one it couldn't
   * (`solveJointly`): a literal's type arguments where completing it failed.
   */
  solution(): Substitution {
    return this.#found((parameter) => {
      const open = this.#variables.typeOf(parameter);
      return open === undefined
        ? undefined
        : this.#variables.restored(this.#system.solved(open), this.#system.open);
    });
  }

  /** What has been found so far for the parameters, as a substitution. */
  substitution(): Substitution {
    return this.#found((parameter) => this.boundOf(parameter));
  }

  /** `declared` with what has been `found`, so far unless given, substituted. */
  substituted(declared: Type, found = this.substitution()): Type {
    return substitute(declared, found, this.#fitting);
  }

  /**
   * The union a member parameter `declared` stands for (`T in U`, §8.1), with what this inference
   * found substituted: `keyof(R)` as `keyof(Balance)` once `R` is; undefined for any other type.
   */
  unionStoodForNow(declared: Type): Type | undefined {
    const union = unionStoodFor(declared, this.#fitting);
    return union === undefined ? undefined : this.substituted(union);
  }

  /**
   * `declared` with only what is settled substituted: the types given and those fixed (`fix`), a
   * parameter still bounded loosely left as it is.
   */
  settledIn(declared: Type): Type {
    const settled = this.#found((_parameter, variable) => {
      const fixed = this.#system.fixedOf(variable);
      return fixed === undefined ? undefined : this.#variables.restored(fixed);
    });
    return substitute(declared, settled, this.#fitting);
  }

  /** The types given, then for each parameter left what `read` finds for it (`CallVariables`). */
  #found(read: (parameter: OpenKey, variable: OpenKey) => Type | undefined): Map<OpenKey, Type> {
    return this.#variables.found(this.#givenTypes(), this.#system.open, read);
  }

  /** The match this inference makes now, its given type as `written` reads it. */
  #matching(written?: Written, site = this.#variables.site): Matching {
    return { source: 'match', isReceiver: this.#isReceiver, by: this.#variables, written, site };
  }

  /** The types given, by parameter. */
  #givenTypes(): Map<OpenKey, Type> {
    return this.#variables.givenIn((variable) => this.#system.givenOf(variable));
  }
}
