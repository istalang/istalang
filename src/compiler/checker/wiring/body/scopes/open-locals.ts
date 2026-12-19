/**
 * A body's open locals (proposal 21, Rule 3): the type arguments a local's declaration didn't fix,
 * an empty `[]` or `[:]`'s or those of a call no argument decides (`make()`, `holder()`), and the
 * type of a `let` of an entry's opaque type (proposal 22, decision 27), held open as variables of
 * one system, which the uses of the locals holding them bound, and settled once the body is
 * checked. A local initialized from another (`const ys = xs`) holds the same variables,
 * so they settle after the last of them.
 *
 * - The system is a root inference holding only these variables, their owner while no scope is
 *   open. A constraint scope opened while one is borrows them, its system a copy of its lender's,
 *   so the calls it joins see them as unknown, and hands back what it learned of them once it has
 *   settled its own (constraint-scope/index.ts). While it is open it owns them: every use, choice
 *   made now and new local acts on the live scope (`owner`), the innermost with a system, so no
 *   second system holds them live, the root taking none meanwhile, and a choice reads every use so
 *   far. A use bounds them by its position, as a
 *   call bounds its own variables: a value flowing in from below, a place read into from above, and
 *   an exact position, as a method's receiver, makes the callee's own parameter one of them
 *   (types/inference/infer.ts `matchReceiver`). Each bound records the use that gave it.
 * - What is checked against a type holding them waits for them to settle (`whenSettled`), and a
 *   place one is read into outside any scope bounds it as an argument would (`bound`).
 * - A choice made now (Rule 2) settles what it reads first (`settleNow`): a member of a value whose
 *   type one is, or the overload an argument of one chooses, by the uses so far, as settling would,
 *   a `let` of an entry's opaque type as the entry's bound, since a choice reads it so only where
 *   a loop's later assignment may widen it (decision 27);
 *   one nothing decides yet is the error 5300 asks the type to be written for, at its literal. What
 *   it settles stays settled, the choice found or not, fixed at the choice's node, so a later use
 *   disagreeing is reported naming the choice (decisions.md).
 * - Settling follows §8.1's five steps, each variable as its own construct settles it: a mark to the
 *   least its uses allow, `simple` with none, by its call's default. One with no bound and no default
 *   settles to `Never` where its type stays in the body; where it flows out (an inferred result),
 *   nothing that could decide it is left, so it is error 5300 at its literal, as it was without uses,
 *   or the call's type arguments can't be inferred (5100).
 * - Uses no one type allows are an error at the latest, in the code's order, naming the first. A
 *   use whose bound disagrees with the earlier ones is noted rather than refused
 *   (`notingConflictingUses`, types/inference/system/bounding/binding.ts), so the variable settles
 *   to nothing and the use is the one named.
 * - What it settled to is written into the body's records once (body-checker/index.ts), so no fact keeps
 *   one of its variables.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { Fitting } from '../../../types/fitting/fit/index.ts';
import { Inference } from '../../../types/inference/infer.ts';
import {
  type Settling,
  type SettlingOf,
  settlesFreely,
} from '../../../types/inference/settling/settle.ts';
import { usesOf } from '../../../types/inference/system/uses.ts';
import { fixedIn } from '../../../types/inference/system-reading.ts';
import type { BoundUse } from '../../../types/inference/variable-bounds.ts';
import type { Substitution } from '../../../types/parts/substitution.ts';
import { mentionsAnyOf, openKeysIn } from '../../../types/parts/type-parts.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { OpenKey, Type } from '../../../types/type/index.ts';
import { openKeyType } from '../../../types/type/index.ts';
import { baseOf } from '../../../types/type/literals.ts';
import { neverType } from '../../../types/type/primitives.ts';
import { apartOnlyPastBudget, conflictingUses } from './conflicting-uses.ts';
import { type Lender, type SettlingNow, settledNow } from './settle-now.ts';
import { reportUndecided, type VariableReporting, variableReportingOf } from './undecided.ts';

export class OpenLocals {
  readonly #fitting: Fitting;
  readonly #reporting: VariableReporting;
  readonly #root: Inference;
  /** The innermost open scope's system holding every one of `held`, if any (`#owner`). */
  readonly #liveScope: () => Inference | undefined;
  /** The variables held open, each settling as the construct that left it open settles it. */
  readonly #settlings = new Map<OpenKey, Settling>();
  /** What flows out of the body, where a variable no use bounds is left undecided. */
  readonly #escaping: Type[] = [];
  /** What a choice made now reads a variable as before its uses decide it, where it was told. */
  readonly #readByChoices = new Map<OpenKey, Type>();
  /** What waits for the variables to settle. */
  readonly #waiting: ((solved: (type: Type) => Type) => void)[] = [];

  constructor(
    fitting: Fitting,
    reporting: VariableReporting,
    liveScope: () => Inference | undefined,
  ) {
    this.#fitting = fitting;
    this.#reporting = reporting;
    this.#root = new Inference([], fitting, undefined, { notesConflictingUses: true });
    this.#liveScope = liveScope;
  }

  /** The system holding the variables while no scope owns them, which a scope borrows from. */
  get root(): Inference {
    return this.#root;
  }

  /**
   * A construct spanning statements sees the body's new local variables and their uses still open,
   * as their owner has them.
   */
  shareWith(scope: Inference): void {
    this.owner().handBackTo(scope, this.held(), (type) => type);
  }

  /** The variables held open. */
  held(): ReadonlySet<OpenKey> {
    return new Set(this.#settlings.keys());
  }

  /** Whether `type` mentions a variable held open. */
  holds(type: Type): boolean {
    return mentionsAnyOf(type, this.#settlings);
  }

  /**
   * Holds `variables` of `inference` open, a literal's whose declaration left them to its uses;
   * a choice made now reading one before they decide it reads it as `readByChoices`, if given.
   */
  open(inference: Inference, variables: readonly OpenKey[], readByChoices?: Type): void {
    inference.handBackTo(this.owner(), new Set(variables));
    for (const variable of variables) {
      this.#settlings.set(variable, settlesFreely);
      if (readByChoices !== undefined) {
        this.#readByChoices.set(variable, readByChoices);
      }
    }
  }

  /**
   * Holds `opened`, variables a local's initializer's scope left to the uses of the local they went
   * into (constraint-scope/index.ts), open, each settling as `settlingOf` says; the scope hands
   * them to its lender, their owner from then on.
   */
  holdOpened(opened: ReadonlySet<OpenKey>, settlingOf: SettlingOf): void {
    for (const variable of opened) {
      this.#settlings.set(variable, settlingOf(variable));
    }
  }

  /** Bounds what `found` holds open by `expected`, a place it is read into at `site`, if written. */
  bound(found: Type, expected: Type, site?: NodeOf<string>): void {
    this.owner().match(expected, found, site);
  }

  /**
   * `type` where it must be exactly `as`, an exact position: what it holds open equated with what
   * stands there in `as`, as it is then fixed; `type` as it is where they can't be equal.
   */
  exactly(type: Type, as: Type): Type {
    const owner = this.owner();
    return owner.matchExactly(type, as) ? fixedIn(type, owner.reading) : type;
  }

  /**
   * `type`, read by a choice made now (Rule 2), with each variable it holds open settled by the uses
   * so far and fixed, in their owner while no scope knows them (settle-now.ts).
   */
  settleNow(type: Type, site: NodeOf<string>, probing: SettlingNow['probing']): Type {
    return settledNow(type, site, {
      system: this.owner(),
      policy: (variable) => this.policy(variable),
      standing: new Set(),
      locals: this,
      reporting: this.#reporting,
      probing,
    });
  }

  /** How `variable` settles where a local's uses decide it; undefined for any other. */
  settlingOf(variable: OpenKey): Settling | undefined {
    return this.#settlings.get(variable);
  }

  /** How `variable` settles here: by a local's uses where they decide it, else freely. */
  policy(variable: OpenKey): Settling {
    return this.settlingOf(variable) ?? settlesFreely;
  }

  /** The locals as a scope borrows from them: their root, each variable by its `policy`. */
  get asLender(): Lender {
    return { system: this.#root, policy: (variable) => this.policy(variable) };
  }

  /** Bounds in `system` what a choice made now reads a variable of `type` as, where told. */
  readByChoices(type: Type, system: Inference, site: NodeOf<string>): void {
    for (const variable of openKeysIn(type)) {
      const read = this.#readByChoices.get(variable);
      if (read !== undefined) {
        this.#readByChoices.delete(variable);
        system.match(openKeyType(variable), read, site);
      }
    }
  }

  /** Reports why `variable` couldn't be settled, by its uses `system` holds (`#reportUnsettled`). */
  reportUnsettled(variable: OpenKey, system: Inference): void {
    this.#reportUnsettled(variable, usesOf(system.reading, variable));
  }

  /** Notes that `type` flows out of the body. */
  escapes(type: Type): void {
    this.#escaping.push(type);
  }

  /** Runs `work` once the variables settle, with types as they settled. */
  whenSettled(work: (solved: (type: Type) => Type) => void): void {
    this.#waiting.push(work);
  }

  /**
   * Settles every variable held open, as the banner says, reporting what can't be decided; then
   * runs what waited: what each variable settled to.
   */
  settle(): Substitution {
    const escaping = new Set(this.#escaping.flatMap((type) => openKeysIn(type)));
    const root = this.#root;
    // A variable held open that no scope handed back would stay open once settled, and work
    // waiting on it would wait again each time it ran, without end.
    for (const variable of this.#settlings.keys()) {
      if (!root.reading.isVariable(variable)) {
        unreachable("A local's open variable never reached the locals' system, which settles it.");
      }
    }
    root.solveJointly((variable) => {
      const own = this.policy(variable);
      return {
        admits: own.admits,
        defaultOf: (parameter, found) =>
          own.defaultOf(parameter, found) ??
          (root.isBoundedIn(openKeyType(parameter)) || escaping.has(parameter)
            ? undefined
            : neverType),
      };
    });
    for (const variable of root.unsettled()) {
      this.#reportUnsettled(variable, usesOf(root.reading, variable));
    }
    const solved = (type: Type) => root.solved(type);
    for (const work of this.#waiting) {
      work(solved);
    }
    const settled = new Map<OpenKey, Type>();
    for (const variable of this.#settlings.keys()) {
      settled.set(variable, solved(openKeyType(variable)));
    }
    return settled;
  }

  /** The system owning the variables now: the live scope's (body-scopes.ts `live`), else the root. */
  owner(): Inference {
    return this.#liveScope() ?? this.#root;
  }

  /**
   * Reports why `variable` couldn't be settled: its uses agree on no one type, at the use that
   * leaves none, naming an earlier one (conflicting-uses.ts), or as too large to decide where only
   * a question past its budget makes them disagree; else nothing decides it where it flows out.
   */
  #reportUnsettled(variable: OpenKey, uses: readonly BoundUse[]): void {
    const settling = this.policy(variable);
    const pair = conflictingUses({ variable, settling, fitting: this.#fitting }, uses);
    const at = pair?.later.bound.site;
    const earlier = pair?.earlier.bound.site;
    if (pair === undefined || at === undefined || earlier === undefined) {
      reportUndecided(this.#reporting, variable);
      return;
    }
    const { report, module } = this.#reporting;
    if (apartOnlyPastBudget(pair)) {
      report(checkerDiagnostics.questionTooLarge(at.span, 'Which type its uses give this'));
      return;
    }
    const shown = ({ bound }: BoundUse) =>
      typeText('fresh' in bound && bound.fresh === true ? baseOf(bound.type) : bound.type);
    const chosen = pair.earlier.role === 'equal' && pair.earlier.bound.chosen === true;
    report({
      ...checkerDiagnostics.localUses(at.span, shown(pair.later), shown(pair.earlier), chosen),
      related: [
        {
          message: chosen ? 'the choice that settled it' : 'the earlier use',
          module,
          span: earlier.span,
        },
      ],
    });
  }
}

/**
 * The open locals of a body in `module`, inferring and reporting through `checker`, owned while a
 * scope is open by the live one (`liveScope`, body-scopes.ts).
 */
export function openLocalsOf(
  checker: Pick<CheckerContext, 'fitting' | 'report' | 'moduleOf' | 'inputs'>,
  module: ModuleId,
  liveScope: () => Inference | undefined,
): OpenLocals {
  return new OpenLocals(checker.fitting, variableReportingOf(checker, module), liveScope);
}
