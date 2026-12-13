/**
 * Parameter words checked against what functions do (§6.1, §6.4; proposal 25B, rule 4), over one
 * checker's program: `esc` where a by-value parameter is kept after the call, `mut` where it is
 * changed, `confined` where only parameters are written. What a function does is its `nodes` grain
 * summary (`Lifetimes.summaryOf`, `closureSummaryOf`), so a keep through any callee counts, and its
 * flow, for changes a summary doesn't follow.
 *
 * - **A declared function** (a local `fn` too) writes its words: a plain parameter kept is an error
 *   offering `esc` or a `clone`, a word it never needs a warning. A function value kept or given in
 *   the result is called after the call, so it needs `esc` too (rule 4).
 * - **A lambda** is no signature: its words are its expected item's, which it must keep to, so one
 *   keeping a plain parameter keeps a `clone` instead (rule 4), and only where the value may hold an
 *   unbounded node, where keeping it can copy. Words it inherits are never warned about.
 * - **Natives** are checked against their summaries too, which they derive from their claims and
 *   signatures, so a claim and what callers assume can't disagree; having no body, they are never
 *   warned about.
 * - **What the summaries can't tell kept** is left as written: a value no summary follows (a struct
 *   of `Int`s, rule 5's tracking), and one holding no unbounded node, which is one node with the
 *   handles it holds, so keeping a handle of it reads as keeping it, though no copy follows.
 * - **A word never needed** is warned of, but where the body drops the parameter (§16), which only a
 *   word lets it do.
 * - **Reported per function,** an entry each, after the module's lifetimes, whose summaries it reads.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import { languageModules } from '../../../../foundation/language/well-known/index.ts';
import { testingFunctions } from '../../../../foundation/language/well-known/testing.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { functionsOf } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { ParameterWords } from '../../../syntax/types/passed-types.ts';
import type { NestedParameter } from '../../check.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { CheckedFunction } from '../../surface/body/checked-function.ts';
import { referenceParameters } from '../../surface/flow/flow-graph.ts';
import type { FlowFunction } from '../../surface/flow/flow-ir.ts';
import type { ByValue } from '../../types/type/functions/passing.ts';
import { type WordsTaken, wordsTakenBy } from '../../types/type/functions/words-taken.ts';
import type { Type } from '../../types/type/index.ts';
import { bodyFlowOf, codeBodiesOf, codeFlowsOf } from '../flow/function-code.ts';
import { nestedFlowsOf } from '../lends/closure-writes.ts';
import type { Lifetimes } from '../lifetimes/lifetimes.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';
import { isUnboundedSize } from '../lifetimes/type-facts/externs.ts';
import { type TypeRelations, typeRelations } from '../lifetimes/type-facts/relations.ts';
import { changesParameter, type PassingOf } from './changed.ts';
import { confinedDiagnostics } from './confined.ts';
import { keepSitesOf } from './keep-sites.ts';
import { givesParameter, keepsParameter } from './kept.ts';
import { type MockReader, mockDiagnostics } from './mocks.ts';

type WordsLifetimes = Pick<
  Lifetimes,
  'summaryOf' | 'summaryAt' | 'closureSummaryOf' | 'followsCopiesOf'
>;

/** A function whose words are checked: its parameters, what it does, and its flow if it has code. */
interface Subject {
  readonly parameters: readonly NestedParameter[];
  readonly summary: Summary;
  readonly flow: FlowFunction | undefined;
  /** Whether it is a lambda, whose words are its expected type's (the banner). */
  readonly isLambda: boolean;
}

export class Words {
  readonly #checker: CheckerContext;
  readonly #lifetimes: WordsLifetimes;
  readonly #relations: TypeRelations;
  readonly #reports: EntryTable<CheckerNote, FunctionDeclaration, void, ModuleId>;

  constructor(checker: CheckerContext, lifetimes: WordsLifetimes) {
    this.#checker = checker;
    this.#lifetimes = lifetimes;
    this.#relations = typeRelations(checker, {
      isUnbounded: (type) => isUnboundedSize(checker, type),
    });
    this.#reports = checker.entries.table({
      name: 'word reports',
      compute: (declaration: FunctionDeclaration, module: ModuleId) =>
        this.#report(declaration, module),
    });
  }

  /** Reports what the rule finds in `module`'s functions. */
  check(module: ModuleId): void {
    for (const declaration of functionsOf({ items: this.#checker.inputs.itemsOf(module) })) {
      this.#reports.get(declaration, module);
    }
  }

  #report(declaration: FunctionDeclaration, module: ModuleId): void {
    const checker = this.#checker;
    const flow = bodyFlowOf(checker, declaration);
    // A requirement's words are its witnesses' to keep to, and a fields function writes none; the
    // lambdas their defaults make are checked all the same.
    const own: Subject | undefined =
      flow === undefined && !declaration.isExtern
        ? undefined
        : {
            parameters: checker.parametersOf(declaration),
            summary: this.#lifetimes.summaryOf(declaration),
            flow,
            isLambda: false,
          };
    const diagnostics = [
      ...(own === undefined ? [] : this.#subjectDiagnostics(own)),
      ...(own !== undefined && declaration.isConfined ? confinedDiagnostics(declaration, own) : []),
      ...this.#nestedSubjects(declaration).flatMap((nested) => this.#subjectDiagnostics(nested)),
      ...this.#mockDiagnostics(declaration),
    ];
    for (const diagnostic of diagnostics) {
      checker.report(module, diagnostic);
    }
  }

  /** What the `mock` calls of `declaration`'s code, and of its closures, get wrong (mocks.ts). */
  #mockDiagnostics(declaration: FunctionDeclaration): readonly Diagnostic<AnchoredSpan>[] {
    const checker = this.#checker;
    const mocks = checker.languageFunctions(languageModules.testing, testingFunctions.mock);
    if (mocks.length === 0) {
      return [];
    }
    const lifetimes = this.#lifetimes;
    const reader: MockReader = {
      checker,
      summaryAt: (call) => lifetimes.summaryAt(call),
      closureSummaryOf: (closure) => lifetimes.closureSummaryOf(declaration, closure),
      mayAlias: this.#relations.mayAlias,
    };
    return codeFlowsOf(checker, declaration).flatMap((flow) =>
      [flow, ...nestedFlowsOf(flow)].flatMap((each) =>
        mockDiagnostics(reader, each, (call) => mocks.includes(call.function)),
      ),
    );
  }

  /** The lambdas and local functions `declaration`'s code makes, at any depth, with what they do. */
  #nestedSubjects(declaration: FunctionDeclaration): readonly Subject[] {
    const bodies = codeBodiesOf(this.#checker, declaration);
    return codeFlowsOf(this.#checker, declaration).flatMap((flow) =>
      nestedFlowsOf(flow).flatMap((nested): readonly Subject[] => {
        const node = nested.root;
        const checked =
          node.kind === 'Lambda' || node.kind === 'FunctionDeclaration'
            ? bodies.map((body) => body.functionOf(node)).find((each) => each !== undefined)
            : undefined;
        const summary = this.#lifetimes.closureSummaryOf(declaration, nested);
        return checked === undefined || summary === undefined
          ? []
          : [subjectOf(checked, { summary, flow: nested, isLambda: node.kind === 'Lambda' })];
      }),
    );
  }

  /** What `subject`'s words get wrong, each parameter in order. */
  #subjectDiagnostics(subject: Subject): readonly Diagnostic<AnchoredSpan>[] {
    return subject.parameters.flatMap((parameter, index) =>
      this.#parameterDiagnostics(subject, parameter, index),
    );
  }

  #parameterDiagnostics(
    subject: Subject,
    parameter: NestedParameter,
    index: number,
  ): readonly Diagnostic<AnchoredSpan>[] {
    const { passing, type, node } = parameter;
    const taken = this.#checkedWords(parameter);
    if (taken === undefined || passing.kind !== 'value') {
      return [];
    }
    const { summary } = subject;
    const name = node.name?.text ?? '_';
    const isFunction = taken === 'esc';
    const escapes =
      keepsParameter(summary, index) || (isFunction && givesParameter(summary, index));
    const written = node.kind === 'Parameter' ? node.words : undefined;
    if (escapes && !passing.esc) {
      const kept = this.#keptDiagnostic(subject, { name, index, type, isFunction });
      return kept === undefined ? [] : [kept(node.span)];
    }
    return warnsOf(subject, index, written)
      ? this.#unneededWords(subject, {
          index,
          span: node.span,
          name,
          escapes,
          isFunction,
          written,
          passing,
        })
      : [];
  }

  /** The warnings for words `subject`'s parameter writes and its body never needs. */
  #unneededWords(subject: Subject, read: ParameterReading): readonly Diagnostic<AnchoredSpan>[] {
    const { index, span, name, escapes, isFunction, written, passing } = read;
    // A word the lambda's expected type gave, not one it wrote, is no word of its own to drop.
    const esc = passing.esc && (written?.esc ?? true);
    const mut = passing.mut && (written?.mut ?? true);
    const unneeded: Diagnostic<AnchoredSpan>[] = [];
    if (esc && !escapes && !keepsParameter(subject.summary, index, true)) {
      unneeded.push(checkerDiagnostics.escNeverKept(span, name));
    }
    // `mut` on a function value is misplaced (types/written/written-words.ts), not unneeded.
    if (mut && !isFunction && !this.#changes(subject, index)) {
      unneeded.push(checkerDiagnostics.mutNeverChanged(span, name));
    }
    return unneeded;
  }

  /**
   * The words a parameter's type takes, where its words are checked: a type taking some,
   * whose keeps the summaries tell. A rest parameter writes no word: a pack's items take their own
   * from the pack (§8.1).
   */
  #checkedWords({ type, rest }: NestedParameter): WordsTaken | undefined {
    const taken = wordsTakenBy(type);
    return taken !== 'none' && rest === undefined && this.#knowsKeeps(type, taken)
      ? taken
      : undefined;
  }

  /** Whether `subject`'s body changes parameter `index`, or hands it to what does. */
  #changes({ flow, summary }: Subject, index: number): boolean {
    const passingOf = this.#passingOf;
    return flow === undefined || changesParameter(flow, index, { summary, passingOf });
  }

  /**
   * Whether the summaries tell whether a parameter of `type` is kept (the banner): a function value,
   * or a value that may hold an unbounded node. Any other value is one node with the handles it
   * holds, so keeping one of those reads as keeping it, which no copy follows from.
   */
  #knowsKeeps(type: Type, taken: WordsTaken): boolean {
    return (
      this.#lifetimes.followsCopiesOf(type) &&
      (taken === 'esc' || this.#relations.holdsUnbounded(type))
    );
  }

  /** The error for a plain parameter `subject` keeps, if its kind reports one (the banner). */
  #keptDiagnostic(
    subject: Subject,
    kept: {
      readonly name: string;
      readonly index: number;
      readonly type: Type;
      readonly isFunction: boolean;
    },
  ): ((span: AnchoredSpan) => Diagnostic<AnchoredSpan>) | undefined {
    const { name, index, type, isFunction } = kept;
    if (subject.isLambda && !this.#relations.holdsUnbounded(type)) {
      return undefined;
    }
    if (isFunction && !subject.isLambda) {
      return (span) => checkerDiagnostics.functionParameterEscapes(span, name);
    }
    const sites = subject.flow === undefined ? [] : this.#keepSites(subject.flow, index, subject);
    return subject.isLambda
      ? (span) => checkerDiagnostics.lambdaKeepsParameter(span, name, sites)
      : (span) => checkerDiagnostics.keptPlainParameter(span, name, sites);
  }

  #keepSites(flow: FlowFunction, index: number, subject: Subject): readonly AnchoredSpan[] {
    const lifetimes = this.#lifetimes;
    return keepSitesOf(flow, index, {
      summaryOf: ({ call }) => (call.kind === 'function' ? lifetimes.summaryAt(call) : undefined),
      references: referenceParameters(flow, subject.parameters),
    });
  }

  /** How a parameter a flow's call fills takes its argument (changed.ts). */
  readonly #passingOf: PassingOf = (flow, call, parameter) => {
    if (call.op === 'call') {
      return this.#checker.parametersOf(call.call.function)[parameter]?.passing;
    }
    const callee = flow.values[call.callee]?.type;
    return callee?.kind === 'function' ? callee.parameters[parameter]?.passing : undefined;
  };
}

/** Whether `flow` releases its parameter at `index` with `drop`. */
function isDropped(flow: FlowFunction, index: number): boolean {
  const parameter = flow.parameters[index];
  return flow.blocks.some(({ operations }) =>
    operations.some(
      (operation) =>
        operation.op === 'release' &&
        operation.reason === 'drop' &&
        parameter !== undefined &&
        operation.values.includes(parameter),
    ),
  );
}

function subjectOf(
  checked: CheckedFunction,
  { summary, flow, isLambda }: Omit<Subject, 'parameters'>,
): Subject {
  return { parameters: checked.parameters, summary, flow, isLambda };
}

/**
 * Whether an unneeded word of `subject`'s parameter `index` is warned of: one a lambda writes, or
 * a declared function's, in a body this checker sees, unless the body `drop`s it, which needs a
 * word (§16).
 */
function warnsOf(
  { flow, isLambda }: Subject,
  index: number,
  written: ParameterWords | undefined,
): boolean {
  return flow !== undefined && (!isLambda || written !== undefined) && !isDropped(flow, index);
}

/** What the check read of one parameter: its words, and what its function does with it. */
interface ParameterReading {
  readonly index: number;
  readonly span: AnchoredSpan;
  readonly name: string;
  readonly escapes: boolean;
  readonly isFunction: boolean;
  readonly written: ParameterWords | undefined;
  readonly passing: ByValue;
}
