/**
 * Static lifetimes over one checker's program (design.md): no heap cycle may pass through what
 * reaches a disposable, so counting alone decides when one loses its last holder.
 *
 * - **Bottom up, by summaries** (design.md §5.3): a function's analysis reads the summaries of
 *   what it calls, never their bodies, and a requirement reaching a function's callers is checked
 *   by each call. A group of functions calling each other is solved together, from summaries that
 *   do nothing, until none changes: the lattice over a group's inputs is finite.
 * - **Entries, as the expansion graph keeps them** (design.md §8): what each function calls; its
 *   recursive group, found in what it reaches; each group's analyses; each function's summary,
 *   which an edit keeping its effects leaves equal, so its callers stop there; and each
 *   function's reports, the only entry reading where its findings are. Relevance and the handles a
 *   type may hold are entries per type.
 * - **A caller reads of a callee its summary alone,** one entry per call: whether the callee has a
 *   body is read off its declaration, never off the body, which every edit inside it makes anew.
 *   Each revision validates every entry a module's check reaches, so an entry earns its place only
 *   by cutting work off (tracker P49).
 * - **Lazy:** a module's check reads the summaries of what its functions call, transitively, and
 *   nothing else.
 * - **Reported per module:** `check` reports each finding where it stands, through the
 *   `lifetime reports` entry (findings/reports.ts).
 * - **Two grains** (type-facts/reach.ts, grain-run.ts): cycles are found and reported at the
 *   `handles` grain, where an array is transparent; the facts copies are stated over are summed up
 *   at the `nodes` grain (`summaryAt`), where an unbounded value's node is a node of its own. One
 *   analysis runs at both; the cycle findings never pay for the finer grain.
 */

import { sameItems } from '../../../../foundation/structures/equality.ts';
import { edgesReachedFrom } from '../../../../foundation/structures/graphs/reachable.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { functionsOf } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type {
  ConstantDeclaration,
  ContextConstantDeclaration,
} from '../../../syntax/declarations/index.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { functionCallsWithin } from '../../surface/calls/call-walks.ts';
import type { FunctionCall } from '../../surface/calls/resolved-call.ts';
import type { FlowFunction } from '../../surface/flow/flow-ir.ts';
import type { Type } from '../../types/type/index.ts';
import { codeBodiesOf, codeFlowsOf, hasBody } from '../flow/function-code.ts';
import type { CopyOpening } from './analysis/copy-openings/index.ts';
import { Declared } from './declared.ts';
import type { FindingDeclaration, Violation } from './findings/finding.ts';
import { diagnosticOf, reportedViolations } from './findings/reports.ts';
import { analyzedForCallers, GrainRun } from './grain-run.ts';
import { type Call, groupOf, hasCode } from './groups.ts';
import { type Input, sameInput } from './input.ts';
import { witnessesConvertedIn, witnessesOf } from './summaries/dispatch.ts';
import { mappedSummary, type Summary } from './summaries/summary.ts';
import { transientsIn } from './type-facts/transients.ts';

export class Lifetimes {
  readonly #checker: CheckerContext;
  readonly #callees: EntryTable<CheckerNote, FunctionDeclaration, readonly FunctionDeclaration[]>;
  readonly #groups: EntryTable<CheckerNote, FunctionDeclaration, readonly FunctionDeclaration[]>;
  /** The grain cycles are reported at. */
  readonly #handles: GrainRun;
  /** The grain copies are stated at (proposal 25B, rule 5). */
  readonly #nodes: GrainRun;
  readonly #declared: Declared;
  readonly #reports: EntryTable<CheckerNote, FindingDeclaration, void, ModuleId>;
  readonly #transients: EntryTable<CheckerNote, ModuleId, readonly Input[]>;

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    this.#transients = checker.entries.table({
      name: 'lifetime transients',
      compute: (module: ModuleId) =>
        transientsIn(checker, module, (type) => this.reachesDisposable(type)),
      equal: sameItems(sameInput),
    });
    this.#callees = checker.entries.table({
      name: 'lifetime callees',
      compute: (caller: FunctionDeclaration) => this.#calleesOf(caller),
      equal: sameItems(),
    });
    this.#groups = checker.entries.table({
      name: 'lifetime groups',
      compute: (declaration: FunctionDeclaration) => this.#groupFrom(declaration),
      equal: sameItems(),
    });
    const deps = {
      checker,
      groupOf: (declaration: FunctionDeclaration) => this.#groups.get(declaration),
      calleesOf: (caller: FunctionDeclaration) => this.#callees.get(caller),
      transients: () => checker.inputs.modules().flatMap((module) => this.#transients.get(module)),
    };
    this.#handles = new GrainRun('handles', deps);
    this.#nodes = new GrainRun('nodes', deps);
    this.#declared = new Declared({
      checker,
      context: () => this.#handles.context,
      analysisOf: (declaration) => this.#handles.analysisOf(declaration),
      hasBody,
    });
    this.#reports = checker.entries.table({
      name: 'lifetime reports',
      compute: (declaration: FindingDeclaration, module: ModuleId) =>
        this.#report(declaration, module),
    });
  }

  /** Whether values of `type` may reach a disposable: what decides that the runtime counts them. */
  reachesDisposable(type: Type): boolean {
    return this.#handles.context.facts.relevanceOf(type) !== 'no';
  }

  /** Whether the `nodes` grain follows values of `type`: whether its summaries say what holds one. */
  followsCopiesOf(type: Type): boolean {
    return this.#nodes.context.facts.tracked(type);
  }

  /**
   * Whether a value of `type` holds a closure, directly or reached, whatever its instantiation: an
   * enum holding a thunk does, a bare type parameter doesn't.
   */
  holdsClosure(type: Type): boolean {
    const { topClosures, innerClosures } = this.#nodes.context.facts.knownReachOf(type);
    return topClosures || innerClosures;
  }

  /**
   * What `call` does to what holds what, at the `nodes` grain (proposal 25B, rule 5), its types as
   * the call instantiates them: the one question copies ask of a call.
   */
  summaryAt(call: FunctionCall): Summary {
    return mappedSummary(this.summaryOf(call.function), {
      input: (input) => input,
      type: (type) => this.#nodes.context.substitute(type, call),
    });
  }

  /** What calling `declaration` does at the `nodes` grain, before a call instantiates it. */
  summaryOf(declaration: FunctionDeclaration): Summary {
    return this.#nodes.summaryOf(declaration);
  }

  /**
   * What calling the closure whose flow is `closure`, made in `declaration`'s code, does at the
   * `nodes` grain, over its own inputs; undefined for a flow `declaration` makes no closure of.
   */
  closureSummaryOf(declaration: FunctionDeclaration, closure: FlowFunction): Summary | undefined {
    return hasCode(declaration)
      ? this.#nodes.analysisOf(declaration).closures.get(closure)
      : undefined;
  }

  /**
   * What the operations of `flow`, `declaration`'s own or a closure's its code makes, open, with
   * their holders there, at the `nodes` grain (analysis/copy-openings/index.ts).
   */
  copyOpeningsOf(declaration: FunctionDeclaration, flow: FlowFunction): readonly CopyOpening[] {
    return hasCode(declaration)
      ? (this.#nodes.analysisOf(declaration).copyOpenings.get(flow) ?? [])
      : [];
  }

  /** Reports what the rule finds in `module`, each where the cycle closes (design.md §7). */
  check(module: ModuleId): void {
    for (const declaration of this.#declarationsOf(module)) {
      this.#reports.get(declaration, module);
    }
  }

  #declarationsOf(module: ModuleId): readonly FindingDeclaration[] {
    const items = this.#checker.inputs.itemsOf(module);
    return [...functionsOf({ items }), ...constantsOf(items)];
  }

  /** What `declaration` violates and is reported: in its body, and where it stands. */
  #violationsOf(declaration: FindingDeclaration): readonly Violation[] {
    return reportedViolations([
      ...(declaration.kind === 'FunctionDeclaration' && hasCode(declaration)
        ? this.#handles.analysisOf(declaration).violations
        : []),
      ...this.#declared.violationsOf(declaration),
    ]);
  }

  /** Reports each of `declaration`'s violations, the callee or witness whose write it is beside. */
  #report(declaration: FindingDeclaration, module: ModuleId): void {
    for (const violation of this.#violationsOf(declaration)) {
      this.#checker.report(module, diagnosticOf(this.#checker, violation));
    }
  }

  #ownFunctions(module: ModuleId): readonly FunctionDeclaration[] {
    const items = this.#checker.inputs.itemsOf(module);
    return functionsOf({ items }).filter(hasCode);
  }

  /**
   * The functions with code `caller`'s body and defaults call, witnesses included, and those of
   * what they put into an `any`, whose checks read their summaries.
   */
  #calleesOf(caller: FunctionDeclaration): readonly FunctionDeclaration[] {
    const checker = this.#checker;
    const calls = codeBodiesOf(checker, caller).flatMap((body) => body.madeCalls());
    const flows = codeFlowsOf(checker, caller);
    const callees = new Set(
      [
        ...calls.flatMap(({ call }) => [
          ...functionCallsWithin(call),
          ...(call.kind === 'requirement' ? (witnessesOf(checker, call) ?? []) : []),
        ]),
        ...flows.flatMap((flow) => witnessesConvertedIn(checker, flow)),
      ].map((each) => each.function),
    );
    return [...callees].filter((callee) => analyzedForCallers(checker, callee));
  }

  /** The members of `declaration`'s recursive group, in the call graph it reaches. */
  #groupFrom(declaration: FunctionDeclaration): readonly FunctionDeclaration[] {
    const edges = edgesReachedFrom<FunctionDeclaration, Call>(
      [declaration],
      (caller) => this.#callees.get(caller).map((callee) => ({ from: caller, to: callee })),
      (call) => call.to,
    );
    const position = (member: FunctionDeclaration) => {
      const declaring = this.#checker.moduleOf(member);
      return [String(declaring), this.#ownFunctions(declaring).indexOf(member)] as const;
    };
    return groupOf(edges, declaration, position);
  }
}

/** The constants of a module's `items`: its context constants and its top-level ones. */
function constantsOf(
  items: ReturnType<CheckerContext['inputs']['itemsOf']>,
): readonly (ContextConstantDeclaration | ConstantDeclaration)[] {
  return items.filter(
    (item): item is ContextConstantDeclaration | ConstantDeclaration =>
      item.kind === 'ContextConstantDeclaration' || item.kind === 'VariableDeclaration',
  );
}
