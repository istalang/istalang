/**
 * Inferring type arguments (§8.1): each type parameter a call or literal leaves to inference is a
 * variable of its own (variables.ts), so a generic function's own call inside its body tells its
 * variables from its rigid parameters, and matching the types it is given against the types its
 * declaration takes bounds them (bounds.ts), which settling then decides (settle.ts). This class
 * speaks in the parameters' names; the system of variables it speaks for is system/index.ts.
 *
 * - A given type fits a declared one as any value fits (types/fitting/fit/): exactly, converted, or
 *   into a union, a type built of others part by part as its variance says. Where a variable
 *   stands, what fits there bounds it: a type it is given is a lower bound, a type where it gives
 *   (a function type's parameter) an upper bound, and a type where it must be the very type
 *   (invariant, `&`, a spread's items, a pack, a witness) an equality. A union given where its
 *   members may go apart puts each into its place, and one with variables puts each member, so
 *   `V?` expected to be a `Json` bounds `V` by `Json`.
 * - The expected type bounds the call's result likewise, but only advises (bounds.ts); rule 2
 *   knows which variables stand at the result's top (`expect`), and chooses among what consumes
 *   the call's value: an expected type, or an enclosing call's parameter (`Matching`).
 * - A type argument written is taken as given: what is matched has it in place before matching, so
 *   `f<Int?>(o)` for `fn f<T>(x: T?)` matches `Int?` against `Int?`. A method's receiver gives its
 *   variables the same way, as Swift and Rust bind a method's `Self` (`matchReceiver`): matched
 *   exactly at every position, then given, so `xs.includes(none)` for an `Array<Int>` is a
 *   mismatch, never a reason to widen what `xs` is.
 * - A literal written as an argument gives its literal type, fresh, unless its parameter expects a
 *   literal of its base, which it then is (`literalType`).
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
import type { Admits } from '../fitting/expected.ts';
import type { Fitting } from '../fitting/fit/index.ts';
import { literalTypeWhileInferring } from '../parts/literal-types.ts';
import { noSubstitution, type Substitution, substitute } from '../parts/substitution.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import type { LiteralType, LiteralValue, OpenKey, Type } from '../type/index.ts';
import type { Matching, MatchKind, Written } from './matching.ts';
import { hasBounds, type Settling, type SettlingOf, settlesFreely } from './settle.ts';
import { ConstraintSystem } from './system/index.ts';
import { usesOf } from './system/uses.ts';
import {
  expectationOf,
  fixedIn,
  openIn,
  tentativeIn,
  tentativeOf,
  unboundVariablesIn,
  waitsOn,
} from './system-reading.ts';
import type { BoundUse } from './variable-bounds.ts';
import { CallVariables } from './variables.ts';

/** Where an inference stands: its call's site, and the system it infers in. */
interface InferenceSite {
  /** The call's own site, which its variables stand at (variables.ts). */
  readonly site?: NodeOf<string> | undefined;
  /** A scope's inference, whose system this one's copies, so probing leaves it as it is (`commitTo`). */
  readonly copying?: Inference | undefined;
  /** Whether a use a body's local refuses is noted rather than failing (system/index.ts). */
  readonly notesConflictingUses?: boolean | undefined;
}

/** A call or literal inferring, with how its type parameters settle where it stands. */
interface InferringCall {
  readonly inference: Inference;
  readonly settling: Settling;
}

export class Inference {
  readonly #parameters: readonly OpenKey[];
  readonly #variables: CallVariables;
  readonly #fitting: Fitting;
  #system: ConstraintSystem;
  /** What the match being made is, a receiver's matching as an argument's does otherwise. */
  #kind: MatchKind = 'argument';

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
    this.#parameters = [...parameters];
    this.#variables = new CallVariables(this.#parameters, fitting, at.site);
    this.#fitting = fitting;
    const copying = at.copying === undefined ? undefined : at.copying.#system;
    this.#system = new ConstraintSystem(fitting, { ...at, copying });
    this.#system.add(this.#variables, written ?? noSubstitution);
  }

  /**
   * Moves this inference into `scope`'s system, which takes on everything matching found in its
   * own: a chosen candidate's, whose system started as a copy of the scope's
   * (wiring/body/constraint-scope.ts).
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
    return this.#system.match(this.#prepared(declared), given, this.#matching(undefined, site));
  }

  /**
   * Matches a written literal where `declared` is taken: its literal type where a literal of its
   * base is expected; else as its base, so it goes where its base goes, a variable given it bound
   * by its literal type, fresh, for settling to widen (§4.3).
   */
  matchLiteral(declared: Type, literal: LiteralType): boolean {
    const typed = this.literalType(literal.value, declared);
    const prepared = this.#prepared(declared);
    return typed.kind === 'literal'
      ? this.#system.match(prepared, typed, this.#matching())
      : this.#system.match(prepared, typed, this.#matching({ kind: 'literal', literal }));
  }

  /**
   * Matches a struct literal of items where `declared` is taken, as its `shape`, which may build a
   * struct a variable settles to, as a literal where a struct is expected builds it (§5.2).
   */
  matchShape(declared: Type, shape: Type): boolean {
    return this.#system.match(this.#prepared(declared), shape, this.#matching({ kind: 'shape' }));
  }

  /**
   * Matches an item of a collection literal whose items agree on no one type, bounding only the
   * variable `declared` is, never one related to it (design.md §4).
   */
  matchApart(declared: Type, given: Type): boolean {
    return this.#system.match(this.#prepared(declared), given, this.#matching({ kind: 'apart' }));
  }

  /** Matches `declared` against a type `given` must be exactly, as a reference or a spread's. */
  matchExactly(declared: Type, given: Type): boolean {
    return this.#system.matchExactly(this.#prepared(declared), given, this.#matching());
  }

  /**
   * Matches a method's receiver against its `self`: by reference exactly, else as any value fits,
   * every variable it meets bound exactly and then given.
   */
  matchReceiver(declared: Type, given: Type, byReference: boolean): boolean {
    this.#kind = 'receiver';
    try {
      const matched = byReference
        ? this.matchExactly(declared, given)
        : this.match(declared, given);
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
      this.#kind = 'argument';
    }
  }

  /**
   * Notes the call's `result`, so its variables at the top of it stand there (settle.ts rule 2),
   * and bounds it by the type it is `expected` to give, which only advises: where the two
   * disagree, nothing is bounded (bounds.ts).
   */
  expect(result: Type, expected: Type | undefined): void {
    this.#system.yields(this.#prepared(result), expected);
  }

  /** Gives the error type where `type`, open in this system, goes: every variable it reaches. */
  abandon(type: Type): void {
    this.#system.abandon(this.#prepared(type));
  }

  /** `declared` as it stands open: the types given in place, and each parameter left its variable. */
  open(declared: Type): Type {
    return this.#prepared(declared);
  }

  /** Whether `type`, as it stands open, mentions a variable this inference's system holds. */
  mentionsVariables(type: Type): boolean {
    return this.#system.mentionsVariable(type);
  }

  /** Whether `parameter` is one this inference is finding. */
  isUnknown(parameter: OpenKey): boolean {
    return this.#variables.variableOf(parameter) !== undefined;
  }

  /** The type found for `parameter` so far: given, equal, or what its bounds tell (`tentative`). */
  boundOf(parameter: OpenKey): Type | undefined {
    const given = this.#givenOf(parameter);
    const variable = this.#variables.variableOf(parameter);
    if (given !== undefined || variable === undefined) {
      return given;
    }
    const found = tentativeOf(variable, this.#system.reading);
    return found === undefined ? undefined : this.#variables.restored(found);
  }

  /**
   * `type` with what is settled, and for the rest the expected type's choice where settling rule 2
   * would take it (settle.ts), else the variable: what a postponed argument's result is expected to
   * be, open in the system's variables, so what checks against it joins this system.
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
   * stands for settles it (design.md §4), but those of `open`, standing for themselves
   * (`ConstraintSystem.solve`); each call then settles to what this chose (`settle`).
   */
  solveJointly(settlingOf: SettlingOf, open?: ReadonlySet<OpenKey>): void {
    this.#system.solve(settlingOf, open);
  }

  /**
   * The variables `type`, open, mentions that nothing has bounded yet, which a local's initializer
   * leaves to the local's uses (proposal 21, Rule 3; system-reading.ts `unboundIn`).
   */
  unboundIn(type: Type): ReadonlySet<OpenKey> {
    return unboundVariablesIn(type, this.#system.reading);
  }

  /**
   * Hands `base`, whose system this one's began as a copy of (`copying`), what it learned of
   * `base`'s variables and of its own `open` ones, once solved (`ConstraintSystem.handBack`).
   */
  handBackTo(base: Inference, open: ReadonlySet<OpenKey>): void {
    this.#system.handBack(base.#system, open);
  }

  /** The uses that bound `variable`, a refused one among them: what a report of it names. */
  usesOf(variable: OpenKey): readonly BoundUse[] {
    return usesOf(this.#system.reading, variable);
  }

  /** Whether `uses`, as bounds of `parameter`, agree and settle it as `settling` says. */
  settlesOn(parameter: OpenKey, uses: readonly BoundUse[], settling: Settling): boolean {
    const variable = this.#variables.variableOf(parameter);
    const own = this.#variables.settlingFor(settling);
    return variable !== undefined && this.#system.settlesOn(variable, uses, own);
  }

  /** The variables solving couldn't settle. */
  unsettled(): readonly OpenKey[] {
    return this.#system.unsettled;
  }

  /** Fixes what the placeholders `waiting`, open, wait on (`ConstraintSystem.fixToward`). */
  fixToward(waiting: readonly Type[], settlingOf: SettlingOf): boolean {
    return this.#system.fixToward(waiting, settlingOf);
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

  /** `type`, open, with what the system's variables' bounds tell so far (system-reading.ts). */
  tentativeIn(type: Type): Type | undefined {
    return tentativeIn(type, this.#system.reading);
  }

  /** What is expected so far of `type`, open, when it is one of the system's variables. */
  expectationOf(type: Type, siblings = true): Type | undefined {
    return type.kind === 'variable' && this.#system.mentionsVariable(type)
      ? expectationOf(type.variable, this.#system.reading, siblings)
      : undefined;
  }

  /**
   * Whether checking a value of `inputs`, open, waits on what judging values of `given` bounds
   * (system-reading.ts `waitsOn`).
   */
  waitsOn(inputs: Type, given: readonly Type[]): boolean {
    return waitsOn(inputs, given, this.#system.reading);
  }

  /** Fixes what only a default decides of `types`, open, to it (system/fixing.ts `fixDefaults`). */
  fixDefaults(types: readonly Type[], settlingOf: SettlingOf): boolean {
    return this.#system.fixDefaults(types, settlingOf);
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

  /** Settles and fixes each variable `type`, open, mentions, as `settlingOf` says (settle.ts). */
  fixIn(type: Type, settlingOf: SettlingOf, site?: NodeOf<string>): void {
    for (const variable of openIn(type, this.#system.reading)) {
      this.#system.fix(variable, settlingOf, site);
    }
  }

  /** `type`, open, with what is taken as found in place, the variables left open as they are. */
  fixedIn(type: Type): Type {
    return fixedIn(type, this.#system.reading);
  }

  /**
   * `type`, open, with what is taken as found in place, and for the rest the expected type's
   * choice where settling's rule 2 would take it (settle.ts), else the variable itself.
   */
  guidedIn(type: Type, settlingOf: SettlingOf): Type {
    return this.#system.guidedIn(type, settlingOf);
  }

  /** `type`, as it stands open, with what the system solved (`solveJointly`). */
  solved(type: Type): Type {
    return this.#system.solved(type);
  }

  /** `parameters` settled; one left out can't be inferred (settle.ts). */
  settle(parameters: readonly OpenKey[], settling: Settling): ReadonlyMap<OpenKey, Type> {
    const variables = parameters.flatMap(
      (parameter) => this.#variables.variableOf(parameter) ?? [],
    );
    const settled = this.#system.settle(variables, this.#variables.settlingFor(settling));
    const restored = new Map<OpenKey, Type>();
    for (const [variable, type] of settled) {
      const parameter = this.#variables.parameterOf(variable);
      if (parameter !== undefined) {
        restored.set(parameter, this.#variables.restored(type, this.#system.open));
      }
    }
    return restored;
  }

  /** The parameters whose bounds disagreed. */
  get conflicts(): ReadonlySet<OpenKey> {
    return new Set(
      [...this.#system.notes.conflicts].flatMap(
        (variable) => this.#variables.parameterOf(variable) ?? [],
      ),
    );
  }

  /** The member parameters given a value of several members of their union, by what was given. */
  get severalMembers(): ReadonlyMap<OpenKey, Type> {
    return new Map(
      [...this.#system.notes.severalMembers].flatMap(([variable, given]) => {
        const parameter = this.#variables.parameterOf(variable);
        return parameter === undefined ? [] : [[parameter, given] as const];
      }),
    );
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

  /** `declared` with what has been found so far substituted. */
  substituted(declared: Type): Type {
    return substitute(declared, this.substitution(), this.#fitting);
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
    return { kind: this.#kind, by: this.#variables, written, site };
  }

  /** `declared` with the types given in place, and each parameter left made its variable. */
  #prepared(declared: Type): Type {
    return this.#variables.freshened(declared, this.#givenTypes());
  }

  /** The type given for `parameter`, written or by a receiver, if any. */
  #givenOf(parameter: OpenKey): Type | undefined {
    const variable = this.#variables.variableOf(parameter);
    return variable === undefined ? undefined : this.#system.givenOf(variable);
  }

  /** The types given, by parameter. */
  #givenTypes(): Map<OpenKey, Type> {
    return new Map(
      this.#parameters.flatMap((parameter) => {
        const type = this.#givenOf(parameter);
        return type === undefined ? [] : [[parameter, type] as const];
      }),
    );
  }
}
