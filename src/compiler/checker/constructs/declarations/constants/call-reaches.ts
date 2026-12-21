/**
 * What a constant's call reaches, checked before the call runs (orm-foundations design §2): the
 * build lowers the instance called and everything it reaches, which lowering does only for code
 * checked with no error, every constant it reads computed.
 *
 * - The reach is each function's code, its calls (`reachedCalls`, the expansion rule's: written,
 *   made with witnesses, named as values, and those its types' entries make), and each top-level
 *   constant its code names, whose value is read, and in turn that constant's initializer, whose
 *   lambdas lowering lowers, by the calls it makes and the constants it names. It is walked at the
 *   grain of functions and constants, never modules: a constant calling a function declared beside
 *   it reads nothing of itself.
 * - Generic functions are walked as checked: what an instantiation reaches is among what its
 *   generic code reaches, a requirement's call among the witnesses passed to it.
 * - A reach reading back the constant computing it, through any of its constants' values, lies on
 *   a cycle, which the constants' table reports (5027): an entry on a cycle answers its stand-in,
 *   so the call doesn't run.
 * - A reach whose checking reported an error doesn't run either, nor one in a module whose text or
 *   names hold one (a parse or binder error, which checking its code doesn't report again): the
 *   error is reported where it is, and the constant calling into it reports nothing more.
 */

import { isError } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Declaration } from '../../../../syntax/declarations/index.ts';
import type { VariableDeclaration } from '../../../../syntax/statements/index.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import { nodesUnder } from '../../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { functionCallsWithin } from '../../../surface/calls/call-walks.ts';
import { allWitnessCalls, type ResolvedCall } from '../../../surface/calls/resolved-call.ts';
import type { FunctionInstance } from '../../../surface/calls/witness-closing/index.ts';
import type { ConstantForm } from '../../../surface/declared/constants/constant-form.ts';

/** What walking a reach reads of the constants: the one a name denotes, and a constant's value. */
interface ConstantReads {
  /** The top-level constant `name`, in `module`, denotes; undefined for anything else. */
  readonly constantDenoted: (module: ModuleId, name: Identifier) => VariableDeclaration | undefined;
  readonly valueOf: (declaration: VariableDeclaration) => ConstantForm | undefined;
  readonly moduleOfItem: (declaration: VariableDeclaration) => ModuleId | undefined;
}

/** Whether a constant's call can run, by what the function it calls reaches (the banner). */
export function callReaches(
  checker: CheckerContext,
  constants: ConstantReads,
): (instance: FunctionInstance) => boolean {
  const table = checker.entries.table({
    name: 'constant call reaches',
    compute: (declaration: FunctionDeclaration) => runsClean(checker, constants, declaration),
    cyclic: { standIn: () => false },
  });
  return (instance) =>
    [
      instance.declaration,
      ...allWitnessCalls(instance.witnesses)
        .flatMap(functionCallsWithin)
        .map((call) => call.function),
    ].every((declaration) => table.get(declaration));
}

/**
 * Whether everything `root` reaches is checked with no error, every constant it reads computed:
 * each function's item checked whole once, then the constants its code names, each once, before
 * the functions they reach.
 */
function runsClean(
  checker: CheckerContext,
  constants: ConstantReads,
  root: FunctionDeclaration,
): boolean {
  const functions = new Set([root]);
  const modules = new Set<ModuleId>();
  const read = new Set<VariableDeclaration>();
  const pending: VariableDeclaration[] = [];
  const reachThrough = (calls: readonly ResolvedCall[]) => {
    for (const each of calls.flatMap(functionCallsWithin)) {
      functions.add(each.function);
    }
  };
  const readNamed = (module: ModuleId, code: SyntaxNode) => {
    for (const constant of constantsNamedIn(checker, constants, module, code)) {
      if (!read.has(constant)) {
        read.add(constant);
        pending.push(constant);
      }
    }
  };
  for (const declaration of functions) {
    const module = checker.moduleOf(declaration);
    modules.add(module);
    const item = itemOf(checker, module, declaration);
    if (item !== undefined) {
      checker.checkItem(module, item);
    }
    reachThrough(checker.reachedCalls(declaration).map(({ call }) => call));
    readNamed(module, declaration);
    for (let constant = pending.pop(); constant !== undefined; constant = pending.pop()) {
      constants.valueOf(constant);
      const declaredIn = constants.moduleOfItem(constant);
      const body = checker.constantBodyOf(constant);
      if (declaredIn !== undefined && body !== undefined) {
        modules.add(declaredIn);
        reachThrough(body.madeCalls().map(({ call }) => call));
        readNamed(declaredIn, constant.initializer);
      }
    }
  }
  return checkedClean(checker, [...modules]);
}

/**
 * Whether everything checked so far for the entry computing holds no error, nor the text or names
 * of any of `modules` (the banner): the one rule of whether code a constant's call reaches may run,
 * which its reach walk and lowering, for each body it reads (`CheckedClean`), both ask.
 */
export function checkedClean(checker: CheckerContext, modules: readonly ModuleId[]): boolean {
  const written = modules.flatMap((module) => [
    ...checker.inputs.treeOf(module).diagnostics,
    ...checker.bindings.diagnosticsOf(module),
  ]);
  return !(
    written.some(isError) ||
    checker.entries
      .notesReached()
      .some((note) => note.kind === 'diagnostic' && isError(note.diagnostic))
  );
}

/** The top-level item of `module` holding `declaration`, or `declaration` itself. */
function itemOf(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): Declaration | undefined {
  const outermost = checker.inputs.holdersOf(module, declaration).at(-1);
  return checker.inputs
    .itemsOf(module)
    .find((item): item is Declaration => item.kind !== 'Invalid' && item === outermost);
}

/**
 * The top-level constants `code`, of `module`, names, at any depth: a function's body included,
 * read as checking reads it (`blockOf`).
 */
function constantsNamedIn(
  checker: CheckerContext,
  constants: ConstantReads,
  module: ModuleId,
  code: SyntaxNode,
): readonly VariableDeclaration[] {
  const bodies = {
    get: (declaration: FunctionDeclaration) => checker.blockOf(module, declaration),
  };
  return nodesUnder({ bodies }, code).flatMap((node) => {
    const constant =
      node.kind === 'Identifier' ? constants.constantDenoted(module, node) : undefined;
    return constant === undefined ? [] : [constant];
  });
}
