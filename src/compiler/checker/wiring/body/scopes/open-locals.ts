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
 *   settled its own (constraint-scope.ts). While it is open it owns them: every use, choice made
 *   now and new local acts on the innermost scope owning them (`#owner`), so no second system
 *   holds them live and a choice reads every use so far. A use bounds them by its
 *   position, as a call bounds its own variables: a value flowing in from below, a place read into
 *   from above, and an exact position, as a method's receiver, makes the callee's own parameter one
 *   of them (types/inference/infer.ts `matchReceiver`). Each bound records the use that gave it.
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

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import { parentOf } from '../../../../syntax/tree/traversal.ts';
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
import { sitedVariable } from '../../../types/inference/variables.ts';
import type { Substitution } from '../../../types/parts/substitution.ts';
import { mentionsAnyOf, openKeysIn } from '../../../types/parts/type-parts.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { OpenKey, ParameterKey, Type } from '../../../types/type/index.ts';
import { openKeyType } from '../../../types/type/index.ts';
import { baseOf } from '../../../types/type/literals.ts';
import { errorType, neverType } from '../../../types/type/primitives.ts';
import { apartOnlyPastBudget, conflictingUses } from './conflicting-uses.ts';

/** What the open locals report through. */
export interface LocalsReporting {
  readonly report: (diagnostic: Diagnostic<AnchoredSpan, ModuleId>) => void;
  /** The module the body is in, which an earlier use named by a report is in too. */
  readonly module: ModuleId;
  /** The name of the declaration that introduces `parameter`, as a message names it. */
  readonly ownerNameOf: (parameter: ParameterKey) => string;
}

export class OpenLocals {
  readonly #fitting: Fitting;
  readonly #reporting: LocalsReporting;
  readonly #root: Inference;
  /** The innermost open scope's system holding every one of `held`, if any (`#owner`). */
  readonly #scopeOwning: (held: ReadonlySet<OpenKey>) => Inference | undefined;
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
    reporting: LocalsReporting,
    scopeOwning: (held: ReadonlySet<OpenKey>) => Inference | undefined,
  ) {
    this.#fitting = fitting;
    this.#reporting = reporting;
    this.#root = new Inference([], fitting, undefined, { notesConflictingUses: true });
    this.#scopeOwning = scopeOwning;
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
   * into (constraint-scope.ts), open, each settling as `settlingOf` says; the scope hands them to
   * its lender, their owner from then on.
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
   * so far and fixed; one they can't settle reported as at the body's end (`#reportUnsettled`), read
   * as the error type from here on.
   */
  settleNow(type: Type, site: NodeOf<string>): Type {
    const owner = this.owner();
    for (const variable of openKeysIn(type)) {
      const read = this.#readByChoices.get(variable);
      if (read !== undefined) {
        this.#readByChoices.delete(variable);
        owner.match(openKeyType(variable), read, site);
      }
    }
    owner.fixIn(type, (variable) => this.#settlings.get(variable) ?? settlesFreely, { site });
    for (const variable of openKeysIn(fixedIn(type, owner.reading))) {
      if (this.#settlings.has(variable)) {
        this.#reportUnsettled(variable, usesOf(owner.reading, variable));
        owner.settleAs(openKeyType(variable), errorType);
      }
    }
    return fixedIn(type, owner.reading);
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
    root.solveJointly((variable) => {
      const own = this.#settlings.get(variable) ?? settlesFreely;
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

  /** The system owning the variables now: the innermost open scope holding them, else the root. */
  owner(): Inference {
    return this.#scopeOwning(this.held()) ?? this.#root;
  }

  /**
   * Reports why `variable` couldn't be settled: its uses agree on no one type, at the use that
   * leaves none, naming an earlier one (conflicting-uses.ts), or as too large to decide where only
   * a question past its budget makes them disagree; else nothing decides it where it flows out.
   */
  #reportUnsettled(variable: OpenKey, uses: readonly BoundUse[]): void {
    const settling = this.#settlings.get(variable) ?? settlesFreely;
    const pair = conflictingUses({ variable, settling, fitting: this.#fitting }, uses);
    const at = pair?.later.bound.site;
    const earlier = pair?.earlier.bound.site;
    if (pair === undefined || at === undefined || earlier === undefined) {
      this.#reportUndecided(variable);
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

  /**
   * Reports `variable` as nothing decides it: at its literal, whose type is to be written (5300); at
   * a call, whose type arguments are (5100).
   */
  #reportUndecided(variable: OpenKey): void {
    const sited = sitedVariable(variable);
    if (sited === undefined) {
      return;
    }
    const { node, standing } = sited;
    const { report, ownerNameOf } = this.#reporting;
    if (node.kind === 'ArrayLiteral' || node.kind === 'MapLiteral') {
      const literal = node.kind === 'ArrayLiteral' ? '[]' : '[:]';
      report(checkerDiagnostics.emptyCollection(node.span, literal));
      return;
    }
    const name = 'name' in standing ? standing.name.text : standing.kind;
    report(checkerDiagnostics.cannotInfer(node.span, ownerNameOf(standing), name));
  }
}

/** The name of the declaration introducing `parameter`, as a message names it; else its own. */
function declaringNameOf(
  checker: Pick<CheckerContext, 'moduleOf' | 'inputs'>,
  parameter: ParameterKey,
): string {
  if (parameter.kind !== 'TypeBinder') {
    return 'name' in parameter ? parameter.name.text : parameter.kind;
  }
  const owner = parentOf(checker.inputs.treeOf(checker.moduleOf(parameter)), parameter);
  return owner !== undefined && 'name' in owner && owner.name?.kind === 'Identifier'
    ? owner.name.text
    : parameter.name.text;
}

/**
 * The open locals of a body in `module`, inferring and reporting through `checker`, owned while a
 * scope holding them is open by the innermost one (`scopeOwning`).
 */
export function openLocalsOf(
  checker: Pick<CheckerContext, 'fitting' | 'report' | 'moduleOf' | 'inputs'>,
  module: ModuleId,
  scopeOwning: (held: ReadonlySet<OpenKey>) => Inference | undefined,
): OpenLocals {
  return new OpenLocals(
    checker.fitting,
    {
      report: (diagnostic) => checker.report(module, diagnostic),
      module,
      ownerNameOf: (parameter) => declaringNameOf(checker, parameter),
    },
    scopeOwning,
  );
}
