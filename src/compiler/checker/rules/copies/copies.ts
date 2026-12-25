/**
 * The copy demands (§7.2; proposal 25B, rule 2), over one checker's program: every copy of an
 * `Array` or `Map` a write makes traces back to a `clone` written in the source. A function's flow
 * and its closures' are read alike, each against the `nodes` grain's record of what its operations
 * open (lifetimes/analysis/copy-openings/index.ts).
 *
 * - **A copy event with no cause** is an error where its extra holder appeared (blame.ts), whose
 *   fix wraps that expression in `clone`; where none is found, at the write itself.
 * - **A value kept twice** in one holder is two holders of it there (kept-twice/index.ts).
 * - **A caused copy** is marked: a hint at the write paying it and at each `clone` causing it.
 * - **A `clone` counting for nothing** is a warning (clone-uses.ts).
 * - **Reported per function,** after the module's words, whose errors come first.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { functionsOf } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CheckerContext, CheckerNote, ModuleItems } from '../../contexts/context.ts';
import type { CopiedBy } from '../../diagnostics/copies.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { FlowFunction } from '../../surface/flow/flow-ir.ts';
import { codeBodiesOf, codeFlowsOf, nestedFlowsOf } from '../flow/function-code.ts';
import type { Lifetimes } from '../lifetimes/lifetimes.ts';
import { isUnboundedSize } from '../lifetimes/type-facts/externs.ts';
import { type TypeRelations, typeRelations } from '../lifetimes/type-facts/relations.ts';
import { type ExtraHolder, extraHoldersOf, keptInHolders, type SummaryAt } from './blame.ts';
import { cloneSitesOf, cloneUseDiagnostics } from './clone-uses.ts';
import { type CopyEvent, copyEventsOf, holderValues } from './events.ts';
import { type CopyFlow, copyFlowOf, type FlowParameters } from './flow-facts.ts';
import { keptTwiceSites } from './kept-twice/index.ts';

type CopiesLifetimes = Pick<Lifetimes, 'summaryAt' | 'closureSummaryOf' | 'copyOpeningsOf'>;

/** A flow whose copies are checked, with how its parameters take their arguments. */
interface Subject {
  readonly flow: FlowFunction;
  readonly parameters: FlowParameters;
}

export class Copies {
  readonly #checker: CheckerContext;
  readonly #lifetimes: CopiesLifetimes;
  readonly #relations: TypeRelations;
  readonly #reports: EntryTable<CheckerNote, FunctionDeclaration, void, ModuleId>;

  constructor(checker: CheckerContext, lifetimes: CopiesLifetimes) {
    this.#checker = checker;
    this.#lifetimes = lifetimes;
    this.#relations = typeRelations(checker, {
      isUnbounded: (type) => isUnboundedSize(checker, type),
    });
    this.#reports = checker.entries.table({
      name: 'copy reports',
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
    const found = new Map<string, Diagnostic<AnchoredSpan, ModuleId>>();
    for (const subject of this.#subjectsOf(declaration)) {
      const copy = copyFlowOf(this.#checker, subject.flow, {
        parameters: subject.parameters,
        summaryAt: this.#summaryAt,
        closureSummary: (closure) => this.#lifetimes.closureSummaryOf(declaration, closure),
        relations: this.#relations,
      });
      const openings = this.#lifetimes.copyOpeningsOf(declaration, subject.flow);
      const diagnostics = [
        ...copyEventsOf(copy, this.#summaryAt, openings).flatMap((event) =>
          this.#eventDiagnostics(copy, event, module),
        ),
        ...keptTwiceSites(copy, { summaryAt: this.#summaryAt }).map((site) =>
          checkerDiagnostics.keptTwice(site.span, site.span),
        ),
        ...cloneUseDiagnostics(this.#checker, copy),
      ];
      for (const diagnostic of diagnostics) {
        found.set(keyOf(diagnostic), diagnostic);
      }
    }
    for (const diagnostic of found.values()) {
      this.#checker.report(module, diagnostic);
    }
  }

  /**
   * `declaration`'s body's flow, its defaults', and its closures' at any depth, with their
   * parameters.
   */
  #subjectsOf(declaration: FunctionDeclaration): readonly Subject[] {
    const checker = this.#checker;
    const own = checker.bodyFlowOf(declaration);
    const bodies = codeBodiesOf(checker, declaration);
    const nested = codeFlowsOf(checker, declaration).flatMap((flow) =>
      nestedFlowsOf(flow).map((inner): Subject => {
        const node = inner.root;
        const checked =
          node.kind === 'Lambda' || node.kind === 'FunctionDeclaration'
            ? bodies.map((body) => body.functionOf(node)).find((each) => each !== undefined)
            : undefined;
        return { flow: inner, parameters: checked?.parameters };
      }),
    );
    const parameters = checker.parametersOf(declaration);
    const defaults = checker.defaultFlowsOf(declaration).map(({ flow }) => ({ flow, parameters }));
    return [...(own === undefined ? [] : [{ flow: own, parameters }]), ...defaults, ...nested];
  }

  readonly #summaryAt: SummaryAt = (call) => this.#lifetimes.summaryAt(call);

  /** What `event` is reported as: an uncaused copy's demands, a caused one's marks. */
  #eventDiagnostics(
    copy: CopyFlow,
    event: CopyEvent,
    module: ModuleId,
  ): readonly Diagnostic<AnchoredSpan, ModuleId>[] {
    const written = event.site.span;
    if (event.caused) {
      return this.#causedMarks(copy, event, module);
    }
    // One missing `clone` makes every later holder of the value an extra one; the first is where
    // the fix goes, and fixing it fixes the rest.
    const [first] = this.#extraHolders(copy, event);
    if (first === undefined) {
      return [checkerDiagnostics.uncausedCopy(written, event.by, reboundName(copy, event))];
    }
    const at = first.site.span;
    const other = otherHolderText(copy, event);
    return [
      {
        ...checkerDiagnostics.extraHolder(at, at, event.by, other),
        related: [{ message: copyingNote[event.by], module, span: written }],
      },
    ];
  }

  /**
   * Where `event`'s extra holders appeared: where the flow kept the opener's value in another
   * holder, or, state opened, another holder's value in state; else the opener's, where it was
   * handed a second holder, kept in it too where the node opened is an item it holds rather than
   * its own; else the other holders'.
   */
  #extraHolders(copy: CopyFlow, event: CopyEvent): readonly ExtraHolder[] {
    const { opener } = event.opening;
    const { at, holders } = event;
    const keeps =
      opener.kind === 'value'
        ? keptInHolders(copy, this.#summaryAt, { opener: opener.value, at, holders })
        : holderValues(holders).flatMap((value) =>
            keptInHolders(copy, this.#summaryAt, { opener: value, at, holders: [opener] }),
          );
    if (keeps.length > 0) {
      return keeps;
    }
    const of = (value: number, kept: boolean) =>
      extraHoldersOf(copy, this.#summaryAt, { value, at: event.at, kept });
    const own = opener.kind === 'value' ? of(opener.value, !event.opening.own) : [];
    if (own.length > 0) {
      return own;
    }
    return holderValues(holders)
      .filter((value) => opener.kind !== 'value' || value !== opener.value)
      .flatMap((value) => of(value, true));
  }

  /** The marks of a caused copy: at the write, and at each `clone` causing it. */
  #causedMarks(
    copy: CopyFlow,
    event: CopyEvent,
    module: ModuleId,
  ): readonly Diagnostic<AnchoredSpan, ModuleId>[] {
    const written = event.site.span;
    const causes = [...new Set([...holderValues(event.holders), ...event.clones])];
    const clones = causes.flatMap((value) => cloneSitesOf(this.#checker, copy, value));
    if (clones.length === 0 || event.by === 'unseen' || event.by === 'disposal') {
      return [];
    }
    return [
      {
        ...checkerDiagnostics.copyCausedByClone(written),
        related: clones.map((span) => ({ message: 'The clone causing it', module, span })),
      },
      ...clones.map((span) => ({
        ...checkerDiagnostics.cloneCausesCopy(span),
        related: [{ message: 'The write paying it', module, span: written }],
      })),
    ];
  }
}

/** What the related span of a second holder's demand says of where the copy is made. */
const copyingNote: Readonly<Record<CopiedBy, string>> = {
  write: 'The write copying it',
  call: 'The call copying it',
  unseen: 'Where code running meanwhile may copy it',
  disposal: 'Where a disposal may run, which may copy it',
};

/** What tells two diagnostics apart: their code and span. */
function keyOf({ code, span }: Diagnostic<AnchoredSpan, ModuleId>): string {
  return `${code}:${String(span.segment)}:${span.from}:${span.to}`;
}

/**
 * The variable an uncaused copy's fix rebinds to its clone right before the write, so the write
 * pays a copy a `clone` caused: the opened variable, where the flow names one.
 */
function reboundName(copy: CopyFlow, event: CopyEvent): string | undefined {
  const { opener } = event.opening;
  const found = opener.kind === 'value' ? copy.flow.values[opener.value] : undefined;
  return found?.kind === 'variable' ? found.entity.name.text : undefined;
}

/**
 * How a report names the holder still holding the value `event` copies, beside the extra one: the
 * state code running unseen opens, or the first of the holders beside the one copying it; a
 * variable by its name, state by what holds it; undefined where the source names none.
 */
function otherHolderText(copy: CopyFlow, event: CopyEvent): string | undefined {
  const [opener, ...beside] = event.holders;
  const other = opener?.kind === 'kept' ? opener : beside[0];
  if (other === undefined) {
    return undefined;
  }
  if (other.kind === 'kept') {
    return 'state behind a handle';
  }
  const value = copy.flow.values[other.value];
  return value === undefined || value.kind === 'temporary'
    ? undefined
    : `'${value.entity.name.text}'`;
}
