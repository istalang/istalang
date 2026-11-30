/**
 * Checking a module as tests write it: `main.ista`, or another of several, beside the std modules,
 * its diagnostics read as codes over the text they explain, a statement placed in a function with a
 * few parameters to use, and the types a function's parameters are checked as. The std modules are
 * checked once per test file (compile.test-kit.ts `checkedAfterStd`), since checking a module reads
 * the bodies of the std functions it calls (static lifetimes' summaries).
 */

import { reportedIn } from '../../foundation/diagnostics/diagnostic.test-kit.ts';
import { type Diagnostic, isError } from '../../foundation/diagnostics/diagnostic.ts';
import type { Persistence } from '../../foundation/language/well-known/marks.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { type Span, textOf } from '../../foundation/text/span.ts';
import { stdProgramOf } from '../binder/bind.test-kit.ts';
import { checkedAfterStd, diagnosedAt } from '../compile.test-kit.ts';
import type { ModuleId } from '../program/module-ids.ts';
import { idOf } from '../program/program.test-kit.ts';
import type { Program } from '../program/program.ts';
import type { FunctionDeclaration } from '../syntax/declarations/functions.ts';
import { extentIn, nodesUnder } from '../syntax/tree/traversal.ts';
import { isWrittenType } from '../syntax/types/readings.ts';
import type { Checker } from './check.ts';
import { checkerDiagnostics } from './diagnostics/index.ts';
import type { DecidedWording } from './diagnostics/patterns.ts';
import type { Type } from './types/type/index.ts';
import { type CheckerOptions, ProgramChecker } from './wiring/program/program-checker.ts';

/** Everything reported for `text` as module `main.ista`, beside the std modules and `others`. */
export function reported(text: string, others: Readonly<Record<string, string>> = {}) {
  return reportedAt('main.ista', { 'main.ista': text, ...others });
}

/** What each diagnostic reported for `text` as module `main.ista` names beside its span, as text. */
export function relatedReported(text: string): readonly (readonly string[])[] {
  const program = stdProgramOf({ 'main.ista': text });
  checkedAfterStd(program);
  const { source, diagnostics } = diagnosedAt(program, 'main.ista');
  return diagnostics.map(({ related = [] }) => related.map(({ span }) => textOf(source, span)));
}

/** How each of `diagnostics` that warns of a decided test (5421) is worded; undefined for others. */
export function decidedWordingsOf(
  diagnostics: readonly Diagnostic<Span, string>[],
): readonly (DecidedWording | undefined)[] {
  return diagnostics.map((each) => checkerDiagnostics.decidedCondition.argumentsOf(each)?.[0]);
}

/**
 * What each of `diagnostics` that warns of a decided test (5421) says the test always is: `true`
 * however it is worded, `false`; undefined for any other diagnostic.
 */
export function decidedValuesOf(
  diagnostics: readonly Diagnostic<Span, string>[],
): readonly (boolean | undefined)[] {
  return decidedWordingsOf(diagnostics).map((wording) =>
    wording === undefined ? undefined : wording !== 'alwaysFalse',
  );
}

/** The codes `text` reports as module `main.ista`, each once, in order. */
export function reportedCodes(text: string): readonly number[] {
  return [...new Set(reported(text).codes)].sort((left, right) => left - right);
}

/** Everything reported for module `key` of `files`, beside the std modules. */
export function reportedAt(key: string, files: Readonly<Record<string, string>>) {
  const program = stdProgramOf(files);
  checkedAfterStd(program);
  const { source, diagnostics } = diagnosedAt(program, key);
  return reportedIn(source, diagnostics);
}

/**
 * The written types of `text`, as `main.ista`, that check as the error type though nothing in it
 * is reported as an error: the error type means a mistake already explained, so each is one that
 * nobody was told of, and every consumer would stay silent about it.
 */
export function unexplainedErrorTypes(text: string): readonly string[] {
  const program = stdProgramOf({ 'main.ista': text });
  const checker = checkedAfterStd(program);
  const { source, diagnostics } = diagnosedAt(program, 'main.ista');
  const module = idOf('main.ista');
  const tree = program.modules.get(module)?.tree;
  if (tree === undefined || diagnostics.some(isError)) {
    return [];
  }
  return nodesUnder(tree, tree.root)
    .filter((node) => isWrittenType(node) && node.kind !== 'RestType')
    .filter((node) => checker.lookup.typeOfNode(module, node)?.kind === 'error')
    .map((node) => textOf(source, extentIn(tree, node)));
}

/**
 * Everything reported for `text` as `main.ista` once each of its written types was resolved first,
 * from the last to the first: what a module reports must not depend on the order its entries are
 * asked in, so a cycle may be entered at any of them.
 */
export function reportedAskedBackwards(text: string) {
  const program = stdProgramOf({ 'main.ista': text });
  const checker = checkedAfterStd(program);
  if (!(checker instanceof ProgramChecker)) {
    return unreachable('checkProgram makes a ProgramChecker.');
  }
  const module = idOf('main.ista');
  const tree = program.modules.get(module)?.tree;
  for (const node of tree === undefined ? [] : nodesUnder(tree, tree.root).toReversed()) {
    if (isWrittenType(node) && node.kind !== 'RestType') {
      checker.resolveType(module, node);
    }
  }
  const { source, diagnostics } = diagnosedAt(program, 'main.ista');
  return reportedIn(source, diagnostics);
}

/**
 * `body` as the body of a function taking `c: Bool`, `n: Int` and `s: String`, after `Point`: one
 * of `kind` where given, else unmarked (§9.1).
 */
export function inFunction(body: string, kind?: Persistence): string {
  const head = kind === undefined ? 'fn' : `${kind} fn`;
  return `struct Point { x: Int, y: Int }\n\n${head} subject(c: Bool, n: Int, s: String):\n${body
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n')}\n`;
}

/**
 * A checker of `program` made apart from `checkProgram`'s, which keeps the first checker of each
 * program: tests compare two of them, each asked its own way. With `options`, it takes over the
 * entries of a previous one, and tells `observe` what it computes itself.
 */
export function checkedApart(program: Program, options?: CheckerOptions): ProgramChecker {
  return new ProgramChecker(program, options);
}

/** The diagnostics of each of `modules`, asked of `checker` in their order. */
export function diagnosticsOf(checker: Checker, modules: readonly ModuleId[]) {
  return new Map(modules.map((module) => [module, checker.diagnosticsOf(module)]));
}

/** The types of the parameters of the function `name` that `main.ista` of `program` declares. */
export function parameterTypesOf(
  checker: Checker,
  program: Program,
  name: string,
): readonly Type[] {
  const declaration = program.modules
    .get(idOf('main.ista'))
    ?.tree.root.items.find(
      (item): item is FunctionDeclaration =>
        item.kind === 'FunctionDeclaration' && item.name.text === name,
    );
  return declaration === undefined
    ? unreachable(`main.ista declares no function '${name}'.`)
    : checker.parametersOf(declaration).map((parameter) => parameter.type);
}
