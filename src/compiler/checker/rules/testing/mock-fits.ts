/**
 * `mock`'s fit check (§18; proposal 25B, rule 5): a replacement stands in for a known function, so
 * it may do no more to the call's arguments than the target does. Only what is relative to the
 * arguments is compared (what each keeps, opens and gives of them), since the two summaries name
 * different globals and captures; the replacement's other writes count where they write handle
 * state, allowed where the handle may be one the target writes, is the replacement's own state
 * (what it captured), or is one private to the `testing` module or to a test module (a fake's own
 * clock or inboxes). What a replacement gives may hold of
 * an argument only what the target's gives does.
 *
 * The target names a function (rules/testing/index.ts). A replacement is a lambda or a named
 * function, whose summary is known; a stored function value is code nobody sees, judged by its
 * declared type, whose words the type check of the call already held to the target's.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import { isPrivate } from '../../../../foundation/language/names/naming.ts';
import { languageModules } from '../../../../foundation/language/well-known/index.ts';
import {
  isTestModulePath,
  testingFunctions,
} from '../../../../foundation/language/well-known/testing.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { stdModuleId } from '../../../program/module-ids.ts';
import { functionsOf } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { FunctionCall } from '../../surface/calls/resolved-call.ts';
import type { FlowFunction, Operation, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import { usesOf } from '../../surface/flow/uses.ts';
import { isHandleType } from '../../types/properties/handles.ts';
import type { NominalType, Type } from '../../types/type/index.ts';
import { codeFlowsOf } from '../flow/function-code.ts';
import { nestedFlowsOf } from '../lends/closure-writes.ts';
import { type Input, rootInput } from '../lifetimes/input.ts';
import type { Lifetimes } from '../lifetimes/lifetimes.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';
import { isUnboundedSize } from '../lifetimes/type-facts/externs.ts';
import { typeRelations } from '../lifetimes/type-facts/relations.ts';
import { isOwnPartOf, keepsParameter } from '../words/kept.ts';

/** What the fit check reads of the checker and of static lifetimes. */
interface MockReader {
  readonly checker: CheckerContext;
  readonly summaryAt: (call: FunctionCall) => Summary;
  readonly closureSummaryOf: (closure: FlowFunction) => Summary | undefined;
  readonly mayAlias: (first: NominalType, second: NominalType) => boolean;
}

/** The fit check as a module's rule: every `mock` call of its functions' code, closures included. */
export class MockFits {
  readonly #checker: CheckerContext;
  readonly #lifetimes: MockLifetimes;
  readonly #mayAlias: (first: NominalType, second: NominalType) => boolean;
  readonly #reports: EntryTable<CheckerNote, FunctionDeclaration, void, ModuleId>;

  constructor(checker: CheckerContext, lifetimes: MockLifetimes) {
    this.#checker = checker;
    this.#lifetimes = lifetimes;
    this.#mayAlias = typeRelations(checker, {
      isUnbounded: (type) => isUnboundedSize(checker, type),
    }).mayAlias;
    this.#reports = checker.entries.table({
      name: 'mock fit reports',
      compute: (declaration: FunctionDeclaration, module: ModuleId) =>
        this.#report(declaration, module),
    });
  }

  /** Reports the replacements in `module`'s functions that do more than their targets. */
  check(module: ModuleId): void {
    if (this.#mocks().length === 0) {
      return;
    }
    for (const declaration of functionsOf({ items: this.#checker.inputs.itemsOf(module) })) {
      this.#reports.get(declaration, module);
    }
  }

  #mocks(): readonly FunctionDeclaration[] {
    return this.#checker.languageFunctions(languageModules.testing, testingFunctions.mock);
  }

  #report(declaration: FunctionDeclaration, module: ModuleId): void {
    const checker = this.#checker;
    const mocks = this.#mocks();
    const lifetimes = this.#lifetimes;
    const reader: MockReader = {
      checker,
      summaryAt: (call) => lifetimes.summaryAt(call),
      closureSummaryOf: (closure) => lifetimes.closureSummaryOf(declaration, closure),
      mayAlias: this.#mayAlias,
    };
    const flows = codeFlowsOf(checker, declaration).flatMap((flow) => [
      flow,
      ...nestedFlowsOf(flow),
    ]);
    for (const flow of flows) {
      const isMock = (call: FunctionCall) => mocks.includes(call.function);
      for (const diagnostic of mockDiagnostics(reader, flow, isMock)) {
        checker.report(module, diagnostic);
      }
    }
  }
}

/** What the rule reads of static lifetimes. */
type MockLifetimes = Pick<Lifetimes, 'summaryAt' | 'closureSummaryOf'>;

/** What each `mock` call of `flow`, whose function is one of `mocks`, gets wrong of its replacement. */
function mockDiagnostics(
  reader: MockReader,
  flow: FlowFunction,
  isMock: (call: FunctionCall) => boolean,
): readonly Diagnostic<AnchoredSpan>[] {
  return flow.blocks.flatMap(({ operations }) =>
    operations.flatMap((operation) => {
      if (operation.op !== 'call' || operation.call.kind !== 'function') {
        return [];
      }
      return isMock(operation.call) ? callDiagnostics(reader, flow, operation) : [];
    }),
  );
}

function callDiagnostics(
  reader: MockReader,
  flow: FlowFunction,
  call: OperationOf<'call'>,
): readonly Diagnostic<AnchoredSpan>[] {
  const [target, replacement] = call.arguments.map((argument) =>
    argument.kind === 'value' ? madeOf(flow, argument.value) : undefined,
  );
  const targetSummary = target === undefined ? undefined : summaryOfMade(reader, target);
  const replacementSummary =
    replacement === undefined ? undefined : summaryOfMade(reader, replacement);
  if (
    target?.made.kind !== 'function' ||
    targetSummary === undefined ||
    replacementSummary === undefined
  ) {
    return [];
  }
  const name = target.made.call.function.name.text;
  const site = replacement?.site.span ?? call.site.span;
  return doneMore(reader, targetSummary, replacementSummary).map((what) =>
    checkerDiagnostics.mockDoesMore(site, name, what),
  );
}

/** What `replacement` does that `target` doesn't, as a message says it (the banner). */
function doneMore(reader: MockReader, target: Summary, replacement: Summary): readonly string[] {
  const positions = new Set(
    [
      ...replacement.effects.map(({ to }) => rootInput(to)),
      ...replacement.opens.map(({ input }) => rootInput(input)),
      ...[...replacement.result.relations, ...replacement.gives.relations].map(({ input }) =>
        rootInput(input),
      ),
    ].flatMap((input) => (input.kind === 'parameter' ? [input.index] : [])),
  );
  const found: string[] = [];
  for (const index of [...positions].sort((first, second) => first - second)) {
    if (keepsParameter(replacement, index) && !keepsParameter(target, index)) {
      found.push(`keeps argument ${index + 1}`);
    }
    const opens = (summary: Summary) =>
      summary.opens.some(({ input }) => isOwnPartOf(input, index));
    if (opens(replacement) && !opens(target)) {
      found.push(`changes argument ${index + 1}`);
    }
    if (givesPartOf(replacement, index) && !givesPartOf(target, index)) {
      found.push(`gives back argument ${index + 1}`);
    }
  }
  const written = replacement.writes.filter(
    ({ input, type }) =>
      !(
        isOwnState(input) ||
        isTestHandle(reader.checker, type) ||
        target.writes.some(
          (each) =>
            isHandleType(type) && isHandleType(each.type) && reader.mayAlias(type, each.type),
        )
      ),
  );
  for (const { type } of written) {
    found.push(
      `writes a ${type.kind === 'nominal' ? type.entity.declaration.name.text : 'handle'} the target doesn't`,
    );
  }
  return [...new Set(found)];
}

/** Whether what `summary`'s call gives relates to parameter `index`'s value. */
function givesPartOf(summary: Summary, index: number): boolean {
  return [...summary.result.relations, ...summary.gives.relations].some(({ input }) =>
    isOwnPartOf(input, index),
  );
}

/** Whether `input` is the replacement's own state: what it captured, not what it was given. */
function isOwnState(input: Input): boolean {
  const root = rootInput(input).kind;
  return root === 'capture' || root === 'cell' || root === 'self';
}

/** Whether `type` is a handle private to the testing module or declared in a test module. */
function isTestHandle(checker: CheckerContext, type: Type): boolean {
  if (type.kind !== 'nominal') {
    return false;
  }
  const { declaration } = type.entity;
  const declaring = checker.moduleOf(declaration);
  return (
    isTestModulePath(String(declaring)) ||
    (declaring === stdModuleId(languageModules.testing) && isPrivate(declaration.name.text))
  );
}

/** A value's `make`, followed back through the variables written once that copy it. */
function madeOf(flow: FlowFunction, value: ValueId): OperationOf<'make'> | undefined {
  const { writes } = usesOf(flow);
  let current: ValueId | undefined = value;
  for (let depth = 0; current !== undefined && depth < flow.values.length; depth += 1) {
    const writing = writingOf(flow, current, writes.get(current)?.length ?? 0);
    if (writing?.op === 'make') {
      return writing;
    }
    current = writing?.op === 'copy' ? writing.from : undefined;
  }
  return undefined;
}

/** The one operation writing `value`, where one does. */
function writingOf(flow: FlowFunction, value: ValueId, writeCount: number): Operation | undefined {
  if (flow.values[value]?.kind === 'variable' && writeCount !== 1) {
    return undefined;
  }
  return flow.blocks
    .flatMap(({ operations }) => operations)
    .find((operation) => 'into' in operation && operation.into === value);
}

/** What the function a `make` makes does: a closure's summary, or a named function's. */
function summaryOfMade(reader: MockReader, { made }: OperationOf<'make'>): Summary | undefined {
  if (made.kind === 'closure') {
    return reader.closureSummaryOf(made.function);
  }
  return made.kind === 'function' && made.call.kind === 'function'
    ? reader.summaryAt(made.call)
    : undefined;
}
