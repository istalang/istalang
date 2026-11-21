/**
 * A body's open locals (proposal 21, Rule 3): the type arguments a local's declaration didn't fix,
 * an empty `[]` or `[:]`'s or those of a call no argument decides (`holder()`), held open as
 * variables of one system, which the uses of the locals holding them bound, and settled once the
 * body is checked. A local initialized from another (`const ys = xs`) holds the same variables, so
 * they settle after the last of them.
 *
 * - The system is a root inference holding only these variables. A constraint scope opened while
 *   it exists starts as a copy of it, so the calls it joins see them as unknown, and hands back what
 *   it learned of them once it has settled its own (constraint-scope.ts). A use bounds them by its
 *   position, as a call bounds its own variables: a value flowing in from below, a place read into
 *   from above, and an exact position, as a method's receiver, makes the callee's own parameter one
 *   of them (types/inference/infer.ts `matchReceiver`).
 * - What is checked or recorded against a type holding them waits for them to settle (`whenSettled`),
 *   and a place one is read into outside any scope bounds it as an argument would (`bound`).
 * - Settling follows §8.1's five steps, each variable as its own construct settles it: a mark to the
 *   least its uses allow, `simple` with none, by its call's default. One with no bound and no default
 *   settles to `Never` where its type stays in the body; where it flows out (an inferred result),
 *   nothing that could decide it is left, so it is error 5300 at its literal, as it was without uses,
 *   or the call's type arguments can't be inferred (5100).
 * - Uses no one type allows are an error at the latest, naming the first.
 * - What it solved is a substitution the body's facts are read through (body-checker.ts), so no fact
 *   holds one of its variables once it has settled.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../../program/program.ts';
import { parentOf } from '../../../syntax/tree/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { Fitting } from '../../types/fitting/fit/index.ts';
import { Inference } from '../../types/inference/infer.ts';
import {
  hasBounds,
  type Settling,
  type SettlingOf,
  settlesFreely,
} from '../../types/inference/settle.ts';
import type { Substitution } from '../../types/parts/substitution.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { OpenKey, ParameterKey, Type } from '../../types/type/index.ts';
import { openKeyType } from '../../types/type/index.ts';
import { baseOf, neverType } from '../../types/type/primitives.ts';

/** What settling the open locals reports through (`localsReportingOf`). */
export interface LocalsReporting {
  readonly report: (diagnostic: Diagnostic<AnchoredSpan, ModuleId>) => void;
  /** The module the body is in, which an earlier use named by a report is in too. */
  readonly module: ModuleId;
  /** The name of the declaration that introduces `parameter`, as a message names it. */
  readonly ownerNameOf: (parameter: ParameterKey) => string;
}

export class OpenLocals {
  readonly #fitting: Fitting;
  readonly #root: Inference;
  /** How each variable settles, as the construct that left it open settles it. */
  readonly #settlings = new Map<OpenKey, Settling>();
  /** What flows out of the body, where a variable no use bounds is left undecided. */
  readonly #escaping: Type[] = [];
  /** What waits for the variables to settle. */
  readonly #waiting: ((solved: (type: Type) => Type) => void)[] = [];

  constructor(fitting: Fitting) {
    this.#fitting = fitting;
    this.#root = new Inference([], fitting);
  }

  /** A system for a constraint scope to start from: a copy of this one (`Inference` `copying`). */
  copy(): Inference {
    return new Inference([], this.#fitting, undefined, { copying: this.#root });
  }

  /** The variables held open. */
  held(): ReadonlySet<OpenKey> {
    return new Set(this.#root.system.reading.variables());
  }

  /** Whether `type` mentions a variable held open. */
  holds(type: Type): boolean {
    return this.#root.mentionsVariables(type);
  }

  /** Holds `inference`'s variables open, a literal's whose declaration left them to its uses. */
  open(inference: Inference): void {
    inference.commitTo(this.#root);
  }

  /**
   * Takes back what `scope`, a constraint scope's root, learned of the variables held open, and its
   * own `opened` ones, left to the uses of the local they went into; each settling as `settlingOf`
   * says (constraint-scope.ts).
   */
  takeBack(scope: Inference, opened: ReadonlySet<OpenKey>, settlingOf: SettlingOf): void {
    scope.system.handBack(this.#root.system, opened);
    for (const variable of opened) {
      this.#settlings.set(variable, settlingOf(variable));
    }
  }

  /** Bounds what `found` holds open by `expected`, a place it is read into, as an argument. */
  bound(found: Type, expected: Type): void {
    this.#root.match(expected, found);
  }

  /**
   * `type` where it must be exactly `as`, an exact position: what it holds open equated with what
   * stands there in `as`, as it is then fixed; `type` as it is where they can't be equal.
   */
  exactly(type: Type, as: Type): Type {
    return this.#root.matchExactly(type, as) ? this.#root.fixedIn(type) : type;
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
  settle(reporting: LocalsReporting): Substitution {
    const escaping = new Set(this.#escaping.flatMap((type) => openKeysIn(type)));
    const { system } = this.#root;
    const isUnbound = (variable: OpenKey) => !hasBounds(system.boundsOf(variable));
    system.solve((variable) => {
      const own = this.#settlings.get(variable) ?? settlesFreely;
      return {
        admits: own.admits,
        defaultOf: (parameter, found) =>
          own.defaultOf(parameter, found) ??
          (isUnbound(parameter) && !escaping.has(parameter) ? neverType : undefined),
      };
    });
    const solved = (type: Type) => this.#root.solved(type);
    const settled = new Map<OpenKey, Type>();
    for (const variable of this.held()) {
      const type = solved(openKeyType(variable));
      settled.set(variable, type);
      if (type.kind === 'error') {
        this.#reportUnsettled(variable, reporting);
      }
    }
    for (const work of this.#waiting) {
      work(solved);
    }
    return settled;
  }

  /**
   * Reports why `variable` couldn't be settled: nothing decides it where it flows out, or its uses
   * agree on no one type.
   */
  #reportUnsettled(variable: OpenKey, { report, module, ownerNameOf }: LocalsReporting): void {
    const origin = variable.kind === 'Variable' ? variable.origin : undefined;
    const site =
      origin?.of === 'parameter' && origin.site.kind === 'at' ? origin.site.node : undefined;
    const { lower, upper } = this.#root.system.boundsOf(variable);
    // A use is a bound a construct written somewhere gave; a fit checked again once settled gives
    // its bound again, from nowhere.
    const uses = [...lower, ...upper].filter((bound) => bound.by?.site !== undefined);
    const [first] = uses;
    const latest = uses.at(-1);
    const span = latest?.by?.site?.span;
    if (first !== undefined && latest !== undefined && first !== latest && span !== undefined) {
      const shown = (bound: (typeof uses)[number]) =>
        typeText('fresh' in bound && bound.fresh ? baseOf(bound.type) : bound.type);
      const earlier = first.by?.site?.span;
      report({
        ...checkerDiagnostics.localUses(span, shown(latest), shown(first)),
        related:
          earlier === undefined ? [] : [{ message: 'the earlier use', module, span: earlier }],
      });
      return;
    }
    if (site?.kind === 'ArrayLiteral' || site?.kind === 'MapLiteral') {
      report(
        checkerDiagnostics.emptyCollection(site.span, site.kind === 'ArrayLiteral' ? '[]' : '[:]'),
      );
    } else if (site !== undefined && origin?.of === 'parameter') {
      const { standing } = origin;
      const name = 'name' in standing ? standing.name.text : standing.kind;
      report(checkerDiagnostics.cannotInfer(site.span, ownerNameOf(standing), name));
    }
  }
}

/** The name of the declaration introducing `parameter`, as a message names it: else the parameter's. */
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

/** How settling a body's open locals in `module` reports, through `checker`. */
export function localsReportingOf(
  checker: Pick<CheckerContext, 'report' | 'moduleOf' | 'inputs'>,
  module: ModuleId,
): LocalsReporting {
  return {
    report: (diagnostic) => checker.report(module, diagnostic),
    module,
    ownerNameOf: (parameter) => declaringNameOf(checker, parameter),
  };
}
