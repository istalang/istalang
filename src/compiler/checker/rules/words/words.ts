/**
 * Parameter words checked against what functions do (§6.1, §6.4; proposal 25B, rule 4), over one
 * checker's program: `esc` where a by-value parameter is kept after the call, `mut` where it is
 * changed, `confined` where only parameters are written. What a function does is its `nodes` grain
 * summary (`Lifetimes.summaryOf`, `closureSummaryOf`), so a keep through any callee counts, and its
 * flow, for changes a summary doesn't follow.
 *
 * - **A declared function** (a local `fn` too) writes its words: a plain parameter kept is an error
 *   offering `esc` or a `clone`, a word it never needs a warning. A parameter whose own value may
 *   be a function (`mayBeFunction`, a union with one among its members too) kept or given in the
 *   result may be called after the call, so it needs `esc` too (rule 4). The two sides ask apart on
 *   purpose: the parameter's own value, its members only, since a tuple or struct holding a
 *   function is a value, whose return is no keep (rule 4); and whether the result holds that
 *   function anywhere (`Lifetimes.holdsClosure`), inside a product too.
 * - **A rest parameter** writes no word, its items taking theirs from its pack (§6.4), so one it
 *   keeps keeps a `clone`, where the value may hold an unbounded node; a pack only handed on as
 *   one, spread or filling a callee's pack, passes each item as its words say (pack-forwards.ts).
 * - **A lambda** is no signature: its words are its expected item's, which it must keep to, so one
 *   keeping a plain parameter keeps a `clone` instead (rule 4), and only where the value may hold an
 *   unbounded node, where keeping it can copy. Words it inherits are never warned about.
 * - **Natives** are checked against their summaries too, which they derive from their claims and
 *   signatures, so a claim and what callers assume can't disagree; having no body, they are never
 *   warned about.
 * - **What the summaries can't tell kept** keeps its `esc` as written: a value no summary follows
 *   (a struct of `Int`s, rule 5's tracking), and one holding no unbounded node, which is one node
 *   with the handles it holds, so keeping a handle of it reads as keeping it, though no copy
 *   follows. Its `mut` is still checked, against the changes its flow makes.
 * - **A word never needed** is warned of, but where the body drops the parameter (§16), which only a
 *   word lets it do.
 * - **Reported per function,** an entry each, after the module's lifetimes, whose summaries it reads.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { functionsOf } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { ParameterWords } from '../../../syntax/types/signatures.ts';
import type { NestedParameter } from '../../check.ts';
import type { CheckerContext, CheckerNote, ModuleItems } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { CheckedFunction } from '../../surface/body/checked-function.ts';
import { referenceParameters } from '../../surface/flow/flow-graph.ts';
import type { FlowFunction } from '../../surface/flow/flow-ir.ts';
import { bodyValueOf } from '../../types/type/functions/function-qualifiers.ts';
import type { ByValue } from '../../types/type/functions/passing.ts';
import { mayBeFunction, wordsTakenBy } from '../../types/type/functions/words-taken.ts';
import type { Type } from '../../types/type/index.ts';
import { codeBodiesOf, codeFlowsOf, nestedFlowsOf } from '../flow/function-code.ts';
import type { Lifetimes } from '../lifetimes/lifetimes.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';
import { isUnboundedSize } from '../lifetimes/type-facts/externs.ts';
import { type TypeRelations, typeRelations } from '../lifetimes/type-facts/relations.ts';
import { changesParameter } from './changed.ts';
import { confinedDiagnostics } from './confined.ts';
import { fieldToReadFirst } from './field-reads.ts';
import { keepSitesOf } from './keep-sites.ts';
import { givesParameter, keepsParameter } from './kept.ts';
import { forwardsPackOnly } from './pack-forwards.ts';

type WordsLifetimes = Pick<
  Lifetimes,
  'summaryOf' | 'summaryAt' | 'closureSummaryOf' | 'followsCopiesOf' | 'holdsClosure'
>;

/** A function whose words are checked: its parameters, what it does, and its flow if it has code. */
interface Subject {
  readonly parameters: readonly NestedParameter[];
  /** What its call gives: its result, or what the future an async one's call gives settles with. */
  readonly given: Type;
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

  /** Reports what the rule finds in the functions of `items`, of `module`. */
  check(module: ModuleId, items: ModuleItems): void {
    for (const declaration of functionsOf({ items })) {
      this.#reports.get(declaration, module);
    }
  }

  #report(declaration: FunctionDeclaration, module: ModuleId): void {
    const checker = this.#checker;
    const flow = checker.bodyFlowOf(declaration);
    // A requirement's words are its witnesses' to keep to, and a fields function writes none; the
    // lambdas their defaults make are checked all the same.
    const own: Subject | undefined =
      flow === undefined && !declaration.isExtern
        ? undefined
        : {
            parameters: checker.parametersOf(declaration),
            given: bodyValueOf(checker, declaration.qualifiers, checker.resultOf(declaration)),
            summary: this.#lifetimes.summaryOf(declaration),
            flow,
            isLambda: false,
          };
    const diagnostics = [
      ...(own === undefined ? [] : this.#subjectDiagnostics(own)),
      ...(own !== undefined && declaration.isConfined ? confinedDiagnostics(declaration, own) : []),
      ...this.#nestedSubjects(declaration).flatMap((nested) => this.#subjectDiagnostics(nested)),
    ];
    for (const diagnostic of diagnostics) {
      checker.report(module, diagnostic);
    }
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
    const { passing, type, node, rest } = parameter;
    if (rest !== undefined) {
      return this.#keptRest(subject, parameter, index);
    }
    const { summary } = subject;
    const name = node.name?.text ?? '_';
    const taken = wordsTakenBy(type);
    if (taken === 'none' || passing.kind !== 'value') {
      return [];
    }
    const onlyFunctions = taken === 'esc';
    const mayCall = mayBeFunction(type);
    const knowsKeeps = this.#knowsKeeps(type, mayCall);
    const escapes =
      knowsKeeps &&
      (keepsParameter(summary, index) ||
        (mayCall && this.#lifetimes.holdsClosure(subject.given) && givesParameter(summary, index)));
    const written = node.kind === 'Parameter' ? node.words : undefined;
    if (escapes && !passing.esc) {
      const kept = this.#keptDiagnostic(subject, { name, index, type, mayCall });
      return kept === undefined ? [] : [kept(node.span)];
    }
    return warnsOf(subject, index, written)
      ? this.#unneededWords(subject, {
          index,
          span: node.span,
          name,
          escapes,
          knowsKeeps,
          onlyFunctions,
          written,
          passing,
        })
      : [];
  }

  /** The warnings for words `subject`'s parameter writes and its body never needs. */
  #unneededWords(subject: Subject, read: ParameterReading): readonly Diagnostic<AnchoredSpan>[] {
    const { index, span, name, escapes, knowsKeeps, onlyFunctions, written, passing } = read;
    // A word the lambda's expected type gave, not one it wrote, is no word of its own to drop.
    const esc = passing.esc && (written?.esc ?? true);
    const mut = passing.mut && (written?.mut ?? true);
    const unneeded: Diagnostic<AnchoredSpan>[] = [];
    // Where no summary tells a keep, an `esc` stays as written; a change is read off the flow.
    if (esc && knowsKeeps && !escapes && !keepsParameter(subject.summary, index, true)) {
      unneeded.push(checkerDiagnostics.escNeverKept(span, name));
    }
    // `mut` on a function value is misplaced (types/written/written-words.ts), not unneeded.
    if (mut && !onlyFunctions && !this.#changes(subject, index)) {
      unneeded.push(checkerDiagnostics.mutNeverChanged(span, name));
    }
    return unneeded;
  }

  /** Whether `subject`'s body changes parameter `index`, or hands it to what does. */
  #changes({ flow, summary }: Subject, index: number): boolean {
    const parametersOf = (declaration: FunctionDeclaration) =>
      this.#checker.parametersOf(declaration);
    return flow === undefined || changesParameter(flow, index, { summary, parametersOf });
  }

  /**
   * Whether the summaries tell whether a parameter of `type` is kept (the banner): one that may be
   * a function value (`mayCall`), or a value that may hold an unbounded node. Any other value is
   * one node with the handles it holds, so keeping one of those reads as keeping it, which no copy
   * follows from.
   */
  #knowsKeeps(type: Type, mayCall: boolean): boolean {
    return (
      this.#lifetimes.followsCopiesOf(type) && (mayCall || this.#relations.holdsUnbounded(type))
    );
  }

  /** The error for a plain parameter `subject` keeps, if its kind reports one (the banner). */
  #keptDiagnostic(
    subject: Subject,
    kept: {
      readonly name: string;
      readonly index: number;
      readonly type: Type;
      readonly mayCall: boolean;
    },
  ): ((span: AnchoredSpan) => Diagnostic<AnchoredSpan>) | undefined {
    const { name, index, type, mayCall } = kept;
    if (subject.isLambda && !this.#relations.holdsUnbounded(type)) {
      return undefined;
    }
    if (mayCall && !subject.isLambda) {
      return (span) => checkerDiagnostics.functionParameterEscapes(span, name);
    }
    const sites = subject.flow === undefined ? [] : this.#keepSites(subject.flow, index, subject);
    if (subject.isLambda) {
      return (span) => checkerDiagnostics.lambdaKeepsParameter(span, name, sites);
    }
    const field = sites.length === 0 ? this.#fieldToReadFirst(subject.flow, index) : undefined;
    return (span) => checkerDiagnostics.keptPlainParameter(span, name, sites, field);
  }

  /** A field of the parameter at `index` to offer reading first, where that ends its keep. */
  #fieldToReadFirst(flow: FlowFunction | undefined, index: number): string | undefined {
    const parameter = flow?.parameters[index];
    return flow === undefined || parameter === undefined
      ? undefined
      : fieldToReadFirst(flow, parameter, (type) => this.#knowsKeeps(type, mayBeFunction(type)));
  }

  /**
   * The error for a rest parameter `subject` keeps, a `clone` at its keep sites. It writes no word,
   * a pack's items taking theirs from the pack (§8.1), so one only handed on as a pack keeps none.
   */
  #keptRest(
    subject: Subject,
    { type, node, rest }: NestedParameter,
    index: number,
  ): readonly Diagnostic<AnchoredSpan>[] {
    const { flow, summary } = subject;
    const forwarded =
      rest?.kind === 'pack' &&
      flow !== undefined &&
      forwardsPackOnly(flow, index, {
        restsOf: (callee) => this.#checker.parametersOf(callee),
        summaryAt: (call) => this.#lifetimes.summaryAt(call),
      });
    if (forwarded || !keepsParameter(summary, index) || !this.#relations.holdsUnbounded(type)) {
      return [];
    }
    const sites = flow === undefined ? [] : this.#keepSites(flow, index, subject);
    return [checkerDiagnostics.restParameterKept(node.span, node.name?.text ?? '_', sites)];
  }

  #keepSites(flow: FlowFunction, index: number, subject: Subject): readonly AnchoredSpan[] {
    const lifetimes = this.#lifetimes;
    return keepSitesOf(flow, index, {
      summaryOf: ({ call }) => (call.kind === 'function' ? lifetimes.summaryAt(call) : undefined),
      references: referenceParameters(flow, subject.parameters),
    });
  }

  /** How a parameter a flow's call fills takes its argument (changed.ts). */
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
  { summary, flow, isLambda }: Omit<Subject, 'parameters' | 'given'>,
): Subject {
  return { parameters: checked.parameters, given: checked.result, summary, flow, isLambda };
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
  /** Whether the summaries tell a keep of it (`#knowsKeeps`). */
  readonly knowsKeeps: boolean;
  /** Whether every value of it is a function, where a `mut` is misplaced, not unneeded. */
  readonly onlyFunctions: boolean;
  readonly written: ParameterWords | undefined;
  readonly passing: ByValue;
}
