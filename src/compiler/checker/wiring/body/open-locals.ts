/**
 * A body's open locals (proposal 21, Rule 3): the type arguments a local's declaration didn't fix,
 * an empty `[]` or `[:]`'s or those of a call no argument decides (`make()`, `holder()`), held open
 * as variables of one system, which the uses of the locals holding them bound, and settled once
 * the body is checked. A local initialized from another (`const ys = xs`) holds the same variables,
 * so they settle after the last of them.
 *
 * - The system is a root inference holding only these variables. A constraint scope opened while
 *   it exists starts as a copy of it, so the calls it joins see them as unknown, and hands back what
 *   it learned of them once it has settled its own (constraint-scope.ts). A use bounds them by its
 *   position, as a call bounds its own variables: a value flowing in from below, a place read into
 *   from above, and an exact position, as a method's receiver, makes the callee's own parameter one
 *   of them (types/inference/infer.ts `matchReceiver`). Each bound records the use that gave it.
 * - What is checked against a type holding them waits for them to settle (`whenSettled`), and a
 *   place one is read into outside any scope bounds it as an argument would (`bound`).
 * - A choice made now (Rule 2) settles what it reads first (`settleNow`): a member of a value whose
 *   type one is, or the overload an argument of one chooses, by the uses so far, as settling would;
 *   one nothing decides yet is the error 5300 asks the type to be written for, at its literal.
 * - Settling follows §8.1's five steps, each variable as its own construct settles it: a mark to the
 *   least its uses allow, `simple` with none, by its call's default. One with no bound and no default
 *   settles to `Never` where its type stays in the body; where it flows out (an inferred result),
 *   nothing that could decide it is left, so it is error 5300 at its literal, as it was without uses,
 *   or the call's type arguments can't be inferred (5100).
 * - Uses no one type allows are an error at the latest, in the code's order, naming the first. A use
 *   whose bound disagrees with the earlier ones is noted rather than refused (`notingConflictingUses`,
 *   types/inference/binding.ts), so the variable settles to nothing and the use is the one named.
 * - What it settled to is written into the body's records once (body-checker.ts), so no fact keeps
 *   one of its variables.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../../program/program.ts';
import { parentOf } from '../../../syntax/tree/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { type Fitting, fitOf } from '../../types/fitting/fit/index.ts';
import { Inference } from '../../types/inference/infer.ts';
import { type Settling, type SettlingOf, settlesFreely } from '../../types/inference/settle.ts';
import type { Bound, VariableBounds } from '../../types/inference/variable-bounds.ts';
import type { Substitution } from '../../types/parts/substitution.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { OpenKey, ParameterKey, Type } from '../../types/type/index.ts';
import { openKeyType } from '../../types/type/index.ts';
import { baseOf, errorType, neverType } from '../../types/type/primitives.ts';
import { budgetHolding, notingConflictingUses } from '../../types/type/type-rules.ts';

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
  /** The variables held open, each settling as the construct that left it open settles it. */
  readonly #settlings = new Map<OpenKey, Settling>();
  /** What flows out of the body, where a variable no use bounds is left undecided. */
  readonly #escaping: Type[] = [];
  /** What waits for the variables to settle. */
  readonly #waiting: ((solved: (type: Type) => Type) => void)[] = [];

  constructor(fitting: Fitting, reporting: LocalsReporting) {
    this.#fitting = fitting;
    this.#reporting = reporting;
    this.#root = new Inference([], notingConflictingUses(fitting));
  }

  /** A system for a constraint scope to start from: a copy of this one (`Inference` `copying`). */
  copy(): Inference {
    return new Inference([], this.#fitting, undefined, { copying: this.#root });
  }

  /** The variables held open. */
  held(): ReadonlySet<OpenKey> {
    return new Set(this.#settlings.keys());
  }

  /** Whether `type` mentions a variable held open. */
  holds(type: Type): boolean {
    return openKeysIn(type).some((key) => this.#settlings.has(key));
  }

  /** Holds `variables` of `inference` open, a literal's whose declaration left them to its uses. */
  open(inference: Inference, variables: readonly OpenKey[]): void {
    inference.handBackTo(this.#root, new Set(variables));
    for (const variable of variables) {
      this.#settlings.set(variable, settlesFreely);
    }
  }

  /**
   * Takes back what `scope`, a constraint scope's root, learned of the variables held open, and its
   * own `opened` ones, left to the uses of the local they went into; each settling as `settlingOf`
   * says (constraint-scope.ts).
   */
  takeBack(scope: Inference, opened: ReadonlySet<OpenKey>, settlingOf: SettlingOf): void {
    scope.handBackTo(this.#root, opened);
    for (const variable of opened) {
      this.#settlings.set(variable, settlingOf(variable));
    }
  }

  /** Bounds what `found` holds open by `expected`, a place it is read into at `site`, if written. */
  bound(found: Type, expected: Type, site?: NodeOf<string>): void {
    this.#root.match(expected, found, site);
  }

  /**
   * `type` where it must be exactly `as`, an exact position: what it holds open equated with what
   * stands there in `as`, as it is then fixed; `type` as it is where they can't be equal.
   */
  exactly(type: Type, as: Type): Type {
    return this.#root.matchExactly(type, as) ? this.#root.fixedIn(type) : type;
  }

  /**
   * `type`, read by a choice made now (Rule 2), with each variable it holds open settled by the uses
   * so far and fixed; one they can't settle reported as at the body's end (`#reportUnsettled`), read
   * as the error type from here on.
   */
  settleNow(type: Type): Type {
    this.#root.fixIn(type, (variable) => this.#settlings.get(variable) ?? settlesFreely);
    for (const variable of openKeysIn(this.#root.fixedIn(type))) {
      if (this.#settlings.has(variable)) {
        this.#reportUnsettled(variable, this.#root.boundsOf(variable));
        this.#root.settleAs(openKeyType(variable), errorType);
      }
    }
    return this.#root.fixedIn(type);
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
    for (const [variable, bounds] of root.unsettled()) {
      this.#reportUnsettled(variable, bounds);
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

  /**
   * Reports why `variable` couldn't be settled: its uses agree on no one type, or nothing decides
   * it where it flows out.
   */
  #reportUnsettled(variable: OpenKey, bounds: VariableBounds): void {
    const uses = usesOf(bounds);
    const [first] = uses;
    const latest = uses.at(-1);
    if (first?.site === undefined || latest?.site === undefined || first === latest) {
      this.#reportUndecided(variable);
      return;
    }
    const shown = (bound: Bound) =>
      typeText('fresh' in bound && bound.fresh === true ? baseOf(bound.type) : bound.type);
    const { report, module } = this.#reporting;
    if (this.#apartOnlyPastBudget(first.type, latest.type)) {
      const question = 'Which type its uses give this';
      report(checkerDiagnostics.questionTooLarge(latest.site.span, question));
      return;
    }
    report({
      ...checkerDiagnostics.localUses(latest.site.span, shown(latest), shown(first)),
      related: [{ message: 'the earlier use', module, span: first.site.span }],
    });
  }

  /**
   * Whether uses of `first` and `latest` disagree only as a question past its budget, counted as
   * no, makes them: one way, one fits the other with it holding, never without (Rule 2).
   */
  #apartOnlyPastBudget(first: Type, latest: Type): boolean {
    const holding = budgetHolding(this.#fitting);
    const onlyHolding = (found: Type, expected: Type) =>
      fitOf(found, expected, this.#fitting) === undefined &&
      fitOf(found, expected, holding) !== undefined;
    return onlyHolding(first, latest) || onlyHolding(latest, first);
  }

  /**
   * Reports `variable` as nothing decides it: at its literal, whose type is to be written (5300); at
   * a call, whose type arguments are (5100).
   */
  #reportUndecided(variable: OpenKey): void {
    const origin = variable.kind === 'Variable' ? variable.origin : undefined;
    if (origin?.of !== 'parameter' || origin.site.kind !== 'at') {
      return;
    }
    const { node } = origin.site;
    const { report, ownerNameOf } = this.#reporting;
    if (node.kind === 'ArrayLiteral' || node.kind === 'MapLiteral') {
      const literal = node.kind === 'ArrayLiteral' ? '[]' : '[:]';
      report(checkerDiagnostics.emptyCollection(node.span, literal));
      return;
    }
    const { standing } = origin;
    const name = 'name' in standing ? standing.name.text : standing.kind;
    report(checkerDiagnostics.cannotInfer(node.span, ownerNameOf(standing), name));
  }
}

/**
 * The bounds of `bounds` a use written in the code gave, in the code's order; one given inside
 * another's use, as a call's argument fitted again inside the call, is that use.
 */
function usesOf({ equal, lower, upper }: VariableBounds): readonly Bound[] {
  const sited = [...(equal === undefined ? [] : [equal]), ...lower, ...upper].filter(
    (bound) => bound.site !== undefined,
  );
  const inside = (bound: Bound, other: Bound) =>
    bound !== other &&
    bound.site?.span.segment === other.site?.span.segment &&
    (other.site?.span.from ?? 0) <= (bound.site?.span.from ?? 0) &&
    (bound.site?.span.to ?? 0) <= (other.site?.span.to ?? 0) &&
    bound.site !== other.site;
  return sited
    .filter((bound) => !sited.some((other) => inside(bound, other)))
    .sort((one, other) => (one.site?.span.from ?? 0) - (other.site?.span.from ?? 0));
}

/** The name of the declaration introducing `parameter`, as a message names it; else its own. */
function declaringNameOf(
  checker: Pick<CheckerContext, 'moduleOf' | 'inputs'>,
  parameter: ParameterKey,
): string {
  if (parameter.kind !== 'TypeParameter') {
    return 'name' in parameter ? parameter.name.text : parameter.kind;
  }
  const owner = parentOf(checker.inputs.treeOf(checker.moduleOf(parameter)), parameter);
  return owner !== undefined && 'name' in owner && owner.name?.kind === 'Identifier'
    ? owner.name.text
    : parameter.name.text;
}

/** The open locals of a body in `module`, inferring and reporting through `checker`. */
export function openLocalsOf(
  checker: Pick<CheckerContext, 'fitting' | 'report' | 'moduleOf' | 'inputs'>,
  module: ModuleId,
): OpenLocals {
  return new OpenLocals(checker.fitting, {
    report: (diagnostic) => checker.report(module, diagnostic),
    module,
    ownerNameOf: (parameter) => declaringNameOf(checker, parameter),
  });
}
