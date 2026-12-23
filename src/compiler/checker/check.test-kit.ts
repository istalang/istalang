/**
 * Checking a module as tests write it: `main.ista`, or another of several, beside the std modules,
 * its diagnostics read as codes over the text they explain, a statement placed in a function with a
 * few parameters to use, and the types a function's parameters are checked as.
 */

import {
  type CodeSelection,
  codesIn,
  reportedIn,
} from '../../foundation/diagnostics/diagnostic.test-kit.ts';
import { type Diagnostic, isError } from '../../foundation/diagnostics/diagnostic.ts';
import type { Persistence } from '../../foundation/language/well-known/marks.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { type Span, textOf } from '../../foundation/text/span.ts';
import { stdProgramOf } from '../binder/bind.test-kit.ts';
import { diagnosedAt } from '../compile.test-kit.ts';
import type { ModuleDiagnostics } from '../module-diagnostics.ts';
import { blockUnder } from '../parser/parse.test-kit.ts';
import type { ModuleId } from '../program/module-ids.ts';
import { idOf } from '../program/program.test-kit.ts';
import type { Program } from '../program/program.ts';
import type { FunctionDeclaration } from '../syntax/declarations/functions.ts';
import type { Declaration } from '../syntax/declarations/index.ts';
import { isModuleDirective } from '../syntax/declarations/module-directives.ts';
import type { SyntaxNode, SyntaxTree } from '../syntax/tree/index.ts';
import { extentIn, nodesUnder } from '../syntax/tree/traversal.ts';
import { isWrittenType } from '../syntax/types/readings.ts';
import type { Checker } from './check.ts';
import { checkerDiagnostics } from './diagnostics/index.ts';
import type { DecidedWording } from './diagnostics/patterns.ts';
import { itemHolding } from './lookup/holders.ts';
import type { Type } from './types/type/index.ts';
import { namedPathOf } from './types/written/names/named-paths.ts';
import { type CheckerOptions, ProgramChecker } from './wiring/program/program-checker.ts';
import { checkProgram } from './wiring/program/program-checking.ts';

/** Everything reported for `text` as module `main.ista`, beside the std modules and `others`. */
export function reported(text: string, others: Readonly<Record<string, string>> = {}) {
  return reportedAt('main.ista', { 'main.ista': text, ...others });
}

/**
 * The codes reported for `text` (lines joined) as module `main.ista` beside the std modules, as
 * `selection` keeps them: every one in order unless asked otherwise.
 */
export function codesOf(
  text: string | readonly string[],
  selection: CodeSelection = 'all',
): readonly number[] {
  return codesIn(diagnosedMain(text).diagnostics, selection);
}

/** The codes `lines`, joined, report as module `main.ista` beside the std modules, and their messages. */
export function reportedMessages(...lines: readonly string[]) {
  const { diagnostics } = diagnosedMain(lines.join('\n'));
  return {
    codes: diagnostics.map((diagnostic) => diagnostic.code),
    messages: diagnostics.map((diagnostic) => diagnostic.message),
  };
}

/** What each diagnostic reported for `text` as module `main.ista` names beside its span, as text. */
export function relatedReported(text: string): readonly (readonly string[])[] {
  const { source, diagnostics } = diagnosedMain(text);
  return diagnostics.map(({ related = [] }) => related.map(({ span }) => textOf(source, span)));
}

/**
 * `text` (lines joined) as module `main.ista`, checked after the std, `others` beside it: its source
 * and diagnostics.
 */
export function diagnosedMain(
  text: string | readonly string[],
  others: Readonly<Record<string, string>> = {},
): ModuleDiagnostics {
  const main = typeof text === 'string' ? text : text.join('\n');
  return diagnosedAt(stdProgramOf({ 'main.ista': main, ...others }), 'main.ista');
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

/** Everything reported for module `key` of `files`, beside the std modules. */
function reportedAt(key: string, files: Readonly<Record<string, string>>) {
  const program = stdProgramOf(files);
  const { source, diagnostics } = diagnosedAt(program, key);
  return reportedIn(source, diagnostics);
}

/**
 * The written types of `text`, as `main.ista`, that check as the error type though nothing
 * explains it: the error type means a mistake already reported, so every consumer stays silent
 * about it. A top-level item's error explains what reads as the error type in it, and in every
 * item naming it, directly or through others; an import's mistake, or one outside every item,
 * explains all. An item the parser couldn't read is the unread rest of the one before it.
 */
export function unexplainedErrorTypes(text: string): readonly string[] {
  const program = stdProgramOf({ 'main.ista': text });
  const checker = checkProgram(program);
  const { source, diagnostics } = diagnosedAt(program, 'main.ista');
  const module = idOf('main.ista');
  const tree = program.modules.get(module)?.tree;
  if (tree === undefined) {
    return [];
  }
  const errors = diagnostics.filter(isError).map(({ span }) => span);
  const explained = explainedItems(checker, module, tree, errors);
  return nodesUnder(tree, tree.root)
    .filter((node) => isWrittenType(node) && node.kind !== 'RestType')
    .filter((node) => checker.lookup.typeOfNode(module, node)?.kind === 'error')
    .filter((node) => {
      const item = itemHolding(tree, node);
      return item === undefined ? errors.length === 0 : !explained.has(item);
    })
    .map((node) => textOf(source, extentIn(tree, node)));
}

/** The items of `tree` an error of `errors` explains (`unexplainedErrorTypes`). */
function explainedItems(
  checker: Checker,
  module: ModuleId,
  tree: SyntaxTree,
  errors: readonly Span[],
): ReadonlySet<Declaration> {
  const items = tree.root.items.filter((item): item is Declaration => item.kind !== 'Invalid');
  const named = new Map(items.map((item) => [item, itemsNamedIn(checker, module, tree, item)]));
  const owners = errors.map((span) => ownerOf(tree, span));
  // A mistake in an import, or outside every item, may explain what any item names.
  if (owners.some((owner) => owner === undefined || isModuleDirective(owner))) {
    return new Set(items);
  }
  const explained = new Set(items.filter((item) => owners.includes(item)));
  for (let grew = true; grew; ) {
    grew = false;
    for (const item of items) {
      if (
        !explained.has(item) &&
        [...(named.get(item) ?? [])].some((each) => explained.has(each))
      ) {
        explained.add(item);
        grew = true;
      }
    }
  }
  return explained;
}

/**
 * The item `span`'s mistake belongs to: the one holding it, or for an item the parser couldn't
 * read, the one before it, whose unread rest it is (`from '/std/time' import Duration Time`
 * reads as an import and an unread `Time`); undefined outside every item.
 */
function ownerOf(tree: SyntaxTree, span: Span): Declaration | undefined {
  const { items } = tree.root;
  const index = items.findIndex((item) => {
    const extent = extentIn(tree, item);
    return span.start <= extent.end && extent.start <= span.end;
  });
  const holder = items[index];
  if (holder?.kind !== 'Invalid') {
    return holder;
  }
  const before = items[index - 1];
  return before?.kind === 'Invalid' ? undefined : before;
}

/** The items of `tree` that the named types written in `item` name. */
function itemsNamedIn(
  checker: Checker,
  module: ModuleId,
  tree: SyntaxTree,
  item: Declaration,
): ReadonlySet<Declaration> {
  const named = new Set<Declaration>();
  for (const node of nodesUnder(tree, item)) {
    const entity =
      node.kind === 'NamedType'
        ? namedPathOf(checker.bindings, module, node.path).entity
        : undefined;
    // A declaration of another module has no holder here.
    const holder = entity?.kind === 'type' ? itemHolding(tree, entity.declaration) : undefined;
    if (holder !== undefined) {
      named.add(holder);
    }
  }
  return named;
}

/**
 * Everything reported for `text` as `main.ista` once each of its written types was resolved first,
 * from the last to the first: what a module reports must not depend on the order its entries are
 * asked in, so a cycle may be entered at any of them.
 */
export function reportedAskedBackwards(text: string) {
  const program = stdProgramOf({ 'main.ista': text });
  const checker = checkProgram(program);
  if (!(checker instanceof ProgramChecker)) {
    return unreachable('checkProgram makes a ProgramChecker.');
  }
  const module = idOf('main.ista');
  const tree = program.modules.get(module)?.tree;
  // A node naming a trait is a constraint, never resolved as a type: only the types are asked.
  const namesTrait = (node: SyntaxNode) => {
    const entity =
      node.kind === 'NamedType'
        ? namedPathOf(checker.bindings, module, node.path).entity
        : undefined;
    return entity?.kind === 'type' && entity.declaration.kind === 'TraitDeclaration';
  };
  for (const node of tree === undefined ? [] : nodesUnder(tree, tree.root).toReversed()) {
    if (isWrittenType(node) && node.kind !== 'RestType' && !namesTrait(node)) {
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
  return `struct Point { x: Int, y: Int }\n\n${blockUnder(`${head} subject(c: Bool, n: Int, s: String):`, body)}\n`;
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

/** The types of the parameters of the function `name` that module `key` of `program` declares. */
export function parameterTypesOf(
  checker: Checker,
  program: Program,
  name: string,
  key = 'main.ista',
): readonly Type[] {
  const declaration = program.modules
    .get(idOf(key))
    ?.tree.root.items.find(
      (item): item is FunctionDeclaration =>
        item.kind === 'FunctionDeclaration' && item.name.text === name,
    );
  return declaration === undefined
    ? unreachable(`${key} declares no function '${name}'.`)
    : checker.parametersOf(declaration).map((parameter) => parameter.type);
}
