/**
 * A constraint scope (docs/work/done/variance-inference/i2-scope.md): the one system of variables the
 * generic calls and literals of an outermost expression infer in, the members that joined it, and
 * the records waiting for it to settle. The body's scopes hold the current one (../body-scopes.ts);
 * what opened it settles it on every path, so no member is ever left unsettled.
 *
 * - A member's inference lives in the scope's system (`root`): a literal's from the start, a call's
 *   once its candidate is chosen and it joins (`Inference.commitTo`); the first member's system is
 *   the scope's, so a scope one call alone joins builds none. So what a member is given and gives bounds
 *   the very variables everything else in the scope sees, and no construct reads another's variables
 *   through its own parameters.
 * - An expression that needs what is expected of it to be checked (a lambda, a function or variant
 *   named as a value) is a placeholder member, a variable standing for its type (i2-scope.md §3).
 *   What it can't be a value of, it refuses as a bound, so a candidate a call probes that gives it
 *   one fails. The scope checks it once what is expected of it is known enough: its head; for a
 *   function its inputs, and for a computed type what decides its form (a mapped type's keys), none
 *   of which another placeholder still gives (a function its results, a struct literal held back
 *   what its fields reach, any other itself), settled then. Each ready one goes first; where none
 *   is, one waiting on no other, then the first to join. What it then is, its placeholder is taken
 *   as (placeholders.ts).
 * - A member whose result is computed from its variables (`N.Scope`, `S[K]`) has what decides it
 *   fixed as it joins, so what takes its value relates to the type it reduces to: inference never
 *   looks through a computed type, so only what the member is given bounds those variables, and
 *   related unreduced it would go into whichever member of a union it is tried against first. The
 *   placeholders giving them that are ready are judged first, as a lambda passed to it; one still
 *   waiting, or a variable nothing bounds yet, which only a default would settle, leaves it open.
 * - Settling judges every placeholder, those joining while that runs included, what waits on one
 *   (`whenJudged`) running as it is judged, before the next; then it solves every variable
 *   together, writes each record that waited, solved, and completes each member in the order they
 *   joined, what it was given before it. One pass writes every record.
 * - A scope opened while another is open borrows: its system starts as a copy of its lender's, the
 *   innermost open scope's (else the body's open locals', ../open-locals.ts), so a choice made in
 *   it reads every use so far. It solves only its own variables, holding every borrowed one open, a
 *   local's or its lender's, never fixing one, and hands back to its lender what it learned of
 *   them: each variable has one owner at a time. A local's initializer's scope leaves open what
 *   nothing bounds in its type, for the local's uses to decide (Rule 3).
 */

import { type Expression, unparenthesized } from '../../../../../syntax/expressions/index.ts';
import type { NodeOf } from '../../../../../syntax/tree/node.ts';
import type { PostponedMember, ScopeMember } from '../../../../contexts/body/scopes.ts';
import { Inference } from '../../../../types/inference/infer.ts';
import {
  type Settling,
  type SettlingOf,
  settlesFreely,
} from '../../../../types/inference/settling/settle.ts';
import type { Policy } from '../../../../types/inference/system/fixing.ts';
import {
  fixedIn,
  unboundVariablesIn,
  waitsOn,
} from '../../../../types/inference/system-reading.ts';
import { computedTypesIn, openKeysIn } from '../../../../types/parts/type-parts.ts';
import { formDecidedBy } from '../../../../types/type/computed-types.ts';
import type { OpenKey, Type } from '../../../../types/type/index.ts';
import type { OpenLocals } from '../open-locals.ts';
import { type SettlingNow, settledNow } from '../settle-now.ts';
import { ScopePlaceholders } from './placeholders.ts';

/**
 * What a scope borrows from (the banner): the system owning the body's open variables when it
 * opens, the innermost open scope's or the open locals', and how each variable it holds settles.
 */
export interface Lender {
  readonly system: Inference;
  readonly policy: SettlingOf;
}

/** What settling a scope does through the body context. */
export interface ScopeSettling {
  /** Runs `check` with no scope current, so whatever it checks settles on its own. */
  readonly suspended: (check: () => void) => void;
}

/**
 * A local's initializer's scope (Rule 3): its type, and the body's open locals, which take the
 * variables in it nothing bounds, left to the local's uses (../open-locals.ts).
 */
export interface LocalOpening {
  readonly type: Type;
  readonly locals: () => OpenLocals;
}

export class ConstraintScope {
  /** The body's open locals, including those established by statements between result producers. */
  #locals: OpenLocals | undefined;
  /** What the scope's system started as a copy of, which it hands back to once solved. */
  #lender: Lender | undefined;
  #root: Inference | undefined;
  /** The variables the scope's system took on from another (`#borrow`), which it never settles. */
  readonly #borrowed = new Set<OpenKey>();
  readonly #members: ScopeMember[] = [];
  /** Each member that is a node, by it, to tell it where it goes (`destine`). */
  readonly #memberAt = new Map<Expression, ScopeMember>();
  readonly #placeholders = new ScopePlaceholders({
    root: () => this.#root,
    policy: () => this.#ownPolicy(),
  });
  /** What waits for the scope to be solved: records written open, reports of calls not made. */
  readonly #waiting: ((solved: (type: Type) => Type) => void)[] = [];

  /**
   * A scope borrowing from `lender`, if any (../body-scopes.ts), beside the body's open `locals`.
   */
  constructor(lender: Lender | undefined, locals: OpenLocals | undefined) {
    this.#locals = locals;
    if (lender !== undefined) {
      this.#borrowFrom(lender);
    }
  }

  /**
   * Incorporates local declarations and uses made while this scope was suspended for statements:
   * borrowing from `lender`, what owns them, where it has no system yet.
   */
  includeLocals(locals: OpenLocals | undefined, lender: Lender | undefined): void {
    if (locals === undefined) {
      return;
    }
    this.#locals = locals;
    if (this.#root === undefined && lender !== undefined) {
      this.#borrowFrom(lender);
    } else {
      this.#knowLocals();
    }
  }

  /**
   * The scope as a scope opened while it is open borrows from it: its system, while it lends
   * (`lending`), and how each variable it holds settles, its own as its members say, a borrowed one
   * as its own lender says.
   */
  get asLender(): Lender | undefined {
    const system = this.lending;
    return system === undefined ? undefined : { system, policy: (each) => this.#policy(each) };
  }

  /**
   * The scope's system, for a scope opened while this one is open to borrow from; undefined before
   * it has one, and once it is solved, having handed back to its own lender, as what completes it
   * reads it then.
   */
  get lending(): Inference | undefined {
    return this.#root?.isSolved === true ? undefined : this.#root;
  }

  /**
   * The inference holding the scope's system, which every member's lives in: the first member's,
   * so a scope only one call joins builds no system of its own; undefined before any joins. Where
   * the body holds open locals, a copy of their system, so its members see their variables.
   */
  get root(): Inference | undefined {
    return this.#root;
  }

  /**
   * Moves `inference` into the scope's system (`Inference.commitTo`), which is its own where the
   * scope has none yet.
   */
  commit(inference: Inference): void {
    if (this.#root === undefined) {
      this.#root = inference;
    } else {
      inference.commitTo(this.#root);
    }
  }

  /** Joins `member`, its inference committed to the scope: its type, as what takes it reads it. */
  join(member: ScopeMember): Type {
    this.commit(member.inference);
    this.#members.push(member);
    if (member.node !== undefined) {
      this.#memberAt.set(member.node, member);
    }
    return this.#reducedFirst(member.type);
  }

  /** Tells the member that is `node` the type it goes into (`Scopes.destine`). */
  destine(node: Expression, destination: Type): void {
    this.#memberAt.get(unparenthesized(node))?.destined?.(destination);
  }

  /** Joins `member`, a placeholder its inference infers, committed to the scope. */
  postpone(member: PostponedMember): void {
    this.commit(member.inference);
    this.#placeholders.add(member);
  }

  /** `type` as what is settled and what the expected type chooses guide it (`Scopes.guided`). */
  guided(type: Type): Type {
    return this.#root === undefined ? type : this.#root.guidedIn(type, this.#settlingOf());
  }

  /** Fixes what only a default decides of `types` to it (`Scopes.fixDefaults`); whether any. */
  fixDefaults(types: readonly Type[]): boolean {
    return this.#root?.fixDefaults(types, this.#ownPolicy()) === true;
  }

  /** Runs `work` once the scope is solved, with its types as solved, before its members complete. */
  whenSolved(work: (solved: (type: Type) => Type) => void): void {
    this.#waiting.push(work);
  }

  /**
   * Whether `type` mentions a variable of this scope: its own or a local's, never one borrowed from
   * its lender scope, which settles it.
   */
  holds(type: Type): boolean {
    const root = this.#root;
    if (root === undefined || !root.mentionsVariables(type)) {
      return false;
    }
    const held = this.#locals?.held();
    return openKeysIn(type).some(
      (key) =>
        root.reading.isVariable(key) && (!this.#borrowed.has(key) || held?.has(key) === true),
    );
  }

  /** Whether `type` mentions a placeholder not judged yet (`Scopes.awaitsJudging`). */
  awaitsJudging(type: Type): boolean {
    return this.#placeholders.awaitsJudging(type);
  }

  /** Runs `then` once the placeholder `type` is judged (`Scopes.whenJudged`); whether it waits. */
  whenJudged(type: Type, then: (judged: Type) => void): boolean {
    return this.#placeholders.whenJudged(type, then);
  }

  /** `type` with the scope's variables as it solved them (`settle`). */
  solved(type: Type): Type {
    return this.#root === undefined ? type : this.#root.solved(type);
  }

  /**
   * Judges every member's postponed arguments while the scope is still current, so what a lambda's
   * body gives joins it; then solves, and completes each member with no scope current.
   */
  settle(through: ScopeSettling, opening?: LocalOpening): void {
    this.#placeholders.judgeAll();
    this.#solve(opening);
    const solve = (type: Type) => this.solved(type);
    through.suspended(() => {
      for (const write of this.#waiting) {
        write(solve);
      }
      for (const member of this.#members) {
        member.complete();
      }
    });
  }

  /**
   * Solves every variable but those held open (../open-locals.ts): the body's, and, for a local's
   * initializer, those in its type nothing bounds; then hands back what it learned of them.
   */
  #solve(opening: LocalOpening | undefined): void {
    const root = this.#root;
    if (root === undefined) {
      return;
    }
    const standing = this.#standing();
    const opened = new Set(
      opening === undefined
        ? []
        : [...unboundVariablesIn(opening.type, root.reading)].filter(
            (variable) => !standing.has(variable),
          ),
    );
    const settlingOf = this.#settlingOf();
    root.solveJointly(settlingOf, new Set([...standing, ...opened]));
    const locals = opened.size > 0 ? (this.#locals ?? opening?.locals()) : this.#locals;
    locals?.holdOpened(opened, settlingOf);
    const lender = this.#lender?.system ?? locals?.root;
    if (lender !== undefined) {
      // A local declared while the scope owned the locals' variables went into it: it goes back too.
      const declared = [...(locals?.held() ?? [])].filter(
        (variable) => root.reading.isVariable(variable) && !lender.reading.isVariable(variable),
      );
      root.handBackTo(lender, new Set([...opened, ...declared]));
    }
  }

  /**
   * `type`, read by a choice made now at `site`, with what it holds settled in the scope's system
   * (../settle-now.ts), each placeholder giving what it waits on judged first, as settling would.
   */
  settledNow(
    type: Type,
    site: NodeOf<string>,
    { reporting, among }: Pick<SettlingNow, 'reporting' | 'among'>,
  ): Type {
    const system = this.lending;
    if (system === undefined) {
      return type;
    }
    this.#placeholders.judgeAll(type);
    return settledNow(type, site, {
      system,
      settlingOf: (each) => this.#policy(each),
      standing: this.#standing(),
      locals: this.#locals,
      reporting,
      among,
    });
  }

  /**
   * `type`, a member's, with what decides each type computed from the scope's variables in it fixed
   * first (`formDecidedBy`), as the banner says: what takes `index(d, "city")` takes the `String?`
   * it reduces to, `T?` then giving `T` a `String`.
   */
  #reducedFirst(type: Type): Type {
    const root = this.#root;
    const computed = computedTypesIn(type).filter((part) => root?.mentionsVariables(part));
    if (root === undefined || computed.length === 0) {
      return type;
    }
    for (const part of computed) {
      const waited = formDecidedBy(part);
      this.#placeholders.judgeGiving(waited);
      const gifts = this.#placeholders.gifts();
      if (root.isBoundedIn(waited) && !waitsOn(waited, gifts, root.reading)) {
        root.fixIn(waited, this.#ownPolicy());
      }
    }
    return fixedIn(type, root.reading);
  }

  /** How each variable the scope settles itself settles, as solving reads it (`#ownPolicy`). */
  #settlingOf(): SettlingOf {
    const own = this.#ownPolicy();
    return (variable) => own(variable) ?? settlesFreely;
  }

  /**
   * How each variable of the scope's own settles, as the member it stands for settles it; none for
   * one another system settles (`#standing`), which the scope's fixing reads as it stands.
   */
  #ownPolicy(): Policy {
    const members = Inference.settlingsOf(this.#members);
    const standing = this.#standing();
    return (variable) =>
      standing.has(variable) ? undefined : (members(variable) ?? settlesFreely);
  }

  /**
   * How each variable the scope's system holds settles, by its own policy: a local's by its uses,
   * one borrowed from a scope as that scope says, the scope's own as its members do.
   */
  #policy(variable: OpenKey): Settling {
    return (
      this.#locals?.settlingOf(variable) ??
      (this.#borrowed.has(variable) ? this.#lender?.policy(variable) : undefined) ??
      this.#settlingOf()(variable)
    );
  }

  /**
   * The variables another system settles, which the scope holds open and never fixes: those it
   * borrowed, and the body's open locals', settled by their own uses (../open-locals.ts).
   */
  #standing(): ReadonlySet<OpenKey> {
    return new Set([...this.#borrowed, ...(this.#locals?.held() ?? [])]);
  }

  /** Starts the scope's system as a copy of `lender`'s, every variable of it borrowed. */
  #borrowFrom(lender: Lender): void {
    this.#lender = lender;
    this.#root = lender.system.lent();
    this.#borrow(this.#root.reading.variables());
    this.#knowLocals();
  }

  /** Notes `variables` as borrowed. */
  #borrow(variables: Iterable<OpenKey>): void {
    for (const variable of variables) {
      this.#borrowed.add(variable);
    }
  }

  /**
   * Takes on the body's open locals' variables the scope's system lacks, as their owner has them,
   * so it holds every one, borrowed.
   */
  #knowLocals(): void {
    const locals = this.#locals;
    const root = this.#root;
    const held = [...(locals?.held() ?? [])];
    if (locals === undefined || root === undefined || held.every(root.reading.isVariable)) {
      return;
    }
    locals.shareWith(root);
    this.#borrow(locals.held());
  }
}
